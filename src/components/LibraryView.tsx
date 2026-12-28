import { ArrowLeft, BookOpen, Loader2, Pill, Stethoscope } from 'lucide-react';
import { useEffect, useState } from 'react';
import { apiFetch } from '../lib/api';
import type { Language, LibraryEntry } from '../types';
import { SourceList } from './SourceList';

type Kind = 'diseases' | 'medicines';
type Names = Record<Kind, Array<{ id: string; name: string }>>;

const TEXT: Record<
  Language,
  {
    title: string;
    subtitle: string;
    diseases: string;
    medicines: string;
    back: string;
    notCovered: string;
    notReviewed: string;
    reviewed: string;
    brands: string;
    brandNote: string;
    noDose: string;
    adapted: string;
    failed: string;
    sections: Record<string, string>;
  }
> = {
  en: {
    title: 'Health Library',
    subtitle: 'Checked information about common illnesses and medicines, with the source of every fact.',
    diseases: 'Illnesses',
    medicines: 'Medicines',
    back: 'All topics',
    notCovered: 'The checked sources do not cover this. Please ask a doctor.',
    notReviewed: 'Checked against the sources below, but not yet reviewed by a doctor. It does not replace medical advice.',
    reviewed: 'Reviewed by',
    brands: 'Brand names',
    brandNote: 'From US labels. Brands in India can differ: compare the generic name on the pack.',
    noDose: 'Take the dose your doctor prescribed. This page never gives a dose.',
    adapted:
      'Text from WHO pages was summarised and translated by Svayu, not by WHO. WHO is not responsible for it; the original English edition is the binding one (CC BY-NC-SA 3.0 IGO).',
    failed: 'This could not be loaded. Please try again.',
    sections: {
      overview: 'Overview',
      causes: 'Causes',
      symptoms: 'Symptoms',
      riskFactors: 'Risk factors',
      complications: 'Complications',
      diagnosis: 'How it is diagnosed',
      treatment: 'Treatment',
      prevention: 'Prevention',
      homeManagement: 'Care at home',
      recovery: 'Recovery',
      emergency: 'Emergency signs',
      do: 'Do',
      dont: "Don't",
      diet: 'Food and drink',
      rest: 'Rest',
      hygiene: 'Hygiene',
      monitoring: 'What to watch',
      seekHelp: 'When to get medical help',
      uses: 'Uses',
      howToTake: 'How to take it',
      sideEffects: 'Side effects',
      interactions: 'With other medicines',
      contraindications: 'Who should not take it',
      storage: 'Storage',
    },
  },
  gu: {
    title: 'આરોગ્ય માહિતી',
    subtitle: 'સામાન્ય બીમારીઓ અને દવાઓની ચકાસેલી માહિતી, દરેક બાબતના સ્ત્રોત સાથે.',
    diseases: 'બીમારીઓ',
    medicines: 'દવાઓ',
    back: 'બધા વિષયો',
    notCovered: 'ચકાસેલા સ્ત્રોતોમાં આની માહિતી નથી. કૃપા કરીને ડૉક્ટરને પૂછો.',
    notReviewed: 'નીચેના સ્ત્રોતો સાથે ચકાસેલું છે, પણ ડૉક્ટરે હજી તપાસ્યું નથી. તે ડૉક્ટરની સલાહનો વિકલ્પ નથી.',
    reviewed: 'તપાસનાર',
    brands: 'બ્રાન્ડ નામ',
    brandNote: 'અમેરિકાના લેબલ પરથી. ભારતમાં બ્રાન્ડ જુદી હોઈ શકે: પેક પરનું જેનેરિક નામ સરખાવો.',
    noDose: 'ડૉક્ટરે લખેલો ડોઝ જ લો. આ પેજ ક્યારેય ડોઝ આપતું નથી.',
    adapted:
      'WHO નાં પેજનું લખાણ Svayu એ ટૂંકાવીને અનુવાદ કર્યું છે, WHO એ નહીં. WHO તેના માટે જવાબદાર નથી; મૂળ અંગ્રેજી આવૃત્તિ જ માન્ય છે (CC BY-NC-SA 3.0 IGO).',
    failed: 'આ લોડ થઈ શક્યું નહીં. ફરી પ્રયત્ન કરો.',
    sections: {
      overview: 'ટૂંકમાં',
      causes: 'કારણો',
      symptoms: 'લક્ષણો',
      riskFactors: 'જોખમી પરિબળો',
      complications: 'થઈ શકતી ગંભીર તકલીફો',
      diagnosis: 'નિદાન કેવી રીતે થાય છે',
      treatment: 'સારવાર',
      prevention: 'બચાવ',
      homeManagement: 'ઘરે સંભાળ',
      recovery: 'સાજા થવું',
      emergency: 'ઇમરજન્સીનાં ચિહ્નો',
      do: 'આ કરો',
      dont: 'આ ન કરો',
      diet: 'ખોરાક અને પ્રવાહી',
      rest: 'આરામ',
      hygiene: 'સ્વચ્છતા',
      monitoring: 'શું ધ્યાનમાં રાખવું',
      seekHelp: 'ડૉક્ટરની મદદ ક્યારે લેવી',
      uses: 'ઉપયોગ',
      howToTake: 'કેવી રીતે લેવી',
      sideEffects: 'આડઅસર',
      interactions: 'બીજી દવાઓ સાથે',
      contraindications: 'કોણે ન લેવી',
      storage: 'સાચવવાની રીત',
    },
  },
  hi: {
    title: 'स्वास्थ्य जानकारी',
    subtitle: 'आम बीमारियों और दवाओं की जांची हुई जानकारी, हर बात के स्रोत के साथ।',
    diseases: 'बीमारियां',
    medicines: 'दवाएं',
    back: 'सभी विषय',
    notCovered: 'जांचे गए स्रोतों में इसकी जानकारी नहीं है। कृपया डॉक्टर से पूछें।',
    notReviewed: 'नीचे दिए स्रोतों से जांचा गया है, पर अभी डॉक्टर ने नहीं देखा है। यह डॉक्टर की सलाह की जगह नहीं लेता।',
    reviewed: 'समीक्षा करने वाले',
    brands: 'ब्रांड नाम',
    brandNote: 'अमेरिकी लेबल से। भारत में ब्रांड अलग हो सकते हैं: पैक पर जेनेरिक नाम मिलाएं।',
    noDose: 'डॉक्टर की लिखी खुराक ही लें। यह पेज कभी खुराक नहीं बताता।',
    adapted:
      'WHO के पेज का सारांश और अनुवाद Svayu ने किया है, WHO ने नहीं। WHO इसके लिए ज़िम्मेदार नहीं है; मूल अंग्रेज़ी संस्करण ही मान्य है (CC BY-NC-SA 3.0 IGO)।',
    failed: 'यह लोड नहीं हो सका। फिर कोशिश करें।',
    sections: {
      overview: 'संक्षेप में',
      causes: 'कारण',
      symptoms: 'लक्षण',
      riskFactors: 'जोखिम के कारण',
      complications: 'होने वाली जटिलताएं',
      diagnosis: 'निदान कैसे होता है',
      treatment: 'इलाज',
      prevention: 'बचाव',
      homeManagement: 'घर पर देखभाल',
      recovery: 'ठीक होना',
      emergency: 'इमरजेंसी के लक्षण',
      do: 'यह करें',
      dont: 'यह न करें',
      diet: 'खान-पान',
      rest: 'आराम',
      hygiene: 'साफ़-सफ़ाई',
      monitoring: 'किस पर नज़र रखें',
      seekHelp: 'डॉक्टर की मदद कब लें',
      uses: 'उपयोग',
      howToTake: 'कैसे लें',
      sideEffects: 'दुष्प्रभाव',
      interactions: 'दूसरी दवाओं के साथ',
      contraindications: 'किसे नहीं लेनी चाहिए',
      storage: 'रखने का तरीका',
    },
  },
};

const TONE: Record<string, string> = {
  emergency: 'border-red-200 bg-red-50',
  do: 'border-[#15803d]/30 bg-[#f0fdf4]',
  dont: 'border-amber-200 bg-amber-50',
};

export function LibraryView({ language, initialDisease }: { language: Language; initialDisease?: string }) {
  const text = TEXT[language];
  const [names, setNames] = useState<Names | null>(null);
  const [topic, setTopic] = useState<{ kind: Kind; id: string } | null>(
    initialDisease ? { kind: 'diseases', id: initialDisease } : null,
  );
  const [entry, setEntry] = useState<LibraryEntry | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    setFailed(false);
    setEntry(null);
    const query = `?language=${language}`;
    const loading = topic
      ? apiFetch<LibraryEntry>(`/api/knowledge/${topic.kind}/${topic.id}${query}`).then((e) => current && setEntry(e))
      : apiFetch<Names>(`/api/knowledge${query}`).then((n) => current && setNames(n));
    loading.catch(() => current && setFailed(true));
    return () => {
      current = false;
    };
  }, [language, topic]);

  if (topic) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => setTopic(null)}
          className="min-h-[44px] inline-flex items-center gap-2 text-sm font-medium text-[#15803d] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" /> {text.back}
        </button>
        {failed && <p className="text-sm text-red-700">{text.failed}</p>}
        {!entry && !failed && <Loader2 className="w-5 h-5 animate-spin text-[#15803d]" />}
        {entry && (
          <article className="space-y-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20]">{entry.name}</h1>
              {entry.genericName && <p className="mt-1 text-sm text-[#4b6353]">{entry.genericName}</p>}
              {entry.brands && entry.brands.length > 0 && (
                <p className="mt-1 text-xs text-[#4b6353]">
                  {text.brands}: {entry.brands.join(', ')}. {text.brandNote}
                </p>
              )}
            </div>
            <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-2.5">
              {entry.review
                ? `${text.reviewed}: ${entry.review.reviewer} (${entry.review.registrationNumber}), ${entry.review.reviewedOn}`
                : text.notReviewed}
              {entry.genericName && ` ${text.noDose}`}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {entry.sections.map(({ key, items }) => (
                <section key={key} className={`rounded-2xl border p-4 ${TONE[key] ?? 'border-[#dce6df] bg-white'}`}>
                  <h2 className="text-sm font-semibold text-[#0e3a20]">{text.sections[key] ?? key}</h2>
                  {items.length === 0 ? (
                    <p className="mt-1.5 text-xs text-[#4b6353]">{text.notCovered}</p>
                  ) : (
                    <ul className="mt-1.5 space-y-1.5 text-sm text-[#112217] leading-relaxed">
                      {items.map((item) => (
                        <li key={item.text}>
                          {item.text} <span className="text-xs text-[#4b6353]">[{item.source + 1}]</span>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
            <div className="rounded-2xl border border-[#dce6df] bg-white p-4 space-y-2">
              <SourceList sources={entry.sources} language={language} numbered />
              {entry.sources.some((s) => s.url.includes('who.int')) && (
                <p className="text-[11px] text-[#4b6353]">{text.adapted}</p>
              )}
            </div>
          </article>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-[#0e3a20] flex items-center gap-2.5">
          <BookOpen className="w-7 h-7 text-[#15803d]" /> {text.title}
        </h1>
        <p className="mt-1 text-sm text-[#4b6353] max-w-2xl">{text.subtitle}</p>
      </div>
      {failed && <p className="text-sm text-red-700">{text.failed}</p>}
      {names &&
        (['diseases', 'medicines'] as const).map((kind) => (
          <section key={kind} className="space-y-3">
            <h2 className="text-base font-semibold text-[#0e3a20]">{text[kind]}</h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {names[kind].map((n) => (
                <button
                  key={n.id}
                  type="button"
                  onClick={() => setTopic({ kind, id: n.id })}
                  className="min-h-[56px] rounded-2xl border border-[#dce6df] bg-white px-4 text-left text-sm font-medium text-[#112217] inline-flex items-center gap-3 hover:bg-[#f0fdf4] cursor-pointer"
                >
                  {kind === 'diseases' ? (
                    <Stethoscope className="w-5 h-5 text-[#15803d] shrink-0" />
                  ) : (
                    <Pill className="w-5 h-5 text-[#15803d] shrink-0" />
                  )}
                  {n.name}
                </button>
              ))}
            </div>
          </section>
        ))}
    </div>
  );
}
