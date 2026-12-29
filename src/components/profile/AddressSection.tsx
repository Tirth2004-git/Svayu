import { MapPin } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import type { PatientAddress } from '../../types';
import { Card, DANGER_QUIET, Field, INPUT, messageOf, type Option, SearchSelect, SECONDARY } from './ui';

interface Place extends Option {
  pins: string[];
}
interface Match {
  state: Option;
  district: Option;
  taluka: Option;
  places: Place[];
}
/** A part the directories could not match has an empty code. */
interface PostOffice {
  name: string;
  type: string;
  state: Option;
  district: Option;
  taluka: Option;
  place: Option;
}

export type AddressDraft = Omit<PatientAddress, 'pincodeListed'>;
export const EMPTY_ADDRESS: AddressDraft = {
  countryCode: '', country: '', stateCode: '', state: '', districtCode: '', district: '', talukaCode: '', taluka: '', placeCode: '', place: '', pincode: '', postOffice: '', line: '',
};
export const PIN = /^[1-9]\d{5}$/;

export type AddressErrors = Partial<Record<'state' | 'district' | 'taluka' | 'place' | 'pincode' | 'line', string>>;
export function addressErrors(a: AddressDraft, t: ProfileText): AddressErrors {
  const errors: AddressErrors = {};
  if (!a.countryCode) return a.line.trim() ? { line: t.chooseFirst(t.country) } : {};
  const india = a.countryCode === 'IN';
  // Each part is either chosen from a list or typed
  if (!a.state.trim()) errors.state = t.required;
  if (india && !a.district.trim()) errors.district = t.required;
  if (!a.place.trim()) errors.place = t.required;
  if (india && !PIN.test(a.pincode)) errors.pincode = a.pincode ? t.pinBad : t.required;
  return errors;
}

const LINK = 'mt-1 text-xs text-[#15803d] underline cursor-pointer text-left';

// The lists never change while the app is open, so each is asked for once
const lists = new Map<string, Promise<Option[]>>();
function fetchList(path: string, key: string): Promise<Option[]> {
  let list = lists.get(path);
  if (!list) {
    list = apiFetch<Record<string, Option[]>>(`/api/locations${path}`).then((res) => res[key]);
    list.catch(() => lists.delete(path));
    lists.set(path, list);
  }
  return list;
}

/** Loads a list when its path is known, and forgets the previous one at once when the path changes. */
function useList<T extends Option = Option>(path: string | null, key: string) {
  const [result, setResult] = useState<{ path: string | null; rows: T[]; failed: boolean }>({ path: null, rows: [], failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!path) return;
    let current = true;
    fetchList(path, key).then(
      (rows) => current && setResult({ path, rows: rows as T[], failed: false }),
      () => current && setResult({ path, rows: [], failed: true }),
    );
    return () => {
      current = false;
    };
  }, [path, key, attempt]);
  const ready = path !== null && result.path === path;
  return {
    options: ready ? result.rows : [],
    loading: path !== null && !ready,
    failed: ready && result.failed,
    onRetry: () => {
      setResult({ path: null, rows: [], failed: false });
      setAttempt((n) => n + 1);
    },
  };
}

export function AddressSection({ value, onChange, errors, t }: {
  value: AddressDraft;
  onChange: (next: AddressDraft) => void;
  errors: AddressErrors;
  t: ProfileText;
}) {
  const india = value.countryCode === 'IN';
  const { stateCode, districtCode, talukaCode } = value;
  const base = `/states/${stateCode}/districts`;
  const countries = useList('/countries', 'countries');
  const states = useList(india ? '/states' : null, 'states');
  const districts = useList(india && stateCode ? base : null, 'districts');
  const talukas = useList(india && districtCode ? `${base}/${districtCode}/talukas` : null, 'talukas');
  const places = useList<Place>(india && talukaCode ? `${base}/${districtCode}/talukas/${talukaCode}/places` : null, 'places');
  const pins = places.options.find((p) => p.code === value.placeCode)?.pins ?? [];

  const [typing, setTyping] = useState(false); // A PIN code that is not in the list
  const typed = typing || (pins.length === 0 && !places.loading) || (value.pincode !== '' && !pins.includes(value.pincode));
  // Saved without a code means that it was typed
  const [typingAll, setAllByHand] = useState(false);
  const allByHand = typingAll || (india && value.state !== '' && !stateCode);
  const [placeByHand, setPlaceByHand] = useState(false);
  const typedPlace = placeByHand || (value.place !== '' && !value.placeCode);
  const talukaName = (name: string) => name || t.talukaNone;
  // A town and a village next to it often have the same name
  const kind = (code: string) => (code.startsWith('t') ? t.town : t.village);

  // Every choice clears what depends on it
  const pickCountry = (o: Option) => {
    setAllByHand(false);
    setPlaceByHand(false);
    onChange({ ...EMPTY_ADDRESS, line: value.line, countryCode: o.code, country: o.name });
  };
  const pickState = (o: Option) => onChange({ ...value, stateCode: o.code, state: o.name, districtCode: '', district: '', talukaCode: '', taluka: '', placeCode: '', place: '', pincode: '', postOffice: '' });
  const pickDistrict = (o: Option) => onChange({ ...value, districtCode: o.code, district: o.name, talukaCode: '', taluka: '', placeCode: '', place: '', pincode: '', postOffice: '' });
  const pickTaluka = (o: Option) =>
    onChange({
      ...value,
      talukaCode: o.code,
      taluka: o.name,
      // A typed locality without a taluka is only being completed
      ...(typedPlace && !talukaCode ? {} : { placeCode: '', place: '', pincode: '', postOffice: '' }),
    });
  const pickPlace = (o: Option) => {
    const found = places.options.find((p) => p.code === o.code)?.pins ?? [];
    setTyping(false);
    onChange({ ...value, placeCode: o.code, place: o.name, pincode: found.length === 1 ? found[0] : '', postOffice: '' });
  };
  const startTyping = () => {
    setAllByHand(true);
    // The names stay, so nothing has to be typed twice
    onChange({ ...value, countryCode: 'IN', country: 'India', stateCode: '', districtCode: '', talukaCode: '', placeCode: '' });
  };
  const stopTyping = () => {
    setAllByHand(false);
    setPlaceByHand(false);
    setTyping(false);
    onChange({ ...EMPTY_ADDRESS, line: value.line, countryCode: 'IN', country: 'India' });
  };

  // ---------- Starting from the PIN code ----------
  const [pin, setPin] = useState('');
  const [found, setFound] = useState<Array<Option & { address: Partial<AddressDraft> }> | null>(null);
  const [finding, setFinding] = useState(false);
  const [pinProblem, setPinProblem] = useState<'' | 'pinBad' | 'pinNone' | 'pinFailed'>('');
  const fill = (address: Partial<AddressDraft>) => {
    setAllByHand(false);
    setPlaceByHand(false);
    setTyping(false);
    setFound(null);
    setPin('');
    onChange({ ...EMPTY_ADDRESS, line: value.line, countryCode: 'IN', country: 'India', pincode: pin, ...address, ...(address.districtCode ? {} : { stateCode: '', placeCode: '' }) });
  };
  const find = async () => {
    setFound(null);
    setPinProblem('');
    if (!PIN.test(pin)) return setPinProblem('pinBad');
    setFinding(true);
    try {
      const res = await apiFetch<{ postOffices: PostOffice[]; matches: Match[] }>(`/api/locations/pincodes/${pin}`);
      const where = (state: Option, district: Option, taluka: Option): Partial<AddressDraft> => ({
        stateCode: state.code, state: state.name, districtCode: district.code, district: district.name, talukaCode: taluka.code, taluka: taluka.name,
      });
      const names = (...parts: Option[]) => parts.map((p) => p.name).filter(Boolean).join(', ');
      const offices = res.postOffices.map((o, i) => ({
        code: `office-${i}`,
        name: o.name,
        note: `${t.postOffice} · ${names(o.taluka, o.district, o.state)}`,
        // An office that is not also a village in the directory gives its own name as the locality
        address: { ...where(o.state, o.district, o.taluka), placeCode: o.place.code, place: o.place.name || o.name, postOffice: o.name },
      }));
      const covered = new Set(res.postOffices.map((o) => `${o.taluka.code}/${o.place.code}`));
      const places = res.matches.flatMap((m) =>
        m.places.filter((p) => !covered.has(`${m.taluka.code}/${p.code}`)).map((p) => ({
          code: `${m.taluka.code}/${p.code}`,
          name: p.name,
          note: `${kind(p.code)} · ${names(m.taluka, m.district, m.state)}`,
          address: { ...where(m.state, m.district, m.taluka), placeCode: p.code, place: p.name },
        })),
      );
      const all = [...offices, ...places];
      if (all.length === 0) setPinProblem('pinNone');
      else if (all.length === 1) fill(all[0].address);
      else setFound(all);
    } catch {
      setPinProblem('pinFailed'); // Not the same as a PIN code that does not exist
    } finally {
      setFinding(false);
    }
  };

  const chosen = (code: string, name: string) => (code ? { code, name } : null);
  return (
    <Card id="address" icon={<MapPin className="w-5 h-5" />} title={t.address} intro={t.addressIntro}>
      <div className="rounded-xl bg-[#f0fdf4] border border-[#dce6df] p-4 space-y-3">
        <Field label={t.pinFind} error={pinProblem ? t[pinProblem] : undefined}>
          {(props) => (
            <div className="flex gap-2 max-w-sm">
              <input
                {...props}
                inputMode="numeric"
                maxLength={6}
                value={pin}
                placeholder="390001"
                onChange={(e) => {
                  setPin(e.target.value.replace(/\D/g, ''));
                  setPinProblem('');
                  setFound(null);
                }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter') return;
                  e.preventDefault();
                  find();
                }}
                className={`${INPUT} bg-white tabular-nums`}
              />
              <button type="button" onClick={find} disabled={finding} className={SECONDARY}>{finding ? t.loading : t.pinFindButton}</button>
            </div>
          )}
        </Field>
        {pinProblem === 'pinFailed' && (
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={find} className={SECONDARY}>{t.retry}</button>
            <button type="button" onClick={startTyping} className={SECONDARY}>{t.byHand}</button>
          </div>
        )}
        {found && <SearchSelect label={`${t.pinChoose} (${found.length})`} value={null} options={found} onChange={(o) => fill(found.find((f) => f.code === o.code)!.address)} t={t} />}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        <SearchSelect label={t.country} value={chosen(value.countryCode, value.country)} onChange={pickCountry} t={t} {...countries} />
        {(india && !allByHand) || !value.countryCode ? (
          <>
            <SearchSelect label={t.state} value={chosen(stateCode, value.state)} onChange={pickState} blocked={india ? undefined : t.chooseFirst(t.country)} error={errors.state} t={t} {...states} />
            <SearchSelect label={t.district} value={chosen(districtCode, value.district)} onChange={pickDistrict} blocked={stateCode ? undefined : t.chooseFirst(t.state)} error={errors.district} t={t} {...districts} />
            <SearchSelect
              label={t.taluka}
              value={chosen(talukaCode, talukaName(value.taluka))}
              onChange={(o) => pickTaluka({ code: o.code, name: talukas.options.find((x) => x.code === o.code)?.name ?? '' })}
              blocked={districtCode ? undefined : t.chooseFirst(t.district)}
              error={errors.taluka}
              t={t}
              {...talukas}
              options={talukas.options.map((o) => ({ ...o, name: talukaName(o.name) }))}
            />
            <div>
              {typedPlace ? (
                <Field label={t.place} error={errors.place}>
                  {(props) => <input {...props} maxLength={100} value={value.place} onChange={(e) => onChange({ ...value, placeCode: '', place: e.target.value })} className={INPUT} />}
                </Field>
              ) : (
                <SearchSelect label={t.place} value={chosen(value.placeCode, value.place)} onChange={pickPlace} blocked={talukaCode ? undefined : t.chooseFirst(t.taluka)} error={errors.place} t={t} {...places} options={places.options.map((p) => ({ code: p.code, name: p.name, note: kind(p.code) }))} />
              )}
              {talukaCode && (
                <button
                  type="button"
                  onClick={() => {
                    setPlaceByHand(!typedPlace);
                    onChange({ ...value, placeCode: '', place: '', pincode: '', postOffice: '' });
                  }}
                  className={LINK}
                >
                  {typedPlace ? t.byList : t.placeByHand}
                </button>
              )}
              {value.postOffice && <p className="mt-1 text-xs text-[#4b6353]">{t.postOffice}: {value.postOffice}</p>}
            </div>
            <div>
              {typed && (value.placeCode || typedPlace) ? (
                <Field label={t.pincode} error={errors.pincode} hint={typing && PIN.test(value.pincode) ? t.pinUnlistedNote : undefined}>
                  {(props) => (
                    <input {...props} inputMode="numeric" maxLength={6} value={value.pincode} onChange={(e) => onChange({ ...value, pincode: e.target.value.replace(/\D/g, ''), postOffice: '' })} className={`${INPUT} tabular-nums`} />
                  )}
                </Field>
              ) : (
                <SearchSelect
                  label={t.pincode}
                  value={chosen(value.pincode, value.pincode)}
                  options={pins.map((p) => ({ code: p, name: p }))}
                  onChange={(o) => onChange({ ...value, pincode: o.code })}
                  loading={places.loading}
                  blocked={value.placeCode ? undefined : t.chooseFirst(t.place)}
                  error={errors.pincode}
                  t={t}
                />
              )}
              {pins.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setTyping(!typed);
                    onChange({ ...value, pincode: '' });
                  }}
                  className={LINK}
                >
                  {typed ? t.pinFromList : t.pinUnlisted}
                </button>
              )}
            </div>
          </>
        ) : (
          (india
            ? ([['state', t.state], ['district', t.district], ['taluka', t.taluka], ['place', t.place], ['pincode', t.pincode]] as const)
            : ([['state', t.stateText], ['place', t.placeText], ['pincode', t.postcode]] as const)
          ).map(([key, label]) => (
            <Field key={key} label={label} error={errors[key]} note={key === 'taluka' || (key === 'pincode' && !india) ? t.optional : undefined}>
              {(props) => (
                <input
                  {...props}
                  inputMode={india && key === 'pincode' ? 'numeric' : undefined}
                  maxLength={key === 'pincode' ? (india ? 6 : 12) : 100}
                  value={value[key]}
                  onChange={(e) => {
                    if (india) setAllByHand(true); // Emptying the state must not switch back to the lists
                    onChange({ ...value, [key]: india && key === 'pincode' ? e.target.value.replace(/\D/g, '') : e.target.value });
                  }}
                  className={INPUT}
                />
              )}
            </Field>
          ))
        )}
        <Field label={t.line} error={errors.line} className="sm:col-span-2 lg:col-span-3">
          {(props) => <textarea {...props} rows={2} maxLength={300} autoComplete="street-address" value={value.line} onChange={(e) => onChange({ ...value, line: e.target.value })} className={`${INPUT} py-2.5`} />}
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-xs text-[#4b6353]">{allByHand ? t.byHandNote : t.source}</p>
        {(india || !value.countryCode) && <button type="button" onClick={allByHand ? stopTyping : startTyping} className={SECONDARY}>{allByHand ? t.byList : t.byHand}</button>}
        {(value.countryCode || value.line) && (
          <button
            type="button"
            onClick={() => {
              setAllByHand(false);
              setPlaceByHand(false);
              onChange(EMPTY_ADDRESS);
            }}
            className={DANGER_QUIET}
          >
            {t.clearAddress}
          </button>
        )}
      </div>
    </Card>
  );
}
