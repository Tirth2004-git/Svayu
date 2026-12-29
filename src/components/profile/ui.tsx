import { CheckCircle2, ChevronDown, Loader2, Plus, X, XCircle } from 'lucide-react';
import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import type { ProfileText } from '../../lib/profileI18n';

export const INPUT = 'w-full min-h-[44px] rounded-xl border border-[#dce6df] bg-[#f6faf7] px-3 text-sm disabled:opacity-60 aria-invalid:border-red-400';
export const PRIMARY = 'min-h-[44px] px-5 rounded-xl bg-[#15803d] text-white text-sm font-semibold hover:bg-[#166534] disabled:opacity-50 cursor-pointer';
export const SECONDARY = 'min-h-[44px] px-4 rounded-xl border border-[#dce6df] bg-white text-sm font-medium text-[#112217] disabled:opacity-50 cursor-pointer';
export const DANGER = 'min-h-[44px] px-5 rounded-xl bg-red-600 text-white text-sm font-semibold hover:bg-red-700 disabled:opacity-50 cursor-pointer';
export const DANGER_QUIET = 'min-h-[44px] px-4 rounded-xl border border-red-200 text-red-700 text-sm font-medium cursor-pointer';

export type Notify = (message: string, kind?: 'success' | 'error') => void;
export const messageOf = (err: unknown, fallback: string) => (err instanceof Error ? err.message : fallback);

export function Card({ id, icon, title, intro, children }: { id: string; icon: ReactNode; title: string; intro?: string; children: ReactNode }) {
  return (
    <section id={`profile-${id}`} aria-labelledby={`profile-${id}-title`} className="scroll-mt-20 rounded-2xl bg-white border border-[#dce6df] p-5 sm:p-6 space-y-4">
      <div>
        <div className="flex items-center gap-2 text-[#15803d]">
          {icon}
          <h2 id={`profile-${id}-title`} className="text-base font-semibold text-[#0e3a20]">{title}</h2>
        </div>
        {intro && <p className="mt-1 text-sm text-[#4b6353]">{intro}</p>}
      </div>
      {children}
    </section>
  );
}

/** A label, its control, and a hint or a problem below it, linked for screen readers. */
export function Field({ label, note, error, hint, className, children }: {
  label: string;
  note?: string;
  error?: string;
  hint?: string;
  className?: string;
  children: (props: { id: string; 'aria-invalid'?: true; 'aria-describedby'?: string }) => ReactNode;
}) {
  const id = useId();
  const below = error || hint;
  return (
    <div className={className}>
      <label htmlFor={id} className="block text-xs text-[#4b6353] mb-1">
        {label}
        {note && <span className="opacity-80"> ({note})</span>}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': below ? `${id}-below` : undefined })}
      {below && (
        <p id={`${id}-below`} className={`mt-1 text-xs ${error ? 'text-red-700' : 'text-[#4b6353]'}`}>{below}</p>
      )}
    </div>
  );
}

/** The browser's own dialog keeps the keyboard inside and closes with Escape. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(30rem,calc(100vw-2rem))] max-h-[calc(100dvh-2rem)] overflow-y-auto rounded-2xl bg-white p-5 sm:p-6 text-[#112217] backdrop:bg-black/50"
    >
      <h2 id={titleId} className="mb-3 text-lg font-bold text-[#0e3a20]">{title}</h2>
      {children}
    </dialog>
  );
}

export function Toast({ toast, closeLabel, onClose }: { toast: { message: string; kind: 'success' | 'error' } | null; closeLabel: string; onClose: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onClose, toast.kind === 'error' ? 10_000 : 5000);
    return () => window.clearTimeout(timer);
  }, [toast, onClose]);
  const failed = toast?.kind === 'error';
  // Always present, so that screen readers notice when it gets text
  return (
    <div role="status" className="fixed z-50 top-16 lg:top-5 inset-x-3 sm:left-auto sm:right-5 sm:w-96 no-print">
      {toast && (
        <div className={`flex items-start gap-2 rounded-xl border bg-white p-4 text-sm shadow-lg ${failed ? 'border-red-300 text-red-800' : 'border-[#15803d]/40 text-[#0e3a20]'}`}>
          {failed ? <XCircle className="w-5 h-5 shrink-0" /> : <CheckCircle2 className="w-5 h-5 shrink-0 text-[#15803d]" />}
          <span className="flex-1">{toast.message}</span>
          <button type="button" onClick={onClose} aria-label={closeLabel} className="cursor-pointer"><X className="w-4 h-4" /></button>
        </div>
      )}
    </div>
  );
}

export interface Option {
  code: string;
  name: string;
  note?: string;
}

const SHOWN = 100;
const plain = (text: string) => text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** A dropdown that is searched by typing. Works with the arrow keys, Enter and Escape. */
export function SearchSelect({ label, value, options, onChange, t, loading, failed, onRetry, blocked, error, note }: {
  label: string;
  value: { code: string; name: string } | null;
  options: Option[];
  onChange: (option: Option) => void;
  t: ProfileText;
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  /** Why nothing can be chosen yet. */
  blocked?: string;
  error?: string;
  note?: string;
}) {
  const listId = useId();
  const [query, setQuery] = useState<string | null>(null); // null while closed
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);
  const words = plain(query ?? '').split(/\s+/).filter(Boolean);
  const found = query === null ? [] : options.filter((o) => words.every((w) => plain(`${o.name} ${o.note ?? ''}`).includes(w)));
  if (words.length > 0) found.sort((a, b) => Number(plain(b.name).startsWith(words[0])) - Number(plain(a.name).startsWith(words[0])));
  const shown = found.slice(0, SHOWN);
  const disabled = Boolean(blocked) || loading || failed;

  const open = query !== null;
  useEffect(() => {
    // Near the bottom of the screen the list would open out of sight
    if (open) listRef.current?.parentElement?.scrollIntoView({ block: 'nearest' });
  }, [open]);
  useEffect(() => {
    listRef.current?.children[active]?.scrollIntoView({ block: 'nearest' });
  }, [active]);

  const choose = (option?: Option) => {
    setQuery(null);
    if (option && option.code !== value?.code) onChange(option);
  };
  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (query === null) return setQuery('');
      setActive((i) => Math.max(0, Math.min(shown.length - 1, i + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter') {
      e.preventDefault(); // Never sends the form from here
      if (query !== null) choose(shown[active]);
    } else if (e.key === 'Escape') setQuery(null);
  };

  return (
    <Field label={label} error={error} hint={note}>
      {(props) => (
        <div className="relative">
          <input
            {...props}
            role="combobox"
            aria-expanded={query !== null}
            aria-controls={listId}
            aria-activedescendant={query !== null && shown[active] ? `${listId}-${active}` : undefined}
            autoComplete="off"
            disabled={disabled}
            className={`${INPUT} pr-9`}
            placeholder={loading ? t.loading : blocked || (query === null ? t.choose : value?.name || t.search)}
            value={query ?? value?.name ?? ''}
            onFocus={() => {
              setQuery('');
              setActive(0);
            }}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onClick={() => query === null && setQuery('')} // Opens again after a choice, when it still has the focus
            onBlur={() => setQuery(null)}
            onKeyDown={onKeyDown}
          />
          <span className="pointer-events-none absolute right-3 top-3.5 text-[#4b6353]">
            {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ChevronDown className="w-4 h-4" />}
          </span>
          {failed && (
            <p role="alert" className="mt-1 text-xs text-red-700">
              {t.listFailed}{' '}
              <button type="button" onClick={onRetry} className="underline cursor-pointer">{t.retry}</button>
            </p>
          )}
          {query !== null && (
            <div className="absolute z-20 mt-1 w-full rounded-xl border border-[#dce6df] bg-white shadow-lg" onMouseDown={(e) => e.preventDefault()}>
              <ul ref={listRef} id={listId} role="listbox" aria-label={label} className="max-h-60 overflow-y-auto p-1">
                {shown.map((o, i) => (
                  <li
                    key={o.code}
                    id={`${listId}-${i}`}
                    role="option"
                    aria-selected={o.code === value?.code}
                    onClick={() => choose(o)}
                    onMouseEnter={() => setActive(i)}
                    className={`min-h-[40px] px-3 py-2 rounded-lg text-sm cursor-pointer ${i === active ? 'bg-[#dcfce7]' : ''}`}
                  >
                    {o.name}
                    {o.note && <span className="block text-xs text-[#4b6353]">{o.note}</span>}
                  </li>
                ))}
              </ul>
              {found.length === 0 && <p className="px-4 pb-3 text-sm text-[#4b6353]">{t.noMatch}</p>}
              {found.length > SHOWN && <p className="border-t border-[#dce6df] px-4 py-2 text-xs text-[#4b6353]">{t.more(found.length - SHOWN)}</p>}
            </div>
          )}
        </div>
      )}
    </Field>
  );
}

/** Entries that are added and removed one at a time. */
export function ListEditor({ label, items, onChange, placeholder, maxLength, empty, t }: {
  label: string;
  items: string[];
  onChange: (items: string[]) => void;
  placeholder: string;
  maxLength: number;
  empty: string;
  t: ProfileText;
}) {
  const [text, setText] = useState('');
  const add = () => {
    const entry = text.trim();
    setText('');
    if (entry && !items.some((i) => i.toLowerCase() === entry.toLowerCase())) onChange([...items, entry]);
  };
  return (
    <div>
      <Field label={label}>
        {(props) => (
          <div className="flex gap-2">
            <input
              {...props}
              value={text}
              maxLength={maxLength}
              placeholder={placeholder}
              onChange={(e) => setText(e.target.value)}
              onBlur={add} // Something typed but not added must not be lost when saving
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                add();
              }}
              className={INPUT}
            />
            <button type="button" onClick={add} aria-label={`${t.add}: ${label}`} className={SECONDARY}><Plus className="w-4 h-4" /></button>
          </div>
        )}
      </Field>
      {items.length === 0 ? (
        <p className="mt-2 text-xs text-[#4b6353]">{empty}</p>
      ) : (
        <ul className="mt-2 flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item} className="inline-flex items-center gap-1 rounded-full bg-[#dcfce7] pl-3 pr-1 py-1 text-sm text-[#0e3a20] break-all">
              {item}
              <button type="button" onClick={() => onChange(items.filter((i) => i !== item))} aria-label={`${t.remove}: ${item}`} className="p-1.5 rounded-full hover:bg-white cursor-pointer">
                <X className="w-3.5 h-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function PasswordField({ label, value, onChange, error, autoComplete = 'current-password' }: { label: string; value: string; onChange: (v: string) => void; error?: string; autoComplete?: string }) {
  return (
    <Field label={label} error={error}>
      {(props) => <input {...props} type="password" autoComplete={autoComplete} maxLength={128} value={value} onChange={(e) => onChange(e.target.value)} className={INPUT} />}
    </Field>
  );
}

export function CodeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field label={label}>
      {(props) => <input {...props} autoComplete="one-time-code" maxLength={20} value={value} onChange={(e) => onChange(e.target.value)} className={`${INPUT} tabular-nums`} />}
    </Field>
  );
}
