/**
 * Builds server/locations/directory/offices.json.gz: every post office in India by PIN code.
 *
 * Source: "All India Pincode Directory", Department of Posts, on data.gov.in
 * (resource 5c2f62fe-5afa-4119-a499-fec9d604d5bd). Run build-locations.mjs first, then:
 *
 *   node scripts/build-post-offices.mjs <directory.csv> <older edition with a Taluk column.csv> <date>
 *
 * The current edition has no talukas. A taluka is filled in only when the Local Government Directory has just one
 * for that PIN code and district, or a village with the same name, or when the older edition names it.
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

const [current, older, asOf] = process.argv.slice(2);
if (!current || !older || !asOf) throw new Error('Use: node scripts/build-post-offices.mjs <csv> <older csv> <date>');
const DIRECTORY = path.join(import.meta.dirname, '../server/locations/directory');
const file = (name) => path.join(DIRECTORY, `${name}.json.gz`);
const read = (name) => JSON.parse(zlib.gunzipSync(fs.readFileSync(file(name))));

function rowsOf(name) {
  const text = fs.readFileSync(name, 'utf8').replace(/^\uFEFF/, '');
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i += 1) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') cell += text[(i += 1)];
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',' || c === '\n') {
      row.push(cell.trim());
      cell = '';
      if (c === '\n') {
        rows.push(row);
        row = [];
      }
    } else cell += c;
  }
  const names = rows.shift().map((n) => n.toLowerCase());
  return rows.map((r) => Object.fromEntries(names.map((n, i) => [n, r[i] ?? ''])));
}

const plain = (text) => text.toLowerCase().replace(/&/g, 'and').replace(/^the /, '').replace(/[^a-z0-9]/g, '');
const officeName = (text) => text.replace(/\s+/g, ' ').replace(/\s*\(?\b([BSH]\.?\s?O|G\.?P\.?O)\b\.?\)?\s*$/i, (m, kind) => (/G/i.test(kind) ? m : '')).trim();
const title = (text) => text.toLowerCase().replace(/(^|[\s(.-])([a-z])/g, (m) => m.toUpperCase()).replace(/ (And|Of) /g, (m) => m.toLowerCase());

const index = read('index');
const areas = read('pins');
const states = new Map(index.states.map((s) => [plain(s.name), { ...s, ...read(s.code) }]));
// Spelled differently by the two departments
const SAME_STATE = { pondicherry: 'puducherry', orissa: 'odisha', uttaranchal: 'uttarakhand' };
const stateOf = (name) => states.get(plain(name)) ?? states.get(SAME_STATE[plain(name)]);

const talukOf = new Map(rowsOf(older).map((r) => [`${r.pincode}/${plain(officeName(r.officename))}`, plain(r.taluk)]));
const offices = {};
const count = { offices: 0, pins: 0, noState: 0, noDistrict: 0, noTaluka: 0, withPlace: 0 };
const unknown = new Map();

for (const r of rowsOf(current)) {
  if (!/^[1-9]\d{5}$/.test(r.pincode)) continue;
  const name = officeName(r.officename);
  if (!name) continue;
  // Some rows have no state or district. The PIN code's area in the other directory then gives them
  const listed = (areas[r.pincode] ?? []).map((a) => a.split('/'));
  const onlyOne = (codes) => (new Set(codes).size === 1 ? codes[0] : undefined);
  const state = stateOf(r.statename) ?? [...states.values()].find((s) => s.code === onlyOne(listed.map((a) => a[0])));
  if (!state) {
    count.noState += 1;
    unknown.set(r.statename, (unknown.get(r.statename) ?? 0) + 1);
    continue;
  }
  const near = listed.filter((a) => a[0] === state.code);
  const district =
    state.districts.find((d) => plain(d.name) === plain(r.district)) ??
    state.districts.find((d) => d.code === onlyOne(near.map((a) => a[1])));
  let taluka;
  let place;
  if (district) {
    const talukas = near.filter((a) => a[1] === district.code).map((a) => district.talukas.find((t) => t.code === a[2]));
    const same = talukas.flatMap((t) =>
      t.places.split('\n').map((l) => l.split('\t')).filter((p) => plain(p[1]) === plain(name) && p.includes(r.pincode)).map((p) => [t, p[0]]),
    );
    const talukName = talukOf.get(`${r.pincode}/${plain(name)}`);
    taluka = onlyOne(same.map((x) => x[0])) ?? onlyOne(talukas) ?? (talukName && district.talukas.find((t) => plain(t.name) === talukName));
    const inTaluka = same.filter((x) => x[0] === taluka);
    place = inTaluka.length === 1 ? inTaluka[0][1] : undefined;
  } else count.noDistrict += 1;
  if (!taluka) count.noTaluka += 1;
  if (place) count.withPlace += 1;
  count.offices += 1;
  const line = [name, r.officetype.replace(/[^A-Z]/gi, '').toUpperCase(), state.code, district?.code ?? '', district ? '' : title(r.district === 'NA' ? '' : r.district), taluka?.code ?? '', place ?? ''];
  (offices[r.pincode] ??= new Set()).add(line.join('\t'));
}
const byName = (a, b) => a.localeCompare(b, 'en');
const packed = Object.fromEntries(Object.entries(offices).map(([pin, lines]) => [pin, [...lines].sort(byName).join('\n')]));
count.pins = Object.keys(packed).length;
fs.writeFileSync(file('offices'), zlib.gzipSync(JSON.stringify(packed), { level: 9 }));
index.offices = { source: 'All India Pincode Directory, Department of Posts, Government of India', asOf };
fs.writeFileSync(file('index'), zlib.gzipSync(JSON.stringify(index), { level: 9 }));
console.log(count, [...unknown]);
console.log(packed['391760']);
console.log(packed['700001']);
