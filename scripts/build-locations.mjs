/**
 * Builds server/locations/directory from the Local Government Directory (Ministry of Panchayati Raj, Government of India).
 *
 * 1. Download these files from https://github.com/ramSeraph/opendata/releases/tag/lgd-parquet-latest into one
 *    folder and shorten their names: pincode_villages.parquet, pincode_urban.parquet, states.parquet,
 *    statewise_ulbs_coverage.parquet
 * 2. In a folder with "npm install hyparquet hyparquet-compressors":
 *    node build-locations.mjs <folder with the files> <project>/server/locations/directory <date of the files>
 *
 * Nothing is made up: a place appears only with the taluka and PIN codes the directory gives it.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const [source, target, asOf] = process.argv.slice(2);
if (!source || !target || !asOf) throw new Error('Use: node build-locations.mjs <source> <target> <date>');
const need = createRequire(path.join(process.cwd(), 'package.json'));
const { parquetReadObjects, asyncBufferFromFile } = await import(pathToFileURL(need.resolve('hyparquet')).href);
const { compressors } = await import(pathToFileURL(need.resolve('hyparquet-compressors')).href);
const read = async (name) =>
  parquetReadObjects({ file: await asyncBufferFromFile(path.join(source, `${name}.parquet`)), compressors });
const [villages, towns, states, coverage] = await Promise.all(
  ['pincode_villages', 'pincode_urban', 'states', 'statewise_ulbs_coverage'].map(read),
);

const clean = (name) => name.replace(/\s+/g, ' ').trim();
const isPin = (pin) => /^[1-9]\d{5}$/.test(pin ?? '');
const byName = (a, b) => a.name.localeCompare(b.name, 'en');
/** For towns whose taluka the directory does not say. */
const NO_TALUKA = '0';

const tree = new Map(states.map((s) => [s.state_code, { name: clean(s.state_name), districts: new Map() }]));
function taluka(state, district, districtName, code, name) {
  const { districts } = tree.get(state);
  if (!districts.has(district)) districts.set(district, { name: clean(districtName), talukas: new Map() });
  const { talukas } = districts.get(district);
  if (!talukas.has(code)) talukas.set(code, { name: clean(name), places: new Map() });
  return talukas.get(code).places;
}

for (const v of villages) {
  if (!isPin(v.pincode)) continue;
  const places = taluka(v.state_code, v.district_code, v.district_name, v.subdistrict_code, v.subdistrict_name);
  places.set(`v${v.village_code}`, { name: clean(v.village_name), pins: new Set([v.pincode]) });
}

const covered = new Map(); // town -> district -> { name, talukas }
for (const c of coverage) {
  const districts = covered.get(c.local_body_code) ?? new Map();
  covered.set(c.local_body_code, districts);
  const district = districts.get(c.district_code) ?? { name: c.district_name, talukas: new Map() };
  districts.set(c.district_code, district);
  if (c.subdistrict_code !== '0') district.talukas.set(c.subdistrict_code, c.subdistrict_name);
}
const pinsOf = Map.groupBy(towns.filter((t) => isPin(t.pincode)), (t) => t.local_body_code);
let leftOut = 0;
for (const [code, rows] of pinsOf) {
  const place = () => ({ name: clean(rows[0].local_body_name), pins: new Set(rows.map((r) => r.pincode)) });
  if (!covered.has(code)) leftOut += 1; // The directory does not say which district it is in
  for (const [district, { name, talukas }] of covered.get(code) ?? []) {
    const under = talukas.size > 0 ? talukas : new Map([[NO_TALUKA, '']]);
    for (const [t, tName] of under) taluka(rows[0].state_code, district, name, t, tName).set(`t${code}`, place());
  }
}

fs.rmSync(target, { recursive: true, force: true });
fs.mkdirSync(target, { recursive: true });
const write = (name, value) =>
  fs.writeFileSync(path.join(target, `${name}.json.gz`), zlib.gzipSync(JSON.stringify(value), { level: 9 }));
const entries = (map) => [...map].map(([code, value]) => ({ code, ...value })).sort(byName);

const pins = {};
const count = { districts: 0, talukas: 0, places: 0 };
for (const [state, { districts }] of tree) {
  write(state, {
    districts: entries(districts).map((d) => ({
      code: d.code,
      name: d.name,
      talukas: entries(d.talukas).map((t) => {
        const places = entries(t.places);
        count.talukas += 1;
        count.places += places.length;
        for (const pin of new Set(places.flatMap((p) => [...p.pins]))) (pins[pin] ??= []).push(`${state}/${d.code}/${t.code}`);
        // One line of text per place takes far less memory than one object each
        return { code: t.code, name: t.name, places: places.map((p) => [p.code, p.name, ...[...p.pins].sort()].join('\t')).join('\n') };
      }),
    })),
  });
  count.districts += districts.size;
}
write('pins', pins);
write('index', {
  source: 'Local Government Directory, Ministry of Panchayati Raj, Government of India',
  asOf,
  states: entries(tree).map(({ code, name }) => ({ code, name })),
});
console.log({ states: tree.size, ...count, pins: Object.keys(pins).length, townsLeftOut: leftOut });
