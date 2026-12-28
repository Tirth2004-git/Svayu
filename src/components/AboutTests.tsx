import { Loader2 } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Language, LibraryEntry } from '../types';
import { SourceList } from './SourceList';

/** What the tests in a report measure, loaded when the patient asks for it. */
export function AboutTests({ reportId, language, label }: { reportId: string; language: Language; label: string }) {
  const [panels, setPanels] = useState<LibraryEntry[] | null>(null);
  const [state, setState] = useState<'closed' | 'loading' | 'failed'>('closed');

  const load = async () => {
    setState('loading');
    try {
      const res = await apiFetch<{ panels: LibraryEntry[] }>(`/api/reports/${reportId}/knowledge?language=${language}`);
      setPanels(res.panels);
    } catch {
      setState('failed');
    }
  };

  if (!panels) {
    return (
      <button
        type="button"
        onClick={load}
        disabled={state === 'loading'}
        className="min-h-[40px] inline-flex items-center gap-1.5 text-xs font-semibold text-[#15803d] underline cursor-pointer"
      >
        {state === 'loading' && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
        {label}
        {state === 'failed' && ' ↻'}
      </button>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-xs font-semibold text-[#0e3a20]">{label}</p>
      {panels.map((p) => (
        <div key={p.id} className="text-sm text-[#112217]">
          <p className="font-medium">{p.name}</p>
          {p.sections.flatMap((s) => s.items).map((item) => (
            <p key={item.text} className="mt-0.5 text-xs leading-relaxed">{item.text}</p>
          ))}
        </div>
      ))}
      <SourceList sources={panels.flatMap((p) => p.sources)} language={language} />
    </div>
  );
}
