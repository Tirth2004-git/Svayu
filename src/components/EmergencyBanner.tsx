import { AlertTriangle, PhoneCall } from 'lucide-react';
import { T } from '../lib/i18n';
import type { Language } from '../types';

/** `stacked` puts the call buttons under the text, for narrow places such as a chat message. */
export function EmergencyBanner({ language, compact = false, stacked = false }: { language: Language; compact?: boolean; stacked?: boolean }) {
  const t = T[language];
  return (
    <div
      className={`rounded-2xl border border-red-200 bg-red-50 ${
        compact ? 'p-4' : 'p-5 sm:p-6'
      }`}
      role="alert"
    >
      <div className={`flex flex-col justify-between gap-4 ${stacked ? '' : 'sm:flex-row sm:items-center'}`}>
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-red-600 text-white flex items-center justify-center shrink-0">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <div>
            <h3 className="text-base font-semibold text-red-900">{t.emergencyTitle}</h3>
            <p className="mt-1 text-sm text-red-800/90 leading-relaxed max-w-2xl">
              {t.emergencySubtitle}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2.5 shrink-0">
          <a
            href="tel:108"
            className="min-h-[46px] px-4 py-2.5 rounded-xl bg-red-600 text-white text-sm font-semibold inline-flex items-center gap-2 hover:bg-red-700 transition-colors whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4" />
            <span>{t.call108}</span>
          </a>
          <a
            href="tel:112"
            className="min-h-[46px] px-4 py-2.5 rounded-xl border border-red-300 bg-white text-red-800 text-sm font-semibold inline-flex items-center gap-2 hover:bg-red-100 transition-colors whitespace-nowrap"
          >
            <PhoneCall className="w-4 h-4" />
            <span>{t.call112}</span>
          </a>
        </div>
      </div>
    </div>
  );
}
