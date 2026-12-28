import { Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Language } from '../types';
import { OriginalFileButton } from './OriginalFileButton';

interface Prescription {
  id: string;
  createdAt: string;
  doctorName: string;
  medicines: Array<{ name: string; strength: string }>;
  uploadId?: string;
  verificationStatus: 'unverified' | 'confirmed_by_patient';
}

const TEXT: Record<
  Language,
  { title: string; hint: string; confirm: string; confirmed: string; remove: string; sure: string; failed: string }
> = {
  en: {
    title: 'Scanned prescriptions',
    hint: 'Read by AI. Compare every line with the paper before you rely on it.',
    confirm: 'It matches the paper',
    confirmed: 'Checked by you',
    remove: 'Delete prescription',
    sure: 'Delete this prescription and its photo?',
    failed: 'That did not work. Please try again.',
  },
  gu: {
    title: 'સ્કેન કરેલી પ્રિસ્ક્રિપ્શન',
    hint: 'AI એ વાંચેલું છે. ભરોસો કરતા પહેલાં દરેક લીટી કાગળ સાથે સરખાવો.',
    confirm: 'કાગળ સાથે મળે છે',
    confirmed: 'તમે ચકાસ્યું છે',
    remove: 'પ્રિસ્ક્રિપ્શન કાઢી નાખો',
    sure: 'આ પ્રિસ્ક્રિપ્શન અને તેનો ફોટો કાઢી નાખવો છે?',
    failed: 'તે થઈ શક્યું નહીં. ફરી પ્રયાસ કરો.',
  },
  hi: {
    title: 'स्कैन की हुई पर्चियाँ',
    hint: 'AI ने पढ़ा है। भरोसा करने से पहले हर पंक्ति कागज़ से मिलाएँ।',
    confirm: 'कागज़ से मेल खाता है',
    confirmed: 'आपने जाँच लिया',
    remove: 'पर्ची हटाएँ',
    sure: 'यह पर्ची और इसकी फ़ोटो हटानी है?',
    failed: 'यह नहीं हो पाया। फिर से कोशिश करें।',
  },
};

/** Give it a new key after a scan, and it loads again. */
export function SavedPrescriptions({ language }: { language: Language }) {
  const [items, setItems] = useState<Prescription[]>([]);
  const [failed, setFailed] = useState(false);
  const text = TEXT[language];

  useEffect(() => {
    apiFetch<{ prescriptions: Prescription[] }>('/api/prescriptions')
      .then((r) => setItems(r.prescriptions))
      .catch(() => setFailed(true));
  }, []);

  const change = async (work: () => Promise<Prescription[]>) => {
    setFailed(false);
    try {
      setItems(await work());
    } catch {
      setFailed(true);
    }
  };

  const confirm = (id: string) =>
    change(async () => {
      const { prescription } = await apiFetch<{ prescription: Prescription }>(`/api/prescriptions/${id}/confirm`, {
        method: 'PATCH',
      });
      return items.map((p) => (p.id === id ? prescription : p));
    });

  const remove = (id: string) => {
    if (!window.confirm(text.sure)) return;
    void change(async () => {
      await apiFetch(`/api/prescriptions/${id}`, { method: 'DELETE' });
      return items.filter((p) => p.id !== id);
    });
  };

  if (items.length === 0 && !failed) return null;
  return (
    <section className="rounded-2xl bg-white border border-[#dce6df] p-5 space-y-3">
      <div>
        <h2 className="text-sm font-bold text-[#0e3a20]">{text.title}</h2>
        <p className="text-xs text-[#4b6353]">{text.hint}</p>
      </div>
      {failed && <p className="text-xs text-red-700">{text.failed}</p>}
      <ul className="divide-y divide-[#dce6df]">
        {items.map((p) => (
          <li key={p.id} className="py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0 text-sm text-[#112217]">
              <p className="font-medium">{p.medicines.map((m) => `${m.name} ${m.strength}`.trim()).join(', ')}</p>
              <p className="text-xs text-[#4b6353]">
                {new Date(p.createdAt).toLocaleDateString()}
                {p.doctorName && ` · ${p.doctorName}`}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {p.uploadId && (
                <OriginalFileButton
                  language={language}
                  getLink={() => apiFetch<{ url: string }>(`/api/uploads/${p.uploadId}/access`)}
                />
              )}
              {p.verificationStatus === 'confirmed_by_patient' ? (
                <span className="text-xs font-medium text-[#15803d]">{text.confirmed}</span>
              ) : (
                <button
                  type="button"
                  onClick={() => confirm(p.id)}
                  className="min-h-[36px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold cursor-pointer"
                >
                  {text.confirm}
                </button>
              )}
              <button
                type="button"
                onClick={() => remove(p.id)}
                aria-label={text.remove}
                className="p-2 text-[#4b6353] hover:text-red-600 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
