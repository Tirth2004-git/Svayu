import { CheckCircle2, Download, FileSpreadsheet, Loader2, Lock, Plus, Shield, Stethoscope, Upload } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch, getAdminToken, setAdminToken } from '../lib/api';
import type { AuditLog, HospitalRecord, MedicalReport, MedicineItem, VitalRecord } from '../types';

export function DoctorView({ onRefresh }: { onRefresh: () => void }) {
  const [data, setData] = useState<{
    profile: { fullName: string; age: number; sex: string; district: string; allergies: string[]; existingConditions: string[] };
    vitals: VitalRecord[];
    reports: MedicalReport[];
    medicines: MedicineItem[];
    auditLogs: AuditLog[];
  } | null>(null);
  const [error, setError] = useState('');
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [doctorName, setDoctorName] = useState('Dr. Patel');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const load = () => {
    setError('');
    apiFetch<NonNullable<typeof data>>('/api/doctor/patient-view')
      .then((res) => setData(res))
      .catch((err) => setError(err instanceof Error ? err.message : 'Consent required'));
  };

  useEffect(() => {
    load();
  }, []);

  const addDoctorBp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setError('');
    try {
      await apiFetch('/api/vitals', {
        method: 'POST',
        body: JSON.stringify({
          type: 'blood_pressure',
          value: Number(bpSys),
          valueSecondary: Number(bpDia),
          unit: 'mmHg',
          source: 'doctor_entered',
          enteredBy: doctorName,
          context: 'Clinic visit',
          notes,
        }),
      });
      setBpSys('');
      setBpDia('');
      setNotes('');
      setSavedMsg('Doctor-verified BP entry added and logged in the audit trail.');
      load();
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record doctor reading');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">Authorized Doctor View</h1>
        <p className="mt-1 text-sm text-[#4b6353]">
          Requires patient consent. Every read and clinical reading added here is recorded in the audit log.
        </p>
      </div>

      {error && (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-5 text-sm text-amber-900">
          {error}
        </div>
      )}
      {savedMsg && (
        <p className="text-sm text-[#15803d] bg-[#f0fdf4] border border-[#dce6df] rounded-xl px-4 py-2.5">{savedMsg}</p>
      )}

      {data && (
        <>
          <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-2">
            <div className="flex items-center gap-2 text-[#15803d]">
              <Stethoscope className="w-5 h-5" />
              <h2 className="text-base font-semibold text-[#0e3a20]">{data.profile.fullName}</h2>
            </div>
            <p className="text-sm text-[#4b6353]">
              Age {data.profile.age} · {data.profile.sex} · {data.profile.district} · Allergies:{' '}
              {data.profile.allergies.join(', ') || 'None listed'} · Conditions:{' '}
              {data.profile.existingConditions.join(', ') || 'None listed'}
            </p>
          </section>

          <form onSubmit={addDoctorBp} className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#0e3a20]">Add Doctor-Entered BP Reading</h3>
            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <input required value={doctorName} onChange={(e) => setDoctorName(e.target.value)} placeholder="Doctor Name" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
              <input required type="number" value={bpSys} onChange={(e) => setBpSys(e.target.value)} placeholder="Systolic (mmHg)" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              <input required type="number" value={bpDia} onChange={(e) => setBpDia(e.target.value)} placeholder="Diastolic (mmHg)" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm tabular-nums" />
              <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Clinical note" className="min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
            </div>
            <button type="submit" className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer">
              Save Doctor Entry
            </button>
          </form>

          <section className="rounded-2xl bg-white border border-[#dce6df] p-5">
            <h3 className="text-sm font-semibold text-[#0e3a20] mb-3">Recent Access Audit Log</h3>
            <div className="divide-y divide-[#dce6df] text-xs">
              {data.auditLogs.length === 0 ? (
                <p className="text-[#4b6353]">No doctor access events yet.</p>
              ) : (
                data.auditLogs.map((l) => (
                  <div key={l.id} className="py-2 flex flex-wrap justify-between gap-2">
                    <span className="font-medium text-[#112217]">{l.actorName} — {l.action}</span>
                    <span className="text-[#4b6353] tabular-nums">{new Date(l.timestamp).toLocaleString()}</span>
                  </div>
                ))
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}

interface CsvImportResult {
  totalRows: number;
  addedCount: number;
  updatedCount: number;
  skippedCount: number;
  errorCount: number;
  errors: Array<{ row: number; reason: string }>;
  totalHospitals: number;
}

export function AdminView() {
  const [status, setStatus] = useState<{ claimed: boolean; envPasscodeConfigured: boolean } | null>(null);
  const [passcode, setPasscode] = useState('');
  const [error, setError] = useState('');
  const [overview, setOverview] = useState<{
    metrics: Record<string, number>;
    hospitals: HospitalRecord[];
    auditLogs: AuditLog[];
  } | null>(null);
  const [newHospName, setNewHospName] = useState('');
  const [newHospDistrict, setNewHospDistrict] = useState('Ahmedabad');
  const [newHospPhone, setNewHospPhone] = useState('');
  const [newHospSpec, setNewHospSpec] = useState('General Physician, Orthopedic');

  // Bulk CSV upload state
  const [csvUploading, setCsvUploading] = useState(false);
  const [csvDefaultStatus, setCsvDefaultStatus] = useState<'pending' | 'verified'>('pending');
  const [csvUpdateDuplicates, setCsvUpdateDuplicates] = useState(false);
  const [csvResult, setCsvResult] = useState<CsvImportResult | null>(null);
  const [csvError, setCsvError] = useState('');

  const fetchOverview = async () => {
    try {
      const res = await apiFetch<NonNullable<typeof overview>>('/api/admin/overview', {}, true);
      setOverview(res);
    } catch {
      setAdminToken(null);
      setOverview(null);
    }
  };

  useEffect(() => {
    apiFetch<{ claimed: boolean; envPasscodeConfigured: boolean }>('/api/admin/status')
      .then((res) => setStatus(res))
      .catch(() => {});
    if (getAdminToken()) {
      fetchOverview();
    }
  }, []);

  const handleAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      const endpoint = status && !status.claimed ? '/api/admin/claim' : '/api/admin/login';
      const res = await apiFetch<{ token: string }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode }),
      });
      setAdminToken(res.token);
      setPasscode('');
      setStatus({ claimed: true, envPasscodeConfigured: Boolean(status?.envPasscodeConfigured) });
      await fetchOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Admin sign-in failed');
    }
  };

  const setVerifyStatus = async (id: string, next: 'verified' | 'pending' | 'unverified') => {
    await apiFetch(`/api/admin/hospitals/${id}/verify`, {
      method: 'PATCH',
      body: JSON.stringify({ status: next }),
    }, true);
    fetchOverview();
  };

  const addHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/admin/hospitals', {
      method: 'POST',
      body: JSON.stringify({
        name: newHospName,
        district: newHospDistrict,
        phone: newHospPhone,
        address: `${newHospDistrict}, Gujarat`,
        type: 'Multispecialty',
        emergencyAvailable: true,
        specialties: newHospSpec.split(',').map((s) => s.trim()).filter(Boolean),
      }),
    }, true);
    setNewHospName('');
    setNewHospPhone('');
    fetchOverview();
  };

  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCsvUploading(true);
    setCsvError('');
    setCsvResult(null);
    try {
      const csvText = await file.text();
      const res = await apiFetch<CsvImportResult>(
        '/api/admin/hospitals/bulk-csv',
        {
          method: 'POST',
          body: JSON.stringify({
            csvText,
            defaultVerificationStatus: csvDefaultStatus,
            updateDuplicates: csvUpdateDuplicates,
          }),
        },
        true
      );
      setCsvResult(res);
      await fetchOverview();
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Could not import CSV file.');
    } finally {
      setCsvUploading(false);
    }
  };

  const handleDownloadSampleCsv = async () => {
    setCsvError('');
    try {
      const token = getAdminToken();
      const res = await fetch('/api/admin/hospitals/sample-csv', {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      if (!res.ok) throw new Error('Could not download sample CSV.');
      const text = await res.text();
      const blob = new Blob([text], { type: 'text/csv;charset=utf-8;' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = 'svayu-hospitals-sample.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Could not download sample CSV.');
    }
  };

  if (!overview) {
    return (
      <div className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4">
        <div className="flex items-center gap-2 text-[#15803d]">
          <Lock className="w-5 h-5" />
          <h1 className="text-xl font-bold text-[#0e3a20]">Svayu Admin Console</h1>
        </div>
        <p className="text-sm text-[#4b6353]">
          {status && !status.claimed
            ? 'First-run setup: choose an admin passcode (6+ characters) to protect hospital verification and audit controls. Admins never have unrestricted access to private patient medical records.'
            : 'Enter your admin passcode to verify Gujarat hospitals and view audited system metrics.'}
        </p>
        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>
        )}
        <form onSubmit={handleAuth} className="space-y-3">
          <input
            type="password"
            required
            minLength={6}
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Admin passcode"
            className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
          />
          <button
            type="submit"
            className="w-full min-h-[44px] rounded-xl bg-[#15803d] text-white text-sm font-semibold cursor-pointer"
          >
            {status && !status.claimed ? 'Claim Admin Access' : 'Sign In as Admin'}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">Admin Verification Console</h1>
          <p className="text-sm text-[#4b6353]">
            Aggregate system counts and hospital verification only — private patient notes and lab files remain isolated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setAdminToken(null);
            setOverview(null);
          }}
          className="min-h-[40px] px-4 rounded-xl border border-[#dce6df] text-sm font-medium cursor-pointer"
        >
          Lock Admin
        </button>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">Total Hospitals</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">{overview.metrics.totalHospitals}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">Verified Hospitals</p>
          <p className="mt-1 text-2xl font-bold text-[#15803d] tabular-nums">{overview.metrics.verifiedHospitals}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">Pending Verification</p>
          <p className="mt-1 text-2xl font-bold text-amber-700 tabular-nums">{overview.metrics.pendingHospitals}</p>
        </div>
        <div className="p-4 rounded-2xl bg-white border border-[#dce6df]">
          <p className="text-xs text-[#4b6353]">Nutrition Foods Stored</p>
          <p className="mt-1 text-2xl font-bold text-[#0e3a20] tabular-nums">
            {overview.metrics.foodItems}
          </p>
        </div>
      </div>

      <form onSubmit={addHospital} className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
        <h2 className="text-sm font-semibold text-[#0e3a20]">Add Single Hospital Listing</h2>
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
          <input required value={newHospName} onChange={(e) => setNewHospName(e.target.value)} placeholder="New Hospital Name" className="min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          <input required value={newHospDistrict} onChange={(e) => setNewHospDistrict(e.target.value)} placeholder="District" className="min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          <input required value={newHospPhone} onChange={(e) => setNewHospPhone(e.target.value)} placeholder="Phone Number" className="min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
          <button type="submit" className="min-h-[42px] px-4 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer">
            <Plus className="w-4 h-4" /> Add Listing
          </button>
        </div>
        <input value={newHospSpec} onChange={(e) => setNewHospSpec(e.target.value)} placeholder="Specialties (comma separated)" className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm" />
      </form>

      {/* Bulk CSV Upload Section */}
      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileSpreadsheet className="w-5 h-5 text-[#15803d] mt-0.5 shrink-0" />
            <div>
              <h2 className="text-base font-semibold text-[#0e3a20]">Bulk Upload Hospitals (CSV)</h2>
              <p className="text-xs text-[#4b6353] mt-0.5">
                Import up to 1,000 hospitals at once. Supports columns: name, type, district, address, phone, opdTimings, emergencyAvailable, specialties, departments, doctors, lat, lng, verificationStatus.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleDownloadSampleCsv}
            className="min-h-[40px] px-3.5 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-xs font-medium text-[#0e3a20] inline-flex items-center gap-1.5 hover:bg-[#e8f2ec] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Sample CSV</span>
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={csvDefaultStatus}
            onChange={(e) => setCsvDefaultStatus(e.target.value as 'pending' | 'verified')}
            className="min-h-[42px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
            aria-label="Default verification status for CSV rows"
          >
            <option value="pending">Default status: Pending</option>
            <option value="verified">Default status: Verified</option>
          </select>

          <label className="inline-flex items-center gap-2 text-xs text-[#4b6353] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={csvUpdateDuplicates}
              onChange={(e) => setCsvUpdateDuplicates(e.target.checked)}
              className="rounded border-[#dce6df] accent-[#15803d]"
            />
            <span>Update existing if name & district match</span>
          </label>

          <label className="min-h-[42px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 cursor-pointer hover:bg-[#116932]">
            {csvUploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
            <span>{csvUploading ? 'Importing CSV...' : 'Upload CSV File'}</span>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleCsvUpload}
              disabled={csvUploading}
              className="hidden"
            />
          </label>
        </div>

        {csvError && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">
            {csvError}
          </p>
        )}

        {csvResult && (
          <div className="rounded-xl bg-[#f0fdf4] border border-[#dce6df] p-4 space-y-2">
            <p className="text-sm font-semibold text-[#0e3a20] tabular-nums">
              CSV processed ({csvResult.totalRows} rows) — Added {csvResult.addedCount} · Updated {csvResult.updatedCount} · Skipped {csvResult.skippedCount} duplicate(s) · {csvResult.errorCount} invalid row(s)
            </p>
            <p className="text-xs text-[#4b6353] tabular-nums">
              Total hospitals now in directory: {csvResult.totalHospitals}
            </p>
            {csvResult.errors.length > 0 && (
              <ul className="text-xs text-amber-800 space-y-0.5 pt-1 border-t border-[#dce6df]">
                {csvResult.errors.map((err, i) => (
                  <li key={i}>Row {err.row}: {err.reason}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#dce6df] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#15803d]" />
            <h2 className="text-base font-semibold text-[#0e3a20]">Hospital Verification Queue</h2>
          </div>
          <span className="text-xs text-[#4b6353] tabular-nums">{overview.hospitals.length} listings</span>
        </div>
        <div className="divide-y divide-[#dce6df] max-h-[520px] overflow-y-auto">
          {overview.hospitals.map((h) => (
            <div key={h.id} className="p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-sm font-semibold text-[#112217]">{h.name}</p>
                <p className="text-xs text-[#4b6353]">{h.district} · {h.type} · {h.phone} · {h.verificationStatus}</p>
              </div>
              <div className="flex gap-2">
                {h.verificationStatus !== 'verified' && (
                  <button
                    type="button"
                    onClick={() => setVerifyStatus(h.id, 'verified')}
                    className="min-h-[36px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-medium inline-flex items-center gap-1 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                  </button>
                )}
                {h.verificationStatus === 'verified' && (
                  <button
                    type="button"
                    onClick={() => setVerifyStatus(h.id, 'pending')}
                    className="min-h-[36px] px-3 rounded-lg border border-[#dce6df] text-xs font-medium cursor-pointer"
                  >
                    Mark Pending
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      </section>

      {overview.auditLogs.length > 0 && (
        <section className="rounded-2xl bg-white border border-[#dce6df] p-5">
          <h2 className="text-sm font-semibold text-[#0e3a20] mb-3">Recent Admin & Import Audit Log</h2>
          <div className="divide-y divide-[#dce6df] text-xs max-h-[260px] overflow-y-auto">
            {overview.auditLogs.slice(0, 15).map((l) => (
              <div key={l.id} className="py-2 flex flex-wrap justify-between gap-2">
                <span className="text-[#112217]">
                  <span className="font-semibold">{l.action}</span> · {l.detail}
                </span>
                <span className="text-[#4b6353] tabular-nums">{new Date(l.timestamp).toLocaleString()}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
