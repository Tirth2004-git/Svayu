import type { AssistantResponse, Language } from '../types';

interface AiText {
  answerThese: string;
  possible: string;
  supporting: string;
  urgency: Record<'routine' | 'soon' | 'urgent', string>;
  readMore: string;
  missing: string;
  risks: string;
  nextSteps: string;
  doctorVisit: string;
  when: Record<AssistantResponse['consultation']['when'], string>;
  uncertainty: string;
  homeCare: string;
  avoid: string;
  evidence: string;
  traditional: string;
  medicines: string;
  viewSchedule: string;
  doctorFirst: string;
  prescriptionOnly: string;
  generic: string;
  doseByDoctor: string;
  whySuggested: string;
  precautions: string;
  addToSchedule: string;
  added: string;
  food: string;
  addAllMeals: string;
  avoidFoods: string;
  addMeal: string;
  tests: string;
  askDoctor: string;
  specialist: string;
  findHospitals: string;
  age: string;
  riskFactors: string;
  report: {
    test: string;
    result: string;
    range: string;
    flag: string;
    status: Record<'normal' | 'high' | 'low' | 'borderline' | 'unknown', string>;
    oneValue: string;
    questions: string;
    comparison: string;
    about: string;
  };
  medicine: {
    uses: string;
    contraindications: string;
    sideEffects: string;
    interactions: string;
    precautions: string;
    brands: string;
    storage: string;
    howToTake: string;
    noDose: string;
    allergy: string;
    checked: string;
    supported: string;
    limited: string;
  };
  vitals: { review: string; trends: string; abnormal: string; followUp: string };
}

export const AI_TEXT: Record<Language, AiText> = {
  en: {
    answerThese: 'Please answer to help narrow possibilities:',
    possible: 'Possible Conditions (Not a confirmed diagnosis)',
    supporting: 'Symptoms that fit',
    urgency: { urgent: 'Urgent care', soon: 'See doctor soon', routine: 'Routine review' },
    readMore: 'Read about it',
    missing: 'Information still missing',
    risks: 'Points that need care',
    nextSteps: 'Next steps',
    doctorVisit: 'When to see a doctor',
    when: { now: 'Now: call 108 or 112', today: 'Today', this_week: 'Within this week', routine: 'At a routine visit' },
    uncertainty: 'How sure is this?',
    homeCare: 'Home Care — What to do',
    avoid: 'What to avoid & warning signs',
    evidence: 'Evidence-supported medical & generic info',
    traditional: 'Traditional / limited-evidence (Ayurvedic & Homeopathic)',
    medicines: 'Medicines to Ask Your Doctor About',
    viewSchedule: 'View Time Schedule',
    doctorFirst:
      'Consult a doctor first. These medicines are for discussion with your doctor and are not a prescription. Your doctor decides whether a medicine suits you, and the dose.',
    prescriptionOnly: 'Prescription (Rx)',
    generic: 'Generic',
    doseByDoctor: 'Dose and times: only as your doctor tells you',
    whySuggested: 'Why suggested:',
    precautions: 'Precautions:',
    addToSchedule: 'Add to Time Schedule',
    added: 'Added to Schedule',
    food: 'Recommended Food & Nutrition Plan',
    addAllMeals: 'Add All Meals to Timetable',
    avoidFoods: 'Foods to limit / avoid:',
    addMeal: 'Add to Timetable',
    tests: 'Suggested tests:',
    askDoctor: 'Ask your physician',
    specialist: 'Specialist:',
    findHospitals: 'Find Verified Hospitals',
    age: 'Age of the patient',
    riskFactors: 'Pregnancy, smoking, recent travel...?',
    report: {
      test: 'Test',
      result: 'Result',
      range: 'Lab Range',
      flag: 'Flag',
      status: { normal: 'normal', high: 'high', low: 'low', borderline: 'borderline', unknown: 'no range' },
      oneValue:
        'One value outside the range is not a diagnosis. Food, medicines and other things can change it. Your doctor looks at all results together with your symptoms.',
      questions: 'Questions for your doctor',
      comparison: 'Comparison:',
      about: 'About these tests',
    },
    medicine: {
      uses: 'Uses:',
      contraindications: 'Contraindications:',
      sideEffects: 'Side effects:',
      interactions: 'Interactions:',
      precautions: 'Precautions:',
      brands: 'Brand names:',
      storage: 'Storage:',
      howToTake: 'How to take it:',
      noDose: 'Dose: only as your doctor prescribed',
      allergy: 'Your profile lists an allergy to this medicine or a related one. Do not take it before asking a doctor.',
      checked: 'Checked against the official label',
      supported: 'Evidence-supported',
      limited: 'Traditional / limited evidence',
    },
    vitals: {
      review: 'AI Health Vitals Review',
      trends: 'Observed Trends',
      abnormal: 'Readings to show your doctor',
      followUp: 'Suggested Follow-up',
    },
  },
  gu: {
    answerThese: 'વધુ સમજવા માટે આ પ્રશ્નોના જવાબ આપો:',
    possible: 'સંભવિત બીમારીઓ (પાકું નિદાન નથી)',
    supporting: 'મેળ ખાતાં લક્ષણો',
    urgency: { urgent: 'તાત્કાલિક સારવાર', soon: 'જલદી ડૉક્ટરને બતાવો', routine: 'સામાન્ય તપાસ' },
    readMore: 'વધુ વાંચો',
    missing: 'હજુ ખૂટતી માહિતી',
    risks: 'કાળજી રાખવા જેવી બાબતો',
    nextSteps: 'હવે શું કરવું',
    doctorVisit: 'ડૉક્ટરને ક્યારે બતાવવું',
    when: { now: 'હમણાં જ: 108 અથવા 112 પર કૉલ કરો', today: 'આજે જ', this_week: 'આ અઠવાડિયામાં', routine: 'સામાન્ય તપાસ વખતે' },
    uncertainty: 'આ કેટલું ચોક્કસ છે?',
    homeCare: 'ઘરે શું કરવું',
    avoid: 'શું ટાળવું અને ચેતવણીનાં ચિહ્નો',
    evidence: 'પુરાવા આધારિત તબીબી માહિતી',
    traditional: 'પરંપરાગત / ઓછા પુરાવાવાળી માહિતી (આયુર્વેદિક અને હોમિયોપેથિક)',
    medicines: 'ડૉક્ટરને પૂછવા જેવી દવાઓ',
    viewSchedule: 'સમયપત્રક જુઓ',
    doctorFirst:
      'પહેલાં ડૉક્ટરની સલાહ લો. આ દવાઓ ડૉક્ટર સાથે ચર્ચા માટે છે, પ્રિસ્ક્રિપ્શન નથી. દવા યોગ્ય છે કે નહીં અને તેનો ડોઝ ડૉક્ટર જ નક્કી કરે છે.',
    prescriptionOnly: 'પ્રિસ્ક્રિપ્શન જરૂરી (Rx)',
    generic: 'જેનેરિક',
    doseByDoctor: 'ડોઝ અને સમય: ફક્ત ડૉક્ટર કહે તે મુજબ',
    whySuggested: 'શા માટે:',
    precautions: 'સાવચેતી:',
    addToSchedule: 'સમયપત્રકમાં ઉમેરો',
    added: 'ઉમેરાઈ ગયું',
    food: 'ખોરાક અને પોષણની સલાહ',
    addAllMeals: 'બધાં ભોજન સમયપત્રકમાં ઉમેરો',
    avoidFoods: 'ઓછું ખાવું / ટાળવું:',
    addMeal: 'સમયપત્રકમાં ઉમેરો',
    tests: 'સૂચવેલી તપાસ:',
    askDoctor: 'ડૉક્ટરને પૂછો',
    specialist: 'નિષ્ણાત:',
    findHospitals: 'ચકાસેલી હોસ્પિટલ શોધો',
    age: 'દર્દીની ઉંમર',
    riskFactors: 'ગર્ભાવસ્થા, ધૂમ્રપાન, તાજેતરની મુસાફરી...?',
    report: {
      test: 'તપાસ',
      result: 'પરિણામ',
      range: 'લેબ રેન્જ',
      flag: 'સ્થિતિ',
      status: { normal: 'સામાન્ય', high: 'વધારે', low: 'ઓછું', borderline: 'સીમા પર', unknown: 'રેન્જ નથી' },
      oneValue:
        'રેન્જની બહારનું એક પરિણામ એ નિદાન નથી. ખોરાક, દવાઓ અને બીજી બાબતોથી તે બદલાઈ શકે છે. ડૉક્ટર બધાં પરિણામો તમારાં લક્ષણો સાથે જુએ છે.',
      questions: 'ડૉક્ટરને પૂછવાના પ્રશ્નો',
      comparison: 'સરખામણી:',
      about: 'આ તપાસ વિશે',
    },
    medicine: {
      uses: 'ઉપયોગ:',
      contraindications: 'ક્યારે ન લેવી:',
      sideEffects: 'આડઅસર:',
      interactions: 'બીજી દવાઓ સાથે અસર:',
      precautions: 'સાવચેતી:',
      brands: 'બ્રાન્ડ નામ:',
      storage: 'સાચવવાની રીત:',
      howToTake: 'કેવી રીતે લેવી:',
      noDose: 'ડોઝ: ફક્ત ડૉક્ટરે લખ્યા મુજબ',
      allergy: 'તમારી પ્રોફાઇલમાં આ દવા કે તેના જેવી દવાની એલર્જી નોંધાયેલી છે. ડૉક્ટરને પૂછ્યા વિના ન લો.',
      checked: 'સત્તાવાર લેબલ સાથે ચકાસેલી માહિતી',
      supported: 'પુરાવા આધારિત',
      limited: 'પરંપરાગત / ઓછા પુરાવા',
    },
    vitals: {
      review: 'AI દ્વારા માપની સમીક્ષા',
      trends: 'જોવા મળેલા ફેરફાર',
      abnormal: 'ડૉક્ટરને બતાવવા જેવાં માપ',
      followUp: 'આગળ શું કરવું',
    },
  },
  hi: {
    answerThese: 'बेहतर समझने के लिए इन सवालों के जवाब दें:',
    possible: 'संभावित बीमारियां (पक्का निदान नहीं)',
    supporting: 'मेल खाते लक्षण',
    urgency: { urgent: 'तुरंत इलाज', soon: 'जल्द डॉक्टर को दिखाएं', routine: 'सामान्य जांच' },
    readMore: 'और पढ़ें',
    missing: 'अभी यह जानकारी नहीं है',
    risks: 'ध्यान देने वाली बातें',
    nextSteps: 'अब क्या करें',
    doctorVisit: 'डॉक्टर को कब दिखाएं',
    when: { now: 'अभी: 108 या 112 पर कॉल करें', today: 'आज ही', this_week: 'इसी हफ़्ते', routine: 'सामान्य जांच के समय' },
    uncertainty: 'यह कितना पक्का है?',
    homeCare: 'घर पर क्या करें',
    avoid: 'क्या न करें और चेतावनी के लक्षण',
    evidence: 'प्रमाण पर आधारित चिकित्सा जानकारी',
    traditional: 'पारंपरिक / कम प्रमाण वाली जानकारी (आयुर्वेदिक और होम्योपैथिक)',
    medicines: 'डॉक्टर से पूछने लायक दवाएं',
    viewSchedule: 'समय-सारणी देखें',
    doctorFirst:
      'पहले डॉक्टर से सलाह लें। ये दवाएं डॉक्टर से चर्चा के लिए हैं, पर्चा नहीं। दवा आपके लिए ठीक है या नहीं और उसकी खुराक डॉक्टर ही तय करते हैं।',
    prescriptionOnly: 'पर्चे पर मिलने वाली (Rx)',
    generic: 'जेनेरिक',
    doseByDoctor: 'खुराक और समय: केवल डॉक्टर के बताए अनुसार',
    whySuggested: 'क्यों:',
    precautions: 'सावधानी:',
    addToSchedule: 'समय-सारणी में जोड़ें',
    added: 'जोड़ दिया गया',
    food: 'खान-पान की सलाह',
    addAllMeals: 'सभी भोजन समय-सारणी में जोड़ें',
    avoidFoods: 'कम खाएं / न खाएं:',
    addMeal: 'समय-सारणी में जोड़ें',
    tests: 'सुझाई गई जांच:',
    askDoctor: 'डॉक्टर से पूछें',
    specialist: 'विशेषज्ञ:',
    findHospitals: 'सत्यापित अस्पताल खोजें',
    age: 'मरीज की उम्र',
    riskFactors: 'गर्भावस्था, धूम्रपान, हाल की यात्रा...?',
    report: {
      test: 'जांच',
      result: 'नतीजा',
      range: 'लैब रेंज',
      flag: 'स्थिति',
      status: { normal: 'सामान्य', high: 'ज़्यादा', low: 'कम', borderline: 'सीमा पर', unknown: 'रेंज नहीं है' },
      oneValue:
        'रेंज से बाहर का एक नतीजा निदान नहीं है। खान-पान, दवाओं और दूसरी बातों से यह बदल सकता है। डॉक्टर सभी नतीजों को आपके लक्षणों के साथ देखते हैं।',
      questions: 'डॉक्टर से पूछने के सवाल',
      comparison: 'तुलना:',
      about: 'इन जांचों के बारे में',
    },
    medicine: {
      uses: 'उपयोग:',
      contraindications: 'कब न लें:',
      sideEffects: 'दुष्प्रभाव:',
      interactions: 'दूसरी दवाओं के साथ असर:',
      precautions: 'सावधानी:',
      brands: 'ब्रांड नाम:',
      storage: 'रखने का तरीका:',
      howToTake: 'कैसे लें:',
      noDose: 'खुराक: केवल डॉक्टर के लिखे अनुसार',
      allergy: 'आपकी प्रोफ़ाइल में इस दवा या ऐसी दवा से एलर्जी दर्ज है। डॉक्टर से पूछे बिना न लें।',
      checked: 'आधिकारिक लेबल से जांची गई जानकारी',
      supported: 'प्रमाण पर आधारित',
      limited: 'पारंपरिक / कम प्रमाण',
    },
    vitals: {
      review: 'AI द्वारा माप की समीक्षा',
      trends: 'देखे गए बदलाव',
      abnormal: 'डॉक्टर को दिखाने लायक माप',
      followUp: 'आगे क्या करें',
    },
  },
};
