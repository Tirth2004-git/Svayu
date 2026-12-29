import { useEffect, useState } from 'react';
import { ApiError } from './api';

/** Seconds until another email may be asked for. The server enforces the same wait. */
export function useCooldown(initialUntil = 0) {
  const [until, setUntil] = useState(initialUntil);
  const [now, setNow] = useState(() => Date.now());
  const left = Math.max(0, Math.ceil((until - now) / 1000));
  useEffect(() => {
    if (left === 0) return;
    const timer = window.setTimeout(() => setNow(Date.now()), 500);
    return () => window.clearTimeout(timer);
  }, [left, now]);
  const start = (seconds: number) => {
    setNow(Date.now());
    setUntil(Date.now() + seconds * 1000);
  };
  /** Starts the wait that a refused request names, if it names one. */
  const startFrom = (err: unknown) => {
    const seconds = err instanceof ApiError ? Number(err.details.retryAfter) : 0;
    if (seconds > 0) start(seconds);
  };
  return { left, start, startFrom };
}
