import {
  AlertTriangle,
  Building2,
  CalendarClock,
  Camera,
  Check,
  Loader2,
  Mic,
  MicOff,
  Pill,
  Plus,
  RotateCcw,
  Send,
  Stethoscope,
  Utensils,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useState } from 'react';
import { AI_TEXT } from '../lib/aiText';
import { apiFetch, fileToBase64 } from '../lib/api';
import { T } from '../lib/i18n';
import { getNowInTimezone, MEAL_LABELS, NOTIF_TEXT } from '../lib/notifications';
import { playGeminiTTS, startVoiceCapture, stopGeminiTTS, unlockTTSAudio } from '../lib/speech';
import type {
  AssistantResponse,
  Language,
  MealReminderType,
  NavSection,
  SuggestedMedicine,
  SuggestedNutritionMeal,
} from '../types';
import { BodyDiagram } from './BodyDiagram';
import { EmergencyBanner } from './EmergencyBanner';
import { SourceList } from './SourceList';

interface ChatItem {
  role: 'user' | 'assistant';
  text: string;
  structured?: AssistantResponse;
}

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

const SPEAK_UI: Record<
  Language,
  {
    modeOn: string;
    modeOff: string;
    modeHint: string;
    sendSpeak: string;
    listen: string;
    preparing: string;
    stop: string;
    emergencyVoice: string;
    followUpPrefix: string;
    possiblePrefix: string;
    homeCarePrefix: string;
    medPrefix: string;
    foodPrefix: string;
    doctorPrefix: string;
  }
> = {
  en: {
    modeOn: 'Speaking Mode ON',
    modeOff: 'Answer in Speaking Mode',
    modeHint: 'Replies will be spoken aloud clearly in English.',
    sendSpeak: 'Answer in Voice',
    listen: 'Listen Answer',
    preparing: 'Preparing voice...',
    stop: 'Stop Voice',
    emergencyVoice:
      'Emergency alert. Your symptoms may need urgent medical care right now. Please call 108 or 112 immediately, or go to the nearest emergency hospital with a family member.',
    followUpPrefix: 'Please answer these questions:',
    possiblePrefix: 'Possible causes to discuss with a doctor:',
    homeCarePrefix: 'Simple home care:',
    medPrefix: 'Suggested medicines to confirm with a doctor first:',
    foodPrefix: 'Helpful food guidance:',
    doctorPrefix: 'Recommended specialist to visit:',
  },
  gu: {
    modeOn: 'બોલતો જવાબ ચાલુ છે',
    modeOff: 'બોલીને જવાબ સાંભળો',
    modeHint: 'જવાબ ગુજરાતીમાં સ્પષ્ટ રીતે બોલીને સંભળાવવામાં આવશે.',
    sendSpeak: 'બોલીને જવાબ આપો',
    listen: 'જવાબ સાંભળો',
    preparing: 'અવાજ તૈયાર થઈ રહ્યો છે...',
    stop: 'અવાજ બંધ કરો',
    emergencyVoice:
      'કટોકટીની ચેતવણી. તમારા લક્ષણો માટે તરત જ ડૉક્ટરની મદદ જરૂરી છે. કૃપા કરીને તરત જ 108 અથવા 112 પર ફોન કરો અથવા પરિવારના સભ્ય સાથે નજીકની હોસ્પિટલ જાઓ.',
    followUpPrefix: 'કૃપા કરીને આ પ્રશ્નોના જવાબ આપો:',
    possiblePrefix: 'ડૉક્ટર સાથે ચર્ચા કરવા માટેના સંભવિત કારણો:',
    homeCarePrefix: 'ઘરે રાખવાની સરળ કાળજી:',
    medPrefix: 'પહેલા ડૉક્ટરને પૂછીને લેવાની દવાઓ:',
    foodPrefix: 'ઉપયોગી ખોરાકની સલાહ:',
    doctorPrefix: 'કયા ડૉક્ટરને બતાવવું:',
  },
  hi: {
    modeOn: 'बोलने का मोड चालू है',
    modeOff: 'बोलकर जवाब सुनें',
    modeHint: 'जवाब हिंदी में साफ आवाज़ में बोलकर सुनाया जाएगा।',
    sendSpeak: 'बोलकर जवाब दें',
    listen: 'जवाब सुनें',
    preparing: 'आवाज़ तैयार हो रही है...',
    stop: 'आवाज़ रोकें',
    emergencyVoice:
      'आपातकालीन चेतावनी। आपके लक्षणों के लिए तुरंत डॉक्टर की मदद ज़रूरी हो सकती है। कृपया तुरंत 108 या 112 पर कॉल करें या परिवार के साथ नज़दीकी अस्पताल जाएं।',
    followUpPrefix: 'कृपया इन सवालों के जवाब दें:',
    possiblePrefix: 'डॉक्टर से चर्चा करने योग्य संभावित कारण:',
    homeCarePrefix: 'घर पर साधारण देखभाल:',
    medPrefix: 'पहले डॉक्टर से पूछकर लेने वाली दवाएं:',
    foodPrefix: 'मददगार भोजन सलाह:',
    doctorPrefix: 'किस डॉक्टर को दिखाएं:',
  },
};

function buildSpokenAnswerText(msg: ChatItem, language: Language): string {
  const ui = SPEAK_UI[language];
  const s = msg.structured;
  if (!s) return msg.text;
  if (s.stage === 'emergency') {
    return `${ui.emergencyVoice} ${s.reply || ''}`.trim();
  }
  const parts: string[] = [];
  if (msg.text) parts.push(msg.text);
  if (s.followUpQuestions && s.followUpQuestions.length > 0) {
    parts.push(`${ui.followUpPrefix} ${s.followUpQuestions.slice(0, 4).join('. ')}`);
  }
  if (s.stage === 'analysis') {
    if (s.possibleConditions?.length) {
      parts.push(
        `${ui.possiblePrefix} ${s.possibleConditions
          .slice(0, 2)
          .map((c) => c.name)
          .join(', ')}.`
      );
    }
    if (s.homeCare?.doList?.length) {
      parts.push(`${ui.homeCarePrefix} ${s.homeCare.doList.slice(0, 2).join('. ')}`);
    }
    if (s.suggestedMedicines?.length) {
      parts.push(
        `${ui.medPrefix} ${s.suggestedMedicines
          .slice(0, 2)
          .map((m) => m.name)
          .join(', ')}.`
      );
    }
    if (s.recommendedSpecialist) {
      parts.push(`${ui.doctorPrefix} ${s.recommendedSpecialist}.`);
    }
  }
  return parts.join(' ').trim().slice(0, 900);
}

export function AssistantView({
  language,
  timezone = 'Asia/Kolkata',
  onNavigate,
  onRefresh,
}: {
  language: Language;
  timezone?: string;
  onNavigate: (s: NavSection, specialtyHint?: string) => void;
  onRefresh: () => void;
}) {
  const t = T[language];
  const speakUi = SPEAK_UI[language];
  const notifCopy = NOTIF_TEXT[language];
  const text = AI_TEXT[language];
  const [bodyLocation, setBodyLocation] = useState('Knees / Legs');
  const [severity, setSeverity] = useState<'mild' | 'moderate' | 'severe'>('mild');
  const [duration, setDuration] = useState('');
  const [associated, setAssociated] = useState('');
  const [age, setAge] = useState('');
  const [riskFactors, setRiskFactors] = useState('');
  const [input, setInput] = useState('');
  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [actionBanner, setActionBanner] = useState<{ text: string; goReminders?: boolean } | null>(null);
  const [listening, setListening] = useState(false);
  const [speakingMode, setSpeakingMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('svayu_speaking_mode');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const [loadingAudioIdx, setLoadingAudioIdx] = useState<number | null>(null);
  const [stopRec, setStopRec] = useState<(() => void) | null>(null);
  const [photo, setPhoto] = useState<{ name: string; base64: string; mimeType: string } | null>(null);

  useEffect(() => {
    return () => {
      stopGeminiTTS();
    };
  }, []);

  // Medicine & nutrition schedule state
  const [medDraft, setMedDraft] = useState<MedScheduleDraft | null>(null);
  const [savingMedKey, setSavingMedKey] = useState<string | null>(null);
  const [addedMedKeys, setAddedMedKeys] = useState<Record<string, boolean>>({});
  const [savingMealKey, setSavingMealKey] = useState<string | null>(null);
  const [addedMealKeys, setAddedMealKeys] = useState<Record<string, boolean>>({});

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
      setActionBanner({
        text: `${medDraft.med.name} added to your medicine schedule at ${cleanTimes.join(', ')}. Remember to consult a doctor first.`,
        goReminders: true,
      });
      setMedDraft(null);
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add medicine to schedule.');
    } finally {
      setSavingMedKey(null);
    }
  };

  const applyNutritionMeals = async (msgIdx: number, meals: SuggestedNutritionMeal[], singleKey?: string) => {
    const busyKey = singleKey || `all:${msgIdx}`;
    setSavingMealKey(busyKey);
    setError('');
    try {
      await apiFetch('/api/reminders/diet/apply-suggestions', {
        method: 'POST',
        body: JSON.stringify({
          meals: meals.map((m) => ({
            mealType: m.mealType as MealReminderType,
            suggestedTime: m.suggestedTime,
            foodName: m.foodName,
            enabled: true,
          })),
        }),
      });
      setAddedMealKeys((prev) => {
        const next = { ...prev };
        for (const m of meals) next[`${msgIdx}:${m.mealType}`] = true;
        return next;
      });
      setActionBanner({
        text:
          meals.length === 1
            ? `${MEAL_LABELS[language]?.[meals[0].mealType] || meals[0].mealType} added to your nutrition timetable (${meals[0].suggestedTime}).`
            : `All ${meals.length} suggested meals added to your nutrition timetable.`,
        goReminders: true,
      });
      onRefresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update nutrition timetable.');
    } finally {
      setSavingMealKey(null);
    }
  };

  const handlePhotoSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const { base64, mimeType } = await fileToBase64(file);
      if (!mimeType.startsWith('image/')) {
        setError('Please select a JPG or PNG photo.');
        return;
      }
      setPhoto({ name: file.name, base64, mimeType });
      setError('');
    } catch {
      setError('Could not read image file.');
    }
  };

  const handleVoice = () => {
    stopGeminiTTS();
    setSpeakingIdx(null);
    setLoadingAudioIdx(null);
    if (listening && stopRec) {
      stopRec();
      setListening(false);
      return;
    }
    setError('');
    setListening(true);
    const stopper = startVoiceCapture(
      language,
      (transcript) => setInput((prev) => (prev ? `${prev} ${transcript}` : transcript)),
      () => setListening(false),
      (msg) => {
        setListening(false);
        setError(msg);
      }
    );
    if (!stopper) {
      setListening(false);
    } else {
      setStopRec(() => stopper);
    }
  };

  const speakMessage = async (idx: number, msg: ChatItem) => {
    if (speakingIdx === idx || loadingAudioIdx === idx) {
      stopGeminiTTS();
      setSpeakingIdx(null);
      setLoadingAudioIdx(null);
      return;
    }
    unlockTTSAudio();
    setError('');
    setSpeakingIdx(null);
    setLoadingAudioIdx(idx);
    const spokenText = buildSpokenAnswerText(msg, language);
    await playGeminiTTS(spokenText, language, {
      onStart: () => {
        setLoadingAudioIdx(null);
        setSpeakingIdx(idx);
      },
      onEnd: () => {
        setLoadingAudioIdx(null);
        setSpeakingIdx(null);
      },
      onError: (errMsg) => {
        setLoadingAudioIdx(null);
        setSpeakingIdx(null);
        setError(errMsg);
      },
    });
  };

  const sendMessage = async (forceAnalysis = false, overrideText?: string, forceSpeak = false) => {
    const text = (overrideText ?? input).trim() || (photo ? 'Please look at this photo carefully and ask relevant follow-up questions.' : '');
    if (!text) return;
    const shouldSpeak = speakingMode || forceSpeak;
    if (shouldSpeak) unlockTTSAudio();
    setError('');
    stopGeminiTTS();
    setSpeakingIdx(null);
    setLoadingAudioIdx(null);
    const labelText = photo ? `${text} [Photo: ${photo.name}]` : text;
    const nextHistory = [...messages, { role: 'user' as const, text: labelText }];
    const newAssistantIdx = nextHistory.length;
    setMessages(nextHistory);
    setInput('');
    const attached = photo;
    setPhoto(null);
    setLoading(true);
    try {
      const reply = await apiFetch<AssistantResponse>('/api/ai/assistant', {
        method: 'POST',
        body: JSON.stringify({
          language,
          message: text,
          bodyLocation,
          duration,
          severity,
          associatedSymptoms: associated,
          age: /^\d{1,3}$/.test(age) && Number(age) <= 120 ? Number(age) : undefined,
          riskFactors,
          history: nextHistory.slice(0, -1).map((m) => ({ role: m.role, text: m.text })),
          forceAnalysis,
          imageBase64: attached?.base64,
          mimeType: attached?.mimeType,
        }),
      });
      const assistantMsg: ChatItem = { role: 'assistant', text: reply.reply, structured: reply };
      setMessages((prev) => [...prev, assistantMsg]);
      if (reply.stage === 'analysis' || reply.stage === 'emergency') {
        onRefresh();
      }
      if (shouldSpeak) {
        void speakMessage(newAssistantIdx, assistantMsg);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI assistant');
    } finally {
      setLoading(false);
    }
  };

  const resetChat = () => {
    stopGeminiTTS();
    setSpeakingIdx(null);
    setLoadingAudioIdx(null);
    setMessages([]);
    setInput('');
    setDuration('');
    setAssociated('');
    setAge('');
    setRiskFactors('');
    setError('');
    setActionBanner(null);
    setMedDraft(null);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{t.assistant.title}</h1>
          <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{t.assistant.subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              const next = !speakingMode;
              setSpeakingMode(next);
              try {
                localStorage.setItem('svayu_speaking_mode', next ? '1' : '0');
              } catch {
                // ignore storage errors
              }
              if (next) {
                unlockTTSAudio();
              } else {
                stopGeminiTTS();
                setSpeakingIdx(null);
                setLoadingAudioIdx(null);
              }
            }}
            className={`min-h-[46px] px-4 py-2 rounded-xl border text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
              speakingMode
                ? 'bg-[#15803d] text-white border-[#15803d]'
                : 'bg-[#f0fdf4] text-[#15803d] border-[#15803d]/40 hover:bg-[#dcfce7]'
            }`}
          >
            <Volume2 className="w-5 h-5" />
            <span>{speakingMode ? speakUi.modeOn : speakUi.modeOff}</span>
          </button>
          {messages.length > 0 && (
            <button
              type="button"
              onClick={resetChat}
              className="min-h-[46px] px-4 py-2 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#112217] inline-flex items-center gap-2 hover:bg-[#f0fdf4] cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>{t.assistant.startFresh}</span>
            </button>
          )}
        </div>
      </div>

      {speakingMode && (
        <div className="rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 px-4 py-2.5 text-sm text-[#0e3a20] flex items-center gap-2.5">
          <Volume2 className="w-5 h-5 text-[#15803d] shrink-0" />
          <span>{speakUi.modeHint}</span>
        </div>
      )}

      {/* Step 1: Body Map & Simple Context */}
      <section className="rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-5">
        <h2 className="text-base font-semibold text-[#0e3a20]">{t.assistant.tapBody}</h2>
        <BodyDiagram selected={bodyLocation} onSelect={setBodyLocation} language={language} />

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#dce6df]">
          <div>
            <label className="block text-xs font-medium text-[#4b6353] mb-1.5">
              {t.assistant.durationLabel}
            </label>
            <input
              type="text"
              value={duration}
              onChange={(e) => setDuration(e.target.value)}
              placeholder="e.g., 2 days, 1 week"
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-sm focus:outline-none focus:border-[#15803d]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4b6353] mb-1.5">
              {t.assistant.associatedLabel}
            </label>
            <input
              type="text"
              value={associated}
              onChange={(e) => setAssociated(e.target.value)}
              placeholder="e.g., swelling, fever, cough"
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-sm focus:outline-none focus:border-[#15803d]"
            />
          </div>
          <div>
            <label htmlFor="assistant-age" className="block text-xs font-medium text-[#4b6353] mb-1.5">
              {text.age}
            </label>
            <input
              id="assistant-age"
              type="text"
              inputMode="numeric"
              maxLength={3}
              value={age}
              onChange={(e) => setAge(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-sm focus:outline-none focus:border-[#15803d]"
            />
          </div>
          <div>
            <label htmlFor="assistant-risks" className="block text-xs font-medium text-[#4b6353] mb-1.5">
              {text.riskFactors}
            </label>
            <input
              id="assistant-risks"
              type="text"
              maxLength={500}
              value={riskFactors}
              onChange={(e) => setRiskFactors(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3.5 text-sm focus:outline-none focus:border-[#15803d]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4b6353] mb-1.5">Severity</label>
            <div className="grid grid-cols-3 gap-1 p-1 bg-[#f0fdf4] rounded-xl border border-[#dce6df]">
              {(['mild', 'moderate', 'severe'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setSeverity(s)}
                  className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                    severity === s
                      ? s === 'severe'
                        ? 'bg-red-600 text-white'
                        : 'bg-[#15803d] text-white'
                      : 'text-[#4b6353] hover:text-[#112217]'
                  }`}
                >
                  {s === 'mild'
                    ? t.assistant.severityMild
                    : s === 'moderate'
                    ? t.assistant.severityModerate
                    : t.assistant.severitySevere}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Conversation Thread */}
      {messages.length > 0 && (
        <div className="space-y-4">
          {messages.map((msg, idx) => (
            <div
              key={idx}
              className={`rounded-2xl p-5 border ${
                msg.role === 'user'
                  ? 'bg-[#15803d] text-white border-[#15803d] ml-auto max-w-2xl'
                  : 'bg-white text-[#112217] border-[#dce6df] mr-auto max-w-4xl'
              }`}
            >
              {msg.structured?.stage === 'emergency' ? (
                <EmergencyBanner language={language} compact />
              ) : (
                <>
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2 text-xs font-medium opacity-80">
                      {msg.role === 'assistant' && <Stethoscope className="w-4 h-4 text-[#15803d]" />}
                      <span>{msg.role === 'assistant' ? 'Svayu AI' : bodyLocation}</span>
                    </div>
                    {msg.role === 'assistant' && (
                      <button
                        type="button"
                        onClick={() => void speakMessage(idx, msg)}
                        className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                          speakingIdx === idx
                            ? 'bg-[#15803d] text-white border-[#15803d]'
                            : 'bg-[#f0fdf4] text-[#15803d] border-[#15803d]/30 hover:bg-[#dcfce7]'
                        }`}
                      >
                        {loadingAudioIdx === idx ? (
                          <>
                            <Loader2 className="w-4 h-4 animate-spin" /> {speakUi.preparing}
                          </>
                        ) : speakingIdx === idx ? (
                          <>
                            <VolumeX className="w-4 h-4" /> {speakUi.stop}
                          </>
                        ) : (
                          <>
                            <Volume2 className="w-4 h-4" /> {speakUi.listen}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                  <p className="mt-2 text-sm sm:text-base leading-relaxed whitespace-pre-wrap">
                    {msg.text}
                  </p>
                </>
              )}

              {/* Follow-up questions stage */}
              {msg.structured?.followUpQuestions && msg.structured.followUpQuestions.length > 0 && (
                <div className="mt-4 pt-4 border-t border-[#dce6df] space-y-2">
                  <p className="text-xs font-semibold text-[#15803d]">
                    {text.answerThese}
                  </p>
                  <ul className="space-y-1.5 text-sm text-[#112217]">
                    {msg.structured.followUpQuestions.map((q, qi) => (
                      <li key={qi} className="flex items-start gap-2">
                        <span className="text-[#15803d] font-semibold tabular-nums">{qi + 1}.</span>
                        <span>{q}</span>
                      </li>
                    ))}
                  </ul>
                  <button
                    type="button"
                    onClick={() => sendMessage(true, 'Please provide structured guidance based on the details shared.')}
                    className="mt-3 min-h-[40px] px-4 py-2 rounded-xl bg-[#f0fdf4] border border-[#15803d]/30 text-sm font-medium text-[#15803d] hover:bg-[#dcfce7] cursor-pointer"
                  >
                    {t.assistant.getAnalysisNow}
                  </button>
                </div>
              )}

              {/* Full Educational Analysis Stage */}
              {msg.structured?.stage === 'analysis' && (
                <div className="mt-5 pt-5 border-t border-[#dce6df] space-y-5">
                  {msg.structured.possibleConditions.length > 0 && (
                    <div>
                      <h3 className="text-sm font-semibold text-[#0e3a20]">
                        {text.possible}
                      </h3>
                      <div className="mt-2 divide-y divide-[#dce6df]">
                        {msg.structured.possibleConditions.map((c, ci) => (
                          <div key={ci} className="py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-semibold text-[#112217]">{c.name}</p>
                              <p className="text-xs text-[#4b6353] mt-0.5">{c.why}</p>
                              {c.supportingSymptoms?.length > 0 && (
                                <p className="text-xs text-[#112217] mt-0.5">
                                  {text.supporting}: {c.supportingSymptoms.join(' · ')}
                                </p>
                              )}
                              {c.libraryId && (
                                <button
                                  type="button"
                                  onClick={() => onNavigate('library', c.libraryId)}
                                  className="mt-1 text-xs font-medium text-[#15803d] underline cursor-pointer"
                                >
                                  {text.readMore}
                                </button>
                              )}
                            </div>
                            <span
                              className={`text-xs font-medium shrink-0 ${
                                c.urgency === 'urgent'
                                  ? 'text-red-700'
                                  : c.urgency === 'soon'
                                  ? 'text-amber-700'
                                  : 'text-[#15803d]'
                              }`}
                            >
                              {text.urgency[c.urgency] ?? text.urgency.soon}
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div
                    className={`p-4 rounded-xl border ${
                      ['now', 'today'].includes(msg.structured.consultation.when)
                        ? 'border-red-200 bg-red-50'
                        : 'border-[#15803d]/30 bg-[#f0fdf4]'
                    }`}
                  >
                    <h4 className="text-sm font-semibold text-[#0e3a20]">
                      {text.doctorVisit}: {text.when[msg.structured.consultation.when]}
                    </h4>
                    {msg.structured.consultation.reason && (
                      <p className="mt-1 text-sm text-[#112217]">{msg.structured.consultation.reason}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    {(
                      [
                        [text.nextSteps, msg.structured.nextSteps],
                        [text.risks, msg.structured.riskIndicators],
                        [text.missing, msg.structured.missingInformation],
                      ] as const
                    )
                      .filter(([, items]) => items.length > 0)
                      .map(([title, items]) => (
                        <div key={title} className="p-4 rounded-xl border border-[#dce6df]">
                          <h4 className="text-sm font-semibold text-[#0e3a20]">{title}</h4>
                          <ul className="mt-2 space-y-1 text-sm text-[#112217] list-disc list-inside">
                            {items.map((item, i) => (
                              <li key={i}>{item}</li>
                            ))}
                          </ul>
                        </div>
                      ))}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                      <h4 className="text-sm font-semibold text-[#0e3a20]">{text.homeCare}</h4>
                      <ul className="mt-2 space-y-1 text-sm text-[#112217] list-disc list-inside">
                        {msg.structured.homeCare.doList.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                      <p className="mt-2 text-xs text-[#4b6353]">
                        {msg.structured.homeCare.hydrationAndRest}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl bg-[#f6faf7] border border-[#dce6df]">
                      <h4 className="text-sm font-semibold text-[#0e3a20]">{text.avoid}</h4>
                      <ul className="mt-2 space-y-1 text-sm text-[#112217] list-disc list-inside">
                        {msg.structured.homeCare.avoidList.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                        {msg.structured.warningSigns.map((item, i) => (
                          <li key={`w-${i}`} className="text-red-800">{item}</li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="p-4 rounded-xl border border-[#dce6df]">
                      <h4 className="text-xs font-semibold text-[#15803d]">
                        {text.evidence}
                      </h4>
                      <p className="mt-1.5 text-sm text-[#112217] leading-relaxed">
                        {msg.structured.treatmentSystems.evidenceSupported}
                      </p>
                    </div>
                    <div className="p-4 rounded-xl border border-[#dce6df] bg-[#fafafa]">
                      <h4 className="text-xs font-semibold text-[#4b6353]">
                        {text.traditional}
                      </h4>
                      <p className="mt-1.5 text-sm text-[#4b6353] leading-relaxed">
                        {msg.structured.treatmentSystems.traditionalLimitedEvidence}
                      </p>
                    </div>
                  </div>

                  {/* Suitable Medicines (Grounded on Reference Data + Doctor-First Notice) */}
                  {msg.structured.suggestedMedicines && msg.structured.suggestedMedicines.length > 0 && (
                    <div className="rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-4 sm:p-5 space-y-4">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <Pill className="w-5 h-5 text-[#15803d]" />
                          <h3 className="text-sm sm:text-base font-semibold text-[#0e3a20]">
                            {text.medicines}
                          </h3>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('reminders')}
                          className="text-xs font-semibold text-[#15803d] hover:underline inline-flex items-center gap-1 cursor-pointer"
                        >
                          <CalendarClock className="w-3.5 h-3.5" />
                          <span>{text.viewSchedule}</span>
                        </button>
                      </div>

                      <div className="rounded-xl bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-amber-900">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
                        <p className="leading-relaxed">
                          {text.doctorFirst}
                        </p>
                      </div>

                      <div className="space-y-3">
                        {msg.structured.suggestedMedicines.map((med, mi) => {
                          const medKey = `${idx}:${mi}`;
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
                                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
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
                    </div>
                  )}

                  {/* Food & Nutrition Suggestions (Grounded on Indian Food Database) */}
                  {msg.structured.suggestedNutrition &&
                    msg.structured.suggestedNutrition.meals &&
                    msg.structured.suggestedNutrition.meals.length > 0 && (
                      <div className="rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-4 sm:p-5 space-y-4">
                        <div className="flex flex-wrap items-start justify-between gap-3">
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <Utensils className="w-5 h-5 text-[#15803d]" />
                              <h3 className="text-sm sm:text-base font-semibold text-[#0e3a20]">
                                {text.food}
                              </h3>
                            </div>
                            {msg.structured.suggestedNutrition.summary && (
                              <p className="mt-1 text-xs text-[#4b6353] max-w-2xl">
                                {msg.structured.suggestedNutrition.summary}
                              </p>
                            )}
                          </div>
                          <button
                            type="button"
                            disabled={savingMealKey === `all:${idx}`}
                            onClick={() => applyNutritionMeals(idx, msg.structured!.suggestedNutrition.meals)}
                            className="min-h-[42px] px-4 rounded-xl bg-[#15803d] text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 hover:bg-[#166534] disabled:opacity-50 shrink-0 cursor-pointer"
                          >
                            {savingMealKey === `all:${idx}` ? (
                              <Loader2 className="w-4 h-4 animate-spin" />
                            ) : (
                              <CalendarClock className="w-4 h-4" />
                            )}
                            <span>{text.addAllMeals}</span>
                          </button>
                        </div>

                        {msg.structured.suggestedNutrition.avoidFoods.length > 0 && (
                          <p className="text-xs text-red-800 bg-red-50/70 border border-red-200/70 rounded-xl px-3 py-2">
                            <strong>{text.avoidFoods}</strong>{' '}
                            {msg.structured.suggestedNutrition.avoidFoods.join(' · ')}
                          </p>
                        )}

                        <div className="divide-y divide-[#dce6df] rounded-xl bg-white border border-[#dce6df] overflow-hidden">
                          {msg.structured.suggestedNutrition.meals.map((meal) => {
                            const mealKey = `${idx}:${meal.mealType}`;
                            const isAdded = Boolean(addedMealKeys[mealKey]);
                            return (
                              <div
                                key={mealKey}
                                className="p-3.5 sm:p-4 flex flex-wrap items-center justify-between gap-3"
                              >
                                <div className="min-w-0 flex-1 space-y-0.5">
                                  <p className="text-sm font-semibold text-[#0e3a20]">
                                    <span className="tabular-nums text-[#15803d] mr-2">{meal.suggestedTime}</span>
                                    {MEAL_LABELS[language]?.[meal.mealType] || meal.mealType}
                                  </p>
                                  <p className="text-sm text-[#112217]">{meal.foodName}</p>
                                  <p className="text-xs text-[#4b6353]">
                                    {meal.keyNutrients ? `${meal.keyNutrients} · ` : ''}
                                    {meal.reason}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  disabled={savingMealKey === mealKey}
                                  onClick={() => applyNutritionMeals(idx, [meal], mealKey)}
                                  className={`min-h-[38px] px-3.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer ${
                                    isAdded
                                      ? 'bg-[#dcfce7] text-[#15803d] border border-[#15803d]/30'
                                      : 'bg-white text-[#15803d] border border-[#15803d]/40 hover:bg-[#f0fdf4]'
                                  }`}
                                >
                                  {savingMealKey === mealKey ? (
                                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  ) : isAdded ? (
                                    <Check className="w-3.5 h-3.5" />
                                  ) : (
                                    <Plus className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isAdded ? text.added : text.addMeal}</span>
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}

                  <SourceList sources={msg.structured.sources ?? []} language={language} />

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <div className="text-sm text-[#112217]">
                      <span className="text-[#4b6353]">{text.tests}</span>{' '}
                      {msg.structured.recommendedTests.join(' · ') || text.askDoctor}
                      <br />
                      <span className="text-[#4b6353]">{text.specialist}</span>{' '}
                      <strong className="text-[#0e3a20]">{msg.structured.recommendedSpecialist}</strong>
                    </div>
                    {msg.structured.recommendedSpecialist && (
                      <button
                        type="button"
                        onClick={() => onNavigate('hospitals', msg.structured?.recommendedSpecialist)}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#15803d] text-white text-sm font-medium inline-flex items-center gap-2 hover:bg-[#166534] cursor-pointer"
                      >
                        <Building2 className="w-4 h-4" />
                        <span>{text.findHospitals}</span>
                      </button>
                    )}
                  </div>

                  {msg.structured.uncertainty && (
                    <p className="text-sm text-[#112217]">
                      <span className="font-semibold">{text.uncertainty}</span> {msg.structured.uncertainty}
                    </p>
                  )}
                  <p className="text-xs text-[#4b6353]">{msg.structured.disclaimer}</p>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Input Bar with Big Voice Button */}
      <section className="rounded-2xl bg-white border border-[#dce6df] p-4 space-y-3">
        {actionBanner && (
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm text-[#15803d] bg-[#f0fdf4] border border-[#15803d]/30 rounded-xl px-3.5 py-2.5">
            <span>{actionBanner.text}</span>
            {actionBanner.goReminders && (
              <button
                type="button"
                onClick={() => onNavigate('reminders')}
                className="min-h-[34px] px-3 rounded-lg bg-[#15803d] text-white text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <CalendarClock className="w-3.5 h-3.5" />
                <span>Open Reminders</span>
              </button>
            )}
          </div>
        )}
        {error && (
          <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
            {error}
          </p>
        )}
        {photo && (
          <div className="flex items-center justify-between gap-3 rounded-xl bg-[#f0fdf4] border border-[#dce6df] px-3 py-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <img src={photo.base64} alt="Attached symptom preview" className="w-10 h-10 rounded-lg object-cover shrink-0" />
              <span className="text-xs font-medium text-[#0e3a20] truncate">{photo.name}</span>
            </div>
            <button
              type="button"
              onClick={() => setPhoto(null)}
              aria-label="Remove attached photo"
              className="p-1.5 text-[#4b6353] hover:text-red-600 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
        <textarea
          rows={2}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              sendMessage(false);
            }
          }}
          placeholder={t.assistant.placeholder}
          className="w-full rounded-xl border border-[#dce6df] bg-[#f6faf7] p-3 text-sm sm:text-base focus:outline-none focus:border-[#15803d] resize-none"
        />
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleVoice}
              className={`min-h-[48px] px-5 py-2.5 rounded-xl font-medium text-sm inline-flex items-center gap-2 border transition-colors cursor-pointer ${
                listening
                  ? 'bg-red-600 text-white border-red-600'
                  : 'bg-[#f0fdf4] text-[#15803d] border-[#15803d]/30 hover:bg-[#dcfce7]'
              }`}
            >
              {listening ? <MicOff className="w-5 h-5" /> : <Mic className="w-5 h-5" />}
              <span>{listening ? t.listening : t.speak}</span>
            </button>

            <label className="min-h-[48px] px-4 py-2.5 rounded-xl font-medium text-sm inline-flex items-center gap-2 border border-[#dce6df] bg-white text-[#112217] hover:bg-[#f0fdf4] transition-colors cursor-pointer">
              <Camera className="w-5 h-5 text-[#15803d]" />
              <span>Photo</span>
              <input type="file" accept="image/*" onChange={handlePhotoSelect} className="hidden" />
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={loading || (!input.trim() && !photo)}
              onClick={() => sendMessage(false, undefined, true)}
              className="min-h-[48px] px-5 py-2.5 rounded-xl bg-[#f0fdf4] border border-[#15803d] text-[#15803d] font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#dcfce7] disabled:opacity-50 transition-colors cursor-pointer"
            >
              <Volume2 className="w-5 h-5" />
              <span>{speakUi.sendSpeak}</span>
            </button>

            <button
              type="button"
              disabled={loading || (!input.trim() && !photo)}
              onClick={() => sendMessage(false)}
              className="min-h-[48px] px-6 py-2.5 rounded-xl bg-[#15803d] text-white font-semibold text-sm inline-flex items-center gap-2 hover:bg-[#166534] disabled:opacity-50 transition-colors cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              <span>{t.assistant.send}</span>
            </button>
          </div>
        </div>
        <p className="text-xs text-[#4b6353]">{t.assistant.notDiagnosis}</p>
      </section>
    </div>
  );
}
