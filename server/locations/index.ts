/**
 * Indian places from the Local Government Directory (scripts/build-locations.mjs) and post offices from the
 * Department of Posts (scripts/build-post-offices.mjs).
 * The files are part of the app, so choosing an address needs no outside service.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import type { PatientAddress } from '../types.ts';
import { HttpError } from '../utils/http.ts';
import type { AddressInput } from '../validators/patient.ts';

const DIRECTORY = path.join(import.meta.dirname, 'directory');
const gunzip = promisify(zlib.gunzip);

interface Named {
  code: string;
  name: string;
}
interface Taluka extends Named {
  places: string; // One line per place: code, name and PIN codes, separated by tabs
}
interface StateFile {
  districts: Array<Named & { talukas: Taluka[] }>;
}
export interface Place extends Named {
  pins: string[];
}

async function read<T>(name: string): Promise<T> {
  const packed = await fs.readFile(path.join(DIRECTORY, `${name}.json.gz`));
  return JSON.parse((await gunzip(packed)).toString('utf8'));
}

let index: Promise<{ source: string; asOf: string; states: Named[] }> | undefined;
let pins: Promise<Record<string, string[]>> | undefined;
let offices: Promise<Record<string, string>> | undefined;
const loadIndex = () => (index ??= read<Awaited<NonNullable<typeof index>>>('index'));
const loadPins = () => (pins ??= read<Record<string, string[]>>('pins'));
const loadOffices = () => (offices ??= read<Record<string, string>>('offices'));

/** A large state takes a few MB, so only the last few used stay in memory. */
const KEEP = 4;
const recent = new Map<string, Promise<StateFile>>();
async function loadState(code: string): Promise<StateFile> {
  // Only a code from the list may become part of a file name
  if (!(await loadIndex()).states.some((s) => s.code === code)) throw new HttpError(404, 'Unknown state.');
  const file = recent.get(code) ?? read<StateFile>(code);
  recent.delete(code);
  recent.set(code, file);
  if (recent.size > KEEP) recent.delete(recent.keys().next().value!);
  file.catch(() => recent.delete(code));
  return file;
}

const only = ({ code, name }: Named): Named => ({ code, name });

async function findDistrict(state: string, district: string) {
  const found = (await loadState(state)).districts.find((d) => d.code === district);
  if (!found) throw new HttpError(404, 'Unknown district.');
  return found;
}

async function findTaluka(state: string, district: string, taluka: string) {
  const found = (await findDistrict(state, district)).talukas.find((t) => t.code === taluka);
  if (!found) throw new HttpError(404, 'Unknown taluka.');
  return found;
}

const placesOf = (taluka: Taluka): Place[] =>
  taluka.places.split('\n').map((line) => {
    const [code, name, ...codes] = line.split('\t');
    return { code, name, pins: codes };
  });

// ---------- Lists for the address form ----------
// ISO 3166-1. Names come from the browser standard's own list (CLDR).
const COUNTRY_CODES =
  'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW'.split(
    ' ',
  );
const countryNames = new Intl.DisplayNames(['en'], { type: 'region' });
const COUNTRIES: Named[] = COUNTRY_CODES.map((code) => ({ code, name: countryNames.of(code)! })).sort(
  (a, b) => Number(b.code === 'IN') - Number(a.code === 'IN') || a.name.localeCompare(b.name, 'en'),
);

export const listCountries = () => COUNTRIES;
export const listStates = async () => (await loadIndex()).states;
export const listDistricts = async (state: string) => (await loadState(state)).districts.map(only);
export const listTalukas = async (state: string, district: string) =>
  (await findDistrict(state, district)).talukas.map(only);
export const listPlaces = async (state: string, district: string, taluka: string) =>
  placesOf(await findTaluka(state, district, taluka));
export const aboutLocations = async () => {
  const { source, asOf } = await loadIndex();
  return { source, asOf };
};

/** Everywhere a PIN code is used. One PIN code often covers several villages, sometimes in two talukas. */
export async function findPin(pin: string) {
  const areas = Object.hasOwn(await loadPins(), pin) ? (await loadPins())[pin] : [];
  const { states } = await loadIndex();
  return Promise.all(
    areas.map(async (area) => {
      const [stateCode, districtCode, talukaCode] = area.split('/');
      const district = await findDistrict(stateCode, districtCode);
      const taluka = district.talukas.find((t) => t.code === talukaCode)!;
      return {
        state: states.find((s) => s.code === stateCode)!,
        district: only(district),
        taluka: only(taluka),
        places: placesOf(taluka).filter((p) => p.pins.includes(pin)),
      };
    }),
  );
}

/** Every post office with this PIN code. A part the directories could not match has an empty code. */
export async function findPostOffices(pin: string) {
  const all = await loadOffices();
  if (!Object.hasOwn(all, pin)) return [];
  const { states } = await loadIndex();
  const none = { code: '', name: '' };
  return Promise.all(
    all[pin].split('\n').map(async (line) => {
      const [name, type, stateCode, districtCode, districtName, talukaCode, placeCode] = line.split('\t');
      const district = districtCode ? await findDistrict(stateCode, districtCode) : undefined;
      const taluka = district?.talukas.find((t) => t.code === talukaCode);
      return {
        name,
        type,
        state: states.find((s) => s.code === stateCode)!,
        district: district ? only(district) : { code: '', name: districtName },
        taluka: taluka ? only(taluka) : none,
        place: taluka && placeCode ? only(placesOf(taluka).find((p) => p.code === placeCode)!) : none,
      };
    }),
  );
}

// ---------- Checking an address before it is saved ----------
const plain = (name: string) => name.toLowerCase().replace(/&/g, 'and').replace(/[^\p{L}\p{M}\d]/gu, '');

/**
 * A name is looked up again from its code, so it always matches the directory. A part without a code was typed by
 * hand, because its place is not in the directory or the lists could not be loaded.
 */
export async function checkAddress(input: AddressInput): Promise<PatientAddress> {
  const country = COUNTRIES.find((c) => c.code === input.countryCode);
  if (!country) throw new HttpError(400, 'Please choose a country from the list.');
  const base = { countryCode: country.code, country: country.name, line: input.line, pincode: input.pincode };

  if (country.code !== 'IN') {
    if (!input.state || !input.place) throw new HttpError(400, 'Please enter the state or region and the city.');
    const { state, district, taluka, place } = input;
    return { ...base, state, district, taluka, place, stateCode: '', districtCode: '', talukaCode: '', placeCode: '', pincodeListed: false };
  }

  const { pincode } = input;
  if (!/^[1-9]\d{5}$/.test(pincode)) throw new HttpError(400, 'A PIN code has 6 digits and does not start with 0.');
  // A code counts only below another code: a district belongs to a chosen state, and so on
  const stateCode = input.stateCode;
  const districtCode = stateCode && input.districtCode;
  const talukaCode = districtCode && input.talukaCode;
  const placeCode = talukaCode && input.placeCode;
  const states = await listStates();
  const state = stateCode ? states.find((s) => s.code === stateCode)?.name : input.state;
  const district = districtCode ? (await findDistrict(stateCode, districtCode)).name : input.district;
  const talukaFound = talukaCode ? await findTaluka(stateCode, districtCode, talukaCode) : undefined;
  const listed = placeCode ? placesOf(talukaFound!).find((p) => p.code === placeCode) : undefined;
  const place = placeCode ? listed?.name : input.place;
  if (!state || !district || !place) throw new HttpError(400, 'Please give the state, the district and the city or village.');

  const [postOffices, matches] = await Promise.all([findPostOffices(pincode), findPin(pincode)]);
  const areas = [...postOffices, ...matches];
  const inState = areas.filter((a) => (stateCode ? a.state.code === stateCode : plain(a.state.name) === plain(state)));
  // When none of its post offices has a district in the directory, the state must do
  const withDistrict = inState.filter((a) => a.district.code);
  const inDistrict = districtCode && withDistrict.length > 0 ? withDistrict.filter((a) => a.district.code === districtCode) : inState;
  if (areas.length > 0 && inState.length === 0) {
    throw new HttpError(400, `PIN code ${pincode} belongs to ${areas[0].state.name}, not ${state}.`);
  }
  // No directory is complete. A PIN code neither knows is accepted when it fits the postal area of a listed place
  const outside = areas.length > 0 ? inDistrict.length === 0 : listed && !listed.pins.some((p) => p.slice(0, 3) === pincode.slice(0, 3));
  if (outside && !listed?.pins.includes(pincode)) {
    throw new HttpError(400, `PIN code ${pincode} does not belong to ${place}, ${district}.`);
  }
  return {
    ...base,
    stateCode,
    state,
    districtCode,
    district,
    talukaCode,
    taluka: talukaFound ? talukaFound.name : input.taluka,
    placeCode,
    place,
    pincodeListed: areas.length > 0,
    ...(postOffices.some((o) => o.name === input.postOffice) ? { postOffice: input.postOffice } : {}),
  };
}
