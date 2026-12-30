import type { Language, NavSection } from '../types';

export const LANGUAGES: Array<{ code: Language; label: string; native: string }> = [
  { code: 'en', label: 'English', native: 'English' },
  { code: 'gu', label: 'Gujarati', native: 'ગુજરાતી' },
  { code: 'hi', label: 'Hindi', native: 'हिन्दी' },
];

type TranslationDict = {
  brand: string;
  emergencyBtn: string;
  emergencyTitle: string;
  emergencySubtitle: string;
  call108: string;
  call112: string;
  speak: string;
  listening: string;
  readAloud: string;
  stopReading: string;
  heroTitle: string;
  heroSubtitle: string;
  quickCheckSymptoms: string;
  quickAddVital: string;
  nav: Record<NavSection, string>;
  tileHints: Record<Exclude<NavSection, 'home' | 'doctor' | 'admin'>, string>;
  sections: {
    careTools: string;
    todaySnapshot: string;
    installTitle: string;
    installSubtitle: string;
    installBtn: string;
  };
  vitals: {
    title: string;
    subtitle: string;
    addReading: string;
    analyzeAI: string;
    heart_rate: string;
    blood_pressure: string;
    temperature: string;
    blood_glucose: string;
    weight: string;
    height: string;
    bmi: string;
    spo2: string;
    selfReported: string;
    doctorEntered: string;
    device: string;
    noReadings: string;
  };
  assistant: {
    title: string;
    subtitle: string;
    tapBody: string;
    placeholder: string;
    send: string;
    getAnalysisNow: string;
    startFresh: string;
    severityMild: string;
    severityModerate: string;
    severitySevere: string;
    durationLabel: string;
    associatedLabel: string;
    notDiagnosis: string;
  };
  reports: {
    title: string;
    subtitle: string;
    uploadLabel: string;
    pastePlaceholder: string;
    analyzeBtn: string;
    extractedFacts: string;
    aiExplanation: string;
    empty: string;
  };
  medicines: {
    title: string;
    subtitle: string;
    addMed: string;
    scanRx: string;
    reminders: string;
    referenceLib: string;
    taken: string;
    missed: string;
    delayed: string;
    skipped: string;
    morning: string;
    afternoon: string;
    evening: string;
    night: string;
    empty: string;
  };
  nutrition: {
    title: string;
    subtitle: string;
    photoScan: string;
    foodSearch: string;
    dietPlan: string;
    tracker: string;
    estimateNote: string;
    generatePlan: string;
    logMeal: string;
    addWater: string;
  };
  hospitals: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    allDistricts: string;
    allTypes: string;
    verifiedOnly: string;
    verified: string;
    pending: string;
    call: string;
    directions: string;
    emergency24: string;
  };
  timeline: {
    title: string;
    subtitle: string;
    empty: string;
  };
  summary: {
    title: string;
    subtitle: string;
    generateBtn: string;
    printBtn: string;
    approveBtn: string;
    approved: string;
    factsTitle: string;
    observationsTitle: string;
    empty: string;
  };
  profile: {
    title: string;
    subtitle: string;
    save: string;
    privacyTitle: string;
    doctorConsent: string;
    shareConsent: string;
    eraseData: string;
    signInTitle: string;
  };
};

export const T: Record<Language, TranslationDict> = {
  en: {
    brand: 'Svayu',
    emergencyBtn: 'Emergency 108',
    emergencyTitle: 'Medical Emergency? Call Immediately',
    emergencySubtitle: 'In India & Gujarat, do not wait for app replies if you have chest pain, trouble breathing, stroke signs, unconsciousness, or severe bleeding.',
    call108: 'Call 108 Ambulance',
    call112: 'Call 112 Emergency',
    speak: 'Speak',
    listening: 'Listening...',
    readAloud: 'Listen',
    stopReading: 'Stop',
    heroTitle: 'Your family health, clear and connected',
    heroSubtitle: 'Check symptoms by voice or body map, track BP & sugar, read lab reports, manage medicines, plan Gujarati meals, and find verified hospitals across Gujarat.',
    quickCheckSymptoms: 'Check Symptoms',
    quickAddVital: 'Add Vitals',
    nav: {
      home: 'Home',
      assistant: 'Ask AI',
      vitals: 'Health Vitals',
      reports: 'Lab Reports',
      library: 'Health Library',
      medicines: 'Medicines',
      reminders: 'Smart Reminders',
      family: 'Family Care',
      nutrition: 'Food & Diet',
      hospitals: 'Hospitals',
      timeline: 'Timeline',
      summary: 'Doctor Summary',
      profile: 'Profile',
      doctor: 'Doctor View',
      admin: 'Admin',
    },
    tileHints: {
      assistant: 'Speak or tap body pain',
      vitals: 'BP, sugar, heart, SpO2',
      reports: 'Scan PDF or photo',
      library: 'Illnesses, medicines & sources',
      medicines: 'Reminders & timings',
      reminders: 'Medicine, meal & water alerts',
      family: 'OTP-verified family meds',
      nutrition: 'Meals, calories & plan',
      hospitals: 'Verified Gujarat care',
      timeline: 'Full dated history',
      summary: 'Ready sheet for doctor',
      profile: 'Name, consent & account',
    },
    sections: {
      careTools: 'Tap what you need',
      todaySnapshot: 'Today at a glance',
      installTitle: 'Install Svayu on your phone',
      installSubtitle: 'Works smoothly like an Android app with quick access from your home screen.',
      installBtn: 'Install App',
    },
    vitals: {
      title: 'My Health Vitals',
      subtitle: 'Record actual readings from home meters, doctors, or compatible devices. Never guessed.',
      addReading: 'Add My Health Vitals',
      analyzeAI: 'AI Vitals Review',
      heart_rate: 'Heart Rate',
      blood_pressure: 'Blood Pressure',
      temperature: 'Temperature',
      blood_glucose: 'Blood Glucose',
      weight: 'Weight',
      height: 'Height',
      bmi: 'BMI',
      spo2: 'SpO2 Oxygen',
      selfReported: 'Self-reported',
      doctorEntered: 'Doctor entered',
      device: 'Device',
      noReadings: 'No readings yet. Tap "Add My Health Vitals" to log your first real measurement.',
    },
    assistant: {
      title: 'AI Medical Assistant',
      subtitle: 'Educational guidance only — tap where it hurts, speak, or type. We ask follow-up questions first.',
      tapBody: 'Tap where you feel discomfort',
      placeholder: 'Tell me your symptom (e.g., knee pain, fever since 2 days)...',
      send: 'Send',
      getAnalysisNow: 'Show Possible Guidance',
      startFresh: 'New Chat',
      severityMild: 'Mild',
      severityModerate: 'Moderate',
      severitySevere: 'Severe',
      durationLabel: 'How long?',
      associatedLabel: 'Other symptoms?',
      notDiagnosis: 'Educational possibilities only — not a confirmed diagnosis. Consult a qualified doctor.',
    },
    reports: {
      title: 'My Medical Reports',
      subtitle: 'Upload PDF, JPG, or PNG lab reports to extract values against the printed lab reference range.',
      uploadLabel: 'Upload Report (PDF / Photo)',
      pastePlaceholder: 'Or paste report text (e.g., Hemoglobin: 11.2 g/dL, ref 12-16; Fasting Glucose: 118 mg/dL, ref 70-100)...',
      analyzeBtn: 'Read & Explain Report',
      extractedFacts: 'Extracted Lab Values',
      aiExplanation: 'Simple Explanation',
      empty: 'No medical reports saved yet. Upload a CBC, sugar, thyroid, lipid, or scan report to get started.',
    },
    medicines: {
      title: 'My Medicines & Reminders',
      subtitle: 'Follow only your doctor’s prescription. Mark doses taken, missed, delayed, or skipped as instructed.',
      addMed: 'Add Medicine',
      scanRx: 'Scan Prescription Photo',
      reminders: 'Daily Schedule',
      referenceLib: 'Medicine Info Library',
      taken: 'Taken',
      missed: 'Missed',
      delayed: 'Delayed',
      skipped: 'Skipped',
      morning: 'Morning',
      afternoon: 'Afternoon',
      evening: 'Evening',
      night: 'Night',
      empty: 'No prescribed medicines added yet. Add manually or scan a prescription photo.',
    },
    nutrition: {
      title: 'Food & Diet Management',
      subtitle: 'Search Gujarati & Indian foods, estimate a meal photo, and generate a weekly diet chart.',
      photoScan: 'Estimate Meal Photo',
      foodSearch: 'Food Database',
      dietPlan: 'Weekly Diet Plan',
      tracker: 'Today’s Meals',
      estimateNote: 'Photo nutrition values are estimates. Please confirm portion size and ingredients.',
      generatePlan: 'Create 7-Day Diet Plan',
      logMeal: 'Log Meal',
      addWater: '+1 Glass Water',
    },
    hospitals: {
      title: 'Gujarat Hospital Directory',
      subtitle: 'Search hospitals across Gujarat districts by specialty and verified status — no paid rankings.',
      searchPlaceholder: 'Search hospital, city, or specialty (e.g., Orthopedic)...',
      allDistricts: 'All Districts',
      allTypes: 'All Types',
      verifiedOnly: 'Verified Only',
      verified: 'Verified',
      pending: 'Pending Check',
      call: 'Call',
      directions: 'Directions',
      emergency24: 'Emergency Available',
    },
    timeline: {
      title: 'My Health Timeline',
      subtitle: 'Every symptom check, report, medicine, vital reading, and doctor visit in date order.',
      empty: 'Your timeline will fill automatically as you record symptoms, vitals, reports, or medicines.',
    },
    summary: {
      title: 'Doctor Visit Summary',
      subtitle: 'One clean sheet for your doctor separating exact facts from AI observations. Print or save as PDF.',
      generateBtn: 'Prepare New Summary',
      printBtn: 'Print / Save PDF',
      approveBtn: 'Approve for Sharing',
      approved: 'Approved by You',
      factsTitle: 'Exact Recorded Facts',
      observationsTitle: 'Unconfirmed Observations to Discuss',
      empty: 'No summary created yet. Tap "Prepare New Summary" before your next doctor visit.',
    },
    profile: {
      title: 'Profile, Privacy & Account',
      subtitle: 'You control who can see your health records. Change consent anytime.',
      save: 'Save Profile',
      privacyTitle: 'Consent & Data Control',
      doctorConsent: 'Allow Authorized Doctor View (audit logged)',
      shareConsent: 'Allow sharing approved summaries with doctors',
      eraseData: 'Erase All My Data',
      signInTitle: 'My Account',
    },
  },
  gu: {
    brand: 'Svayu',
    emergencyBtn: 'ઇમરજન્સી 108',
    emergencyTitle: 'તાત્કાલિક તબીબી કટોકટી? તરત કૉલ કરો',
    emergencySubtitle: 'છાતીમાં દુખાવો, શ્વાસની તકલીફ, લકવાના ચિહ્નો, બેભાન અવસ્થા અથવા વધુ લોહી નીકળતું હોય તો એપની રાહ ન જુઓ.',
    call108: '108 એમ્બ્યુલન્સ કૉલ',
    call112: '112 ઇમરજન્સી કૉલ',
    speak: 'બોલો',
    listening: 'સાંભળી રહ્યા છીએ...',
    readAloud: 'સાંભળો',
    stopReading: 'બંધ કરો',
    heroTitle: 'તમારા પરિવારનું આરોગ્ય, સરળ અને એકસાથે',
    heroSubtitle: 'બોલીને કે શરીરના ભાગ પર ટચ કરીને લક્ષણો તપાસો, BP-સુગર નોંધો, રિપોર્ટ વાંચો, દવાઓના રિમાઇન્ડર રાખો અને ગુજરાતની ચકાસાયેલ હોસ્પિટલ શોધો.',
    quickCheckSymptoms: 'લક્ષણો તપાસો',
    quickAddVital: 'માપ ઉમેરો',
    nav: {
      home: 'હોમ',
      assistant: 'AI સહાયક',
      vitals: 'આરોગ્ય માપ',
      reports: 'રિપોર્ટ',
      library: 'આરોગ્ય માહિતી',
      medicines: 'દવાઓ',
      reminders: 'સ્માર્ટ રિમાઇન્ડર',
      family: 'પરિવાર કેર',
      nutrition: 'ખોરાક-ડાયેટ',
      hospitals: 'હોસ્પિટલ',
      timeline: 'ઈતિહાસ',
      summary: 'ડૉક્ટર સારાંશ',
      profile: 'પ્રોફાઇલ',
      doctor: 'ડૉક્ટર વ્યૂ',
      admin: 'એડમિન',
    },
    tileHints: {
      assistant: 'બોલો અથવા દુખાવો બતાવો',
      vitals: 'BP, સુગર, હૃદય, SpO2',
      reports: 'PDF કે ફોટો વાંચો',
      library: 'બીમારી, દવા અને સ્ત્રોત',
      medicines: 'સમયસર યાદ અપાવે',
      reminders: 'દવા, ભોજન અને પાણી એલર્ટ',
      family: 'OTPથી પરિવારની દવાઓ',
      nutrition: 'ગુજરાતી ખોરાક અને ચાર્ટ',
      hospitals: 'ગુજરાતની ચકાસાયેલ હોસ્પિટલ',
      timeline: 'તારીખ મુજબ બધો રેકોર્ડ',
      summary: 'ડૉક્ટરને બતાવવાનું પેજ',
      profile: 'નામ, મંજૂરી અને સુરક્ષા',
    },
    sections: {
      careTools: 'તમારે જે જોઈએ તે દબાવો',
      todaySnapshot: 'આજની ટૂંકી વિગત',
      installTitle: 'તમારા ફોનમાં Svayu ઇન્સ્ટોલ કરો',
      installSubtitle: 'હોમ સ્ક્રીન પરથી Android એપ જેવી સરળતાથી વાપરો.',
      installBtn: 'એપ ઇન્સ્ટોલ કરો',
    },
    vitals: {
      title: 'મારા આરોગ્ય માપ (Vitals)',
      subtitle: 'મશીનથી અથવા ડૉક્ટરે લીધેલા સાચા માપ અહીં નોંધો.',
      addReading: 'નવું માપ ઉમેરો',
      analyzeAI: 'AI વિશ્લેષણ',
      heart_rate: 'હૃદયના ધબકારા',
      blood_pressure: 'બ્લડ પ્રેશર (BP)',
      temperature: 'તાપમાન (તાવ)',
      blood_glucose: 'બ્લડ સુગર',
      weight: 'વજન',
      height: 'ઊંચાઈ',
      bmi: 'BMI',
      spo2: 'SpO2 ઓક્સિજન',
      selfReported: 'પોતે નોંધેલ',
      doctorEntered: 'ડૉક્ટરે નોંધેલ',
      device: 'ડિવાઇસ',
      noReadings: 'હજુ સુધી કોઈ માપ નોંધાયેલ નથી. ઉપરના બટનથી પહેલું માપ ઉમેરો.',
    },
    assistant: {
      title: 'AI મેડિકલ સહાયક',
      subtitle: 'માહિતી માટે જ — જ્યાં દુખાવો હોય ત્યાં ટચ કરો, બોલો અથવા લખો.',
      tapBody: 'જ્યાં તકલીફ હોય ત્યાં ટચ કરો',
      placeholder: 'તમારી તકલીફ લખો અથવા બોલો (દા.ત., ઘૂંટણમાં દુખાવો, 2 દિવસથી તાવ)...',
      send: 'મોકલો',
      getAnalysisNow: 'સંભવિત માહિતી બતાવો',
      startFresh: 'નવી વાતચીત',
      severityMild: 'હળવું',
      severityModerate: 'મધ્યમ',
      severitySevere: 'તીવ્ર',
      durationLabel: 'કેટલા સમયથી?',
      associatedLabel: 'બીજી તકલીફ?',
      notDiagnosis: 'આ ફક્ત સંભવિત માહિતી છે, પાકું નિદાન નથી. ડૉક્ટરની સલાહ લો.',
    },
    reports: {
      title: 'મારા મેડિકલ રિપોર્ટ',
      subtitle: 'PDF અથવા ફોટો અપલોડ કરો — રિપોર્ટના આંકડા સરળ ગુજરાતીમાં સમજો.',
      uploadLabel: 'રિપોર્ટ અપલોડ કરો (PDF / ફોટો)',
      pastePlaceholder: 'અથવા રિપોર્ટની વિગત લખો...',
      analyzeBtn: 'રિપોર્ટ વાંચો અને સમજાવો',
      extractedFacts: 'રિપોર્ટમાંથી મળેલા આંકડા',
      aiExplanation: 'સરળ સમજૂતી',
      empty: 'હજુ કોઈ રિપોર્ટ અપલોડ કર્યો નથી.',
    },
    medicines: {
      title: 'મારી દવાઓ અને રિમાઇન્ડર',
      subtitle: 'ફક્ત ડૉક્ટરે લખેલી દવા જ ઉમેરો અને લીધાની નોંધ રાખો.',
      addMed: 'દવા ઉમેરો',
      scanRx: 'પ્રિસ્ક્રિપ્શન ફોટો સ્કેન',
      reminders: 'આજનો સમયપત્રક',
      referenceLib: 'દવાની માહિતી',
      taken: 'લીધી',
      missed: 'ચૂકી ગયા',
      delayed: 'મોડી લીધી',
      skipped: 'સલાહ મુજબ છોડી',
      morning: 'સવાર',
      afternoon: 'બપોર',
      evening: 'સાંજ',
      night: 'રાત',
      empty: 'હજુ કોઈ દવા ઉમેરેલી નથી.',
    },
    nutrition: {
      title: 'ખોરાક અને ડાયેટ પ્લાન',
      subtitle: 'ગુજરાતી-ભારતીય ખોરાક શોધો, ફોટા પરથી કેલરી જાણો અને 7 દિવસનો ચાર્ટ બનાવો.',
      photoScan: 'ભોજનનો ફોટો તપાસો',
      foodSearch: 'ખોરાકની યાદી',
      dietPlan: 'અઠવાડિયાનો ડાયેટ ચાર્ટ',
      tracker: 'આજનો ખોરાક',
      estimateNote: 'ફોટા પરથી અંદાજિત મૂલ્ય છે. કૃપા કરીને માત્રા ચકાસી લો.',
      generatePlan: '7 દિવસનો ચાર્ટ બનાવો',
      logMeal: 'નોંધો',
      addWater: '+1 ગ્લાસ પાણી',
    },
    hospitals: {
      title: 'ગુજરાત હોસ્પિટલ ડિરેક્ટરી',
      subtitle: 'જિલ્લા અને વિભાગ મુજબ ચકાસાયેલ હોસ્પિટલો શોધો.',
      searchPlaceholder: 'હોસ્પિટલ, શહેર અથવા વિભાગ શોધો...',
      allDistricts: 'બધા જિલ્લા',
      allTypes: 'બધા પ્રકાર',
      verifiedOnly: 'ફક્ત ચકાસાયેલ',
      verified: 'ચકાસાયેલ',
      pending: 'ચકાસણી બાકી',
      call: 'કૉલ',
      directions: 'રસ્તો',
      emergency24: 'ઇમરજન્સી ઉપલબ્ધ',
    },
    timeline: {
      title: 'મારો આરોગ્ય ઈતિહાસ',
      subtitle: 'દરેક લક્ષણ, રિપોર્ટ, દવા અને માપ તારીખ મુજબ એક જ જગ્યાએ.',
      empty: 'હજુ કોઈ ઈતિહાસ નોંધાયેલ નથી.',
    },
    summary: {
      title: 'ડૉક્ટર મુલાકાત સારાંશ',
      subtitle: 'ડૉક્ટરને બતાવવા માટે સાચી વિગતો અને AI અવલોકનો અલગથી.',
      generateBtn: 'નવો સારાંશ બનાવો',
      printBtn: 'પ્રિન્ટ / PDF સાચવો',
      approveBtn: 'શેર કરવા મંજૂરી આપો',
      approved: 'તમે મંજૂર કરેલ',
      factsTitle: 'નોંધાયેલા સાચા તથ્યો',
      observationsTitle: 'ડૉક્ટર સાથે ચર્ચા કરવાની બાબતો',
      empty: 'હજુ કોઈ સારાંશ બનાવ્યો નથી.',
    },
    profile: {
      title: 'પ્રોફાઇલ અને પ્રાઇવસી',
      subtitle: 'તમારી માહિતી પર સંપૂર્ણ નિયંત્રણ તમારું છે.',
      save: 'પ્રોફાઇલ સાચવો',
      privacyTitle: 'મંજૂરી અને સુરક્ષા',
      doctorConsent: 'મંજૂર ડૉક્ટર વ્યૂની પરવાનગી આપો',
      shareConsent: 'સારાંશ શેર કરવાની પરવાનગી આપો',
      eraseData: 'બધો રેકોર્ડ ભૂંસી નાખો',
      signInTitle: 'મારું ખાતું',
    },
  },
  hi: {
    brand: 'Svayu',
    emergencyBtn: 'इमरजेंसी 108',
    emergencyTitle: 'गंभीर आपात स्थिति? तुरंत कॉल करें',
    emergencySubtitle: 'सीने में दर्द, सांस की तकलीफ, लकवे के लक्षण, बेहोशी या तेज खून बहने पर ऐप के जवाब का इंतजार न करें।',
    call108: '108 एम्बुलेंस कॉल',
    call112: '112 इमरजेंसी कॉल',
    speak: 'बोलें',
    listening: 'सुन रहे हैं...',
    readAloud: 'सुनें',
    stopReading: 'रोकें',
    heroTitle: 'आपके परिवार की सेहत, आसान और सुरक्षित',
    heroSubtitle: 'बोलकर या शरीर का हिस्सा चुनकर लक्षण जांचें, BP-शुगर लिखें, रिपोर्ट समझें, दवा रिमाइंडर लगाएं और गुजरात के सत्यापित अस्पताल खोजें।',
    quickCheckSymptoms: 'लक्षण जांचें',
    quickAddVital: 'माप जोड़ें',
    nav: {
      home: 'होम',
      assistant: 'AI सहायक',
      vitals: 'स्वास्थ्य माप',
      reports: 'रिपोर्ट',
      library: 'स्वास्थ्य जानकारी',
      medicines: 'दवाएं',
      reminders: 'स्मार्ट रिमाइंडर',
      family: 'परिवार केयर',
      nutrition: 'भोजन-डाइट',
      hospitals: 'अस्पताल',
      timeline: 'इतिहास',
      summary: 'डॉक्टर सारांश',
      profile: 'प्रोफ़ाइल',
      doctor: 'डॉक्टर व्यू',
      admin: 'एडमिन',
    },
    tileHints: {
      assistant: 'बोलें या दर्द का स्थान चुनें',
      vitals: 'BP, शुगर, दिल, SpO2',
      reports: 'PDF या फोटो स्कैन करें',
      library: 'बीमारी, दवा और स्रोत',
      medicines: 'समय पर दवा की याद',
      reminders: 'दवा, भोजन और पानी अलर्ट',
      family: 'OTP से परिवार की दवाएं',
      nutrition: 'भारतीय भोजन और डाइट चार्ट',
      hospitals: 'गुजरात के सत्यापित अस्पताल',
      timeline: 'तारीख अनुसार पूरा रिकॉर्ड',
      summary: 'डॉक्टर के लिए तैयार रिपोर्ट',
      profile: 'नाम, सहमति और खाता',
    },
    sections: {
      careTools: 'आपको क्या चाहिए, चुनें',
      todaySnapshot: 'आज की झलक',
      installTitle: 'फ़ोन पर Svayu इंस्टॉल करें',
      installSubtitle: 'होम स्क्रीन से Android ऐप की तरह तेज़ी से खोलें।',
      installBtn: 'ऐप इंस्टॉल करें',
    },
    vitals: {
      title: 'मेरे स्वास्थ्य माप (Vitals)',
      subtitle: 'घर के मीटर या डॉक्टर से लिए गए असली माप ही दर्ज करें।',
      addReading: 'नया माप जोड़ें',
      analyzeAI: 'AI समीक्षा',
      heart_rate: 'हृदय गति',
      blood_pressure: 'ब्लड प्रेशर (BP)',
      temperature: 'तापमान (बुखार)',
      blood_glucose: 'ब्लड शुगर',
      weight: 'वजन',
      height: 'लंबाई',
      bmi: 'BMI',
      spo2: 'SpO2 ऑक्सीजन',
      selfReported: 'स्वयं दर्ज',
      doctorEntered: 'डॉक्टर द्वारा दर्ज',
      device: 'डिवाइस',
      noReadings: 'अभी कोई माप नहीं है। ऊपर से पहला माप जोड़ें।',
    },
    assistant: {
      title: 'AI मेडिकल सहायक',
      subtitle: 'सिर्फ जानकारी के लिए — बोलें, लिखें या शरीर पर दर्द की जगह छुएं।',
      tapBody: 'जहां तकलीफ है वहां छुएं',
      placeholder: 'अपने लक्षण बताएं (जैसे: घुटने में दर्द, 2 दिन से बुखार)...',
      send: 'भेजें',
      getAnalysisNow: 'संभावित जानकारी देखें',
      startFresh: 'नई चैट',
      severityMild: 'हल्का',
      severityModerate: 'मध्यम',
      severitySevere: 'तेज',
      durationLabel: 'कितने समय से?',
      associatedLabel: 'अन्य लक्षण?',
      notDiagnosis: 'यह केवल संभावित जानकारी है, पक्का निदान नहीं। डॉक्टर से परामर्श लें।',
    },
    reports: {
      title: 'मेरी मेडिकल रिपोर्ट',
      subtitle: 'PDF या फोटो अपलोड करके रिपोर्ट को सरल भाषा में समझें।',
      uploadLabel: 'रिपोर्ट अपलोड करें (PDF / फोटो)',
      pastePlaceholder: 'या रिपोर्ट की वैल्यू यहां पेस्ट करें...',
      analyzeBtn: 'रिपोर्ट पढ़ें और समझाएं',
      extractedFacts: 'रिपोर्ट से मिली वैल्यू',
      aiExplanation: 'सरल व्याख्या',
      empty: 'अभी कोई रिपोर्ट अपलोड नहीं हुई है।',
    },
    medicines: {
      title: 'मेरी दवाएं और रिमाइंडर',
      subtitle: 'केवल डॉक्टर के पर्चे के अनुसार दवाएं जोड़ें।',
      addMed: 'दवा जोड़ें',
      scanRx: 'पर्चे की फोटो स्कैन',
      reminders: 'आज का समय',
      referenceLib: 'दवा जानकारी',
      taken: 'ली गई',
      missed: 'छूट गई',
      delayed: 'देर से ली',
      skipped: 'सलाह से छोड़ी',
      morning: 'सुबह',
      afternoon: 'दोपहर',
      evening: 'शाम',
      night: 'रात',
      empty: 'अभी कोई दवा नहीं जोड़ी गई है।',
    },
    nutrition: {
      title: 'भोजन और डाइट प्रबंधन',
      subtitle: 'गुजराती व भारतीय भोजन खोजें, फोटो से कैलोरी जानें और साप्ताहिक चार्ट बनाएं।',
      photoScan: 'भोजन फोटो जांचें',
      foodSearch: 'भोजन सूची',
      dietPlan: 'साप्ताहिक डाइट चार्ट',
      tracker: 'आज का भोजन',
      estimateNote: 'फोटो से मिली वैल्यू अनुमानित हैं। कृपया मात्रा जांच लें।',
      generatePlan: '7-दिन का प्लान बनाएं',
      logMeal: 'जोड़ें',
      addWater: '+1 गिलास पानी',
    },
    hospitals: {
      title: 'गुजरात अस्पताल निर्देशिका',
      subtitle: 'जिले और विशेषज्ञता के अनुसार सत्यापित अस्पताल खोजें।',
      searchPlaceholder: 'अस्पताल, शहर या विशेषज्ञ खोजें...',
      allDistricts: 'सभी जिले',
      allTypes: 'सभी प्रकार',
      verifiedOnly: 'केवल सत्यापित',
      verified: 'सत्यापित',
      pending: 'जांच लंबित',
      call: 'कॉल',
      directions: 'दिशा',
      emergency24: 'इमरजेंसी उपलब्ध',
    },
    timeline: {
      title: 'मेरा स्वास्थ्य इतिहास',
      subtitle: 'सभी लक्षण, रिपोर्ट, दवाएं और माप तारीख के क्रम में।',
      empty: 'अभी कोई इतिहास दर्ज नहीं है।',
    },
    summary: {
      title: 'डॉक्टर विजिट सारांश',
      subtitle: 'डॉक्टर को दिखाने के लिए सही तथ्य और AI सुझाव अलग-अलग।',
      generateBtn: 'नया सारांश बनाएं',
      printBtn: 'प्रिंट / PDF सेव करें',
      approveBtn: 'साझा करने की मंजूरी',
      approved: 'मंजूर किया गया',
      factsTitle: 'दर्ज किए गए सटीक तथ्य',
      observationsTitle: 'डॉक्टर से चर्चा करने योग्य बातें',
      empty: 'अभी कोई सारांश नहीं बना है।',
    },
    profile: {
      title: 'प्रोफ़ाइल और गोपनीयता',
      subtitle: 'अपने डेटा पर पूरा नियंत्रण आपका है।',
      save: 'प्रोफ़ाइल सेव करें',
      privacyTitle: 'सहमति और डेटा नियंत्रण',
      doctorConsent: 'अधिकृत डॉक्टर व्यू की अनुमति दें',
      shareConsent: 'सारांश साझा करने की अनुमति दें',
      eraseData: 'मेरे सभी रिकॉर्ड हटाएं',
      signInTitle: 'मेरा खाता',
    },
  },
};

/** Messages about saving and loading, shared by several screens. */
export const STATUS_TEXT: Record<
  Language,
  {
    loading: string;
    loadFailed: string;
    answerRejected: string;
    savedOffline: string;
    reviewed: string;
    checkingSession: string;
    cannotConnect: string;
    sessionEnded: string;
    rememberMe: string;
    rememberHint: string;
  }
> = {
  en: {
    checkingSession: 'Checking whether you are signed in...',
    cannotConnect: 'Svayu cannot be reached. Trying again...',
    sessionEnded: 'Your session has ended. Please sign in again.',
    rememberMe: 'Remember me on this device',
    rememberHint: 'Leave this off on a shared device. You are then signed out when the browser closes.',
    loading: 'Loading your health records...',
    loadFailed: 'This could not be loaded. Check your internet connection and try again.',
    answerRejected: 'This answer could not be saved. Please open the reminder and record it again.',
    savedOffline: 'No connection. Your answer is kept on this device and will be sent later.',
    reviewed: 'Reviewed by your doctor',
  },
  gu: {
    checkingSession: 'તમે સાઇન ઇન છો કે નહીં તે તપાસી રહ્યા છીએ...',
    cannotConnect: 'સ્વાયુ સાથે સંપર્ક થઈ શકતો નથી. ફરી પ્રયત્ન કરી રહ્યા છીએ...',
    sessionEnded: 'તમારું સેશન પૂરું થયું છે. કૃપા કરીને ફરી સાઇન ઇન કરો.',
    rememberMe: 'આ ડિવાઇસ પર મને સાઇન ઇન રાખો',
    rememberHint: 'બીજા લોકો પણ વાપરતા હોય તેવા ડિવાઇસ પર આ બંધ રાખો. પછી બ્રાઉઝર બંધ થતાં તમે સાઇન આઉટ થઈ જશો.',
    loading: 'તમારા આરોગ્ય રેકોર્ડ લોડ થઈ રહ્યા છે...',
    loadFailed: 'આ લોડ થઈ શક્યું નહીં. ઇન્ટરનેટ કનેક્શન તપાસો અને ફરી પ્રયત્ન કરો.',
    answerRejected: 'આ જવાબ સાચવી શકાયો નહીં. કૃપા કરીને રિમાઇન્ડર ખોલીને ફરી નોંધો.',
    savedOffline: 'કનેક્શન નથી. તમારો જવાબ આ ઉપકરણ પર રાખ્યો છે અને પછી મોકલાશે.',
    reviewed: 'તમારા ડૉક્ટરે તપાસ્યું છે',
  },
  hi: {
    checkingSession: 'जांच रहे हैं कि आप साइन इन हैं या नहीं...',
    cannotConnect: 'स्वायु से संपर्क नहीं हो पा रहा है। फिर कोशिश कर रहे हैं...',
    sessionEnded: 'आपका सेशन समाप्त हो गया है। कृपया फिर से साइन इन करें।',
    rememberMe: 'इस डिवाइस पर मुझे साइन इन रखें',
    rememberHint: 'दूसरों के साथ साझा डिवाइस पर इसे बंद रखें। तब ब्राउज़र बंद होने पर आप साइन आउट हो जाएंगे।',
    loading: 'आपके स्वास्थ्य रिकॉर्ड लोड हो रहे हैं...',
    loadFailed: 'यह लोड नहीं हो सका। इंटरनेट कनेक्शन जांचें और फिर कोशिश करें।',
    answerRejected: 'यह जवाब सहेजा नहीं जा सका। कृपया रिमाइंडर खोलकर फिर से दर्ज करें।',
    savedOffline: 'कनेक्शन नहीं है। आपका जवाब इस डिवाइस पर रखा गया है और बाद में भेजा जाएगा।',
    reviewed: 'आपके डॉक्टर ने देख लिया है',
  },
};
