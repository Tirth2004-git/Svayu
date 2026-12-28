import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface DoctorAccount {
  id: string;
  name: string;
  email: string;
  registrationNumber: string;
  status: 'pending' | 'approved' | 'rejected';
}

/** Admin review of doctor accounts. Approval alone never gives access to a patient. */
export function AdminDoctorsPanel() {
  const [doctors, setDoctors] = useState<DoctorAccount[]>([]);
  const [error, setError] = useState('');

  const load = () =>
    apiFetch<{ doctors: DoctorAccount[] }>('/api/admin/doctors', {}, true).then((res) => setDoctors(res.doctors));

  useEffect(() => {
    load().catch(() => setError('Could not load doctor accounts.'));
  }, []);

  const review = async (id: string, status: 'approved' | 'rejected') => {
    setError('');
    try {
      await apiFetch(`/api/admin/doctors/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }, true);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update this account');
    }
  };

  return (
    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
      <h2 className="text-sm font-semibold text-[#0e3a20]">Doctor Accounts</h2>
      <p className="text-xs text-[#4b6353]">
        Check the registration number with the medical council before approving. Patients still choose which doctors see their records.
      </p>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
      {doctors.length === 0 && <p className="text-sm text-[#4b6353]">No doctor accounts yet.</p>}
      {doctors.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            <strong>{d.name}</strong> ({d.email}) · Reg. {d.registrationNumber} · {d.status}
          </span>
          <span className="flex gap-2">
            {d.status !== 'approved' && (
              <button type="button" onClick={() => review(d.id, 'approved')} className="min-h-[36px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold cursor-pointer">
                Approve
              </button>
            )}
            {d.status !== 'rejected' && (
              <button type="button" onClick={() => review(d.id, 'rejected')} className="min-h-[36px] px-3 rounded-lg border border-red-200 text-red-700 text-xs font-medium cursor-pointer">
                {d.status === 'approved' ? 'Remove approval' : 'Reject'}
              </button>
            )}
          </span>
        </div>
      ))}
    </section>
  );
}
