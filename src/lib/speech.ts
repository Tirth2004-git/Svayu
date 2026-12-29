import type { Language } from '../types';
import { getAuthToken } from './api';

const LOCALE_MAP: Record<Language, string> = {
  en: 'en-IN',
  gu: 'gu-IN',
  hi: 'hi-IN',
};

interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(
    (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition
  );
}

/** Splits what was heard into the words the browser is sure of, and those it may still change. */
export function readSpeechResults(results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal?: boolean }>): {
  final: string;
  interim: string;
} {
  const finals: string[] = [];
  let interim = '';
  for (const result of Array.from(results)) {
    const words = (result[0]?.transcript ?? '').trim();
    if (!words) continue;
    if (!result.isFinal) interim = `${interim} ${words}`.trim();
    // Chrome on Android repeats the whole sentence so far in every new result
    else if (finals.length > 0 && words.startsWith(finals[finals.length - 1])) finals[finals.length - 1] = words;
    else finals.push(words);
  }
  return { final: finals.join(' '), interim };
}

/** With `onLive`, listening goes on through pauses until it is stopped, and reports the words as they come. */
export function startVoiceCapture(
  language: Language,
  onTranscript: (text: string) => void,
  onDone: () => void,
  /** `code` is the browser's own name for the problem, or 'unsupported' or 'failed'. */
  onError: (msg: string, code: string) => void,
  onLive?: (heard: { final: string; interim: string }) => void
): (() => void) | null {
  if (typeof window === 'undefined') return null;
  const Ctor = (
    window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionLike;
      webkitSpeechRecognition?: new () => SpeechRecognitionLike;
    }
  ).SpeechRecognition ||
    (
      window as unknown as {
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      }
    ).webkitSpeechRecognition;

  if (!Ctor) {
    onError('Voice typing is not supported in this browser. Please use Chrome on Android or type below.', 'unsupported');
    return null;
  }

  try {
    const rec = new Ctor();
    rec.lang = LOCALE_MAP[language];
    rec.continuous = Boolean(onLive);
    rec.interimResults = Boolean(onLive);
    rec.onresult = (event) => {
      if (onLive) {
        const heard = readSpeechResults(event.results);
        onLive(heard);
        if (heard.final) onTranscript(heard.final);
        return;
      }
      const text = event.results?.[0]?.[0]?.transcript || '';
      if (text) onTranscript(text);
    };
    rec.onerror = (event) => {
      onError(event.error === 'not-allowed' ? 'Please allow microphone access.' : 'Could not hear clearly. Please try again.', event.error);
    };
    rec.onend = () => onDone();
    rec.start();
    return () => {
      try {
        rec.stop();
      } catch {
        // ignore stop error
      }
    };
  } catch {
    onError('Unable to start microphone.', 'failed');
    return null;
  }
}

export function speakText(text: string, language: Language, onEnd?: () => void) {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    onEnd?.();
    return;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  utter.lang = LOCALE_MAP[language];
  utter.rate = 0.94;
  utter.onend = () => onEnd?.();
  utter.onerror = () => onEnd?.();
  window.speechSynthesis.speak(utter);
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export async function requestNotificationPermission(): Promise<NotificationPermission | 'unsupported'> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'granted') return 'granted';
  return await Notification.requestPermission();
}

export function showLocalNotification(title: string, body: string) {
  if (typeof window === 'undefined' || !('Notification' in window)) return false;
  if (Notification.permission !== 'granted') return false;
  new Notification(title, {
    body,
    icon: '/pwa-192x192.png',
  });
  return true;
}

let activeTtsAudio: HTMLAudioElement | null = null;
let activeTtsAbort: AbortController | null = null;
const ttsBlobCache = new Map<string, string>();
let activePlaybackToken = 0;

function getSharedAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined') return null;
  if (!activeTtsAudio) {
    activeTtsAudio = new Audio();
    activeTtsAudio.preload = 'auto';
  }
  return activeTtsAudio;
}

// Call inside a user click/tap handler so mobile browsers allow autoplay after async API calls.
export function unlockTTSAudio() {
  const audio = getSharedAudio();
  if (!audio) return;
  try {
    // Tiny silent WAV (44 bytes + 2 samples)
    audio.src = 'data:audio/wav;base64,UklGRigAAABXQVZFZm10IBIAAAABAAEARKwAAIhYAQACABAAAABkYXRhAgAAAAEA';
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        audio.pause();
        audio.currentTime = 0;
      }).catch(() => {});
    }
  } catch {
    // ignore unlock errors
  }
}

export function stopGeminiTTS() {
  activePlaybackToken += 1;
  if (activeTtsAbort) {
    activeTtsAbort.abort();
    activeTtsAbort = null;
  }
  if (activeTtsAudio) {
    try {
      activeTtsAudio.pause();
      activeTtsAudio.currentTime = 0;
    } catch {
      // ignore pause errors
    }
  }
  stopSpeaking();
}

export async function playGeminiTTS(
  text: string,
  language: Language,
  callbacks?: {
    onStart?: () => void;
    onEnd?: () => void;
    onError?: (msg: string) => void;
  }
): Promise<boolean> {
  stopGeminiTTS();
  const clean = text.trim().slice(0, 950);
  if (!clean) {
    callbacks?.onEnd?.();
    return false;
  }

  const token = activePlaybackToken;
  const cacheKey = `${language}:${clean}`;
  let url = ttsBlobCache.get(cacheKey);

  if (!url) {
    const controller = new AbortController();
    activeTtsAbort = controller;
    try {
      const res = await fetch('/api/ai/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAuthToken() || ''}` },
        body: JSON.stringify({ text: clean, language }),
        signal: controller.signal,
      });
      const data = (await res.json().catch(() => ({}))) as {
        audioBase64?: string;
        mimeType?: string;
        error?: string;
      };
      if (!res.ok || !data.audioBase64) {
        throw new Error(data.error || 'Could not generate spoken audio right now.');
      }
      if (controller.signal.aborted || token !== activePlaybackToken) return false;

      const binary = atob(data.audioBase64);
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) {
        bytes[i] = binary.charCodeAt(i);
      }
      const blob = new Blob([bytes], { type: data.mimeType || 'audio/wav' });
      url = URL.createObjectURL(blob);
      // Keep cache bounded
      if (ttsBlobCache.size > 20) {
        const firstKey = ttsBlobCache.keys().next().value;
        if (firstKey) {
          const oldUrl = ttsBlobCache.get(firstKey);
          if (oldUrl) URL.revokeObjectURL(oldUrl);
          ttsBlobCache.delete(firstKey);
        }
      }
      ttsBlobCache.set(cacheKey, url);
      activeTtsAbort = null;
    } catch (err) {
      if (controller.signal.aborted || token !== activePlaybackToken) return false;
      activeTtsAbort = null;
      const msg =
        err instanceof Error
          ? err.message
          : 'Could not play spoken response. Please check your connection and tap Listen again.';
      callbacks?.onError?.(msg);
      callbacks?.onEnd?.();
      return false;
    }
  }

  const audio = getSharedAudio();
  if (!audio || token !== activePlaybackToken) {
    callbacks?.onEnd?.();
    return false;
  }

  try {
    audio.onended = () => {
      if (token === activePlaybackToken) callbacks?.onEnd?.();
    };
    audio.onerror = () => {
      if (token === activePlaybackToken) {
        callbacks?.onError?.('Audio playback failed on this device.');
        callbacks?.onEnd?.();
      }
    };
    audio.src = url;
    audio.currentTime = 0;
    callbacks?.onStart?.();
    await audio.play();
    return true;
  } catch (err) {
    if (token !== activePlaybackToken) return false;
    const msg =
      err instanceof Error
        ? `Tap "Listen Answer" to play audio (${err.message}).`
        : 'Tap "Listen Answer" to play audio.';
    callbacks?.onError?.(msg);
    callbacks?.onEnd?.();
    return false;
  }
}

