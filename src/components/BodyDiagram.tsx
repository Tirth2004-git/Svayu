import { Check } from 'lucide-react';
import type { Language } from '../types';

const PARTS: Array<{
  id: string;
  labels: Record<Language, string>;
  cx: number;
  cy: number;
  r: number;
}> = [
  { id: 'Head', labels: { en: 'Head', gu: 'માથું', hi: 'सिर' }, cx: 100, cy: 36, r: 19 },
  { id: 'Neck / Throat', labels: { en: 'Throat', gu: 'ગળું', hi: 'गला' }, cx: 100, cy: 66, r: 13 },
  { id: 'Chest', labels: { en: 'Chest', gu: 'છાતી', hi: 'सीना' }, cx: 100, cy: 104, r: 22 },
  { id: 'Stomach', labels: { en: 'Stomach', gu: 'પેટ', hi: 'पेट' }, cx: 100, cy: 146, r: 21 },
  { id: 'Arms', labels: { en: 'Arms', gu: 'હાથ', hi: 'हाथ' }, cx: 48, cy: 126, r: 16 },
  { id: 'Back', labels: { en: 'Back', gu: 'કમર', hi: 'पीठ' }, cx: 152, cy: 126, r: 16 },
  { id: 'Knees / Legs', labels: { en: 'Knee / Leg', gu: 'ઘૂંટણ / પગ', hi: 'घुटना / पैर' }, cx: 100, cy: 218, r: 22 },
  { id: 'Full Body / Fever', labels: { en: 'Whole Body', gu: 'આખું શરીર', hi: 'पूरा शरीर' }, cx: 100, cy: 266, r: 15 },
];

export function BodyDiagram({
  selected,
  onSelect,
  language,
}: {
  selected: string;
  onSelect: (part: string) => void;
  language: Language;
}) {
  return (
    <div className="flex flex-col sm:flex-row items-center gap-5">
      <div className="relative w-44 shrink-0 bg-[#f0fdf4] rounded-2xl p-3 border border-[#dce6df]">
        <svg viewBox="0 0 200 288" className="w-full h-auto" aria-label="Interactive body diagram">
          {/* Silhouette */}
          <circle cx="100" cy="36" r="20" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="88" y="56" width="24" height="18" rx="6" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="66" y="74" width="68" height="96" rx="22" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="36" y="80" width="24" height="92" rx="12" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="140" y="80" width="24" height="92" rx="12" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="70" y="170" width="24" height="84" rx="12" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />
          <rect x="106" y="170" width="24" height="84" rx="12" fill="#dcfce7" stroke="#15803d" strokeWidth="2" />

          {/* Interactive zones */}
          {PARTS.map((part) => {
            const active = selected === part.id;
            return (
              <g
                key={part.id}
                role="button"
                tabIndex={0}
                aria-label={part.labels[language]}
                onClick={() => onSelect(part.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelect(part.id);
                  }
                }}
                className="cursor-pointer outline-none"
              >
                <circle
                  cx={part.cx}
                  cy={part.cy}
                  r={part.r * 0.72}
                  fill={active ? '#15803d' : '#ffffff'}
                  fillOpacity={active ? 0.92 : 0.75}
                  stroke="#15803d"
                  strokeWidth={active ? 3 : 1.75}
                />
                {active && (
                  <circle cx={part.cx} cy={part.cy} r={part.r * 0.25} fill="#ffffff" />
                )}
              </g>
            );
          })}
        </svg>
      </div>

      <div className="grid grid-cols-2 gap-2 w-full">
        {PARTS.map((part) => {
          const active = selected === part.id;
          return (
            <button
              key={part.id}
              type="button"
              onClick={() => onSelect(part.id)}
              className={`min-h-[44px] px-3 py-2 rounded-xl text-left text-sm font-medium border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
                active
                  ? 'bg-[#15803d] text-white border-[#15803d]'
                  : 'bg-white text-[#112217] border-[#dce6df] hover:bg-[#f0fdf4]'
              }`}
            >
              <span className="truncate">{part.labels[language]}</span>
              {active && <Check className="w-4 h-4 shrink-0" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
