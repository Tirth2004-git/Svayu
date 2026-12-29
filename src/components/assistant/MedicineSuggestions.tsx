import { AlertTriangle, CalendarClock, Check, Loader2, Plus, X } from 'lucide-react';
import { useState } from 'react';
import { AI_TEXT } from '../../lib/aiText';
import { apiFetch } from '../../lib/api';
import { getNowInTimezone, NOTIF_TEXT } from '../../lib/notifications';
import type { Language, SuggestedMedicine } from '../../types';

function slotFromHHMM(hhmm: string): 'morning' | 'afternoon' | 'evening' | 'night' {
  const h = Number((hhmm || '08:00').split(':')[0]);
  if (h >= 4 && h < 12) return 'morning';
  if (h >= 12 && h < 17) return 'afternoon';
  if (h >= 17 && h < 21) return 'evening';
  return 'night';
}

interface MedScheduleDraft {
  key: string;
  med: SuggestedMedicine;
  prescribedDose: string;
  foodTiming: 'before_food' | 'after_food' | 'with_food';
  reminderTimes: string[];
  startDate: string;
  endDate: string;
  instructions: string;
  doctorConfirmed: boolean;
}

/** Medicines to discuss with a doctor. One is added to the schedule only after the patient confirms that. */
export function MedicineSuggestions({
  medicines,
  language,
  timezone,
  onOpenReminders,
  onSaved,
}: {
  medicines: SuggestedMedicine[];
  language: Language;
  timezone: string;
  onOpenReminders: () => void;
  onSaved: (message: string) => void;
}) {
  const text = AI_TEXT[language];
  const notifCopy = NOTIF_TEXT[language];
  const [error, setError] = useState('');
  const [medDraft, setMedDraft] = useState<MedScheduleDraft | null>(null);
  const [savingMedKey, setSavingMedKey] = useState<string | null>(null);
  const [addedMedKeys, setAddedMedKeys] = useState<Record<string, boolean>>({});

  const openMedDraft = (key: string, med: SuggestedMedicine) => {
    setError('');
    setMedDraft({
      key,
      med,
      prescribedDose: med.typicalDose || '',
      foodTiming: med.foodTiming || 'after_food',
      reminderTimes: med.reminderTimes && med.reminderTimes.length > 0 ? [...med.reminderTimes] : ['08:00'],
      startDate: getNowInTimezone(timezone).date,
      endDate: '',
      instructions: `${med.purpose}${med.consultDoctorNote ? ` · ${med.consultDoctorNote}` : ''}`.slice(0, 280),
      doctorConfirmed: false,
    });
  };

  const saveMedDraft = async () => {
    if (!medDraft) return;
    if (!medDraft.doctorConfirmed) {
      setError('Please confirm that you will consult a qualified doctor first before adding this medicine.');
      return;
    }
    if (!medDraft.prescribedDose.trim()) {
      setError('Enter the dose your doctor gave you.');
      return;
    }
    const cleanTimes = Array.from(new Set(medDraft.reminderTimes.filter(Boolean))).sort();
    if (cleanTimes.length === 0) {
      setError('Add at least one reminder time.');
      return;
    }
    setSavingMedKey(medDraft.key);
    setError('');
    try {
      const freqLabel =
        cleanTimes.length === 1
          ? 'Once daily'
          : cleanTimes.length === 2
            ? 'Twice daily'
            : cleanTimes.length === 3
              ? 'Three times daily'
              : cleanTimes.length === 4
                ? 'Four times daily'
                : `Custom (${cleanTimes.length}x/day)`;
      await apiFetch('/api/medicines', {
        method: 'POST',
        body: JSON.stringify({
          name: medDraft.med.name,
          genericName: medDraft.med.genericName || '',
          medicineType: medDraft.med.medicineType || 'tablet',
          strength: medDraft.med.strength || '',
          prescribedDose: medDraft.prescribedDose.trim(),
          frequency: freqLabel,
          frequencyPreset: medDraft.med.frequencyPreset || 'custom',
          reminderTimes: cleanTimes,
          slots: Array.from(new Set(cleanTimes.map(slotFromHHMM))),
          foodTiming: medDraft.foodTiming,
          startDate: medDraft.startDate || getNowInTimezone(timezone).date,
          endDate: medDraft.endDate || '',
          prescribingDoctor: 'To confirm with doctor',
          instructions: medDraft.instructions.trim(),
          enabled: true,
        }),
      });
      setAddedMedKeys((prev) => ({ ...prev, [medDraft.key]: true }));
      onSaved(`${medDraft.med.name} added to your medicine schedule at ${cleanTimes.join(', ')}. Remember to consult a doctor first.`);
      setMedDraft(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add medicine to schedule.');
    } finally {
      setSavingMedKey(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
        <p className="leading-relaxed">
          {text.doctorFirst}
        </p>
      </div>

      <div className="space-y-3">
        {medicines.map((med, mi) => {
          const medKey = String(mi);
          const isAdded = Boolean(addedMedKeys[medKey]);
          const isDraftOpen = medDraft?.key === medKey;
          return (
            <div
              key={medKey}
              className="rounded-xl bg-white border border-[#dce6df] p-4 space-y-3"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 space-y-1">
                  <p className="text-sm sm:text-base font-semibold text-[#0e3a20]">
                    {med.name} {med.strength}
                    <span className="ml-2 text-xs font-medium text-[#4b6353]">
                      · {med.otcOrRx === 'OTC' ? 'OTC' : text.prescriptionOnly} · {med.system}
                      {med.referenceMatched ? ' · Svayu Ref' : ''}
                    </span>
                  </p>
                  {med.genericName && (
                    <p className="text-xs text-[#4b6353]">{text.generic}: {med.genericName}</p>
                  )}
                  <p className="text-xs text-[#112217] tabular-nums">
                    {med.medicineType} · {notifCopy.foodTiming[med.foodTiming]} ·{' '}
                    <strong>{text.doseByDoctor}</strong>
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => (isDraftOpen ? setMedDraft(null) : openMedDraft(medKey, med))}
                  className={`min-h-[42px] px-4 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                    isAdded
                      ? 'bg-[#dcfce7] text-[#15803d] border border-[#15803d]/30'
                      : 'bg-[#15803d] text-white hover:bg-[#166534]'
                  }`}
                >
                  {isAdded ? <Check className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
                  <span>{isAdded ? text.added : text.addToSchedule}</span>
                </button>
              </div>

              <div className="text-xs text-[#4b6353] space-y-1">
                <p>
                  <span className="font-medium text-[#112217]">{text.whySuggested}</span> {med.purpose}
                </p>
                <p>
                  <span className="font-medium text-[#112217]">{text.precautions}</span> {med.precautions}
                </p>
                <p className="text-amber-800 font-medium">{med.consultDoctorNote}</p>
              </div>

              {isDraftOpen && medDraft && (
                <div className="pt-3 border-t border-[#dce6df] space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs text-[#4b6353] mb-1">Dose</label>
                      <input
                        type="text"
                        value={medDraft.prescribedDose}
                        placeholder="As your doctor wrote it"
                        onChange={(e) => setMedDraft({ ...medDraft, prescribedDose: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs sm:text-sm"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#4b6353] mb-1">Food Timing</label>
                      <select
                        value={medDraft.foodTiming}
                        onChange={(e) =>
                          setMedDraft({
                            ...medDraft,
                            foodTiming: e.target.value as MedScheduleDraft['foodTiming'],
                          })
                        }
                        className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs sm:text-sm"
                      >
                        <option value="before_food">Before food</option>
                        <option value="after_food">After food</option>
                        <option value="with_food">With food</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs text-[#4b6353] mb-1">Start Date</label>
                      <input
                        type="date"
                        value={medDraft.startDate}
                        onChange={(e) => setMedDraft({ ...medDraft, startDate: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs sm:text-sm tabular-nums"
                      />
                    </div>
                    <div>
                      <label className="block text-xs text-[#4b6353] mb-1">End Date (optional)</label>
                      <input
                        type="date"
                        value={medDraft.endDate}
                        onChange={(e) => setMedDraft({ ...medDraft, endDate: e.target.value })}
                        className="w-full min-h-[40px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-xs sm:text-sm tabular-nums"
                      />
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs text-[#4b6353]">Reminder Times (will alert at these exact times)</p>
                    <div className="flex flex-wrap items-center gap-2">
                      {medDraft.reminderTimes.map((time, ti) => (
                        <div
                          key={ti}
                          className="inline-flex items-center gap-1 rounded-xl border border-[#dce6df] bg-[#f6faf7] px-2 py-1"
                        >
                          <input
                            type="time"
                            value={time}
                            onChange={(e) => {
                              const next = [...medDraft.reminderTimes];
                              next[ti] = e.target.value;
                              setMedDraft({ ...medDraft, reminderTimes: next });
                            }}
                            className="min-h-[32px] bg-transparent text-xs sm:text-sm tabular-nums outline-none"
                          />
                          {medDraft.reminderTimes.length > 1 && (
                            <button
                              type="button"
                              onClick={() =>
                                setMedDraft({
                                  ...medDraft,
                                  reminderTimes: medDraft.reminderTimes.filter((_, j) => j !== ti),
                                })
                              }
                              className="p-1 text-[#4b6353] hover:text-red-700 cursor-pointer"
                              aria-label="Remove time"
                            >
                              <X className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setMedDraft({ ...medDraft, reminderTimes: [...medDraft.reminderTimes, '14:00'] })
                        }
                        className="min-h-[36px] px-3 rounded-xl border border-dashed border-[#15803d]/50 text-xs font-medium text-[#15803d] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Time
                      </button>
                    </div>
                  </div>

                  <label className="flex items-start gap-2.5 text-xs text-[#112217] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={medDraft.doctorConfirmed}
                      onChange={(e) => setMedDraft({ ...medDraft, doctorConfirmed: e.target.checked })}
                      className="mt-0.5 w-4 h-4 accent-[#15803d]"
                    />
                    <span>
                      I understand I should consult a qualified doctor first before taking{' '}
                      <strong>{med.name}</strong>.
                    </span>
                  </label>

                  <div className="flex flex-wrap items-center justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setMedDraft(null)}
                      className="min-h-[40px] px-4 rounded-xl border border-[#dce6df] text-xs font-medium text-[#4b6353] cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={!medDraft.doctorConfirmed || savingMedKey === medKey}
                      onClick={saveMedDraft}
                      className="min-h-[40px] px-5 rounded-xl bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    >
                      {savingMedKey === medKey ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <CalendarClock className="w-3.5 h-3.5" />
                      )}
                      <span>Confirm & Save to Schedule</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">{error}</p>}
      <button
        type="button"
        onClick={onOpenReminders}
        className="min-h-[40px] text-xs font-semibold text-[#15803d] hover:underline inline-flex items-center gap-1 cursor-pointer"
      >
        <CalendarClock className="w-3.5 h-3.5" />
        <span>{text.viewSchedule}</span>
      </button>
    </div>
  );
}
