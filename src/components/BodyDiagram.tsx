import { Check } from 'lucide-react';
import type { Language } from '../types';

/** The ids are what the server and saved consultations use. */
export const BODY_PARTS: Array<{ id: string; labels: Record<Language, string> }> = [
  { id: 'Head', labels: { en: 'Head', gu: 'માથું', hi: 'सिर' } },
  { id: 'Neck / Throat', labels: { en: 'Throat', gu: 'ગળું', hi: 'गला' } },
  { id: 'Chest', labels: { en: 'Chest', gu: 'છાતી', hi: 'सीना' } },
  { id: 'Stomach', labels: { en: 'Stomach', gu: 'પેટ', hi: 'पेट' } },
  { id: 'Arms', labels: { en: 'Arms', gu: 'હાથ', hi: 'हाथ' } },
  { id: 'Back', labels: { en: 'Back', gu: 'કમર', hi: 'पीठ' } },
  { id: 'Knees / Legs', labels: { en: 'Knee / Leg', gu: 'ઘૂંટણ / પગ', hi: 'घुटना / पैर' } },
  { id: 'Full Body / Fever', labels: { en: 'Whole Body', gu: 'આખું શરીર', hi: 'पूरा शरीर' } },
];

const VIEW: Record<Language, { front: string; back: string }> = {
  en: { front: 'Front', back: 'Back' },
  gu: { front: 'આગળ', back: 'પાછળ' },
  hi: { front: 'आगे', back: 'पीछे' },
};

const LIMBS = [
  { id: 'Arms', d: 'M33 57 Q23 61 21 80 L15 128 Q14 139 20 140 Q27 140 28 130 L36 88 Z' },
  { id: 'Knees / Legs', d: 'M39 142 Q50 147 58.5 146 L56 238 Q55 247 48 247 Q41 247 41 238 Z' },
];
const TORSO = {
  front: [
    { id: 'Chest', d: 'M36 55 Q60 47 84 55 L80 93 H40 Z' },
    { id: 'Stomach', d: 'M40 95 H80 L82 138 Q60 146 38 138 Z' },
  ],
  back: [{ id: 'Back', d: 'M36 55 Q60 47 84 55 L80 94 L82 138 Q60 146 38 138 L40 94 Z' }],
};

function Figure({ side, selected, onSelect }: { side: 'front' | 'back'; selected: string; onSelect: (part: string) => void }) {
  const zone = (id: string) => ({
    onClick: () => onSelect(id),
    className: `cursor-pointer transition-colors ${
      selected === id || selected === 'Full Body / Fever'
        ? 'fill-[#15803d] stroke-[#166534]'
        : 'fill-[#dcfce7] stroke-[#86c79b] hover:fill-[#bbf7d0]'
    }`,
  });
  return (
    <svg viewBox="8 2 104 250" className="h-52 w-auto" strokeWidth={1.4} strokeLinejoin="round">
      <rect x="52" y="37" width="16" height="16" rx="5" {...zone('Neck / Throat')} />
      <ellipse cx="60" cy="23" rx="14" ry="17" {...zone('Head')} />
      {LIMBS.map((limb) => (
        <g key={limb.id} {...zone(limb.id)}>
          <path d={limb.d} />
          <path d={limb.d} transform="matrix(-1 0 0 1 120 0)" />
        </g>
      ))}
      {TORSO[side].map((part) => (
        <path key={part.id} d={part.d} {...zone(part.id)} />
      ))}
    </svg>
  );
}

/** Choosing the selected part again clears it, since naming a body part is never required. */
export function BodyDiagram({
  selected,
  onSelect,
  language,
}: {
  selected: string;
  onSelect: (part: string) => void;
  language: Language;
}) {
  const choose = (part: string) => onSelect(part === selected ? '' : part);
  return (
    <div className="space-y-3">
      {/* The buttons below offer the same choices to keyboards and screen readers */}
      <div aria-hidden="true" className="flex justify-evenly rounded-2xl border border-[#dce6df] bg-[#f6faf7] px-3 pt-3 pb-2">
        {(['front', 'back'] as const).map((side) => (
          <div key={side} className="flex flex-col items-center gap-1" data-figure={side}>
            <Figure side={side} selected={selected} onSelect={choose} />
            <span className="text-[11px] font-medium text-[#4b6353]">{VIEW[language][side]}</span>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2">
        {BODY_PARTS.map((part) => {
          const active = selected === part.id;
          return (
            <button
              key={part.id}
              type="button"
              aria-pressed={active}
              onClick={() => choose(part.id)}
              className={`min-h-[44px] px-3 rounded-xl text-left text-sm font-medium border transition-colors flex items-center justify-between gap-2 cursor-pointer ${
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
