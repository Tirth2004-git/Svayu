import { CheckCircle2, Pencil, Search, Shield, Trash2 } from 'lucide-react';
import { useMemo, useState } from 'react';
import { apiFetch } from '../../lib/api';
import { filterHospitals, type HospitalFilter, NO_FILTER } from '../../lib/hospitalFilter';
import type { HospitalRecord } from '../../types';
import { DANGER_QUIET, INPUT, messageOf, type Notify, SECONDARY } from '../profile/ui';
import { DeleteAllDialog, DeleteHospitalDialog } from './HospitalDeleteDialogs';
import { HOSPITAL_TYPES, HospitalEditDialog } from './HospitalEditDialog';

const PAGE = 50;
const SMALL = 'min-h-[36px] px-3 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer disabled:opacity-50';

export function HospitalManager({ hospitals, onChanged, notify, onExport }: {
  hospitals: HospitalRecord[];
  /** Loads the hospitals and counters again. */
  onChanged: () => Promise<void>;
  notify: Notify;
  onExport: () => void;
}) {
  const [filter, setFilter] = useState(NO_FILTER);
  const [shown, setShown] = useState(PAGE);
  const [editing, setEditing] = useState<HospitalRecord | null>(null);
  const [deleting, setDeleting] = useState<HospitalRecord | null>(null);
  const [deletingAll, setDeletingAll] = useState(false);
  const [busyId, setBusyId] = useState('');

  const districts = useMemo(() => [...new Set(hospitals.map((h) => h.district))].sort((a, b) => a.localeCompare(b)), [hospitals]);
  const found = useMemo(() => filterHospitals(hospitals, filter), [hospitals, filter]);
  const filtering = Object.values(filter).some(Boolean);

  const choose = (change: Partial<HospitalFilter>) => {
    setFilter({ ...filter, ...change });
    setShown(PAGE);
  };
  const setStatus = async (h: HospitalRecord, status: 'verified' | 'pending') => {
    setBusyId(h.id);
    try {
      await apiFetch(`/api/admin/hospitals/${h.id}/verify`, { method: 'PATCH', body: JSON.stringify({ status }) }, true);
      await onChanged();
    } catch (err) {
      notify(messageOf(err, 'Could not change this hospital'), 'error');
    } finally {
      setBusyId('');
    }
  };
  const done = (message: string) => {
    setEditing(null);
    setDeleting(null);
    setDeletingAll(false);
    notify(message);
    void onChanged();
  };
  const select = (name: 'district' | 'type' | 'status', label: string, options: Array<[string, string]>) => (
    <select aria-label={label} value={filter[name]} onChange={(e) => choose({ [name]: e.target.value })} className={INPUT}>
      <option value="">{label}: all</option>
      {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
    </select>
  );

  return (
    <section aria-labelledby="hospital-manager-title" className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
      <div className="px-5 py-4 border-b border-[#dce6df] space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#15803d]" />
            <h2 id="hospital-manager-title" className="text-base font-semibold text-[#0e3a20]">Hospital Management & Verification</h2>
          </div>
          <button type="button" onClick={() => setDeletingAll(true)} disabled={hospitals.length === 0} className={`${DANGER_QUIET} inline-flex items-center gap-1.5 hover:bg-red-50 disabled:opacity-50`}>
            <Trash2 className="w-4 h-4" /> Delete All Hospitals
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3 top-3.5 w-4 h-4 text-[#4b6353]" />
            <input type="search" value={filter.search} onChange={(e) => choose({ search: e.target.value })} placeholder="Search by hospital name" aria-label="Search by hospital name" className={`${INPUT} pl-9`} />
          </div>
          {select('district', 'District', districts.map((d) => [d, d]))}
          {select('type', 'Type', HOSPITAL_TYPES.map((t) => [t, t]))}
          {select('status', 'Status', [['verified', 'Verified'], ['pending', 'Pending'], ['unverified', 'Unverified']])}
        </div>
        <div className="flex items-center gap-3 text-xs text-[#4b6353]">
          <span role="status" className="tabular-nums">{filtering ? `${found.length} of ${hospitals.length}` : hospitals.length} listings</span>
          {filtering && <button type="button" onClick={() => choose(NO_FILTER)} className="font-medium text-[#15803d] underline cursor-pointer">Clear filters</button>}
        </div>
      </div>

      <div className="divide-y divide-[#dce6df] max-h-[620px] overflow-y-auto">
        {found.slice(0, shown).map((h) => (
          <div key={h.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 flex-1 basis-60">
              <p className="text-sm font-semibold text-[#112217] break-words">{h.name}</p>
              <p className="text-xs text-[#4b6353] break-words">{h.district} · {h.type} · {h.phone} · {h.verificationStatus}</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {h.verificationStatus === 'verified' ? (
                <button type="button" disabled={busyId === h.id} onClick={() => setStatus(h, 'pending')} className={`${SMALL} border border-[#dce6df]`}>Mark Pending</button>
              ) : (
                <button type="button" disabled={busyId === h.id} onClick={() => setStatus(h, 'verified')} className={`${SMALL} bg-[#15803d] text-white`}>
                  <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                </button>
              )}
              <button type="button" aria-label={`Edit ${h.name}`} onClick={() => setEditing(h)} className={`${SMALL} border border-[#dce6df]`}><Pencil className="w-3.5 h-3.5" /> Edit</button>
              <button type="button" aria-label={`Delete ${h.name}`} onClick={() => setDeleting(h)} className={`${SMALL} border border-red-200 text-red-700`}><Trash2 className="w-3.5 h-3.5" /> Delete</button>
            </div>
          </div>
        ))}
        {found.length === 0 && (
          <p className="p-6 text-center text-sm text-[#4b6353]">{hospitals.length === 0 ? 'The directory is empty. Add a hospital or import a CSV file above.' : 'No hospital matches these filters.'}</p>
        )}
        {found.length > shown && (
          <div className="p-4 text-center">
            <button type="button" onClick={() => setShown(shown + PAGE)} className={SECONDARY}>Show {Math.min(PAGE, found.length - shown)} more</button>
          </div>
        )}
      </div>

      {editing && <HospitalEditDialog hospital={editing} districts={districts} onClose={() => setEditing(null)} onSaved={(h) => done(`${h.name} was saved.`)} />}
      {deleting && <DeleteHospitalDialog hospital={deleting} onClose={() => setDeleting(null)} onDeleted={done} />}
      {deletingAll && <DeleteAllDialog total={hospitals.length} onClose={() => setDeletingAll(false)} onDeleted={done} onChanged={() => void onChanged()} onExport={onExport} />}
    </section>
  );
}
