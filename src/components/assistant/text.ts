import type { Language } from '../../types';

interface AssistantText {
  tagline: string;
  hello: string;
  helloHint: string;
  type: string;
  typeHint: string;
  speak: string;
  speakHint: string;
  upload: string;
  uploadHint: string;
  optional: string;
  you: string;
  spoken: string;
  thinking: string;
  readingReport: string;
  newProblem: string;
  tryAgain: string;
  edit: string;
  notSent: string;
  explanations: string;
  guidance: string;
  avoid: string;
  warnings: string;
  noWarnings: string;
  questions: string;
  more: string;
  helpful: string;
  notHelpful: string;
  readAloud: string;
  saveSummary: string;
  saving: string;
  saved: string;
  openSummary: string;
  saveHint: string;
  reportRead: string;
  openReports: string;
  checkValues: string;
  message: string;
  attach: string;
  removeFile: string;
  isPhoto: string;
  isReport: string;
  reportNote: string;
  mic: string;
  badFile: string;
  bigFile: string;
  unreadable: string;
  recording: string;
  recordingHint: string;
  stop: string;
  cancel: string;
  checkWords: string;
  onlySpoken: string;
  typedKept: string;
  recordAgain: string;
  addToTyped: string;
  sameProblem: string;
  otherProblem: string;
  nothingHeard: string;
  included: string;
  removeDetails: string;
  notIncluded: string;
  useThese: string;
  panelTitle: string;
  panelHint: string;
  optionalTag: string;
  close: string;
  show: string;
  hide: string;
  tabs: { symptoms: string; details: string; history: string };
  where: string;
  which: string;
  since: string;
  severity: string;
  other: string;
  fromProfile: string;
  profileUse: string;
  conditions: string;
  allergies: string;
  medicines: string;
  notEntered: string;
  editProfile: string;
  noHistory: string;
  historyNote: string;
  emergency: string;
  discussed: string;
  specialist: string;
  clear: string;
  ask: string;
  askHint: string;
  aboutPhoto: string;
  addedReport: string;
  addedDetails: string;
  callNow: string;
}

export const TEXT: Record<Language, AssistantText> = {
  en: {
    tagline: 'Health information, not a diagnosis',
    hello: 'How are you feeling today?',
    helloHint: 'Tell me what is troubling you in your own words. I will ask a few questions before suggesting anything.',
    type: 'Type',
    typeHint: 'Write your symptoms',
    speak: 'Speak',
    speakHint: 'Say it, then check the words',
    upload: 'Upload',
    uploadHint: 'A photo or a medical report',
    optional: 'You can also choose symptoms and a body area first. This is optional.',
    you: 'You',
    spoken: 'Spoken',
    thinking: 'Svayu is thinking...',
    readingReport: 'Reading your report...',
    newProblem: 'A different problem',
    tryAgain: 'Try again',
    edit: 'Edit',
    notSent: 'Not sent',
    explanations: 'Possible explanations',
    guidance: 'General guidance',
    avoid: 'Better to avoid',
    warnings: 'Warning signs: get care quickly',
    noWarnings: 'Call 108 for chest pain, trouble breathing, fainting, stroke signs or heavy bleeding.',
    questions: 'Follow-up questions',
    more: 'More medical information',
    helpful: 'Helpful',
    notHelpful: 'Not Helpful',
    readAloud: 'Read Aloud',
    saveSummary: 'Save Summary',
    saving: 'Saving...',
    saved: 'Saved',
    openSummary: 'Open Doctor Summary',
    saveHint: 'Prepares a Doctor Summary from your saved records, including this consultation',
    reportRead: 'Your report, explained',
    openReports: 'Open in Lab Reports',
    checkValues: 'Read by AI. Please compare the values with the printed report.',
    message: 'Your message',
    attach: 'Attach a photo or report',
    removeFile: 'Remove the file',
    isPhoto: 'Photo of the problem',
    isReport: 'Medical report',
    reportNote: 'The report will be read and saved in Lab Reports.',
    mic: 'Speak your message',
    badFile: 'Please choose a JPG, PNG or WebP photo, or a PDF report.',
    bigFile: 'This file is too large. Please choose one under 7 MB.',
    unreadable: 'This file could not be read.',
    recording: 'Listening',
    recordingHint: 'Speak now. Your words appear here.',
    stop: 'Stop',
    cancel: 'Cancel',
    checkWords: 'Check your words before sending',
    onlySpoken: 'Only these words are sent, without the health details or a file.',
    typedKept: 'Your typed text is kept:',
    recordAgain: 'Record again',
    addToTyped: 'Move to typed message',
    sameProblem: 'About this conversation',
    otherProblem: 'A different problem',
    nothingHeard: 'Nothing was heard. Tap the microphone and try again.',
    included: 'Sent with typed messages:',
    removeDetails: 'Stop sending these health details',
    notIncluded: 'Your health details have changed and are not included yet.',
    useThese: 'Use these',
    panelTitle: 'Add Health Details',
    panelHint: 'Fill in only what you want to share.',
    optionalTag: '(Optional)',
    close: 'Close health details',
    show: 'Add health details',
    hide: 'Hide health details',
    tabs: { symptoms: 'Symptoms', details: 'Details', history: 'History' },
    where: 'Where is the problem?',
    which: 'What do you feel?',
    since: 'How long?',
    severity: 'How bad is it? (1 to 10)',
    other: 'Any other symptom',
    fromProfile: 'From your profile',
    profileUse: 'Svayu uses these with every question, for your safety.',
    conditions: 'Health conditions',
    allergies: 'Allergies',
    medicines: 'Current medicines',
    notEntered: 'Not entered',
    editProfile: 'Edit profile',
    noHistory: 'No consultations yet. Your past consultations will appear here.',
    historyNote: 'What the AI said earlier. It is information, not a diagnosis.',
    emergency: 'Emergency warning',
    discussed: 'Possibilities discussed',
    specialist: 'Doctor to see',
    clear: 'Clear',
    ask: 'Update & Ask AI',
    askHint: 'Choose at least one detail, or just type or speak your question.',
    aboutPhoto: 'Please look at this photo carefully and ask relevant follow-up questions.',
    addedReport: 'I added a medical report:',
    addedDetails: 'I shared some health details.',
    callNow: 'Emergency? Call 108',
  },
  gu: {
    tagline: 'આરોગ્યની માહિતી, નિદાન નહીં',
    hello: 'આજે તમને કેવું લાગે છે?',
    helloHint: 'તમારી તકલીફ તમારા શબ્દોમાં જણાવો. કંઈ સૂચવતાં પહેલાં હું થોડા પ્રશ્નો પૂછીશ.',
    type: 'લખો',
    typeHint: 'તમારાં લક્ષણો લખો',
    speak: 'બોલો',
    speakHint: 'બોલો, પછી શબ્દો તપાસો',
    upload: 'અપલોડ કરો',
    uploadHint: 'ફોટો અથવા મેડિકલ રિપોર્ટ',
    optional: 'તમે પહેલાં લક્ષણો અને શરીરનો ભાગ પણ પસંદ કરી શકો છો. આ જરૂરી નથી.',
    you: 'તમે',
    spoken: 'બોલીને જણાવ્યું',
    thinking: 'સ્વાયુ વિચારી રહ્યું છે...',
    readingReport: 'તમારો રિપોર્ટ વંચાઈ રહ્યો છે...',
    newProblem: 'બીજી તકલીફ',
    tryAgain: 'ફરી પ્રયાસ કરો',
    edit: 'સુધારો',
    notSent: 'મોકલાયું નથી',
    explanations: 'સંભવિત કારણો',
    guidance: 'સામાન્ય માર્ગદર્શન',
    avoid: 'શું ટાળવું',
    warnings: 'ચેતવણીનાં ચિહ્નો: તરત સારવાર લો',
    noWarnings: 'છાતીમાં દુખાવો, શ્વાસમાં તકલીફ, બેભાન થવું, લકવાનાં ચિહ્નો કે વધારે લોહી વહે તો 108 પર કૉલ કરો.',
    questions: 'આગળના પ્રશ્નો',
    more: 'વધુ તબીબી માહિતી',
    helpful: 'ઉપયોગી',
    notHelpful: 'ઉપયોગી નથી',
    readAloud: 'વાંચી સંભળાવો',
    saveSummary: 'સારાંશ સાચવો',
    saving: 'સચવાઈ રહ્યું છે...',
    saved: 'સચવાયું',
    openSummary: 'ડૉક્ટર માટેનો સારાંશ ખોલો',
    saveHint: 'આ વાતચીત સહિત તમારી સાચવેલી નોંધમાંથી ડૉક્ટર માટે સારાંશ તૈયાર કરે છે',
    reportRead: 'તમારા રિપોર્ટની સમજૂતી',
    openReports: 'લેબ રિપોર્ટમાં ખોલો',
    checkValues: 'AI એ વાંચેલું છે. આંકડા છાપેલા રિપોર્ટ સાથે સરખાવો.',
    message: 'તમારો સંદેશ',
    attach: 'ફોટો અથવા રિપોર્ટ જોડો',
    removeFile: 'ફાઇલ દૂર કરો',
    isPhoto: 'તકલીફનો ફોટો',
    isReport: 'મેડિકલ રિપોર્ટ',
    reportNote: 'રિપોર્ટ વંચાશે અને લેબ રિપોર્ટમાં સચવાશે.',
    mic: 'બોલીને જણાવો',
    badFile: 'JPG, PNG કે WebP ફોટો અથવા PDF રિપોર્ટ પસંદ કરો.',
    bigFile: 'આ ફાઇલ બહુ મોટી છે. 7 MB થી નાની ફાઇલ પસંદ કરો.',
    unreadable: 'આ ફાઇલ વાંચી શકાઈ નહીં.',
    recording: 'સાંભળી રહ્યું છે',
    recordingHint: 'હવે બોલો. તમારા શબ્દો અહીં દેખાશે.',
    stop: 'બંધ કરો',
    cancel: 'રદ કરો',
    checkWords: 'મોકલતાં પહેલાં શબ્દો તપાસો',
    onlySpoken: 'ફક્ત આ શબ્દો મોકલાશે, આરોગ્યની વિગતો કે ફાઇલ નહીં.',
    typedKept: 'તમે લખેલું સચવાયેલું છે:',
    recordAgain: 'ફરી બોલો',
    addToTyped: 'લખેલા સંદેશમાં ઉમેરો',
    sameProblem: 'આ વાતચીત વિશે',
    otherProblem: 'બીજી તકલીફ',
    nothingHeard: 'કંઈ સંભળાયું નહીં. માઇક્રોફોન દબાવીને ફરી બોલો.',
    included: 'લખેલા સંદેશ સાથે મોકલાશે:',
    removeDetails: 'આ વિગતો મોકલવાનું બંધ કરો',
    notIncluded: 'તમારી આરોગ્યની વિગતો બદલાઈ છે અને હજુ ઉમેરાઈ નથી.',
    useThese: 'આ વાપરો',
    panelTitle: 'આરોગ્યની વિગતો ઉમેરો',
    panelHint: 'તમે જણાવવા માંગો તેટલું જ ભરો.',
    optionalTag: '(વૈકલ્પિક)',
    close: 'આરોગ્યની વિગતો બંધ કરો',
    show: 'આરોગ્યની વિગતો ઉમેરો',
    hide: 'આરોગ્યની વિગતો છુપાવો',
    tabs: { symptoms: 'લક્ષણો', details: 'વિગતો', history: 'ઇતિહાસ' },
    where: 'તકલીફ ક્યાં છે?',
    which: 'તમને શું થાય છે?',
    since: 'કેટલા સમયથી?',
    severity: 'તકલીફ કેટલી છે? (1 થી 10)',
    other: 'બીજું કોઈ લક્ષણ',
    fromProfile: 'તમારી પ્રોફાઇલમાંથી',
    profileUse: 'તમારી સલામતી માટે સ્વાયુ દરેક પ્રશ્ન સાથે આ ધ્યાનમાં લે છે.',
    conditions: 'બીમારીઓ',
    allergies: 'એલર્જી',
    medicines: 'હાલની દવાઓ',
    notEntered: 'નોંધ નથી',
    editProfile: 'પ્રોફાઇલ સુધારો',
    noHistory: 'હજુ કોઈ વાતચીત નથી. તમારી અગાઉની વાતચીત અહીં દેખાશે.',
    historyNote: 'AI એ અગાઉ જણાવેલું. આ માહિતી છે, નિદાન નથી.',
    emergency: 'કટોકટીની ચેતવણી',
    discussed: 'ચર્ચાયેલી શક્યતાઓ',
    specialist: 'કયા ડૉક્ટરને બતાવવું',
    clear: 'સાફ કરો',
    ask: 'અપડેટ કરો અને AI ને પૂછો',
    askHint: 'ઓછામાં ઓછી એક વિગત પસંદ કરો, અથવા સીધો પ્રશ્ન લખો કે બોલો.',
    aboutPhoto: 'કૃપા કરીને આ ફોટો ધ્યાનથી જુઓ અને જરૂરી પ્રશ્નો પૂછો.',
    addedReport: 'મેં મેડિકલ રિપોર્ટ ઉમેર્યો:',
    addedDetails: 'મેં આરોગ્યની કેટલીક વિગતો જણાવી.',
    callNow: 'કટોકટી? 108 પર કૉલ કરો',
  },
  hi: {
    tagline: 'स्वास्थ्य की जानकारी, निदान नहीं',
    hello: 'आज आप कैसा महसूस कर रहे हैं?',
    helloHint: 'अपनी तकलीफ़ अपने शब्दों में बताएं। कुछ सुझाने से पहले मैं कुछ सवाल पूछूंगा।',
    type: 'लिखें',
    typeHint: 'अपने लक्षण लिखें',
    speak: 'बोलें',
    speakHint: 'बोलें, फिर शब्द जांचें',
    upload: 'अपलोड करें',
    uploadHint: 'फ़ोटो या मेडिकल रिपोर्ट',
    optional: 'आप पहले लक्षण और शरीर का हिस्सा भी चुन सकते हैं। यह ज़रूरी नहीं है।',
    you: 'आप',
    spoken: 'बोलकर बताया',
    thinking: 'स्वायु सोच रहा है...',
    readingReport: 'आपकी रिपोर्ट पढ़ी जा रही है...',
    newProblem: 'दूसरी तकलीफ़',
    tryAgain: 'फिर कोशिश करें',
    edit: 'बदलें',
    notSent: 'नहीं भेजा गया',
    explanations: 'संभावित कारण',
    guidance: 'सामान्य सलाह',
    avoid: 'इनसे बचें',
    warnings: 'चेतावनी के संकेत: जल्द इलाज लें',
    noWarnings: 'सीने में दर्द, सांस में दिक्कत, बेहोशी, लकवे के संकेत या बहुत खून बहने पर 108 पर कॉल करें।',
    questions: 'आगे के सवाल',
    more: 'और चिकित्सा जानकारी',
    helpful: 'मददगार',
    notHelpful: 'मददगार नहीं',
    readAloud: 'पढ़कर सुनाएं',
    saveSummary: 'सारांश सहेजें',
    saving: 'सहेजा जा रहा है...',
    saved: 'सहेजा गया',
    openSummary: 'डॉक्टर सारांश खोलें',
    saveHint: 'इस बातचीत सहित आपके सहेजे रिकॉर्ड से डॉक्टर के लिए सारांश बनाता है',
    reportRead: 'आपकी रिपोर्ट, आसान भाषा में',
    openReports: 'लैब रिपोर्ट में खोलें',
    checkValues: 'AI ने पढ़ा है। आंकड़े छपी हुई रिपोर्ट से मिला लें।',
    message: 'आपका संदेश',
    attach: 'फ़ोटो या रिपोर्ट जोड़ें',
    removeFile: 'फ़ाइल हटाएं',
    isPhoto: 'तकलीफ़ की फ़ोटो',
    isReport: 'मेडिकल रिपोर्ट',
    reportNote: 'रिपोर्ट पढ़ी जाएगी और लैब रिपोर्ट में सहेजी जाएगी।',
    mic: 'बोलकर बताएं',
    badFile: 'JPG, PNG या WebP फ़ोटो, या PDF रिपोर्ट चुनें।',
    bigFile: 'यह फ़ाइल बहुत बड़ी है। 7 MB से छोटी फ़ाइल चुनें।',
    unreadable: 'यह फ़ाइल पढ़ी नहीं जा सकी।',
    recording: 'सुन रहा है',
    recordingHint: 'अब बोलें। आपके शब्द यहां दिखेंगे।',
    stop: 'रोकें',
    cancel: 'रद्द करें',
    checkWords: 'भेजने से पहले शब्द जांच लें',
    onlySpoken: 'केवल ये शब्द भेजे जाएंगे, स्वास्थ्य विवरण या फ़ाइल नहीं।',
    typedKept: 'आपका लिखा हुआ बना रहेगा:',
    recordAgain: 'फिर बोलें',
    addToTyped: 'लिखे संदेश में जोड़ें',
    sameProblem: 'इसी बातचीत के बारे में',
    otherProblem: 'दूसरी तकलीफ़',
    nothingHeard: 'कुछ सुनाई नहीं दिया। माइक्रोफ़ोन दबाकर फिर बोलें।',
    included: 'लिखे संदेश के साथ जाएगा:',
    removeDetails: 'ये विवरण भेजना बंद करें',
    notIncluded: 'आपके स्वास्थ्य विवरण बदले हैं और अभी जोड़े नहीं गए हैं।',
    useThese: 'इन्हें लें',
    panelTitle: 'स्वास्थ्य विवरण जोड़ें',
    panelHint: 'केवल वही भरें जो आप बताना चाहें।',
    optionalTag: '(वैकल्पिक)',
    close: 'स्वास्थ्य विवरण बंद करें',
    show: 'स्वास्थ्य विवरण जोड़ें',
    hide: 'स्वास्थ्य विवरण छिपाएं',
    tabs: { symptoms: 'लक्षण', details: 'विवरण', history: 'इतिहास' },
    where: 'तकलीफ़ कहां है?',
    which: 'आपको क्या हो रहा है?',
    since: 'कब से?',
    severity: 'तकलीफ़ कितनी है? (1 से 10)',
    other: 'कोई और लक्षण',
    fromProfile: 'आपकी प्रोफ़ाइल से',
    profileUse: 'आपकी सुरक्षा के लिए स्वायु हर सवाल में इनका ध्यान रखता है।',
    conditions: 'बीमारियां',
    allergies: 'एलर्जी',
    medicines: 'अभी की दवाएं',
    notEntered: 'दर्ज नहीं',
    editProfile: 'प्रोफ़ाइल बदलें',
    noHistory: 'अभी कोई बातचीत नहीं है। आपकी पिछली बातचीत यहां दिखेगी।',
    historyNote: 'AI ने पहले जो बताया। यह जानकारी है, निदान नहीं।',
    emergency: 'आपात चेतावनी',
    discussed: 'जिन संभावनाओं पर बात हुई',
    specialist: 'किस डॉक्टर को दिखाएं',
    clear: 'साफ़ करें',
    ask: 'अपडेट करें और AI से पूछें',
    askHint: 'कम से कम एक विवरण चुनें, या सीधे सवाल लिखें या बोलें।',
    aboutPhoto: 'कृपया इस फ़ोटो को ध्यान से देखें और ज़रूरी सवाल पूछें।',
    addedReport: 'मैंने मेडिकल रिपोर्ट जोड़ी:',
    addedDetails: 'मैंने स्वास्थ्य के कुछ विवरण बताए।',
    callNow: 'आपातकाल? 108 पर कॉल करें',
  },
};

/** Keyed by the browser's own name for the speech recognition problem. */
export const MIC_PROBLEMS: Record<Language, Record<string, string>> = {
  en: {
    'not-allowed': 'The microphone is blocked. Allow it in your browser settings, or type your message.',
    'audio-capture': 'No microphone was found. You can type your message.',
    network: 'Speaking needs the internet. Check your connection, or type your message.',
    unsupported: 'This browser cannot turn speech into text. Use Chrome or Edge, or type your message.',
  },
  gu: {
    'not-allowed': 'માઇક્રોફોન બંધ છે. બ્રાઉઝરના સેટિંગમાં મંજૂરી આપો, અથવા સંદેશ લખો.',
    'audio-capture': 'માઇક્રોફોન મળ્યો નહીં. તમે સંદેશ લખી શકો છો.',
    network: 'બોલીને લખવા માટે ઇન્ટરનેટ જોઈએ. કનેક્શન તપાસો, અથવા સંદેશ લખો.',
    unsupported: 'આ બ્રાઉઝરમાં બોલીને લખી શકાતું નથી. Chrome કે Edge વાપરો, અથવા સંદેશ લખો.',
  },
  hi: {
    'not-allowed': 'माइक्रोफ़ोन बंद है। ब्राउज़र की सेटिंग में अनुमति दें, या संदेश लिखें।',
    'audio-capture': 'माइक्रोफ़ोन नहीं मिला। आप संदेश लिख सकते हैं।',
    network: 'बोलकर लिखने के लिए इंटरनेट चाहिए। कनेक्शन जांचें, या संदेश लिखें।',
    unsupported: 'यह ब्राउज़र बोली को शब्दों में नहीं बदल सकता। Chrome या Edge इस्तेमाल करें, या संदेश लिखें।',
  },
};
