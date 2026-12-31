import { Download, FileSpreadsheet, Loader2, Plus, Stethoscope, Upload } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import {
  ApiError,
  apiFetch,
  authorizedFetch,
  doctorFetch,
} from '../lib/api';
import { STATUS_TEXT } from '../lib/i18n';
import type { AuditLog, DoctorPermissions, DoctorSummaryRecord, HospitalRecord, Language, MedicalReport, MedicineItem, PatientProfile, VitalRecord } from '../types';
import { OriginalFileButton } from './OriginalFileButton';
import { AiUsagePanel } from './admin/AiUsagePanel';
import { AdminDoctorsPanel } from './AdminDoctorsPanel';
import { CsvImportDialog, type CsvPreview, type CsvRequest } from './admin/CsvImportDialog';
import { HospitalManager } from './admin/HospitalManager';
import { type Notify, Toast } from './profile/ui';
import { aboutPerson } from '../lib/person';

interface DoctorPatientRecord {
  profile: Pick<PatientProfile, 'fullName' | 'age' | 'sex' | 'district' | 'allergies' | 'existingConditions'>;
  vitals: VitalRecord[];
  reports: MedicalReport[];
  reportsWithheld: boolean;
  allowed: DoctorPermissions;
  medicines: MedicineItem[];
  summaries: DoctorSummaryRecord[];
  auditLogs: AuditLog[];
}

function ReviewState({ reviewed, onReview }: { reviewed: boolean; onReview: () => void }) {
  if (reviewed) return <span className="text-xs font-semibold text-[#15803d]">Reviewed</span>;
  return (
    <button
      type="button"
      onClick={onReview}
      className="min-h-[36px] px-3 rounded-lg bg-[#f0fdf4] border border-[#15803d]/30 text-xs font-medium text-[#15803d] cursor-pointer"
    >
      Mark as reviewed
    </button>
  );
}

interface AccountViewProps {
  language: Language;
  /** The message is shown above the sign-in form. */
  onSignOut: (message?: string) => void;
}

export function DoctorView({ language, onSignOut }: AccountViewProps) {
  const [patients, setPatients] = useState<Array<{ id: string; fullName: string }> | null>(null);
  const [patientId, setPatientId] = useState('');
  const [data, setData] = useState<DoctorPatientRecord | null>(null);
  const [error, setError] = useState('');
  const [bpSys, setBpSys] = useState('');
  const [bpDia, setBpDia] = useState('');
  const [notes, setNotes] = useState('');
  const [savedMsg, setSavedMsg] = useState('');

  const fail = (err: unknown, fallback: string) => {
    if (err instanceof ApiError && err.status === 401) return onSignOut(STATUS_TEXT[language].sessionEnded);
    setError(err instanceof Error ? err.message : fallback);
  };

  useEffect(() => {
    doctorFetch<{ patients: Array<{ id: string; fullName: string }> }>('/api/doctor/patients')
      .then((res) => setPatients(res.patients))
      .catch((err) => fail(err, 'Could not load your patients'));
  }, []);

  const openPatient = async (id: string) => {
    setPatientId(id);
    setData(null);
    setError('');
    if (!id) return;
    try {
      setData(await doctorFetch<DoctorPatientRecord>(`/api/doctor/patients/${encodeURIComponent(id)}`));
    } catch (err) {
      fail(err, 'Could not open this record');
    }
  };

  const addDoctorBp = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavedMsg('');
    setError('');
    try {
      await doctorFetch(`/api/doctor/patients/${encodeURIComponent(patientId)}/vitals`, {
        method: 'POST',
        body: JSON.stringify({
          type: 'blood_pressure',
          value: Number(bpSys),
          valueSecondary: Number(bpDia),
          unit: 'mmHg',
          context: 'Clinic visit',
          notes,
        }),
      });
      setBpSys('');
      setBpDia('');
      setNotes('');
      setSavedMsg('Doctor-verified BP entry added and logged in the audit trail.');
      await openPatient(patientId);
    } catch (err) {
      fail(err, 'Could not record doctor reading');
    }
  };

  const markReviewed = async (kind: 'reports' | 'summaries', id: string) => {
    setSavedMsg('');
    setError('');
    try {
      await doctorFetch(`/api/doctor/patients/${encodeURIComponent(patientId)}/${kind}/${encodeURIComponent(id)}/review`, {
        method: 'PATCH',
      });
      setSavedMsg('Marked as reviewed. The patient can see this.');
      await openPatient(patientId);
    } catch (err) {
      fail(err, 'Could not save the review');
    }
  };

  const notShared = Object.entries(data?.allowed ?? {}).flatMap(([kind, allowed]) => (allowed ? [] : [kind]));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">Authorized Doctor View</h1>
          <p className="mt-1 text-sm text-[#4b6353]">
            Requires patient consent. Every read and clinical reading added here is recorded in the audit log.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSignOut()}
          className="min-h-[40px] px-4 rounded-xl border border-[#dce6df] text-sm font-medium cursor-pointer"
        >
          Sign Out
        </button>
      </div>

      {patients && (
        <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-2">
          <label htmlFor="doctor-patient" className="text-sm font-semibold text-[#0e3a20]">Patient</label>
          {patients.length === 0 ? (
            <p className="text-sm text-[#4b6353]">
              No patient has given you access yet. Patients add you by email under Profile.
            </p>
          ) : (
            <select
              id="doctor-patient"
              value={patientId}
              onChange={(e) => openPatient(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
            >
              <option value="">Choose a patient</option>
              {patients.map((p) => (
                <option key={p.id} value={p.id}>{p.fullName}</option>
              ))}
            </select>
          )}
        </section>
      )}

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
              {aboutPerson(data.profile)} · Allergies:{' '}
              {data.profile.allergies.join(', ') || 'None listed'} · Conditions:{' '}
              {data.profile.existingConditions.join(', ') || 'None listed'}
            </p>
            {notShared.length > 0 && (
              <p className="text-sm text-amber-900">
                Not shared by this patient: {notShared.join(', ')}. There may be records you cannot see here.
              </p>
            )}
          </section>

          {data.reports.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5">
              <h3 className="text-sm font-semibold text-[#0e3a20] mb-2">Shared reports</h3>
              <ul className="divide-y divide-[#dce6df]">
                {data.reports.map((r) => (
                  <li key={r.id} className="py-2.5 flex flex-wrap items-center justify-between gap-2 text-sm text-[#112217]">
                    <span>
                      {r.title} <span className="text-xs text-[#4b6353]">· {r.reportDate} · {r.labName}</span>
                    </span>
                    {r.uploadId && (
                      <OriginalFileButton
                        language="en"
                        getLink={() => doctorFetch<{ url: string }>(`/api/doctor/patients/${patientId}/reports/${r.id}/file`)}
                      />
                    )}
                    <ReviewState
                      reviewed={r.doctorReviewStatus === 'reviewed'}
                      onReview={() => markReviewed('reports', r.id)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          )}

          {data.summaries.length > 0 && (
            <section className="rounded-2xl bg-white border border-[#dce6df] p-5">
              <h3 className="text-sm font-semibold text-[#0e3a20] mb-2">Visit summaries approved by the patient</h3>
              <ul className="divide-y divide-[#dce6df]">
                {data.summaries.map((s) => (
                  <li key={s.id} className="py-3 space-y-2 text-sm text-[#112217]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">{new Date(s.createdAt).toLocaleDateString()}</span>
                      <ReviewState reviewed={Boolean(s.reviewedAt)} onReview={() => markReviewed('summaries', s.id)} />
                    </div>
                    {(
                      [
                        ['Facts', s.extractedFacts],
                        ['AI observations (unconfirmed)', s.aiObservations],
                        ['Medicines', s.medicationsList],
                        ['Abnormal labs', s.abnormalLabs],
                        ['Vitals', s.vitalsSnapshot],
                        ['Questions from the patient', s.questionsForDoctor],
                      ] as const
                    ).map(
                      ([title, items]) =>
                        items.length > 0 && (
                          <div key={title}>
                            <p className="text-xs font-semibold text-[#4b6353]">{title}</p>
                            <ul className="list-disc list-inside">
                              {items.map((item, i) => (
                                <li key={i}>{item}</li>
                              ))}
                            </ul>
                          </div>
                        )
                    )}
                  </li>
                ))}
              </ul>
            </section>
          )}

          <form onSubmit={addDoctorBp} className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#0e3a20]">Add Doctor-Entered BP Reading</h3>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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

/** Shown to the Super Admin only. The server checks this again for every request. */
export function AdminView({ language, onSignOut }: AccountViewProps) {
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
  const [csvPending, setCsvPending] = useState<{ fileName: string; request: CsvRequest; preview: CsvPreview } | null>(null);
  const [toast, setToast] = useState<{ message: string; kind: 'success' | 'error' } | null>(null);
  const notify: Notify = (message, kind = 'success') => setToast({ message, kind });
  const closeToast = useCallback(() => setToast(null), []);

  const problem = (err: unknown, fallback: string) => setError(err instanceof Error ? err.message : fallback);

  const fetchOverview = async () => {
    try {
      const res = await apiFetch<NonNullable<typeof overview>>('/api/admin/overview', {}, true);
      setOverview(res);
      setError('');
    } catch (err) {
      // Only an ended session signs out, not a lost connection
      if (err instanceof ApiError && err.status === 401) return onSignOut(STATUS_TEXT[language].sessionEnded);
      problem(err, 'Could not load the admin console');
    }
  };

  useEffect(() => {
    void fetchOverview();
  }, []);

  const addHospital = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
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
    await fetchOverview();
    } catch (err) {
      problem(err, 'Could not add this hospital');
    }
  };

  /** Only reads the file and says what would happen. */
  const handleCsvUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setCsvUploading(true);
    setCsvError('');
    setCsvResult(null);
    try {
      const request = { csvText: await file.text(), defaultVerificationStatus: csvDefaultStatus, updateDuplicates: csvUpdateDuplicates };
      const preview = await apiFetch<CsvPreview>('/api/admin/hospitals/bulk-csv/preview', { method: 'POST', body: JSON.stringify(request) }, true);
      setCsvPending({ fileName: file.name, request, preview });
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Could not read the CSV file.');
    } finally {
      setCsvUploading(false);
    }
  };

  const importCsv = async (request: CsvRequest) => {
    setCsvUploading(true);
    try {
      const res = await apiFetch<CsvImportResult>('/api/admin/hospitals/bulk-csv', { method: 'POST', body: JSON.stringify(request) }, true);
      setCsvResult(res);
      notify(`Import finished: ${res.addedCount} added, ${res.updatedCount} updated.`);
      await fetchOverview();
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Could not import CSV file.');
    } finally {
      setCsvPending(null);
      setCsvUploading(false);
    }
  };

  const downloadCsv = async (file: 'sample' | 'export') => {
    setCsvError('');
    try {
      const res = await authorizedFetch(`/api/admin/hospitals/${file}-csv`, {}, 'admin');
      if (!res.ok) throw new Error('Could not download the CSV file.');
      const blob = await res.blob(); // Not text(), which would drop the mark that tells Excel it is UTF-8
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file === 'sample' ? 'svayu-hospitals-sample.csv' : 'svayu-hospitals.csv';
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err) {
      setCsvError(err instanceof Error ? err.message : 'Could not download the CSV file.');
    }
  };

  if (!overview && error) {
    return (
      <div role="alert" className="max-w-md mx-auto mt-6 rounded-2xl bg-white border border-[#dce6df] p-6 space-y-4 text-sm">
        <p className="text-red-700">{error}</p>
        <button
          type="button"
          onClick={() => {
            setError('');
            void fetchOverview();
          }}
          className="min-h-[44px] px-5 rounded-xl bg-[#15803d] text-white font-semibold cursor-pointer"
        >
          Try again
        </button>
      </div>
    );
  }
  if (!overview) {
    return (
      <p role="status" className="py-16 flex items-center justify-center gap-2.5 text-sm text-[#4b6353]">
        <Loader2 className="w-5 h-5 animate-spin text-[#15803d]" />
        {STATUS_TEXT[language].loading}
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">Admin Verification Console</h1>
          <p className="text-sm text-[#4b6353]">
            Aggregate system counts and hospital management only — private patient notes and lab files remain isolated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onSignOut()}
          className="min-h-[40px] px-4 rounded-xl border border-[#dce6df] text-sm font-medium cursor-pointer"
        >
          Sign Out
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

      {error && (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-4 py-2.5">{error}</p>
      )}

      <AiUsagePanel />

      <AdminDoctorsPanel />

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
          <div className="flex flex-wrap gap-2">
            {(['sample', 'export'] as const).map((file) => (
              <button
                key={file}
                type="button"
                onClick={() => downloadCsv(file)}
                className="min-h-[40px] px-3.5 rounded-xl border border-[#dce6df] bg-[#f6faf7] text-xs font-medium text-[#0e3a20] inline-flex items-center gap-1.5 hover:bg-[#e8f2ec] cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{file === 'sample' ? 'Sample CSV' : 'Export CSV'}</span>
              </button>
            ))}
          </div>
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
            <span>{csvUploading ? 'Working...' : 'Choose CSV File'}</span>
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

      {csvPending && (
        <CsvImportDialog
          fileName={csvPending.fileName}
          preview={csvPending.preview}
          initialUpdate={csvPending.request.updateDuplicates}
          busy={csvUploading}
          onCancel={() => setCsvPending(null)}
          onConfirm={(updateDuplicates) => importCsv({ ...csvPending.request, updateDuplicates })}
        />
      )}
      <Toast toast={toast} closeLabel="Close message" onClose={closeToast} />

      <HospitalManager hospitals={overview.hospitals} onChanged={fetchOverview} notify={notify} onExport={() => downloadCsv('export')} />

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
