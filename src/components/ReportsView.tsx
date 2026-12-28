import { FileText, Loader2, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { AI_TEXT } from '../lib/aiText';
import { apiFetch, fileToBase64 } from '../lib/api';
import { T, STATUS_TEXT } from '../lib/i18n';
import type { Language, MedicalReport } from '../types';
import { AboutTests } from './AboutTests';
import { OriginalFileButton } from './OriginalFileButton';

const REPORT_TYPES = [
  'CBC (Blood Count)',
  'Blood Sugar / HbA1c',
  'Lipid Profile',
  'Liver Function (LFT)',
  'Kidney Function (KFT)',
  'Thyroid Profile',
  'Urine Examination',
  'ECG',
  'X-Ray / CT / MRI / Ultrasound',
  'Other Report',
];

export function ReportsView({
  language,
  reports,
  onRefresh,
}: {
  language: Language;
  reports: MedicalReport[];
  onRefresh: () => void;
}) {
  const t = T[language];
  const text = AI_TEXT[language].report;
  const [reportType, setReportType] = useState(REPORT_TYPES[0]);
  const [textContent, setTextContent] = useState('');
  const [fileInfo, setFileInfo] = useState<{ name: string; base64: string; mimeType: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { base64, mimeType } = await fileToBase64(file);
      setFileInfo({ name: file.name, base64, mimeType });
      setError('');
    } catch {
      setError('Could not read file. Supported formats: PDF, JPG, JPEG, PNG.');
    }
  };

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!fileInfo && !textContent.trim()) {
      setError('Please upload a report file or paste report text.');
      return;
    }
    setLoading(true);
    setError('');
    try {
      await apiFetch('/api/ai/report-analyze', {
        method: 'POST',
        body: JSON.stringify({
          language,
          reportType,
          fileName: fileInfo?.name || 'manual-report-text',
          mimeType: fileInfo?.mimeType || 'text/plain',
          fileBase64: fileInfo?.base64,
          textContent: textContent.trim() || undefined,
        }),
      });
      setFileInfo(null);
      setTextContent('');
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Report analysis failed');
    } finally {
      setLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/api/reports/${id}`, { method: 'DELETE' });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete this report');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.reports.title}</h1>
        <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{t.reports.subtitle}</p>
      </div>

      <form
        onSubmit={handleAnalyze}
        className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-4"
      >
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#4b6353] mb-1.5">Report Category</label>
            <select
              value={reportType}
              onChange={(e) => setReportType(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm"
            >
              {REPORT_TYPES.map((rt) => (
                <option key={rt} value={rt}>{rt}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4b6353] mb-1.5">{t.reports.uploadLabel}</label>
            <label className="flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-xl border border-dashed border-[#15803d]/50 bg-[#f0fdf4] text-sm font-medium text-[#15803d] cursor-pointer hover:bg-[#dcfce7]">
              <Upload className="w-4 h-4" />
              <span className="truncate">{fileInfo ? fileInfo.name : 'Choose PDF / JPG / PNG'}</span>
              <input
                type="file"
                accept=".pdf,image/jpeg,image/png,image/jpg"
                onChange={handleFile}
                className="hidden"
              />
            </label>
          </div>
        </div>

        <textarea
          rows={3}
          value={textContent}
          onChange={(e) => setTextContent(e.target.value)}
          placeholder={t.reports.pastePlaceholder}
          className="w-full rounded-xl border border-[#dce6df] bg-[#f6faf7] p-3 text-sm focus:outline-none focus:border-[#15803d]"
        />

        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={loading}
            className="min-h-[46px] px-6 py-2.5 rounded-xl bg-[#15803d] text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-[#166534] disabled:opacity-50 cursor-pointer"
          >
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <FileText className="w-4 h-4" />}
            <span>{loading ? 'Reading report...' : t.reports.analyzeBtn}</span>
          </button>
        </div>
      </form>

      {reports.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#dce6df] p-8 text-center text-sm text-[#4b6353]">
          {t.reports.empty}
        </div>
      ) : (
        <div className="space-y-4">
          {reports.map((rep) => (
            <article key={rep.id} className="rounded-2xl bg-white border border-[#dce6df] overflow-hidden">
              <div className="p-5 flex flex-wrap items-start justify-between gap-3 border-b border-[#dce6df]">
                <div>
                  <h2 className="text-base font-semibold text-[#0e3a20]">{rep.title}</h2>
                  <p className="mt-1 text-xs text-[#4b6353]">
                    {rep.reportDate} · {rep.reportType} · {rep.labName}
                  </p>
                  {rep.doctorReviewStatus === 'reviewed' && (
                    <p className="mt-1 text-xs font-medium text-[#15803d]">{STATUS_TEXT[language].reviewed}</p>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  {rep.uploadId && (
                    <OriginalFileButton
                      language={language}
                      getLink={() => apiFetch<{ url: string }>(`/api/uploads/${rep.uploadId}/access`)}
                    />
                  )}
                  <button
                    type="button"
                    onClick={() => handleDelete(rep.id)}
                    className="p-2 text-[#4b6353] hover:text-red-600 cursor-pointer"
                    aria-label="Delete report"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {rep.extractedFacts.length > 0 && (
                <div className="overflow-x-auto">
                  <table className="w-full text-sm text-left">
                    <thead className="bg-[#f6faf7] text-xs text-[#4b6353] border-b border-[#dce6df]">
                      <tr>
                        <th className="py-2.5 px-4 font-medium">{text.test}</th>
                        <th className="py-2.5 px-4 font-medium text-right">{text.result}</th>
                        <th className="py-2.5 px-4 font-medium">{text.range}</th>
                        <th className="py-2.5 px-4 font-medium">{text.flag}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#dce6df]">
                      {rep.extractedFacts.map((row, i) => (
                        <tr key={i}>
                          <td className="py-2.5 px-4 font-medium text-[#112217]">{row.testName}</td>
                          <td className="py-2.5 px-4 text-right font-semibold tabular-nums">
                            {row.result} {row.unit}
                          </td>
                          <td className="py-2.5 px-4 text-xs text-[#4b6353] tabular-nums">{row.referenceRange || '—'}</td>
                          <td
                            className={`py-2.5 px-4 text-xs font-medium ${
                              row.status === 'high' || row.status === 'low'
                                ? 'text-red-700'
                                : row.status === 'borderline'
                                ? 'text-amber-700'
                                : row.status === 'normal'
                                ? 'text-[#15803d]'
                                : 'text-[#4b6353]'
                            }`}
                          >
                            {text.status[row.status] ?? row.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <div className="p-5 bg-[#f6faf7]/60 space-y-2 border-t border-[#dce6df]">
                <p className="text-xs font-semibold text-[#15803d]">{t.reports.aiExplanation}</p>
                <p className="text-sm text-[#112217] leading-relaxed">{rep.aiExplanation}</p>
                {rep.comparisonNote && (
                  <p className="text-xs text-[#4b6353]">
                    {text.comparison} {rep.comparisonNote}
                  </p>
                )}
                {rep.extractedFacts.some((f) => ['high', 'low', 'borderline'].includes(f.status)) && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3 py-2">
                    {text.oneValue}
                  </p>
                )}
                {rep.doctorQuestions?.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold text-[#0e3a20]">{text.questions}</p>
                    <ul className="mt-1 list-disc list-inside text-sm text-[#112217] space-y-0.5">
                      {rep.doctorQuestions.map((q, i) => (
                        <li key={i}>{q}</li>
                      ))}
                    </ul>
                  </div>
                )}
                {rep.extractedFacts.length > 0 && (
                  <AboutTests key={language} reportId={rep.id} language={language} label={text.about} />
                )}
                <p className="text-[11px] text-[#4b6353]">{rep.sourceNote}</p>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
