import { ClipboardPlus, FileText, Loader2, Mic, Paperclip, RotateCcw, Send, Square, X } from 'lucide-react';
import { useEffect, type RefObject } from 'react';
import { T } from '../../lib/i18n';
import type { Language } from '../../types';
import type { Attachment } from './conversation';
import { TEXT } from './text';

export interface VoiceNote {
  phase: 'off' | 'listening' | 'review';
  /** Words the browser is sure of. Only these can be sent. */
  words: string;
  /** Words it may still change, shown while listening and never kept. */
  interim: string;
  /** Whether the words belong to the conversation so far. */
  sameProblem: boolean;
}

const SMALL =
  'min-h-[40px] inline-flex items-center gap-1.5 rounded-xl border border-[#dce6df] bg-white px-3 text-xs font-semibold text-[#112217] hover:bg-[#f0fdf4] cursor-pointer';
const ICON = 'grid h-11 w-11 shrink-0 place-items-center rounded-xl transition-colors disabled:opacity-40 cursor-pointer';
const SEND = `${ICON} bg-[#15803d] text-white hover:bg-[#166534] disabled:cursor-not-allowed`;

export function Composer({
  language,
  boxRef,
  draft,
  attachment,
  voice,
  loading,
  hasConversation,
  included,
  detailsChanged,
  onDraft,
  onPickFile,
  onAttachment,
  onSend,
  onRecord,
  onStop,
  onVoice,
  onSendVoice,
  onVoiceToDraft,
  onUseDetails,
  onRemoveDetails,
  onOpenDetails,
}: {
  language: Language;
  boxRef: RefObject<HTMLTextAreaElement | null>;
  draft: string;
  attachment: Attachment | null;
  voice: VoiceNote;
  loading: boolean;
  hasConversation: boolean;
  /** The confirmed health details, in words. */
  included: string[];
  detailsChanged: boolean;
  onDraft: (text: string) => void;
  onPickFile: () => void;
  onAttachment: (attachment: Attachment | null) => void;
  onSend: () => void;
  onRecord: () => void;
  onStop: () => void;
  onVoice: (voice: Partial<VoiceNote> | null) => void;
  onSendVoice: () => void;
  onVoiceToDraft: () => void;
  onUseDetails: () => void;
  onRemoveDetails: () => void;
  onOpenDetails: () => void;
}) {
  const text = TEXT[language];

  // The box grows with the message
  useEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    box.style.height = '';
    if (draft) box.style.height = `${Math.min(box.scrollHeight, 160)}px`;
  }, [boxRef, draft, voice.phase]);

  if (voice.phase !== 'off') {
    const listening = voice.phase === 'listening';
    return (
      <div className="rounded-3xl border border-[#15803d]/40 bg-white p-4 shadow-[0_4px_20px_rgba(14,58,32,0.08)] space-y-3" data-voice={voice.phase}>
        <div className="flex items-center justify-between gap-3">
          <p role="status" className={`inline-flex items-center gap-2 text-sm font-semibold ${listening ? 'text-red-700' : 'text-[#0e3a20]'}`}>
            {listening && <span aria-hidden="true" className="h-2.5 w-2.5 rounded-full bg-red-600 animate-pulse" />}
            {listening ? text.recording : text.checkWords}
          </p>
          <button type="button" onClick={() => onVoice(null)} className={SMALL}>
            <X className="h-3.5 w-3.5" /> {text.cancel}
          </button>
        </div>

        {listening ? (
          <div className="flex items-end gap-3">
            <p aria-live="polite" className="min-h-[52px] max-h-40 flex-1 overflow-y-auto break-words text-base leading-relaxed" data-live-transcript>
              {voice.words} <span className="text-[#4b6353] italic">{voice.interim}</span>
              {!voice.words && !voice.interim && <span className="text-[#4b6353]">{text.recordingHint}</span>}
            </p>
            <button
              type="button"
              onClick={onStop}
              className="min-h-[44px] inline-flex shrink-0 items-center gap-2 rounded-xl bg-red-600 px-4 text-sm font-semibold text-white hover:bg-red-700 cursor-pointer"
            >
              <Square className="h-3.5 w-3.5 fill-current" /> {text.stop}
            </button>
          </div>
        ) : (
          <>
            <textarea
              id="voice-transcript"
              aria-label={text.checkWords}
              rows={3}
              maxLength={2000}
              value={voice.words}
              onChange={(e) => onVoice({ words: e.target.value })}
              className="w-full resize-none rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-3 text-base leading-relaxed focus:outline-none focus:border-[#15803d]"
            />
            {hasConversation && (
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-[#dce6df] bg-[#f0fdf4] p-1">
                {[true, false].map((same) => (
                  <button
                    key={String(same)}
                    type="button"
                    aria-pressed={voice.sameProblem === same}
                    onClick={() => onVoice({ sameProblem: same })}
                    className={`min-h-[40px] rounded-lg px-2 text-xs font-semibold cursor-pointer ${
                      voice.sameProblem === same ? 'bg-white text-[#15803d] shadow-sm' : 'text-[#4b6353]'
                    }`}
                  >
                    {same ? text.sameProblem : text.otherProblem}
                  </button>
                ))}
              </div>
            )}
            <div className="flex items-end justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={onRecord} className={SMALL}>
                  <RotateCcw className="h-3.5 w-3.5" /> {text.recordAgain}
                </button>
                <button type="button" onClick={onVoiceToDraft} className={SMALL}>
                  {text.addToTyped}
                </button>
              </div>
              <button type="button" disabled={loading || !voice.words.trim()} onClick={onSendVoice} aria-label={T[language].assistant.send} className={SEND}>
                {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
              </button>
            </div>
            <p className="text-xs text-[#4b6353]">{text.onlySpoken}</p>
          </>
        )}
        {draft.trim() && (
          <p className="truncate text-xs text-[#4b6353]">
            {text.typedKept} “{draft.trim()}”
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {detailsChanged && (
        <div className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 py-1.5 pl-4 pr-1.5 text-xs text-amber-900">
          <span>{text.notIncluded}</span>
          <button type="button" onClick={onUseDetails} className={`${SMALL} shrink-0`}>
            {text.useThese}
          </button>
        </div>
      )}
      <div className="rounded-3xl border border-[#dce6df] bg-white p-2 shadow-[0_4px_20px_rgba(14,58,32,0.08)] transition-colors focus-within:border-[#15803d]">
        {included.length > 0 && (
          <div className="flex items-center gap-2 px-2 pb-1">
            <p className="min-w-0 flex-1 truncate text-xs text-[#4b6353]" title={included.join(' · ')}>
              {text.included} <strong className="font-semibold text-[#166534]">{included.join(' · ')}</strong>
            </p>
            <button type="button" onClick={onRemoveDetails} aria-label={text.removeDetails} className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-[#4b6353] hover:text-red-700 cursor-pointer">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}
        {attachment && (
          <div className="mb-1.5 space-y-2 rounded-2xl border border-[#dce6df] bg-[#f6faf7] p-2">
            <div className="flex items-center gap-2.5">
              {attachment.mimeType.startsWith('image/') ? (
                <img src={attachment.base64} alt="" className="h-11 w-11 shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-[#dcfce7] text-[#15803d]">
                  <FileText className="h-5 w-5" />
                </span>
              )}
              <span className="min-w-0 flex-1 truncate text-sm font-medium">{attachment.name}</span>
              <button type="button" onClick={() => onAttachment(null)} aria-label={text.removeFile} className={`${ICON} text-[#4b6353] hover:text-red-700`}>
                <X className="h-4 w-4" />
              </button>
            </div>
            {attachment.mimeType.startsWith('image/') && (
              <div className="grid grid-cols-2 gap-2">
                {(['photo', 'report'] as const).map((kind) => (
                  <button
                    key={kind}
                    type="button"
                    aria-pressed={attachment.kind === kind}
                    onClick={() => onAttachment({ ...attachment, kind })}
                    className={`min-h-[40px] rounded-xl border px-2 text-xs font-semibold cursor-pointer ${
                      attachment.kind === kind ? 'border-[#15803d] bg-[#dcfce7] text-[#166534]' : 'border-[#dce6df] bg-white text-[#4b6353]'
                    }`}
                  >
                    {kind === 'photo' ? text.isPhoto : text.isReport}
                  </button>
                ))}
              </div>
            )}
            {attachment.kind === 'report' && <p className="px-1 text-xs text-[#4b6353]">{text.reportNote}</p>}
          </div>
        )}
        {/* On a phone the text gets a row of its own */}
        <div className="flex flex-wrap items-end gap-1 sm:flex-nowrap">
          <button type="button" onClick={onPickFile} aria-label={text.attach} title={text.attach} className={`${ICON} text-[#4b6353] hover:bg-[#f0fdf4] hover:text-[#15803d]`}>
            <Paperclip className="h-5 w-5" />
          </button>
          <button type="button" onClick={onOpenDetails} aria-label={text.show} title={text.show} className={`${ICON} xl:hidden text-[#4b6353] hover:bg-[#f0fdf4] hover:text-[#15803d]`}>
            <ClipboardPlus className="h-5 w-5" />
          </button>
          <textarea
            ref={boxRef}
            id="assistant-message"
            aria-label={text.message}
            rows={1}
            maxLength={2000}
            value={draft}
            onChange={(e) => onDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                onSend();
              }
            }}
            placeholder={T[language].assistant.placeholder}
            className={`-order-1 h-11 min-w-0 basis-full resize-none bg-transparent px-2 py-2.5 text-base leading-6 placeholder:text-[#5f7567] focus:outline-none sm:order-none sm:flex-1 sm:basis-0 ${
              draft ? '' : 'overflow-hidden text-ellipsis whitespace-nowrap'
            }`}
          />
          <button type="button" onClick={onRecord} aria-label={text.mic} title={text.mic} className={`${ICON} ml-auto sm:ml-0 bg-[#f0fdf4] text-[#15803d] hover:bg-[#dcfce7]`}>
            <Mic className="h-5 w-5" />
          </button>
          <button type="button" disabled={loading || (!draft.trim() && !attachment)} onClick={onSend} aria-label={T[language].assistant.send} className={SEND}>
            {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
        </div>
      </div>
    </div>
  );
}
