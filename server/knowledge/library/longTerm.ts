import type { Disease, Source } from './types.ts';

const CHECKED = '2026-12-28';
const WHO = 'World Health Organization';
const NHLBI = 'NHLBI, US National Institutes of Health';
const NIDDK = 'NIDDK, US National Institutes of Health';

const page = (publisher: string, title: string, url: string, publishedOn: string): Source => ({
  title,
  publisher,
  url,
  publishedOn,
  checkedOn: CHECKED,
});

/** Read the source page before changing a sentence, and then set its checkedOn to that day. */
export const LONG_TERM: Disease[] = [
  {
    id: 'type-2-diabetes',
    name: { en: 'Type 2 diabetes', gu: 'ડાયાબિટીસ (ટાઇપ 2)', hi: 'डायबिटीज़ (टाइप 2)' },
    match: /diabet|high blood (?:sugar|glucose)|hyperglyc|ડાયાબિટીસ|મધુપ્રમેહ|डायबिटीज़|डायबिटीज|मधुमेह/i,
    review: null,
    sources: {
      who: page(WHO, 'Diabetes', 'https://www.who.int/news-room/fact-sheets/detail/diabetes', '2026-11-11'),
      low: page(NIDDK, 'Low Blood Glucose (Hypoglycemia)', 'https://www.niddk.nih.gov/health-information/diabetes/overview/preventing-problems/low-blood-glucose-hypoglycemia', '2021-07-01'),
      foot: page(NIDDK, 'Diabetes & Foot Problems', 'https://www.niddk.nih.gov/health-information/diabetes/overview/preventing-problems/foot-problems', '2017-01-01'),
      live: page(NIDDK, 'Managing Diabetes', 'https://www.niddk.nih.gov/health-information/diabetes/overview/managing-diabetes', '2023-10-01'),
    },
    sections: {
      overview: [
        ['who', 'In type 2 diabetes the body cannot use insulin properly, so blood sugar can become high. More than 95% of people with diabetes have this type.', 'ટાઇપ 2 ડાયાબિટીસમાં શરીર ઇન્સ્યુલિનનો બરાબર ઉપયોગ કરી શકતું નથી, તેથી લોહીમાં શુગર વધી શકે છે. ડાયાબિટીસવાળા 95% થી વધુ લોકોને આ પ્રકાર હોય છે.', 'टाइप 2 डायबिटीज़ में शरीर इंसुलिन का ठीक से इस्तेमाल नहीं कर पाता, इसलिए खून में शुगर बढ़ सकती है। डायबिटीज़ वाले 95% से ज़्यादा लोगों को यही प्रकार होता है।'],
      ],
      causes: [
        ['who', 'Being overweight, too little exercise and family genes all contribute.', 'વધારે વજન, ઓછી કસરત અને વારસાગત કારણો ભાગ ભજવે છે.', 'ज़्यादा वज़न, कम व्यायाम और आनुवंशिक कारण इसमें योगदान देते हैं।'],
      ],
      symptoms: [
        ['who', 'Strong thirst, passing urine more often, blurred vision, tiredness and losing weight without trying. Symptoms can be mild for years.', 'ખૂબ તરસ, વારંવાર પેશાબ, ઝાંખું દેખાવું, થાક અને કારણ વિના વજન ઘટવું. લક્ષણો વર્ષો સુધી હળવાં રહી શકે છે.', 'बहुत प्यास, बार-बार पेशाब, धुंधला दिखना, थकान और बिना कोशिश वज़न घटना। लक्षण सालों तक हल्के रह सकते हैं।'],
      ],
      riskFactors: [
        ['who', 'Overweight, low physical activity, genetics, and diabetes during a past pregnancy.', 'વધારે વજન, ઓછી શારીરિક પ્રવૃત્તિ, વારસાગત કારણો અને અગાઉની ગર્ભાવસ્થામાં થયેલો ડાયાબિટીસ.', 'ज़्यादा वज़न, कम शारीरिक गतिविधि, आनुवंशिकता और पिछली गर्भावस्था में हुई डायबिटीज़।'],
      ],
      complications: [
        ['who', 'Over time it can damage the heart, eyes, kidneys, nerves and feet, and lead to heart attack, stroke, kidney failure, loss of vision or amputation.', 'સમય જતાં તે હૃદય, આંખ, કિડની, ચેતા અને પગને નુકસાન કરી શકે છે, અને હાર્ટ એટેક, સ્ટ્રોક, કિડની ફેલ, અંધાપો કે પગ કાપવાની સ્થિતિ આવી શકે છે.', 'समय के साथ यह दिल, आंख, गुर्दे, नसों और पैरों को नुकसान पहुंचा सकती है, और हार्ट अटैक, स्ट्रोक, गुर्दे फेल होने, नज़र जाने या पैर काटने की नौबत आ सकती है।'],
      ],
      diagnosis: [
        ['who', 'It is found with blood glucose tests. Regular check-ups help to find it early.', 'લોહીમાં શુગરની તપાસથી તેની ખબર પડે છે. નિયમિત તપાસથી વહેલી જાણ થાય છે.', 'खून में शुगर की जांच से इसका पता चलता है। नियमित जांच से जल्दी पता चलता है।'],
      ],
      treatment: [
        ['who', 'A healthy lifestyle is one of the most important treatments. Some people also need medicines, such as metformin or insulin, chosen by a doctor.', 'તંદુરસ્ત જીવનશૈલી સૌથી મહત્ત્વની સારવારમાંની એક છે. કેટલાક લોકોને ડૉક્ટરે નક્કી કરેલી દવા પણ જોઈએ છે, જેમ કે મેટફોર્મિન કે ઇન્સ્યુલિન.', 'स्वस्थ जीवनशैली सबसे ज़रूरी इलाजों में से एक है। कुछ लोगों को डॉक्टर की चुनी दवा भी चाहिए, जैसे मेटफॉर्मिन या इंसुलिन।'],
      ],
      prevention: [
        ['who', 'Keep a healthy weight, do at least 150 minutes of moderate exercise a week, eat healthily and do not use tobacco.', 'વજન કાબૂમાં રાખો, અઠવાડિયામાં ઓછામાં ઓછી 150 મિનિટ મધ્યમ કસરત કરો, તંદુરસ્ત ખોરાક ખાઓ અને તમાકુ ન વાપરો.', 'वज़न सही रखें, हफ़्ते में कम से कम 150 मिनट मध्यम व्यायाम करें, सेहतमंद खाना खाएं और तंबाकू न लें।'],
      ],
      homeManagement: [
        ['low', 'If blood sugar is below 70 mg/dL or below your target, and you can swallow safely, take fast sugar right away, such as fruit juice or a spoon of sugar. Check again after 15 minutes. With kidney disease, avoid orange juice.', 'શુગર 70 mg/dL થી અથવા તમારા લક્ષ્યથી ઓછી હોય અને તમે સલામત રીતે ગળી શકતા હો, તો તરત ઝડપી શુગર લો, જેમ કે ફળનો રસ કે ખાંડ. 15 મિનિટ પછી ફરી તપાસો. કિડનીની બીમારીમાં નારંગીનો રસ ટાળો.', 'शुगर 70 mg/dL से या आपके लक्ष्य से कम हो और आप ठीक से निगल सकते हों, तो तुरंत जल्दी असर करने वाली शुगर लें, जैसे फल का रस या चीनी। 15 मिनट बाद फिर जांचें। गुर्दे की बीमारी में संतरे का रस न लें।'],
      ],
      emergency: [
        ['live', 'Very low or very high blood sugar can cause confusion or fainting. This is an emergency.', 'ખૂબ ઓછી કે ખૂબ વધારે શુગરથી મૂંઝવણ કે બેભાન થવું બની શકે છે. આ ઇમરજન્સી છે.', 'बहुत कम या बहुत ज़्यादा शुगर से भ्रम या बेहोशी हो सकती है। यह इमरजेंसी है।'],
        ['low', 'A fit or loss of consciousness from low blood sugar needs treatment right away.', 'ઓછી શુગરથી આંચકી આવે કે બેભાન થાય તો તરત સારવાર જરૂરી છે.', 'कम शुगर से दौरा पड़े या बेहोशी हो तो तुरंत इलाज ज़रूरी है।'],
      ],
      do: [
        ['live', 'Take your medicines as prescribed, even when you feel well.', 'સારું લાગે તોપણ દવાઓ ડૉક્ટરે કહ્યા મુજબ લો.', 'ठीक महसूस हो तब भी दवाएं डॉक्टर के कहे अनुसार लें।'],
        ['foot', 'Check your feet every day for cuts, blisters or sores, and wear shoes and socks.', 'રોજ પગમાં કાપા, ફોલ્લા કે ઘા છે કે નહીં તે જુઓ, અને બૂટ-મોજાં પહેરો.', 'रोज़ पैरों में कट, छाले या घाव देखें, और जूते-मोज़े पहनें।'],
      ],
      dont: [
        ['live', 'Do not skip or ration medicines, and do not smoke or vape.', 'દવા છોડો નહીં કે ઓછી ન કરો, અને ધૂમ્રપાન કે વેપ ન કરો.', 'दवा न छोड़ें और न कम करें, और धूम्रपान या वेप न करें।'],
        ['foot', 'Do not cut corns and calluses yourself.', 'પગની કપાસી કે કઠણ ચામડી જાતે ન કાપો.', 'पैरों के गोखरू या सख्त त्वचा खुद न काटें।'],
      ],
      diet: [
        ['who', 'Eat a healthy diet and avoid sugar and saturated fat.', 'તંદુરસ્ત ખોરાક ખાઓ અને ખાંડ તથા સંતૃપ્ત ચરબી ટાળો.', 'सेहतमंद खाना खाएं और चीनी व संतृप्त वसा से बचें।'],
        ['low', 'If you take insulin or medicines that lower sugar, do not skip or delay meals: your sugar could fall too low.', 'ઇન્સ્યુલિન કે શુગર ઘટાડતી દવા લેતા હો તો ભોજન છોડો કે મોડું ન કરો: શુગર ખૂબ ઘટી શકે છે.', 'इंसुलिन या शुगर घटाने वाली दवा लेते हैं तो खाना न छोड़ें और देर न करें: शुगर बहुत गिर सकती है।'],
      ],
      rest: [['live', 'Most adults should aim for about 7 to 8 hours of sleep each night.', 'મોટા ભાગના પુખ્ત લોકોએ રાત્રે લગભગ 7 થી 8 કલાક ઊંઘવું જોઈએ.', 'ज़्यादातर वयस्कों को रात में करीब 7 से 8 घंटे सोना चाहिए।']],
      hygiene: [['foot', 'Wash your feet every day in warm, not hot, water and dry them. Do not soak them.', 'રોજ હૂંફાળા પાણીથી પગ ધોઈને કોરા કરો, ગરમ પાણી નહીં. પગ પલાળી ન રાખો.', 'रोज़ गुनगुने पानी से पैर धोकर सुखाएं, गरम पानी से नहीं। पैर भिगोकर न रखें।']],
      monitoring: [
        ['live', 'Ask your doctor how often to check your blood sugar and have the A1C test, and keep a record.', 'શુગર અને A1C તપાસ કેટલી વાર કરવી તે ડૉક્ટરને પૂછો, અને નોંધ રાખો.', 'शुगर और A1C जांच कितनी बार करनी है, डॉक्टर से पूछें और रिकॉर्ड रखें।'],
        ['who', 'Regular checks of the eyes, kidneys and feet help find problems early.', 'આંખ, કિડની અને પગની નિયમિત તપાસથી તકલીફ વહેલી ખબર પડે છે.', 'आंख, गुर्दे और पैरों की नियमित जांच से दिक्कत जल्दी पता चलती है।'],
      ],
      seekHelp: [
        ['live', 'Talk to your doctor if your blood sugar is often too low or too high.', 'શુગર વારંવાર ખૂબ ઓછી કે વધારે રહે તો ડૉક્ટર સાથે વાત કરો.', 'शुगर बार-बार बहुत कम या ज़्यादा हो तो डॉक्टर से बात करें।'],
      ],
    },
  },
  {
    id: 'hypertension',
    name: { en: 'High blood pressure (hypertension)', gu: 'હાઈ બ્લડ પ્રેશર', hi: 'हाई ब्लड प्रेशर' },
    match: /hypertens|high (?:blood pressure|BP)|હાઈ (?:બ્લડ પ્રેશર|બીપી)|હાયપરટેન્શન|ઉચ્ચ રક્તચાપ|हाई (?:ब्लड प्रेशर|बीपी)|हाइपरटेंशन|उच्च रक्तचाप/i,
    review: null,
    sources: {
      who: page(WHO, 'Hypertension', 'https://www.who.int/news-room/fact-sheets/detail/hypertension', '2025-09-25'),
      treat: page(NHLBI, 'High Blood Pressure Treatment', 'https://www.nhlbi.nih.gov/health/high-blood-pressure/treatment', '2024-04-30'),
      live: page(NHLBI, 'Living With High Blood Pressure', 'https://www.nhlbi.nih.gov/health/high-blood-pressure/living-with', '2024-04-30'),
    },
    sections: {
      overview: [
        ['who', 'High blood pressure means the pressure in the blood vessels is too high: 140/90 mmHg or more. It is common, but can be serious if not treated.', 'હાઈ બ્લડ પ્રેશર એટલે રક્તવાહિનીઓમાં વધારે દબાણ: 140/90 mmHg કે વધુ. તે સામાન્ય છે, પણ સારવાર ન થાય તો ગંભીર બની શકે છે.', 'हाई ब्लड प्रेशर यानी रक्त वाहिकाओं में ज़्यादा दबाव: 140/90 mmHg या अधिक। यह आम है, पर इलाज न हो तो गंभीर हो सकता है।'],
      ],
      causes: [
        ['who', 'Too much salt, saturated fat, low activity, tobacco, alcohol and overweight add to it. Age and family history also matter.', 'વધારે મીઠું, સંતૃપ્ત ચરબી, ઓછી પ્રવૃત્તિ, તમાકુ, દારૂ અને વધારે વજનથી તે વધે છે. ઉંમર અને પરિવારનો ઇતિહાસ પણ અસર કરે છે.', 'ज़्यादा नमक, संतृप्त वसा, कम गतिविधि, तंबाकू, शराब और ज़्यादा वज़न से यह बढ़ता है। उम्र और पारिवारिक इतिहास का भी असर होता है।'],
      ],
      symptoms: [
        ['who', 'Most people feel nothing. Measuring your blood pressure is the only way to know.', 'મોટા ભાગના લોકોને કંઈ લાગતું નથી. બ્લડ પ્રેશર માપવું એ જ જાણવાનો રસ્તો છે.', 'ज़्यादातर लोगों को कुछ महसूस नहीं होता। ब्लड प्रेशर नापना ही जानने का तरीका है।'],
      ],
      riskFactors: [
        ['who', 'Age over 65, family history, diabetes, kidney disease, overweight, a salty diet and too much alcohol.', '65 થી વધુ ઉંમર, પરિવારમાં હાઈ બીપી, ડાયાબિટીસ, કિડનીની બીમારી, વધારે વજન, ખારો ખોરાક અને વધારે દારૂ.', '65 से ज़्यादा उम्र, परिवार में हाई बीपी, डायबिटीज़, गुर्दे की बीमारी, ज़्यादा वज़न, नमकीन खाना और ज़्यादा शराब।'],
      ],
      complications: [
        ['who', 'Heart attack, heart failure, irregular heartbeat, stroke and kidney failure.', 'હાર્ટ એટેક, હાર્ટ ફેલ્યોર, અનિયમિત ધબકારા, સ્ટ્રોક અને કિડની ફેલ.', 'हार्ट अटैक, हार्ट फेल्योर, अनियमित धड़कन, स्ट्रोक और गुर्दे फेल होना।'],
      ],
      diagnosis: [
        ['who', 'It is diagnosed when readings on two different days are 140 or more (upper number), 90 or more (lower number), or both.', 'બે જુદા દિવસે ઉપરનો આંકડો 140 કે વધુ, નીચેનો 90 કે વધુ, અથવા બંને હોય ત્યારે તેનું નિદાન થાય છે.', 'दो अलग दिनों पर ऊपर का अंक 140 या ज़्यादा, नीचे का 90 या ज़्यादा, या दोनों हों तब इसका निदान होता है।'],
      ],
      treatment: [
        ['who', 'Lifestyle changes help, and a doctor may add one or more medicines. Your goal depends on your other health conditions.', 'જીવનશૈલીમાં ફેરફારથી મદદ મળે છે, અને ડૉક્ટર એક કે વધુ દવા ઉમેરી શકે છે. તમારું લક્ષ્ય બીજી બીમારીઓ પર આધાર રાખે છે.', 'जीवनशैली बदलने से मदद मिलती है, और डॉक्टर एक या ज़्यादा दवाएं जोड़ सकते हैं। आपका लक्ष्य दूसरी बीमारियों पर निर्भर करता है।'],
      ],
      prevention: [
        ['who', 'Eat less salt, be active for at least 150 minutes a week, keep a healthy weight, and avoid tobacco and too much alcohol.', 'મીઠું ઓછું ખાઓ, અઠવાડિયામાં ઓછામાં ઓછી 150 મિનિટ સક્રિય રહો, વજન કાબૂમાં રાખો, અને તમાકુ તથા વધારે દારૂ ટાળો.', 'नमक कम खाएं, हफ़्ते में कम से कम 150 मिनट सक्रिय रहें, वज़न सही रखें, और तंबाकू व ज़्यादा शराब से बचें।'],
      ],
      homeManagement: [
        ['live', 'Your doctor may ask you to measure your blood pressure at home. Write the readings down.', 'ડૉક્ટર ઘરે બ્લડ પ્રેશર માપવાનું કહી શકે છે. માપ લખી રાખો.', 'डॉक्टर घर पर ब्लड प्रेशर नापने को कह सकते हैं। नाप लिखकर रखें।'],
      ],
      recovery: [
        ['live', 'It needs continued treatment and regular follow-up. Your medicines may change over time.', 'તેમાં સતત સારવાર અને નિયમિત તપાસ જરૂરી છે. સમય જતાં દવા બદલાઈ શકે છે.', 'इसमें लगातार इलाज और नियमित जांच ज़रूरी है। समय के साथ दवाएं बदल सकती हैं।'],
      ],
      emergency: [
        ['live', 'A reading above 180/120 needs medical attention immediately.', '180/120 થી વધુ માપ આવે તો તરત તબીબી સારવાર જરૂરી છે.', '180/120 से ज़्यादा नाप आए तो तुरंत डॉक्टरी इलाज ज़रूरी है।'],
        ['live', 'Call an ambulance for sudden severe headache, trouble breathing, sudden severe chest, belly or back pain, numbness or weakness, sudden change in vision, or trouble speaking.', 'અચાનક માથાનો તીવ્ર દુખાવો, શ્વાસમાં તકલીફ, છાતી, પેટ કે પીઠમાં અચાનક તીવ્ર દુખાવો, સુન્નતા કે નબળાઈ, દેખાવામાં અચાનક ફેરફાર કે બોલવામાં તકલીફ થાય તો એમ્બ્યુલન્સ બોલાવો.', 'अचानक तेज़ सिरदर्द, सांस में दिक्कत, सीने, पेट या पीठ में अचानक तेज़ दर्द, सुन्नपन या कमज़ोरी, नज़र में अचानक बदलाव या बोलने में दिक्कत हो तो एम्बुलेंस बुलाएं।'],
      ],
      do: [
        ['who', 'Take medicines as prescribed and keep your appointments.', 'ડૉક્ટરે કહ્યા મુજબ દવા લો અને તપાસ માટે સમયસર જાઓ.', 'डॉक्टर के कहे अनुसार दवा लें और जांच के लिए समय पर जाएं।'],
      ],
      dont: [
        ['who', 'Do not miss your medicine or share it with others. Do not use tobacco.', 'દવા ચૂકો નહીં અને બીજા સાથે વહેંચો નહીં. તમાકુ ન વાપરો.', 'दवा न छोड़ें और दूसरों के साथ न बांटें। तंबाकू न लें।'],
      ],
      diet: [
        ['who', 'Eat more vegetables and fruit, and less salty food and saturated or trans fat.', 'શાકભાજી અને ફળ વધારે ખાઓ, અને ખારો ખોરાક તથા સંતૃપ્ત કે ટ્રાન્સ ચરબી ઓછી ખાઓ.', 'सब्ज़ियां और फल ज़्यादा खाएं, और नमकीन खाना व संतृप्त या ट्रांस वसा कम खाएं।'],
      ],
      rest: [
        ['treat', 'Adults need 7 to 9 hours of sleep. Learning to manage stress also helps.', 'પુખ્ત લોકોને 7 થી 9 કલાક ઊંઘ જોઈએ. તણાવ સંભાળતા શીખવાથી પણ મદદ મળે છે.', 'वयस्कों को 7 से 9 घंटे की नींद चाहिए। तनाव संभालना सीखने से भी मदद मिलती है।'],
      ],
      monitoring: [
        ['who', 'Check your blood pressure regularly.', 'બ્લડ પ્રેશર નિયમિત તપાસો.', 'ब्लड प्रेशर नियमित जांचें।'],
      ],
      seekHelp: [
        ['live', 'Tell your doctor about new conditions, new medicines, or if you are pregnant or planning to be.', 'નવી બીમારી, નવી દવા, અથવા ગર્ભાવસ્થા કે તેનું આયોજન હોય તો ડૉક્ટરને જણાવો.', 'नई बीमारी, नई दवा, या गर्भावस्था या उसकी योजना हो तो डॉक्टर को बताएं।'],
      ],
    },
  },
  {
    id: 'asthma',
    name: { en: 'Asthma', gu: 'અસ્થમા (દમ)', hi: 'अस्थमा (दमा)' },
    match: /asthma|અસ્થમા|(?:^|[\s(])દમ(?=$|[\s),.])|अस्थमा|(?:^|[\s(])दमा/i,
    review: null,
    sources: {
      who: page(WHO, 'Asthma', 'https://www.who.int/news-room/fact-sheets/detail/asthma', '2026-04-28'),
      attack: page(NHLBI, 'Asthma Attack', 'https://www.nhlbi.nih.gov/health/asthma/attacks', '2024-04-17'),
      manage: page(NHLBI, 'Managing Asthma', 'https://www.nhlbi.nih.gov/health/asthma/living-with', '2024-04-17'),
    },
    sections: {
      overview: [
        ['who', 'Asthma is a long-term lung disease. The airways become inflamed and tight, which makes breathing harder. It can be managed with the right treatment.', 'અસ્થમા ફેફસાંની લાંબા ગાળાની બીમારી છે. શ્વાસનળીમાં સોજો આવે છે અને તે સાંકડી થાય છે, તેથી શ્વાસ લેવો અઘરો બને છે. યોગ્ય સારવારથી તે કાબૂમાં રહી શકે છે.', 'अस्थमा फेफड़ों की लंबे समय की बीमारी है। सांस की नलियों में सूजन आती है और वे तंग हो जाती हैं, जिससे सांस लेना कठिन होता है। सही इलाज से इसे काबू में रखा जा सकता है।'],
      ],
      causes: [
        ['who', 'Often there is no single cause. Family history, allergies, tobacco smoke, air pollution, house dust mites, mould and some fumes at work raise the risk.', 'ઘણી વાર કોઈ એક કારણ હોતું નથી. પરિવારનો ઇતિહાસ, એલર્જી, તમાકુનો ધુમાડો, હવાનું પ્રદૂષણ, ઘરની ધૂળના જીવાત, ફૂગ અને કામની જગ્યાનો ધુમાડો જોખમ વધારે છે.', 'अक्सर कोई एक कारण नहीं होता। पारिवारिक इतिहास, एलर्जी, तंबाकू का धुआं, वायु प्रदूषण, धूल के कण, फफूंद और काम की जगह का धुआं खतरा बढ़ाते हैं।'],
      ],
      symptoms: [
        ['who', 'Cough (especially at night), wheezing, shortness of breath and a tight chest. They can come and go.', 'ઉધરસ (ખાસ કરીને રાત્રે), શ્વાસમાં સિસોટી જેવો અવાજ, શ્વાસ ચઢવો અને છાતીમાં જકડાટ. તે આવે અને જાય.', 'खांसी (खासकर रात में), सांस में सीटी की आवाज़, सांस फूलना और सीने में जकड़न। ये आते-जाते रह सकते हैं।'],
      ],
      riskFactors: [
        ['who', 'A parent, brother or sister with asthma, eczema or hay fever, low birth weight or early birth, tobacco smoke, and overweight.', 'માતા-પિતા કે ભાઈ-બહેનને અસ્થમા, ખરજવું કે એલર્જીક શરદી, જન્મ વખતે ઓછું વજન કે વહેલો જન્મ, તમાકુનો ધુમાડો અને વધારે વજન.', 'माता-पिता या भाई-बहन को अस्थमा, एक्ज़िमा या एलर्जिक ज़ुकाम, जन्म के समय कम वज़न या समय से पहले जन्म, तंबाकू का धुआं और ज़्यादा वज़न।'],
      ],
      complications: [
        ['who', 'Poor sleep, tiredness and poor concentration. Severe asthma may need emergency care and can be fatal.', 'ઊંઘમાં તકલીફ, થાક અને ધ્યાન ન લાગવું. ગંભીર અસ્થમામાં ઇમરજન્સી સારવાર જોઈએ અને તે જીવલેણ બની શકે છે.', 'नींद में दिक्कत, थकान और ध्यान न लगना। गंभीर अस्थमा में इमरजेंसी इलाज चाहिए और यह जानलेवा हो सकता है।'],
      ],
      treatment: [
        ['who', 'Inhalers are the most common treatment. Some open the airways and others reduce the swelling. A doctor decides which one you need. Asthma cannot be cured.', 'ઇન્હેલર સૌથી સામાન્ય સારવાર છે. કેટલાક શ્વાસનળી ખોલે છે અને બીજા સોજો ઘટાડે છે. કયું જોઈએ તે ડૉક્ટર નક્કી કરે છે. અસ્થમા કાયમ માટે મટતો નથી.', 'इनहेलर सबसे आम इलाज है। कुछ सांस की नली खोलते हैं और दूसरे सूजन घटाते हैं। कौन सा चाहिए यह डॉक्टर तय करते हैं। अस्थमा पूरी तरह ठीक नहीं होता।'],
      ],
      prevention: [
        ['manage', 'Learn what triggers your attacks and avoid it, such as dust, mould, animal fur, smoke and polluted air.', 'કઈ વસ્તુથી હુમલો આવે છે તે જાણો અને તેનાથી બચો, જેમ કે ધૂળ, ફૂગ, પ્રાણીની રુવાંટી, ધુમાડો અને પ્રદૂષિત હવા.', 'किस चीज़ से दौरा पड़ता है यह जानें और उससे बचें, जैसे धूल, फफूंद, जानवर के बाल, धुआं और प्रदूषित हवा।'],
      ],
      homeManagement: [
        ['attack', 'Follow your asthma action plan, and use your reliever inhaler as soon as symptoms start.', 'તમારા અસ્થમા એક્શન પ્લાન મુજબ ચાલો, અને લક્ષણ શરૂ થતાં જ રાહત આપતું ઇન્હેલર વાપરો.', 'अपने अस्थमा एक्शन प्लान पर चलें, और लक्षण शुरू होते ही राहत वाला इनहेलर लें।'],
      ],
      recovery: [
        ['who', 'With inhalers, people with asthma can enjoy a normal, active life.', 'ઇન્હેલરની મદદથી અસ્થમાવાળા લોકો સામાન્ય, સક્રિય જીવન જીવી શકે છે.', 'इनहेलर की मदद से अस्थमा वाले लोग सामान्य, सक्रिय जीवन जी सकते हैं।'],
      ],
      emergency: [
        ['attack', 'Call an ambulance if your medicine does not relieve an attack or breathing is still very hard.', 'દવાથી હુમલામાં રાહત ન થાય કે શ્વાસ લેવો હજી ખૂબ અઘરો હોય તો એમ્બ્યુલન્સ બોલાવો.', 'दवा से दौरे में राहत न मिले या सांस लेना अब भी बहुत कठिन हो तो एम्बुलेंस बुलाएं।'],
        ['attack', 'For a young child, also call if the child is drowsy or confused, has blue skin or lips, or a fast heartbeat.', 'નાનું બાળક સુસ્ત કે મૂંઝાયેલું હોય, ચામડી કે હોઠ ભૂરા હોય, અથવા ધબકારા ઝડપી હોય તોપણ બોલાવો.', 'छोटा बच्चा सुस्त या भ्रमित हो, त्वचा या होंठ नीले हों, या धड़कन तेज़ हो तब भी बुलाएं।'],
      ],
      do: [
        ['manage', 'Tell your doctor about every medicine you take. Aspirin and some other medicines can cause serious breathing problems in some people with asthma.', 'તમે લેતા હો તે દરેક દવા ડૉક્ટરને જણાવો. એસ્પિરિન અને કેટલીક બીજી દવાઓથી અસ્થમાવાળા કેટલાક લોકોને શ્વાસની ગંભીર તકલીફ થઈ શકે છે.', 'आप जो भी दवा लेते हैं डॉक्टर को बताएं। एस्पिरिन और कुछ दूसरी दवाओं से अस्थमा वाले कुछ लोगों को सांस की गंभीर दिक्कत हो सकती है।'],
      ],
      dont: [
        ['manage', 'Do not smoke or vape, and stay away from other people\'s smoke.', 'ધૂમ્રપાન કે વેપ ન કરો, અને બીજાના ધુમાડાથી દૂર રહો.', 'धूम्रपान या वेप न करें, और दूसरों के धुएं से दूर रहें।'],
      ],
      diet: [
        ['manage', 'Eat more fruit and vegetables, and aim for a healthy weight.', 'ફળ અને શાકભાજી વધારે ખાઓ, અને વજન કાબૂમાં રાખો.', 'फल और सब्ज़ियां ज़्यादा खाएं, और वज़न सही रखें।'],
      ],
      rest: [
        ['manage', 'Get good sleep, but do not avoid exercise. Ask your doctor what level is right for you.', 'સારી ઊંઘ લો, પણ કસરત ટાળો નહીં. કેટલી કસરત યોગ્ય છે તે ડૉક્ટરને પૂછો.', 'अच्छी नींद लें, पर व्यायाम न छोड़ें। कितना व्यायाम ठीक है, डॉक्टर से पूछें।'],
      ],
      hygiene: [
        ['manage', 'Wash your hands often to avoid lung infections, and remove dust and mould from the house.', 'ફેફસાંના ચેપથી બચવા વારંવાર હાથ ધોવો, અને ઘરમાંથી ધૂળ અને ફૂગ દૂર કરો.', 'फेफड़ों के संक्रमण से बचने के लिए बार-बार हाथ धोएं, और घर से धूल और फफूंद हटाएं।'],
      ],
      monitoring: [
        ['manage', 'Write down your symptoms. If your doctor gave you a peak flow meter, record the results: a low number can warn of an attack.', 'તમારાં લક્ષણો લખી રાખો. ડૉક્ટરે પીક ફ્લો મીટર આપ્યું હોય તો તેનાં પરિણામ લખો: ઓછો આંકડો હુમલાની ચેતવણી આપી શકે છે.', 'अपने लक्षण लिखें। डॉक्टर ने पीक फ्लो मीटर दिया हो तो नतीजे लिखें: कम अंक दौरे की चेतावनी दे सकता है।'],
      ],
      seekHelp: [
        ['attack', 'Seek care right away if you have symptoms and were in hospital for asthma in the past year, or if you use your reliever inhaler very often.', 'લક્ષણો હોય અને છેલ્લા વર્ષમાં અસ્થમા માટે હોસ્પિટલમાં રહ્યા હો, અથવા રાહત આપતું ઇન્હેલર ખૂબ વાપરવું પડતું હોય તો તરત ડૉક્ટરને બતાવો.', 'लक्षण हों और पिछले साल अस्थमा के लिए अस्पताल में रहे हों, या राहत वाला इनहेलर बहुत ज़्यादा लेना पड़ता हो तो तुरंत डॉक्टर को दिखाएं।'],
      ],
    },
  },
  {
    id: 'iron-deficiency-anaemia',
    name: { en: 'Iron-deficiency anaemia', gu: 'આયર્નની ઊણપથી એનિમિયા', hi: 'आयरन की कमी से एनीमिया' },
    match: /an(?:a)?emi[ac]|iron[- ]deficien|એનિમિયા|પાંડુરોગ|લોહીની (?:કમી|ઊણપ)|एनीमिया|खून की कमी/i,
    review: null,
    sources: {
      who: page(WHO, 'Anaemia', 'https://www.who.int/news-room/fact-sheets/detail/anaemia', '2025-02-10'),
      nhlbi: page(NHLBI, 'Iron-Deficiency Anemia', 'https://www.nhlbi.nih.gov/health/anemia/iron-deficiency-anemia', '2022-03-24'),
    },
    sections: {
      overview: [
        ['nhlbi', 'This anaemia develops when the body does not have enough iron. It is the most common type of anaemia.', 'શરીરમાં પૂરતું આયર્ન ન હોય ત્યારે આ એનિમિયા થાય છે. તે એનિમિયાનો સૌથી સામાન્ય પ્રકાર છે.', 'शरीर में पर्याप्त आयरन न होने पर यह एनीमिया होता है। यह एनीमिया का सबसे आम प्रकार है।'],
      ],
      causes: [
        ['nhlbi', 'Losing blood, for example from heavy periods, childbirth or the stomach and bowel, or not absorbing enough iron.', 'લોહી ગુમાવવું, જેમ કે વધારે માસિક, પ્રસૂતિ કે પેટ-આંતરડામાંથી, અથવા શરીરમાં પૂરતું આયર્ન ન શોષાવું.', 'खून की कमी, जैसे ज़्यादा माहवारी, प्रसव या पेट-आंत से खून बहना, या शरीर में पर्याप्त आयरन न सोखा जाना।'],
        ['who', 'Too little iron in the diet and some infections, such as hookworm.', 'ખોરાકમાં ઓછું આયર્ન અને કેટલાક ચેપ, જેમ કે હૂકવર્મ.', 'खाने में कम आयरन और कुछ संक्रमण, जैसे हुकवर्म।'],
      ],
      symptoms: [
        ['who', 'Tiredness, dizziness, cold hands and feet, headache, and shortness of breath on effort.', 'થાક, ચક્કર, ઠંડા હાથ-પગ, માથાનો દુખાવો, અને મહેનત કરતાં શ્વાસ ચઢવો.', 'थकान, चक्कर, ठंडे हाथ-पैर, सिरदर्द, और मेहनत करने पर सांस फूलना।'],
        ['nhlbi', 'Mild anaemia may cause no symptoms.', 'હળવા એનિમિયામાં કોઈ લક્ષણ ન પણ હોય.', 'हल्के एनीमिया में कोई लक्षण नहीं भी हो सकता है।'],
      ],
      riskFactors: [
        ['who', 'Children under 5, girls and women who menstruate, and women who are pregnant or have just given birth.', '5 વર્ષથી નાનાં બાળકો, માસિક આવતું હોય તેવી છોકરીઓ અને મહિલાઓ, અને ગર્ભવતી કે તાજેતરમાં પ્રસૂતિ થયેલી મહિલાઓ.', '5 साल से छोटे बच्चे, माहवारी वाली लड़कियां और महिलाएं, और गर्भवती या हाल में प्रसव वाली महिलाएं।'],
        ['nhlbi', 'Regular use of aspirin or ibuprofen, which can cause bleeding in the stomach or bowel.', 'એસ્પિરિન કે આઇબુપ્રોફેનનો નિયમિત ઉપયોગ, જેનાથી પેટ કે આંતરડામાં લોહી નીકળી શકે છે.', 'एस्पिरिन या आइबुप्रोफेन का नियमित इस्तेमाल, जिससे पेट या आंत में खून बह सकता है।'],
      ],
      complications: [
        ['who', 'Severe anaemia can affect a child\'s learning and movement, and cause problems for pregnant women and their babies.', 'ગંભીર એનિમિયા બાળકની શીખવાની અને હલનચલનની ક્ષમતાને અસર કરી શકે છે, અને ગર્ભવતી મહિલા તથા બાળકને તકલીફ થઈ શકે છે.', 'गंभीर एनीमिया बच्चे के सीखने और हिलने-डुलने की क्षमता पर असर कर सकता है, और गर्भवती महिला व बच्चे को दिक्कत हो सकती है।'],
      ],
      diagnosis: [
        ['nhlbi', 'A doctor orders blood tests: a complete blood count, haemoglobin, iron and ferritin.', 'ડૉક્ટર લોહીની તપાસ કરાવે છે: CBC, હિમોગ્લોબિન, આયર્ન અને ફેરિટિન.', 'डॉक्टर खून की जांच कराते हैं: CBC, हीमोग्लोबिन, आयरन और फेरिटिन।'],
      ],
      treatment: [
        ['nhlbi', 'Iron supplements are the most common treatment, and some people need iron through a vein.', 'આયર્નની દવા સૌથી સામાન્ય સારવાર છે, અને કેટલાકને નસ દ્વારા આયર્ન આપવું પડે છે.', 'आयरन की दवा सबसे आम इलाज है, और कुछ लोगों को नस से आयरन देना पड़ता है।'],
      ],
      prevention: [
        ['nhlbi', 'Eat foods with iron and vitamin C, and make sure small children get solid foods rich in iron.', 'આયર્ન અને વિટામિન C વાળો ખોરાક ખાઓ, અને નાનાં બાળકોને આયર્નવાળો નક્કર ખોરાક આપો.', 'आयरन और विटामिन C वाला खाना खाएं, और छोटे बच्चों को आयरन वाला ठोस खाना दें।'],
      ],
      recovery: [
        ['nhlbi', 'With iron supplements it often takes 3 to 6 months to restore iron levels.', 'આયર્નની દવાથી શરીરમાં આયર્ન પૂરું થતાં ઘણી વાર 3 થી 6 મહિના લાગે છે.', 'आयरन की दवा से शरीर में आयरन पूरा होने में अक्सर 3 से 6 महीने लगते हैं।'],
      ],
      do: [
        ['who', 'If you take both calcium and iron supplements, take them at different times of the day.', 'કેલ્શિયમ અને આયર્ન બંનેની દવા લેતા હો તો દિવસમાં અલગ અલગ સમયે લો.', 'कैल्शियम और आयरन दोनों की दवा लेते हैं तो दिन में अलग-अलग समय पर लें।'],
      ],
      dont: [
        ['who', 'Do not have tea, coffee or cocoa together with foods rich in iron. They slow down iron absorption.', 'આયર્નવાળા ખોરાક સાથે ચા, કૉફી કે કોકો ન લો. તેનાથી આયર્ન ઓછું શોષાય છે.', 'आयरन वाले खाने के साथ चाय, कॉफ़ी या कोको न लें। इनसे आयरन कम सोखा जाता है।'],
      ],
      diet: [
        ['who', 'Eat lentils, beans, dark green leafy vegetables, and lean meat or fish if you eat them, together with fruit or vegetables rich in vitamin C.', 'દાળ, કઠોળ, ઘેરા લીલાં પાંદડાંવાળાં શાકભાજી, અને ખાતા હો તો ઓછી ચરબીવાળું માંસ કે માછલી ખાઓ, સાથે વિટામિન C વાળાં ફળ કે શાકભાજી લો.', 'दाल, फलियां, गहरी हरी पत्तेदार सब्ज़ियां, और खाते हों तो कम चर्बी वाला मांस या मछली खाएं, साथ में विटामिन C वाले फल या सब्ज़ियां लें।'],
      ],
      hygiene: [
        ['who', 'Wash your hands with soap and use clean toilets: some infections cause anaemia.', 'સાબુથી હાથ ધોવો અને સ્વચ્છ શૌચાલય વાપરો: કેટલાક ચેપથી એનિમિયા થાય છે.', 'साबुन से हाथ धोएं और साफ़ शौचालय इस्तेमाल करें: कुछ संक्रमणों से एनीमिया होता है।'],
      ],
      monitoring: [
        ['nhlbi', 'Tell your doctor about side effects of iron supplements, such as vomiting, constipation or an upset stomach.', 'આયર્નની દવાની આડઅસર થાય તો ડૉક્ટરને જણાવો, જેમ કે ઊલટી, કબજિયાત કે પેટમાં તકલીફ.', 'आयरन की दवा से दुष्प्रभाव हों तो डॉक्टर को बताएं, जैसे उल्टी, कब्ज़ या पेट खराब होना।'],
      ],
      seekHelp: [
        ['who', 'See a doctor early if you have symptoms of anaemia or heavy periods.', 'એનિમિયાનાં લક્ષણો કે વધારે માસિક હોય તો વહેલા ડૉક્ટરને બતાવો.', 'एनीमिया के लक्षण या ज़्यादा माहवारी हो तो जल्दी डॉक्टर को दिखाएं।'],
      ],
    },
  },
];
