import type { KnowledgeSource, Language } from '../types';

const TEXT: Record<Language, { title: string; checked: string; outdated: string; none: string }> = {
  en: {
    title: 'Trusted sources on this topic',
    checked: 'checked',
    outdated: 'may be out of date',
    none: 'No checked source matched this question, so treat this answer with extra care and ask a doctor.',
  },
  gu: {
    title: 'આ વિષયના વિશ્વસનીય સ્ત્રોત',
    checked: 'ચકાસ્યું',
    outdated: 'માહિતી જૂની હોઈ શકે',
    none: 'આ પ્રશ્ન માટે ચકાસેલો સ્ત્રોત મળ્યો નથી, તેથી આ જવાબ સાવચેતીથી વાંચો અને ડૉક્ટરને પૂછો.',
  },
  hi: {
    title: 'इस विषय के विश्वसनीय स्रोत',
    checked: 'जांचा',
    outdated: 'जानकारी पुरानी हो सकती है',
    none: 'इस प्रश्न के लिए जाँचा हुआ स्रोत नहीं मिला, इसलिए इस जवाब को सावधानी से पढ़ें और डॉक्टर से पूछें।',
  },
};

/** Shows which trusted pages cover the topic of an AI answer. */
export function SourceList({
  sources,
  language,
  numbered = false,
}: {
  sources: KnowledgeSource[];
  language: Language;
  numbered?: boolean;
}) {
  const text = TEXT[language];
  if (sources.length === 0) return <p className="text-xs text-amber-800">{text.none}</p>;
  return (
    <div className="text-xs text-[#4b6353]">
      <p className="font-semibold text-[#0e3a20]">{text.title}</p>
      <ul className="mt-1 space-y-1">
        {sources.map((s, i) => (
          <li key={s.url}>
            {numbered && `[${i + 1}] `}
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="font-medium text-[#15803d] underline">
              {s.title}
            </a>{' '}
            · {s.publisher}
            {s.publishedOn && ` · ${s.publishedOn}`} · {text.checked} {s.checkedOn}
            {s.mayBeOutdated && <span className="text-amber-800"> · {text.outdated}</span>}
          </li>
        ))}
      </ul>
    </div>
  );
}
