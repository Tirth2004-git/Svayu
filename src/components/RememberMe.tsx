import { STATUS_TEXT } from '../lib/i18n';
import type { Language } from '../types';

export function RememberMe({ checked, onChange, language }: { checked: boolean; onChange: (checked: boolean) => void; language: Language }) {
  const t = STATUS_TEXT[language];
  return (
    <label className="flex items-start gap-2.5 text-sm text-[#112217] cursor-pointer">
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#15803d]" />
      <span>
        {t.rememberMe}
        <span className="block text-xs text-[#4b6353]">{t.rememberHint}</span>
      </span>
    </label>
  );
}
