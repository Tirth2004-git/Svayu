/** Everything that is saved together with "Save Changes": personal, contact, address, emergency and medical details. */
import { HeartPulse, IdCard, Phone, PhoneCall } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { apiFetch } from '../../lib/api';
import type { ProfileText } from '../../lib/profileI18n';
import type { AuthUser, PatientProfile } from '../../types';
import { type AddressDraft, addressErrors, AddressSection, EMPTY_ADDRESS } from './AddressSection';
import { EmailVerification } from './EmailVerification';
import { Card, DANGER, Field, INPUT, ListEditor, messageOf, Modal, type Notify, PRIMARY, SECONDARY } from './ui';

const BLOOD_GROUPS = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'];
const GENDERS = ['male', 'female', 'other', 'prefer_not_to_say'] as const;
const RELATIONS = ['father', 'mother', 'brother', 'sister', 'spouse', 'son', 'daughter', 'friend', 'other'] as const;

/** Today in India, as YYYY-MM-DD. */
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
export function ageOf(dateOfBirth: string): number | null {
  const now = today();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateOfBirth) || dateOfBirth > now) return null;
  const years = Number(now.slice(0, 4)) - Number(dateOfBirth.slice(0, 4));
  return now.slice(5) < dateOfBirth.slice(5) ? years - 1 : years;
}

const digits = (phone: string) => phone.replace(/[\s()-]/g, '').replace(/^(\+91|91(?=\d{10}$)|0(?=\d{10}$))/, '');
const badPhone = (phone: string) => phone.trim() !== '' && !/^[6-9]\d{9}$/.test(digits(phone));

function toForm(p: PatientProfile) {
  // An earlier version filled in this age and gender for everybody, so they were never really answered
  const guessed = !p.dateOfBirth && p.age === 34 && p.sex === 'male';
  const { pincodeListed: _listed, ...address } = { ...EMPTY_ADDRESS, pincodeListed: true, ...p.address };
  return {
    fullName: p.fullName,
    dateOfBirth: p.dateOfBirth ?? '',
    sex: guessed ? '' : p.sex,
    phone: p.phone,
    alternativePhone: p.alternativePhone ?? '',
    address: address as AddressDraft,
    emergencyContactName: p.emergencyContactName,
    emergencyContactRelationship: p.emergencyContactRelationship ?? '',
    emergencyContactPhone: p.emergencyContactPhone,
    emergencyContactPhone2: p.emergencyContactPhone2 ?? '',
    bloodGroup: p.bloodGroup,
    heightCm: p.heightCm ? String(p.heightCm) : '',
    weightKg: p.weightKg ? String(p.weightKg) : '',
    allergies: p.allergies,
    existingConditions: p.existingConditions,
    previousSurgeries: p.previousSurgeries ?? [],
    medicalNotes: p.medicalNotes ?? '',
  };
}
type Form = ReturnType<typeof toForm>;
const differs = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);

function problems(form: Form, t: ProfileText) {
  const errors: Partial<Record<keyof Form, string>> = {};
  if (form.fullName.trim().length < 2) errors.fullName = t.required;
  if (form.dateOfBirth) {
    const age = ageOf(form.dateOfBirth);
    if (age === null) errors.dateOfBirth = t.dobFuture;
    else if (age > 119) errors.dateOfBirth = t.dobOld;
  }
  for (const key of ['phone', 'alternativePhone', 'emergencyContactPhone', 'emergencyContactPhone2'] as const) {
    if (badPhone(form[key])) errors[key] = digits(form[key]) === '108' ? t.phone108 : t.mobileBad;
  }
  const outside = (text: string, min: number, max: number) => text !== '' && !(Number(text) >= min && Number(text) <= max);
  if (outside(form.heightCm, 30, 250)) errors.heightCm = t.heightBad;
  if (outside(form.weightKg, 1, 350)) errors.weightKg = t.weightBad;
  return errors;
}

export function DetailsForm({ profile, user, t, notify, onRefresh, onDirtyChange }: {
  profile: PatientProfile;
  user: AuthUser;
  t: ProfileText;
  notify: Notify;
  onRefresh: () => Promise<void> | void;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const saved = useMemo(() => toForm(profile), [profile]);
  // Only what the person changed is kept here, so a reload in the background never undoes their typing
  const [changes, setChanges] = useState<Partial<Form>>({});
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const sending = useRef(false); // Counts at once, before the button is drawn as disabled
  const [discarding, setDiscarding] = useState(false);
  const [round, setRound] = useState(0); // Starts the address part afresh after discarding
  const form: Form = { ...saved, ...changes };
  const changed = (Object.keys(changes) as Array<keyof Form>).filter((key) => differs(changes[key], saved[key]));
  const dirty = changed.length > 0;

  // Something saved long ago must not stop another part of the page from being saved
  const errors = Object.fromEntries(Object.entries(problems(form, t)).filter(([key]) => changed.includes(key as keyof Form))) as ReturnType<typeof problems>;
  const inAddress = changed.includes('address') ? addressErrors(form.address, t) : {};
  // Before the first try to save, only complain about something that was typed
  const show = (key: keyof Form) => (checked || (form[key] !== '' && errors[key] !== t.required) ? errors[key] : undefined);
  const set = <K extends keyof Form>(key: K, value: Form[K]) => setChanges((c) => ({ ...c, [key]: value }));

  useEffect(() => {
    onDirtyChange(dirty);
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    // Keeps whatever has the focus above the save bar
    document.documentElement.style.scrollPaddingBottom = '11rem';
    return () => {
      window.removeEventListener('beforeunload', warn);
      document.documentElement.style.scrollPaddingBottom = '';
    };
  }, [dirty, onDirtyChange]);
  useEffect(() => () => onDirtyChange(false), [onDirtyChange]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sending.current) return;
    setChecked(true);
    if (Object.keys(errors).length > 0 || Object.keys(inAddress).length > 0) {
      window.setTimeout(() => document.querySelector<HTMLElement>('#profile-details [aria-invalid="true"]')?.focus());
      return;
    }
    const body: Record<string, unknown> = {};
    for (const key of changed) {
      if (key === 'address') body.address = form.address.countryCode ? form.address : null;
      else if (key === 'heightCm' || key === 'weightKg') body[key] = form[key] ? Number(form[key]) : null;
      else if (key === 'sex') body.sex = form.sex || undefined;
      else body[key] = typeof form[key] === 'string' ? (form[key] as string).trim() : form[key];
    }
    sending.current = true;
    setBusy(true);
    try {
      await apiFetch('/api/patient/profile', { method: 'PUT', body: JSON.stringify(body) });
      await onRefresh();
      setChanges({});
      setChecked(false);
      notify(t.saved);
    } catch (err) {
      notify(messageOf(err, t.failed), 'error');
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  const text = (key: 'fullName' | 'emergencyContactName', label: string, props = {}, note?: string) => (
    <Field label={label} note={note} error={show(key)}>
      {(p) => <input {...p} {...props} maxLength={100} value={form[key]} onChange={(e) => set(key, e.target.value)} className={INPUT} />}
    </Field>
  );
  const phone = (key: 'phone' | 'alternativePhone' | 'emergencyContactPhone' | 'emergencyContactPhone2', label: string, note?: string, autoComplete = 'off') => (
    <Field label={label} note={note} error={show(key)}>
      {(p) => (
        <input {...p} type="tel" autoComplete={autoComplete} maxLength={18} placeholder={t.mobilePlaceholder} value={form[key]} onChange={(e) => set(key, e.target.value)} className={`${INPUT} tabular-nums`} />
      )}
    </Field>
  );
  const age = ageOf(form.dateOfBirth);
  const grid = 'grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4';

  return (
    <form id="profile-details" onSubmit={save} noValidate className="space-y-6">
      <Card id="personal" icon={<IdCard className="w-5 h-5" />} title={t.personal}>
        <div className={grid}>
          {text('fullName', t.fullName, { autoComplete: 'name' })}
          <Field label={t.dob} error={show('dateOfBirth')}>
            {(p) => <input {...p} type="date" autoComplete="bday" max={today()} value={form.dateOfBirth} onChange={(e) => set('dateOfBirth', e.target.value)} className={INPUT} />}
          </Field>
          <Field label={t.age} hint={t.ageAuto}>
            {(p) => <input {...p} readOnly value={age === null ? '' : t.years(age)} placeholder={t.ageUnknown} className={`${INPUT} bg-[#eef3ef] tabular-nums`} />}
          </Field>
          <Field label={t.gender}>
            {(p) => (
              <select {...p} value={form.sex} onChange={(e) => set('sex', e.target.value as Form['sex'])} className={INPUT}>
                <option value="" disabled>{t.choose}</option>
                {GENDERS.map((g) => <option key={g} value={g}>{t[g]}</option>)}
              </select>
            )}
          </Field>
        </div>
      </Card>

      <Card id="contact" icon={<Phone className="w-5 h-5" />} title={t.contact}>
        <div className={grid}>
          <div>
            <Field label={t.email} hint={t.emailHint}>
              {(p) => <input {...p} type="email" readOnly value={user.email} className={`${INPUT} bg-[#eef3ef]`} />}
            </Field>
            <EmailVerification email={user.email} t={t} notify={notify} />
          </div>
          {phone('phone', t.mobile, undefined, 'tel')}
          {phone('alternativePhone', t.altMobile, t.optional)}
        </div>
      </Card>

      <AddressSection key={round} value={form.address} onChange={(address) => set('address', address)} errors={checked ? inAddress : {}} t={t} />

      <Card id="emergency" icon={<PhoneCall className="w-5 h-5" />} title={t.emergency} intro={t.emergencyIntro}>
        <p className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-2.5 text-sm text-amber-900">{t.emergency108}</p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {text('emergencyContactName', t.contactName)}
          <Field label={t.relationship}>
            {(p) => (
              <select {...p} value={form.emergencyContactRelationship} onChange={(e) => set('emergencyContactRelationship', e.target.value as Form['emergencyContactRelationship'])} className={INPUT}>
                <option value="">{t.choose}</option>
                {RELATIONS.map((r) => <option key={r} value={r}>{t[r]}</option>)}
              </select>
            )}
          </Field>
          {phone('emergencyContactPhone', t.phone1)}
          {phone('emergencyContactPhone2', t.phone2, t.optional)}
        </div>
      </Card>

      <Card id="medical" icon={<HeartPulse className="w-5 h-5" />} title={t.medical}>
        <div className={grid}>
          <Field label={t.bloodGroup}>
            {(p) => (
              <select {...p} value={form.bloodGroup} onChange={(e) => set('bloodGroup', e.target.value)} className={INPUT}>
                <option value="">{t.choose}</option>
                {/* Older versions let people type anything; that stays visible until they choose */}
                {form.bloodGroup && !BLOOD_GROUPS.includes(form.bloodGroup) && <option value={form.bloodGroup} disabled>{form.bloodGroup}</option>}
                {BLOOD_GROUPS.map((g) => <option key={g} value={g}>{g}</option>)}
              </select>
            )}
          </Field>
          {(['heightCm', 'weightKg'] as const).map((key) => (
            <Field key={key} label={key === 'heightCm' ? t.height : t.weight} note={t.optional} error={show(key)}>
              {(p) => <input {...p} type="number" step="any" inputMode="decimal" value={form[key]} onChange={(e) => set(key, e.target.value)} className={`${INPUT} tabular-nums`} />}
            </Field>
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <ListEditor label={t.allergies} items={form.allergies} onChange={(v) => set('allergies', v)} placeholder={t.allergiesPh} maxLength={80} empty={t.noneEntered} t={t} />
          <ListEditor label={t.conditions} items={form.existingConditions} onChange={(v) => set('existingConditions', v)} placeholder={t.conditionsPh} maxLength={100} empty={t.noneEntered} t={t} />
          <ListEditor label={`${t.surgeries} (${t.optional})`} items={form.previousSurgeries} onChange={(v) => set('previousSurgeries', v)} placeholder={t.surgeriesPh} maxLength={150} empty={t.noneEntered} t={t} />
          <Field label={t.notes} note={t.optional}>
            {(p) => <textarea {...p} rows={4} maxLength={2000} value={form.medicalNotes} onChange={(e) => set('medicalNotes', e.target.value)} className={`${INPUT} py-2.5`} />}
          </Field>
        </div>
      </Card>

      <div className={`${dirty ? 'sticky bottom-[72px] lg:bottom-4 z-20 shadow-lg' : ''} flex flex-wrap items-center justify-end gap-3 rounded-2xl bg-white border border-[#dce6df] p-3`}>
        {dirty && <p className="mr-auto text-sm text-[#4b6353]">{t.unsaved}</p>}
        <button
          type="button"
          disabled={!dirty || busy}
          onClick={() => setDiscarding(true)}
          className={SECONDARY}
        >
          {t.cancel}
        </button>
        <button type="submit" disabled={!dirty || busy} className={PRIMARY}>{busy ? t.saving : t.save}</button>
      </div>
      {discarding && (
        <Modal title={t.discardTitle} onClose={() => setDiscarding(false)}>
          <p className="text-sm">{t.discardText}</p>
          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={() => setDiscarding(false)} className={SECONDARY}>{t.keep}</button>
            <button
              type="button"
              onClick={() => {
                setChanges({});
                setChecked(false);
                setRound(round + 1);
                setDiscarding(false);
              }}
              className={DANGER}
            >
              {t.discard}
            </button>
          </div>
        </Modal>
      )}
    </form>
  );
}
