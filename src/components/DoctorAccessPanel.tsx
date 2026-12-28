import { Stethoscope } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';

interface DoctorEntry {
  id: string;
  name: string;
  email: string;
}

/** Lets a patient choose which doctors may open their record. */
export function DoctorAccessPanel() {
  const [doctors, setDoctors] = useState<DoctorEntry[]>([]);
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');

  const load = () =>
    apiFetch<{ doctors: DoctorEntry[] }>('/api/patient/doctors').then((res) => setDoctors(res.doctors));

  const run = async (action: () => Promise<unknown>) => {
    setError('');
    try {
      await action();
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update doctor access');
    }
  };

  useEffect(() => {
    load().catch(() => setError('Could not load the doctors who have access.'));
  }, []);

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      await apiFetch('/api/patient/doctors', { method: 'POST', body: JSON.stringify({ email }) });
      setEmail('');
    });
  };

  return (
    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-4">
      <div className="flex items-center gap-2">
        <Stethoscope className="w-5 h-5 text-[#15803d]" />
        <h2 className="text-base font-semibold text-[#0e3a20]">Doctors who can see my record</h2>
      </div>
      <p className="text-sm text-[#4b6353]">
        Only doctors you add here can open your record, and only while doctor access is switched on above.
      </p>
      {error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
      )}
      {doctors.map((d) => (
        <div key={d.id} className="flex flex-wrap items-center justify-between gap-3 text-sm">
          <span>
            <strong>{d.name}</strong> ({d.email})
          </span>
          <button
            type="button"
            onClick={() => run(() => apiFetch(`/api/patient/doctors/${d.id}`, { method: 'DELETE' }))}
            className="min-h-[36px] px-3 rounded-lg border border-red-200 text-red-700 text-xs font-medium cursor-pointer"
          >
            Remove access
          </button>
        </div>
      ))}
      <form onSubmit={add} className="flex flex-wrap gap-2">
        <input
          required
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="Doctor's email in Svayu"
          aria-label="Doctor's email in Svayu"
          className="flex-1 min-w-[200px] min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
        />
        <button type="submit" className="min-h-[44px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer">
          Give access
        </button>
      </form>
    </section>
  );
}
