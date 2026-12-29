import { useState } from 'react';
import { ApiError, apiFetch } from '../../lib/api';
import type { HospitalRecord } from '../../types';
import { Field, INPUT, messageOf, Modal, PRIMARY, SECONDARY } from '../profile/ui';

export const HOSPITAL_TYPES: HospitalRecord['type'][] = ['Government', 'Private', 'Multispecialty', 'Super-specialty', 'Medical College', 'CHC', 'PHC'];

const lines = (text: string) => [...new Set(text.split('\n').map((l) => l.trim()).filter(Boolean))];
const position = (text: string) => (text.trim() === '' ? null : Number(text));

const toForm = (h: HospitalRecord) => ({
  name: h.name,
  type: h.type as string,
  district: h.district,
  address: h.address,
  phone: h.phone,
  opdTimings: h.opdTimings,
  emergencyAvailable: h.emergencyAvailable ? 'yes' : 'no',
  specialties: h.specialties.join('\n'),
  departments: h.departments.join('\n'),
  doctors: h.doctors.join('\n'),
  lat: h.lat === undefined ? '' : String(h.lat),
  lng: h.lng === undefined ? '' : String(h.lng),
  verificationStatus: h.verificationStatus as string,
});
type Form = ReturnType<typeof toForm>;
type Name = keyof Form;

const asSaved: Partial<Record<Name, (text: string) => unknown>> = {
  emergencyAvailable: (text) => text === 'yes',
  specialties: lines,
  departments: lines,
  doctors: lines,
  lat: position,
  lng: position,
};

export function HospitalEditDialog({ hospital, districts, onClose, onSaved }: {
  hospital: HospitalRecord;
  districts: string[];
  onClose: () => void;
  onSaved: (hospital: HospitalRecord) => void;
}) {
  const [initial] = useState(() => toForm(hospital));
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState<Partial<Record<Name, string>>>({});
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const changed = (Object.keys(form) as Name[]).filter((name) => form[name] !== initial[name]);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || changed.length === 0) return;
    setBusy(true);
    setErrors({});
    setProblem('');
    try {
      // Only what changed, so that nobody else's correction of another field is undone
      const body = Object.fromEntries(changed.map((name) => [name, asSaved[name]?.(form[name]) ?? (asSaved[name] ? null : form[name])]));
      const res = await apiFetch<{ hospital: HospitalRecord }>(`/api/admin/hospitals/${hospital.id}`, { method: 'PUT', body: JSON.stringify(body) }, true);
      onSaved(res.hospital);
    } catch (err) {
      if (err instanceof ApiError && err.details.fields) setErrors(err.details.fields as typeof errors);
      setProblem(messageOf(err, 'Could not save this hospital. Please try again.'));
      setBusy(false);
    }
  };

  const bind = (name: Name) => ({
    value: form[name],
    disabled: busy,
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm({ ...form, [name]: e.target.value }),
    className: INPUT,
  });
  const input = (name: Name, label: string, props: React.InputHTMLAttributes<HTMLInputElement> = {}, wide = false) => (
    <Field label={label} error={errors[name]} className={wide ? 'sm:col-span-2' : ''}>
      {(field) => <input {...field} {...props} {...bind(name)} />}
    </Field>
  );
  const select = (name: Name, label: string, options: Array<[string, string]>) => (
    <Field label={label} error={errors[name]}>
      {(field) => (
        <select {...field} {...bind(name)}>
          {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
        </select>
      )}
    </Field>
  );
  const list = (name: Name, label: string, required = false) => (
    <Field label={label} note="one per line" error={errors[name]} className="sm:col-span-2">
      {(field) => <textarea {...field} {...bind(name)} required={required} rows={3} className={`${INPUT} py-2`} />}
    </Field>
  );

  return (
    <Modal title="Edit hospital" onClose={() => !busy && onClose()}>
      <form onSubmit={save} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {input('name', 'Hospital name', { required: true, minLength: 2, maxLength: 160 }, true)}
          {select('type', 'Hospital type', HOSPITAL_TYPES.map((t) => [t, t]))}
          {input('district', 'District', { required: true, maxLength: 60, list: 'hospital-districts' })}
          <datalist id="hospital-districts">{districts.map((d) => <option key={d} value={d} />)}</datalist>
          {input('address', 'Full address', { required: true, maxLength: 240 }, true)}
          {input('phone', 'Phone number', { required: true, maxLength: 40, inputMode: 'tel' })}
          {input('opdTimings', 'OPD timings', { required: true, maxLength: 120 })}
          {select('emergencyAvailable', 'Emergency care', [['yes', 'Available'], ['no', 'Not available']])}
          {select('verificationStatus', 'Verification status', [['verified', 'Verified'], ['pending', 'Pending'], ['unverified', 'Unverified']])}
          {list('specialties', 'Specialties', true)}
          {list('departments', 'Departments')}
          {list('doctors', 'Doctors')}
          {input('lat', 'Latitude', { type: 'number', step: 'any', min: -90, max: 90 })}
          {input('lng', 'Longitude', { type: 'number', step: 'any', min: -180, max: 180 })}
        </div>
        {problem && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{problem}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={SECONDARY}>Cancel</button>
          <button type="submit" disabled={busy || changed.length === 0} className={PRIMARY}>{busy ? 'Saving...' : 'Save changes'}</button>
        </div>
      </form>
    </Modal>
  );
}
