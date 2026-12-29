import {
  AlertCircle,
  CalendarClock,
  ClipboardPlus,
  FileText,
  Keyboard,
  Loader2,
  Mic,
  PanelRightClose,
  Pencil,
  RotateCcw,
  Stethoscope,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { apiFetch, fileToBase64 } from '../lib/api';
import { T } from '../lib/i18n';
import { playGeminiTTS, startVoiceCapture, stopGeminiTTS, unlockTTSAudio } from '../lib/speech';
import type { AssistantResponse, DashboardPayload, Language, MedicalReport, NavSection } from '../types';
import { AnswerCard } from './assistant/AnswerCard';
import { Composer, type VoiceNote } from './assistant/Composer';
import {
  type Attachment,
  type ChatItem,
  historyOf,
  messageOf,
  requestBody,
  soundsUrgent,
  type Turn,
} from './assistant/conversation';
import { detailLabels, hasDetails, type HealthDetails, NO_DETAILS } from './assistant/details';
import { HealthDetailsPanel } from './assistant/HealthDetailsPanel';
import { SPEAK_UI, spokenAnswer } from './assistant/spokenAnswer';
import { MIC_PROBLEMS, TEXT } from './assistant/text';

const NO_VOICE: VoiceNote = { phase: 'off', words: '', interim: '', sameProblem: true };
const MAX_FILE = 7 * 1024 * 1024; // What the server accepts, once the file is sent as text
const FILE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
const HEADER_BUTTON =
  'min-h-[44px] inline-flex items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition-colors cursor-pointer';

let lastId = 0;
const nextId = () => ++lastId;

export function AssistantView({
  language,
  timezone = 'Asia/Kolkata',
  data,
  onNavigate,
  onRefresh,
}: {
  language: Language;
  timezone?: string;
  data: Pick<DashboardPayload, 'profile' | 'symptomHistory' | 'medicines'>;
  onNavigate: (s: NavSection, hint?: string) => void;
  onRefresh: () => void;
}) {
  const t = T[language];
  const text = TEXT[language];
  const speakUi = SPEAK_UI[language];

  const [messages, setMessages] = useState<ChatItem[]>([]);
  const [topic, setTopic] = useState(0);
  const [loading, setLoading] = useState<'' | 'report' | 'answer'>('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Typed text, spoken words and health details are three separate things. None of them ever fills in another.
  const [draft, setDraft] = useState('');
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [voice, setVoice] = useState<VoiceNote>(NO_VOICE);
  const [details, setDetails] = useState<HealthDetails>(NO_DETAILS);
  /** The details the patient agreed to send. Choices in the panel do nothing until then. */
  const [confirmed, setConfirmed] = useState<HealthDetails | null>(null);

  const [panelOpen, setPanelOpen] = useState(true); // Beside the conversation, on wide screens
  const [drawerOpen, setDrawerOpen] = useState(false); // Over it, on narrow ones

  const [speakingMode, setSpeakingMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('svayu_speaking_mode');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [audio, setAudio] = useState<{ id: number; state: 'preparing' | 'playing' } | null>(null);

  const boxRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const threadEnd = useRef<HTMLDivElement>(null);
  const detailsOpener = useRef<HTMLElement | null>(null);
  const stopRec = useRef<(() => void) | null>(null);
  const voiceSession = useRef(0); // Words that arrive late from an earlier recording are ignored
  const listening = useRef(false); // For replies that arrive while the patient is speaking
  const chat = useRef(0); // A reply to a conversation that was closed is dropped

  useEffect(
    () => () => {
      chat.current += 1;
      voiceSession.current += 1;
      stopRec.current?.();
      stopGeminiTTS();
    },
    [],
  );

  const newest = messages[messages.length - 1];
  useEffect(() => {
    if (!newest) return;
    // A reply is read from its first line; the patient's own message is followed by the waiting line
    const node = newest.role === 'assistant' ? document.getElementById(`message-${newest.id}`) : threadEnd.current;
    node?.scrollIntoView({ block: newest.role === 'assistant' ? 'start' : 'end' });
  }, [newest?.id]);

  useEffect(() => {
    if (!drawerOpen) return;
    document.getElementById('close-health-details')?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && closeDetails();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [drawerOpen]);

  const openDetails = () => {
    if (window.matchMedia('(min-width: 1280px)').matches) return setPanelOpen(true);
    detailsOpener.current = document.activeElement as HTMLElement | null;
    setDrawerOpen(true);
  };
  function closeDetails() {
    if (window.matchMedia('(min-width: 1280px)').matches) setPanelOpen(false);
    setDrawerOpen(false);
    detailsOpener.current?.focus();
    detailsOpener.current = null;
  }

  // ---------- Reading aloud ----------
  const silence = () => {
    stopGeminiTTS();
    setAudio(null);
  };
  const readAloud = async (item: ChatItem) => {
    unlockTTSAudio();
    setAudio({ id: item.id, state: 'preparing' });
    await playGeminiTTS(spokenAnswer(item, language), language, {
      onStart: () => setAudio({ id: item.id, state: 'playing' }),
      onEnd: () => setAudio(null),
      onError: (message) => {
        setAudio(null);
        setError(message);
      },
    });
  };
  const toggleSpeaking = () => {
    const next = !speakingMode;
    setSpeakingMode(next);
    try {
      localStorage.setItem('svayu_speaking_mode', next ? '1' : '0');
    } catch {
      // storage unavailable
    }
    if (next) unlockTTSAudio();
    else silence();
  };

  // ---------- Speaking ----------
  const endRecording = () => {
    voiceSession.current += 1;
    stopRec.current?.();
    stopRec.current = null;
    listening.current = false;
  };
  const record = () => {
    endRecording();
    silence(); // Otherwise the microphone would hear the AI
    setError('');
    const session = voiceSession.current;
    const current = () => session === voiceSession.current;
    const inTopic = messages.filter((m) => m.topic === topic && !m.failed);
    const last = inTopic[inTopic.length - 1];
    // Words spoken after a finished assessment may be about something else, so that is assumed unless the patient says otherwise
    const sameProblem = last ? last.role === 'user' || Boolean(last.report) || last.answer?.stage === 'followup' : true;
    let heard = '';
    const finish = (problem = '') => {
      if (!current()) return;
      listening.current = false;
      stopRec.current = null;
      voiceSession.current += 1; // Only the first ending counts
      setVoice(heard ? { phase: 'review', words: heard, interim: '', sameProblem } : NO_VOICE);
      if (problem || !heard) setError(problem || text.nothingHeard);
    };
    listening.current = true;
    setVoice({ phase: 'listening', words: '', interim: '', sameProblem });
    stopRec.current = startVoiceCapture(
      language,
      (words) => {
        if (current()) heard = words.slice(0, 2000);
      },
      () => finish(),
      (message, code) => {
        const known = MIC_PROBLEMS[language][code === 'service-not-allowed' ? 'not-allowed' : code];
        finish(code === 'no-speech' ? '' : known ?? message);
      },
      (live) => {
        if (current()) setVoice((v) => ({ ...v, words: live.final, interim: live.interim }));
      },
    );
  };
  const changeVoice = (change: Partial<VoiceNote> | null) => {
    if (change) return setVoice((v) => ({ ...v, ...change }));
    endRecording();
    setVoice(NO_VOICE);
  };

  // ---------- Sending ----------
  const send = async (turn: Turn, inTopic: number, again?: ChatItem) => {
    if (loading) return;
    const session = chat.current;
    const open = () => session === chat.current;
    if (speakingMode) unlockTTSAudio(); // Must happen while the tap is being handled
    silence();
    setError('');
    setNotice('');
    setTopic(inTopic);

    const past = messages.filter((m) => m.id !== again?.id);
    const history = historyOf(past, inTopic, language, turn.mode);
    const mine: ChatItem = {
      id: again?.id ?? nextId(),
      role: 'user',
      topic: inTopic,
      text: messageOf(turn, language) || (turn.attachment ? `${text.addedReport} ${turn.attachment.name}` : ''),
      turn,
    };
    setMessages([...past, mine]);

    let reply: ChatItem | null = null;
    try {
      let pending = turn;
      if (turn.attachment?.kind === 'report') {
        const { base64, mimeType, name } = turn.attachment;
        setLoading('report');
        const { report } = await apiFetch<{ report: MedicalReport }>('/api/ai/report-analyze', {
          method: 'POST',
          body: JSON.stringify({ language, fileName: name, mimeType, fileBase64: base64 }),
        });
        onRefresh();
        if (!open()) return;
        reply = { id: nextId(), role: 'assistant', topic: inTopic, text: report.aiExplanation, report };
        const read = reply;
        setMessages((all) => [...all, read]);
        history.push(...historyOf([read], inTopic, language, turn.mode));
        // The report is saved now, so sending the question again must not save it twice
        pending = { ...turn, attachment: null };
        setMessages((all) => all.map((m) => (m.id === mine.id ? { ...m, turn: { ...pending } } : m)));
      }
      if (messageOf(pending, language)) {
        setLoading('answer');
        const answer = await apiFetch<AssistantResponse>('/api/ai/assistant', {
          method: 'POST',
          body: JSON.stringify(requestBody(pending, history, language)),
        });
        if (answer.recordId) onRefresh();
        if (!open()) return;
        const answered: ChatItem = { id: nextId(), role: 'assistant', topic: inTopic, text: answer.reply, answer };
        reply = answered;
        setMessages((all) => [...all, answered]);
      }
    } catch (err) {
      if (!open()) return;
      setError(err instanceof Error ? err.message : 'Unable to reach the AI assistant');
      setMessages((all) => all.map((m) => (m.id === mine.id ? { ...m, failed: true } : m)));
    } finally {
      if (open()) setLoading('');
    }
    // Never over the patient's own voice
    if (reply && speakingMode && !listening.current) void readAloud(reply);
  };

  const sendTyped = (withDetails = confirmed, detailsAlone = false) => {
    const words = draft.trim();
    if (loading || (!words && !attachment && !detailsAlone)) return;
    const turn: Turn = { mode: 'manual', words, details: withDetails, attachment };
    // An emergency is answered at once, and the report waits in the box
    const reportWaits =
      attachment?.kind === 'report' && soundsUrgent(turn, historyOf(messages, topic, language, 'manual'), language);
    if (reportWaits) turn.attachment = null;
    else setAttachment(null);
    setDraft('');
    void send(turn, topic);
  };
  const sendSpoken = () => {
    const words = voice.words.trim();
    if (loading || voice.phase !== 'review' || !words) return;
    setVoice(NO_VOICE);
    const another = !voice.sameProblem && messages.length > 0;
    if (another && confirmed) {
      // Details sent for the last problem must not follow into this one
      setDetails(NO_DETAILS);
      setConfirmed(null);
    }
    void send({ mode: 'voice', words, details: null, attachment: null }, another ? topic + 1 : topic);
  };
  const analyseNow = () => {
    const asked = [...messages].reverse().find((m) => m.role === 'user' && !m.failed);
    const mode = asked?.turn?.mode ?? 'manual';
    void send(
      {
        mode,
        words: t.assistant.getAnalysisNow,
        details: mode === 'manual' ? confirmed : null,
        attachment: null,
        forceAnalysis: true,
      },
      topic,
    );
  };
  const confirmDetails = () => setConfirmed(hasDetails(details) ? details : null);
  const askWithDetails = () => {
    confirmDetails();
    if (drawerOpen) closeDetails();
    sendTyped(details, true);
  };

  const editFailed = (item: ChatItem) => {
    if (!item.turn) return;
    const { words, attachment: file } = item.turn;
    setMessages((all) => all.filter((m) => m.id !== item.id));
    setError('');
    if (words) setDraft((now) => [now.trim(), words].filter(Boolean).join('\n'));
    if (file) setAttachment((now) => now ?? file);
    boxRef.current?.focus();
  };

  const pickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // So that the same file can be chosen again
    if (!file) return;
    if (!FILE_TYPES.includes(file.type)) return setError(text.badFile);
    if (file.size > MAX_FILE) return setError(text.bigFile);
    try {
      const { base64, mimeType } = await fileToBase64(file);
      setAttachment({ name: file.name, base64, mimeType, kind: mimeType === 'application/pdf' ? 'report' : 'photo' });
      setError('');
    } catch {
      setError(text.unreadable);
    }
  };

  const startAgain = () => {
    chat.current += 1;
    silence();
    changeVoice(null);
    setMessages([]);
    setTopic(0);
    setLoading('');
    setDraft('');
    setAttachment(null);
    setDetails(NO_DETAILS);
    setConfirmed(null);
    setError('');
    setNotice('');
  };

  const included = confirmed ? detailLabels(confirmed, language) : [];
  const welcome = [
    { icon: Keyboard, title: text.type, hint: text.typeHint, onClick: () => boxRef.current?.focus() },
    { icon: Mic, title: text.speak, hint: text.speakHint, onClick: record },
    { icon: Upload, title: text.upload, hint: text.uploadHint, onClick: () => fileRef.current?.click() },
  ];

  return (
    <div className="xl:flex xl:items-start xl:gap-5">
      <div className="flex min-w-0 flex-1 flex-col min-h-[calc(100dvh-116px)] lg:min-h-dvh">
        <header className="z-20 flex items-center justify-between gap-3 border-b border-[#dce6df] bg-[#f6faf7]/95 py-3 backdrop-blur-md lg:sticky lg:top-0">
          <div className="flex min-w-0 items-center gap-3">
            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-[#15803d] text-white">
              <Stethoscope className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <h1 className="text-lg font-bold leading-tight text-[#0e3a20] sm:text-xl">{t.assistant.title}</h1>
              <p className="mt-0.5 truncate text-xs text-[#4b6353]">
                <strong className="font-semibold text-[#15803d]">Svayu AI</strong> · {text.tagline}
              </p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              aria-pressed={speakingMode}
              aria-label={speakingMode ? speakUi.modeOn : speakUi.modeOff}
              title={speakUi.modeHint}
              onClick={toggleSpeaking}
              className={`${HEADER_BUTTON} ${
                speakingMode ? 'border-[#15803d]/40 bg-[#dcfce7] text-[#166534]' : 'border-[#dce6df] bg-white text-[#4b6353] hover:bg-[#f0fdf4]'
              }`}
            >
              {speakingMode ? <Volume2 className="h-4 w-4" /> : <VolumeX className="h-4 w-4" />}
              <span className="hidden md:inline">{speakingMode ? speakUi.modeOn : speakUi.modeOff}</span>
            </button>
            {messages.length > 0 && (
              <button
                type="button"
                onClick={startAgain}
                aria-label={t.assistant.startFresh}
                title={t.assistant.startFresh}
                className={`${HEADER_BUTTON} border-[#dce6df] bg-white text-[#112217] hover:bg-[#f0fdf4]`}
              >
                <RotateCcw className="h-4 w-4" />
                <span className="hidden sm:inline">{t.assistant.startFresh}</span>
              </button>
            )}
            <button
              type="button"
              onClick={panelOpen ? closeDetails : openDetails}
              aria-label={panelOpen ? text.hide : text.show}
              title={panelOpen ? text.hide : text.show}
              className={`hidden xl:inline-flex min-h-[44px] items-center rounded-xl border border-[#dce6df] bg-white px-3 text-[#4b6353] hover:bg-[#f0fdf4] cursor-pointer`}
            >
              {panelOpen ? <PanelRightClose className="h-4 w-4" /> : <ClipboardPlus className="h-4 w-4" />}
            </button>
          </div>
        </header>

        <div className="flex-1 py-5">
          {messages.length === 0 ? (
            <section className="mx-auto max-w-3xl rounded-3xl border border-[#dce6df] bg-white p-5 shadow-[0_1px_3px_rgba(14,58,32,0.06)] sm:p-8">
              <h2 className="text-2xl font-bold text-[#0e3a20] sm:text-3xl">{text.hello}</h2>
              <p className="mt-2 max-w-xl text-sm leading-relaxed text-[#4b6353] sm:text-base">{text.helloHint}</p>
              <div className="mt-6 grid gap-3 sm:grid-cols-3">
                {welcome.map(({ icon: Icon, title, hint, onClick }) => (
                  <button
                    key={title}
                    type="button"
                    onClick={onClick}
                    className="flex items-center gap-3.5 rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-4 text-left transition-colors hover:border-[#15803d] hover:bg-[#f0fdf4] cursor-pointer sm:flex-col sm:items-start"
                  >
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#dcfce7] text-[#15803d]">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span>
                      <span className="block text-base font-semibold text-[#0e3a20]">{title}</span>
                      <span className="mt-0.5 block text-sm text-[#4b6353]">{hint}</span>
                    </span>
                  </button>
                ))}
              </div>
              <p className="mt-5 text-sm text-[#4b6353]">
                {text.optional}{' '}
                <button type="button" onClick={openDetails} className="min-h-[32px] font-semibold text-[#15803d] underline cursor-pointer xl:hidden">
                  {text.show}
                </button>
              </p>
            </section>
          ) : (
            <ol className="mx-auto max-w-3xl space-y-5">
              {messages.map((msg, i) => (
                <li key={msg.id} id={`message-${msg.id}`} className="scroll-mt-20 lg:scroll-mt-24">
                  {i > 0 && messages[i - 1].topic !== msg.topic && (
                    <p className="mb-5 flex items-center gap-3 text-xs font-medium text-[#4b6353]">
                      <span className="h-px flex-1 bg-[#dce6df]" /> {text.newProblem} <span className="h-px flex-1 bg-[#dce6df]" />
                    </p>
                  )}
                  {msg.role === 'user' ? (
                    <div className="ml-auto flex w-fit max-w-[88%] flex-col items-end gap-1.5 sm:max-w-[75%]" data-role="user">
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-[#4b6353]">
                        {msg.turn?.mode === 'voice' && <Mic className="h-3 w-3" />}
                        {msg.turn?.mode === 'voice' ? text.spoken : text.you}
                      </span>
                      <div className={`rounded-3xl rounded-tr-md px-4 py-3 text-white ${msg.failed ? 'bg-[#4b6353]' : 'bg-[#15803d]'}`}>
                        {msg.turn?.attachment?.mimeType.startsWith('image/') && (
                          <img src={msg.turn.attachment.base64} alt={msg.turn.attachment.name} className="mb-2 max-h-48 rounded-2xl object-cover" />
                        )}
                        {msg.turn?.attachment?.mimeType === 'application/pdf' && msg.turn.words && (
                          <span className="mb-2 flex items-center gap-2 text-sm font-medium">
                            <FileText className="h-4 w-4 shrink-0" /> <span className="min-w-0 break-all">{msg.turn.attachment.name}</span>
                          </span>
                        )}
                        <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">{msg.text}</p>
                      </div>
                      {msg.turn?.words && msg.turn.details && (
                        <p className="text-right text-xs text-[#4b6353]">{detailLabels(msg.turn.details, language).join(' · ')}</p>
                      )}
                      {msg.failed && (
                        <div className="flex flex-wrap items-center justify-end gap-2 text-xs font-semibold">
                          <span className="inline-flex items-center gap-1 text-red-700">
                            <AlertCircle className="h-3.5 w-3.5" /> {text.notSent}
                          </span>
                          <button
                            type="button"
                            disabled={Boolean(loading)}
                            onClick={() => msg.turn && void send(msg.turn, msg.topic, msg)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#dce6df] bg-white px-3 hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
                          >
                            <RotateCcw className="h-3.5 w-3.5" /> {text.tryAgain}
                          </button>
                          <button
                            type="button"
                            disabled={Boolean(loading)}
                            onClick={() => editFailed(msg)}
                            className="min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#dce6df] bg-white px-3 hover:bg-[#f0fdf4] disabled:opacity-50 cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" /> {text.edit}
                          </button>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="flex gap-3" data-role="assistant">
                      <span className="mt-1 hidden h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#dcfce7] text-[#15803d] sm:grid">
                        <Stethoscope className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1 rounded-3xl rounded-tl-md border border-[#dce6df] bg-white p-4 shadow-[0_1px_3px_rgba(14,58,32,0.06)] sm:p-5">
                        <p className="mb-2 text-xs font-semibold text-[#15803d]">Svayu AI</p>
                        <AnswerCard
                          item={msg}
                          language={language}
                          timezone={timezone}
                          audio={audio?.id === msg.id ? audio.state : 'off'}
                          canListen={voice.phase !== 'listening'}
                          busy={Boolean(loading)}
                          latest={i === messages.length - 1}
                          onListen={() => (audio?.id === msg.id ? silence() : void readAloud(msg))}
                          onAnalyseNow={analyseNow}
                          onNavigate={onNavigate}
                          onRefresh={onRefresh}
                          onError={setError}
                          onSaved={(message) => {
                            setNotice(message);
                            onRefresh();
                          }}
                        />
                      </div>
                    </div>
                  )}
                </li>
              ))}
              {loading && (
                <li role="status" className="flex items-center gap-2.5 text-sm text-[#4b6353] sm:pl-12">
                  <Loader2 className="h-4 w-4 animate-spin text-[#15803d]" />
                  {loading === 'report' ? text.readingReport : text.thinking}
                </li>
              )}
            </ol>
          )}
          <div ref={threadEnd} className="scroll-mb-56" />
        </div>

        <div className="sticky bottom-[60px] z-20 -mx-1 bg-gradient-to-t from-[#f6faf7] from-85% to-transparent px-1 pb-2 pt-4 lg:bottom-0">
          <div className="mx-auto max-w-3xl space-y-2">
            {notice && (
              <div role="status" className="flex items-center gap-2 rounded-2xl border border-[#15803d]/30 bg-[#f0fdf4] py-1.5 pl-4 pr-1.5 text-sm text-[#166534]">
                <span className="flex-1">{notice}</span>
                <button type="button" onClick={() => onNavigate('reminders')} className="min-h-[36px] inline-flex items-center gap-1 rounded-lg px-2 text-xs font-semibold underline cursor-pointer">
                  <CalendarClock className="h-3.5 w-3.5" /> {t.nav.reminders}
                </button>
                <button type="button" onClick={() => setNotice('')} aria-label={text.cancel} className="grid h-9 w-9 shrink-0 place-items-center cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            {error && (
              <div role="alert" className="flex items-center gap-2 rounded-2xl border border-red-200 bg-red-50 py-1.5 pl-4 pr-1.5 text-sm text-red-800">
                <span className="flex-1">{error}</span>
                <button type="button" onClick={() => setError('')} aria-label={text.cancel} className="grid h-9 w-9 shrink-0 place-items-center cursor-pointer">
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}
            <Composer
              language={language}
              boxRef={boxRef}
              draft={draft}
              attachment={attachment}
              voice={voice}
              loading={Boolean(loading)}
              hasConversation={messages.some((m) => m.role === 'assistant')}
              included={included}
              detailsChanged={detailLabels(details, language).join() !== included.join()}
              onDraft={setDraft}
              onPickFile={() => fileRef.current?.click()}
              onAttachment={setAttachment}
              onSend={() => sendTyped()}
              onRecord={record}
              onStop={() => stopRec.current?.()} // The last words still arrive before the recording ends
              onVoice={changeVoice}
              onSendVoice={sendSpoken}
              onVoiceToDraft={() => {
                setDraft((now) => [now.trim(), voice.words.trim()].filter(Boolean).join(' '));
                setVoice(NO_VOICE);
              }}
              onUseDetails={confirmDetails}
              onRemoveDetails={() => {
                setDetails(NO_DETAILS);
                setConfirmed(null);
              }}
              onOpenDetails={openDetails}
            />
            <p className="px-2 text-center text-[11px] leading-snug text-[#4b6353]">
              {t.assistant.notDiagnosis}{' '}
              <a href="tel:108" className="font-semibold text-red-700 whitespace-nowrap">
                {text.callNow}
              </a>
            </p>
          </div>
        </div>
      </div>

      <input ref={fileRef} type="file" accept={FILE_TYPES.join(',')} onChange={pickFile} className="hidden" aria-hidden="true" tabIndex={-1} />

      {drawerOpen && <div className="fixed inset-0 z-50 bg-black/50 xl:hidden" onClick={closeDetails} />}
      <aside
        aria-label={text.panelTitle}
        className={`${
          drawerOpen
            ? 'fixed inset-x-0 bottom-0 z-50 flex h-[88dvh] sm:inset-y-0 sm:left-auto sm:right-0 sm:h-dvh sm:w-[420px]'
            : 'hidden'
        } ${panelOpen ? 'xl:sticky xl:inset-auto xl:top-0 xl:z-auto xl:flex xl:h-dvh xl:w-[360px] xl:shrink-0 xl:py-4' : 'xl:hidden'}`}
      >
        <HealthDetailsPanel
          language={language}
          details={details}
          data={data}
          busy={Boolean(loading) || voice.phase === 'listening'}
          onChange={(change) => setDetails((d) => ({ ...d, ...change }))}
          onClear={() => {
            setDetails(NO_DETAILS);
            setConfirmed(null);
          }}
          onAsk={askWithDetails}
          onClose={closeDetails}
          onEditProfile={() => onNavigate('profile')}
        />
      </aside>
    </div>
  );
}
