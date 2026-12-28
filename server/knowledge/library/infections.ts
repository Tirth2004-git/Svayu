import type { Disease, Source } from './types.ts';

const who = (page: string, title: string, publishedOn: string): Source => ({
  title,
  publisher: 'World Health Organization',
  url: `https://www.who.int/news-room/fact-sheets/detail/${page}`,
  publishedOn,
  checkedOn: '2026-12-28',
});

/** Read the source page before changing a sentence, and then set its checkedOn to that day. */
export const INFECTIONS: Disease[] = [
  {
    id: 'dengue',
    name: { en: 'Dengue', gu: 'ડેન્ગ્યુ', hi: 'डेंगू' },
    match: /dengue|break-?bone fever|ડેન્ગ્યુ|ડેંગ્યુ|डेंगू|डेंग्यू/i,
    review: null,
    sources: {
      who: who('dengue-and-severe-dengue', 'Dengue', '2025-08-21'),
      in: {
        title: "Dengue: Do's and Don'ts",
        publisher: 'National Center for Vector Borne Diseases Control, Government of India',
        url: 'https://ncvbdc.mohfw.gov.in/index4.php?lang=1&level=0&linkid=442&lid=3724',
        publishedOn: '',
        checkedOn: '2026-12-28',
      },
    },
    sections: {
      overview: [
        ['who', 'Dengue is a viral infection spread by mosquitoes. Most people have mild or no symptoms and get better in 1 to 2 weeks, but it can become severe.', 'ડેન્ગ્યુ મચ્છરથી ફેલાતો વાયરસનો ચેપ છે. મોટા ભાગના લોકોને હળવા અથવા કોઈ લક્ષણો હોતા નથી અને 1 થી 2 અઠવાડિયામાં સારું થાય છે, પણ તે ગંભીર બની શકે છે.', 'डेंगू मच्छरों से फैलने वाला वायरस संक्रमण है। ज़्यादातर लोगों में हल्के या कोई लक्षण नहीं होते और वे 1 से 2 हफ़्ते में ठीक हो जाते हैं, पर यह गंभीर हो सकता है।'],
      ],
      causes: [
        ['who', 'It is caused by the dengue virus, passed on by the bite of infected female Aedes mosquitoes.', 'તે ડેન્ગ્યુ વાયરસથી થાય છે, જે ચેપી માદા એડીસ મચ્છરના કરડવાથી ફેલાય છે.', 'यह डेंगू वायरस से होता है, जो संक्रमित मादा एडीज़ मच्छर के काटने से फैलता है।'],
      ],
      symptoms: [
        ['who', 'High fever, severe headache, pain behind the eyes, muscle and joint pain, nausea, vomiting, swollen glands and rash.', 'વધારે તાવ, માથાનો તીવ્ર દુખાવો, આંખ પાછળ દુખાવો, સ્નાયુ અને સાંધાનો દુખાવો, ઊબકા, ઊલટી, ગાંઠોમાં સોજો અને ચામડી પર ચકામા.', 'तेज़ बुखार, तेज़ सिरदर्द, आंखों के पीछे दर्द, मांसपेशियों और जोड़ों में दर्द, मतली, उल्टी, सूजी हुई ग्रंथियां और चकत्ते।'],
        ['who', 'Symptoms usually begin 4 to 10 days after infection and last 2 to 7 days.', 'લક્ષણો સામાન્ય રીતે ચેપના 4 થી 10 દિવસ પછી શરૂ થાય છે અને 2 થી 7 દિવસ રહે છે.', 'लक्षण आमतौर पर संक्रमण के 4 से 10 दिन बाद शुरू होते हैं और 2 से 7 दिन रहते हैं।'],
      ],
      riskFactors: [
        ['who', 'A person infected for the second time has a greater risk of severe dengue.', 'બીજી વાર ચેપ લાગે તો ગંભીર ડેન્ગ્યુનું જોખમ વધારે છે.', 'दूसरी बार संक्रमण होने पर गंभीर डेंगू का खतरा ज़्यादा होता है।'],
      ],
      complications: [
        ['who', 'Severe dengue often needs hospital care and can be fatal. In pregnancy it can lead to early birth and low birth weight.', 'ગંભીર ડેન્ગ્યુમાં ઘણી વાર હોસ્પિટલની સારવાર જોઈએ છે અને તે જીવલેણ બની શકે છે. ગર્ભાવસ્થામાં વહેલી પ્રસૂતિ અને બાળકનું ઓછું વજન થઈ શકે છે.', 'गंभीर डेंगू में अक्सर अस्पताल में इलाज चाहिए और यह जानलेवा हो सकता है। गर्भावस्था में समय से पहले प्रसव और बच्चे का कम वज़न हो सकता है।'],
      ],
      diagnosis: [
        ['who', 'A blood test can find the virus or its antigen, including rapid tests within the first week of illness.', 'લોહીની તપાસથી વાયરસ અથવા તેનું એન્ટિજન શોધી શકાય છે. બીમારીના પહેલા અઠવાડિયામાં રેપિડ ટેસ્ટ પણ થઈ શકે છે.', 'खून की जांच से वायरस या उसका एंटीजन पता चल सकता है। बीमारी के पहले हफ़्ते में रैपिड टेस्ट भी हो सकता है।'],
      ],
      treatment: [
        ['who', 'There is no specific treatment for dengue. Pain is managed, and severe dengue is often treated in hospital.', 'ડેન્ગ્યુ માટે કોઈ ખાસ દવા નથી. દુખાવાની સારવાર થાય છે, અને ગંભીર ડેન્ગ્યુની સારવાર ઘણી વાર હોસ્પિટલમાં થાય છે.', 'डेंगू का कोई खास इलाज नहीं है। दर्द का इलाज किया जाता है, और गंभीर डेंगू का इलाज अक्सर अस्पताल में होता है।'],
      ],
      prevention: [
        ['who', 'Prevent mosquito bites, also in the daytime: cover your body, and use nets, window screens and repellent.', 'દિવસે પણ મચ્છરથી બચો: શરીર ઢાંકો, અને મચ્છરદાની, બારીની જાળી અને રિપેલન્ટ વાપરો.', 'दिन में भी मच्छरों से बचें: शरीर ढकें, और मच्छरदानी, खिड़की की जाली व रिपेलेंट का इस्तेमाल करें।'],
        ['in', 'Empty the water from coolers and small containers at least once a week.', 'કૂલર અને નાના વાસણોનું પાણી અઠવાડિયામાં ઓછામાં ઓછું એક વાર ખાલી કરો.', 'कूलर और छोटे बर्तनों का पानी हफ़्ते में कम से कम एक बार खाली करें।'],
      ],
      homeManagement: [
        ['who', 'Rest, drink plenty of liquids and watch for severe symptoms.', 'આરામ કરો, પુષ્કળ પ્રવાહી પીઓ અને ગંભીર લક્ષણો પર નજર રાખો.', 'आराम करें, खूब तरल पिएं और गंभीर लक्षणों पर नज़र रखें।'],
      ],
      recovery: [
        ['who', 'After recovery, tiredness can last for several weeks.', 'સાજા થયા પછી થાક કેટલાક અઠવાડિયા રહી શકે છે.', 'ठीक होने के बाद थकान कई हफ़्ते रह सकती है।'],
      ],
      emergency: [
        ['who', 'Severe belly pain, vomiting that does not stop, rapid breathing, bleeding gums or nose, blood in vomit or stool, restlessness, great thirst, or pale and cold skin. These often come after the fever has gone.', 'પેટમાં તીવ્ર દુખાવો, બંધ ન થતી ઊલટી, ઝડપી શ્વાસ, પેઢાં કે નાકમાંથી લોહી, ઊલટી કે મળમાં લોહી, બેચેની, ખૂબ તરસ, અથવા ફિક્કી અને ઠંડી ચામડી. આ ઘણી વાર તાવ ઊતર્યા પછી દેખાય છે.', 'पेट में तेज़ दर्द, न रुकने वाली उल्टी, तेज़ सांस, मसूड़ों या नाक से खून, उल्टी या मल में खून, बेचैनी, बहुत प्यास, या पीली और ठंडी त्वचा। ये अक्सर बुखार उतरने के बाद दिखते हैं।'],
      ],
      do: [
        ['who', 'Ask a doctor about paracetamol for pain, and keep drinking liquids.', 'દુખાવા માટે પેરાસિટામોલ વિશે ડૉક્ટરને પૂછો, અને પ્રવાહી પીતા રહો.', 'दर्द के लिए पैरासिटामोल के बारे में डॉक्टर से पूछें, और तरल पीते रहें।'],
      ],
      dont: [
        ['who', 'Avoid ibuprofen, aspirin and similar painkillers. They can increase the risk of bleeding.', 'આઇબુપ્રોફેન, એસ્પિરિન અને તેના જેવી દુખાવાની દવાઓ ટાળો. તેનાથી લોહી નીકળવાનું જોખમ વધી શકે છે.', 'आइबुप्रोफेन, एस्पिरिन और ऐसी दर्द की दवाओं से बचें। इनसे खून बहने का खतरा बढ़ सकता है।'],
        ['in', 'Do not wear clothes that leave arms and legs uncovered.', 'હાથ-પગ ખુલ્લા રહે તેવાં કપડાં ન પહેરો.', 'ऐसे कपड़े न पहनें जिनसे हाथ-पैर खुले रहें।'],
      ],
      diet: [['who', 'Drink plenty of liquids.', 'પુષ્કળ પ્રવાહી પીઓ.', 'खूब तरल पिएं।']],
      rest: [['who', 'Rest while you are ill.', 'બીમારી દરમિયાન આરામ કરો.', 'बीमारी के दौरान आराम करें।']],
      hygiene: [
        ['who', 'Cover, empty and clean water storage containers every week, and throw away things that can hold water.', 'પાણી ભરવાનાં વાસણો ઢાંકો, દર અઠવાડિયે ખાલી કરીને સાફ કરો, અને પાણી ભરાઈ રહે તેવી વસ્તુઓનો નિકાલ કરો.', 'पानी के बर्तन ढकें, हर हफ़्ते खाली करके साफ़ करें, और जिनमें पानी भर सकता है वे चीज़ें हटाएं।'],
      ],
      monitoring: [
        ['who', 'Keep watching for severe symptoms after the fever goes away.', 'તાવ ઊતર્યા પછી પણ ગંભીર લક્ષણો પર નજર રાખો.', 'बुखार उतरने के बाद भी गंभीर लक्षणों पर नज़र रखें।'],
      ],
      seekHelp: [
        ['who', 'Contact a doctor as soon as you notice any severe symptom.', 'કોઈ પણ ગંભીર લક્ષણ દેખાય કે તરત ડૉક્ટરનો સંપર્ક કરો.', 'कोई भी गंभीर लक्षण दिखते ही डॉक्टर से संपर्क करें।'],
      ],
    },
  },
  {
    id: 'malaria',
    name: { en: 'Malaria', gu: 'મેલેરિયા', hi: 'मलेरिया' },
    match: /malaria|falciparum|vivax|મેલેરિયા|मलेरिया/i,
    review: null,
    sources: { who: who('malaria', 'Malaria', '2026-12-09') },
    sections: {
      overview: [
        ['who', 'Malaria is caused by a parasite and spreads mostly through the bites of infected female Anopheles mosquitoes. It is serious and always needs treatment with medicine.', 'મેલેરિયા પરોપજીવીથી થાય છે અને મોટે ભાગે ચેપી માદા એનોફિલીસ મચ્છરના કરડવાથી ફેલાય છે. તે ગંભીર છે અને તેમાં હંમેશા દવાથી સારવાર જરૂરી છે.', 'मलेरिया एक परजीवी से होता है और ज़्यादातर संक्रमित मादा एनोफिलीज़ मच्छर के काटने से फैलता है। यह गंभीर है और इसमें हमेशा दवा से इलाज ज़रूरी है।'],
      ],
      causes: [
        ['who', 'A parasite passed on by mosquito bites, and sometimes by blood transfusion or contaminated needles. It does not spread from person to person.', 'મચ્છરના કરડવાથી ફેલાતો પરોપજીવી, અને ક્યારેક લોહી ચઢાવવાથી કે દૂષિત સોયથી. તે વ્યક્તિથી વ્યક્તિમાં ફેલાતો નથી.', 'मच्छर के काटने से फैलने वाला परजीवी, और कभी-कभी खून चढ़ाने या दूषित सुई से। यह व्यक्ति से व्यक्ति में नहीं फैलता।'],
      ],
      symptoms: [
        ['who', 'Fever, chills and headache are the most common early symptoms. They usually start 10 to 15 days after the bite.', 'તાવ, ઠંડી લાગવી અને માથાનો દુખાવો સૌથી સામાન્ય શરૂઆતનાં લક્ષણો છે. તે સામાન્ય રીતે મચ્છર કરડ્યાના 10 થી 15 દિવસમાં શરૂ થાય છે.', 'बुखार, ठंड लगना और सिरदर्द सबसे आम शुरुआती लक्षण हैं। ये आमतौर पर मच्छर काटने के 10 से 15 दिन में शुरू होते हैं।'],
      ],
      riskFactors: [
        ['who', 'Babies, children under 5, pregnant women, travellers and people with HIV or AIDS have a higher risk of severe malaria.', 'શિશુઓ, 5 વર્ષથી નાનાં બાળકો, ગર્ભવતી મહિલાઓ, મુસાફરો અને HIV અથવા AIDS ધરાવતા લોકોને ગંભીર મેલેરિયાનું જોખમ વધારે છે.', 'शिशुओं, 5 साल से छोटे बच्चों, गर्भवती महिलाओं, यात्रियों और HIV या AIDS वाले लोगों में गंभीर मलेरिया का खतरा ज़्यादा होता है।'],
      ],
      complications: [
        ['who', 'Without treatment, falciparum malaria can become severe and cause death within 24 hours. In pregnancy it can cause early birth or low birth weight.', 'સારવાર વિના ફાલ્સીપેરમ મેલેરિયા 24 કલાકમાં ગંભીર બનીને મૃત્યુનું કારણ બની શકે છે. ગર્ભાવસ્થામાં વહેલી પ્રસૂતિ અથવા બાળકનું ઓછું વજન થઈ શકે છે.', 'बिना इलाज के फैल्सीपेरम मलेरिया 24 घंटे में गंभीर होकर मौत का कारण बन सकता है। गर्भावस्था में समय से पहले प्रसव या बच्चे का कम वज़न हो सकता है।'],
      ],
      diagnosis: [
        ['who', 'Malaria is confirmed with a blood test for the parasite: a microscope test or a rapid test. Getting tested early is important.', 'પરોપજીવી માટેની લોહીની તપાસથી મેલેરિયાની ખાતરી થાય છે: માઇક્રોસ્કોપ તપાસ અથવા રેપિડ ટેસ્ટ. વહેલી તપાસ મહત્ત્વની છે.', 'परजीवी के लिए खून की जांच से मलेरिया की पुष्टि होती है: माइक्रोस्कोप जांच या रैपिड टेस्ट। जल्दी जांच कराना ज़रूरी है।'],
      ],
      treatment: [
        ['who', 'A doctor chooses the medicine by the type of malaria, drug resistance, age or weight, and pregnancy. Some people need injections in a hospital.', 'મેલેરિયાનો પ્રકાર, દવા સામે પ્રતિકાર, ઉંમર કે વજન અને ગર્ભાવસ્થા જોઈને ડૉક્ટર દવા નક્કી કરે છે. કેટલાક લોકોને હોસ્પિટલમાં ઇન્જેક્શન જોઈએ છે.', 'मलेरिया का प्रकार, दवा का प्रतिरोध, उम्र या वज़न और गर्भावस्था देखकर डॉक्टर दवा चुनते हैं। कुछ लोगों को अस्पताल में इंजेक्शन चाहिए।'],
      ],
      prevention: [
        ['who', 'Sleep under a mosquito net, use repellent after dusk, wear protective clothing and use window screens.', 'મચ્છરદાનીમાં સૂઓ, સાંજ પછી રિપેલન્ટ વાપરો, શરીર ઢાંકતાં કપડાં પહેરો અને બારીમાં જાળી રાખો.', 'मच्छरदानी में सोएं, शाम के बाद रिपेलेंट लगाएं, शरीर ढकने वाले कपड़े पहनें और खिड़की पर जाली लगाएं।'],
      ],
      recovery: [
        ['who', 'Early treatment can stop a mild infection from becoming severe. Some types can return, and a doctor may add a medicine to prevent that.', 'વહેલી સારવાર હળવા ચેપને ગંભીર થતો અટકાવી શકે છે. કેટલાક પ્રકાર ફરી થઈ શકે છે, અને તે રોકવા ડૉક્ટર બીજી દવા ઉમેરી શકે છે.', 'जल्दी इलाज हल्के संक्रमण को गंभीर होने से रोक सकता है। कुछ प्रकार दोबारा हो सकते हैं, और उसे रोकने के लिए डॉक्टर एक और दवा जोड़ सकते हैं।'],
      ],
      emergency: [
        ['who', 'Extreme tiredness, confusion or fainting, repeated fits, difficulty breathing, dark or bloody urine, yellow eyes or skin, or abnormal bleeding.', 'અતિશય થાક, મૂંઝવણ કે બેભાન થવું, વારંવાર આંચકી, શ્વાસમાં તકલીફ, ઘેરો કે લોહીવાળો પેશાબ, આંખ કે ચામડી પીળી થવી, અથવા અસામાન્ય રીતે લોહી નીકળવું.', 'बहुत ज़्यादा थकान, भ्रम या बेहोशी, बार-बार दौरे, सांस लेने में दिक्कत, गहरा या खून वाला पेशाब, आंखें या त्वचा पीली होना, या असामान्य खून बहना।'],
      ],
      do: [
        ['who', 'Get a blood test early if you have fever in an area with malaria.', 'મેલેરિયાવાળા વિસ્તારમાં તાવ આવે તો વહેલી લોહીની તપાસ કરાવો.', 'मलेरिया वाले इलाके में बुखार हो तो जल्दी खून की जांच कराएं।'],
      ],
      dont: [
        ['who', 'Do not leave malaria untreated: it can become life-threatening quickly.', 'મેલેરિયાની સારવાર ટાળો નહીં: તે ઝડપથી જીવલેણ બની શકે છે.', 'मलेरिया को बिना इलाज न छोड़ें: यह जल्दी जानलेवा हो सकता है।'],
      ],
      seekHelp: [
        ['who', 'Get emergency care right away for severe symptoms. Before travelling to a malaria area, ask a doctor about preventive medicine.', 'ગંભીર લક્ષણોમાં તરત ઇમરજન્સી સારવાર લો. મેલેરિયાવાળા વિસ્તારમાં જતાં પહેલાં બચાવની દવા વિશે ડૉક્ટરને પૂછો.', 'गंभीर लक्षणों में तुरंत इमरजेंसी इलाज लें। मलेरिया वाले इलाके में जाने से पहले बचाव की दवा के बारे में डॉक्टर से पूछें।'],
      ],
    },
  },
  {
    id: 'tuberculosis',
    name: { en: 'Tuberculosis (TB)', gu: 'ટીબી (ક્ષય રોગ)', hi: 'टीबी (क्षय रोग)' },
    match: /tubercul|\bTB\b|ટીબી|ટી\.?બી|ક્ષય|टीबी|टी\.?बी|तपेदिक|क्षय/i,
    review: null,
    sources: { who: who('tuberculosis', 'Tuberculosis', '2026-11-12') },
    sections: {
      overview: [
        ['who', 'TB is an infection caused by bacteria that most often affects the lungs. It is preventable and curable, but can be fatal without treatment.', 'ટીબી બેક્ટેરિયાથી થતો ચેપ છે, જે મોટે ભાગે ફેફસાંને અસર કરે છે. તે અટકાવી અને મટાડી શકાય છે, પણ સારવાર વિના જીવલેણ બની શકે છે.', 'टीबी बैक्टीरिया से होने वाला संक्रमण है जो ज़्यादातर फेफड़ों पर असर करता है। इसे रोका और ठीक किया जा सकता है, पर बिना इलाज यह जानलेवा हो सकता है।'],
      ],
      causes: [
        ['who', 'TB bacteria spread through the air when people with TB cough, sneeze or spit.', 'ટીબીવાળી વ્યક્તિ ખાંસે, છીંકે કે થૂંકે ત્યારે ટીબીના બેક્ટેરિયા હવામાં ફેલાય છે.', 'टीबी वाला व्यक्ति खांसता, छींकता या थूकता है तो टीबी के बैक्टीरिया हवा से फैलते हैं।'],
      ],
      symptoms: [
        ['who', 'A long-lasting cough (sometimes with blood), chest pain, weakness, tiredness, weight loss, fever and night sweats. Symptoms can be mild for many months.', 'લાંબો સમય રહેતી ઉધરસ (ક્યારેક લોહી સાથે), છાતીમાં દુખાવો, નબળાઈ, થાક, વજન ઘટવું, તાવ અને રાત્રે પરસેવો. લક્ષણો ઘણા મહિના હળવાં રહી શકે છે.', 'लंबे समय तक खांसी (कभी खून के साथ), सीने में दर्द, कमज़ोरी, थकान, वज़न घटना, बुखार और रात में पसीना। लक्षण कई महीने हल्के रह सकते हैं।'],
      ],
      riskFactors: [
        ['who', 'Diabetes, a weak immune system (for example from HIV), poor nutrition, tobacco and harmful use of alcohol.', 'ડાયાબિટીસ, નબળી રોગપ્રતિકારક શક્તિ (જેમ કે HIV થી), અપૂરતું પોષણ, તમાકુ અને દારૂનું હાનિકારક સેવન.', 'डायबिटीज़, कमज़ोर रोग-प्रतिरोधक क्षमता (जैसे HIV से), कुपोषण, तंबाकू और शराब का हानिकारक सेवन।'],
      ],
      complications: [
        ['who', 'TB can also affect the kidneys, brain, spine and skin. If medicines are used wrongly, drug-resistant TB can develop, which is harder to treat.', 'ટીબી કિડની, મગજ, કરોડરજ્જુ અને ચામડીને પણ અસર કરી શકે છે. દવા ખોટી રીતે લેવાથી દવા સામે પ્રતિરોધક ટીબી થઈ શકે છે, જેની સારવાર વધુ મુશ્કેલ છે.', 'टीबी गुर्दे, दिमाग, रीढ़ और त्वचा पर भी असर कर सकती है। दवा गलत तरीके से लेने पर दवा-प्रतिरोधी टीबी हो सकती है, जिसका इलाज ज़्यादा कठिन है।'],
      ],
      diagnosis: [
        ['who', 'WHO recommends rapid diagnostic tests first for everyone with signs of TB. They also help find drug-resistant TB.', 'ટીબીનાં ચિહ્નો હોય તે દરેક માટે WHO પહેલાં ઝડપી નિદાન તપાસની ભલામણ કરે છે. તે દવા સામે પ્રતિરોધક ટીબી શોધવામાં પણ મદદ કરે છે.', 'टीबी के लक्षण वाले हर व्यक्ति के लिए WHO पहले रैपिड जांच की सलाह देता है। इनसे दवा-प्रतिरोधी टीबी पहचानने में भी मदद मिलती है।'],
      ],
      treatment: [
        ['who', 'TB is treated with special antibiotics taken every day for 4 to 6 months. Drug-resistant TB needs different medicines.', 'ટીબીની સારવાર ખાસ એન્ટિબાયોટિક્સથી થાય છે, જે 4 થી 6 મહિના દરરોજ લેવાની હોય છે. દવા સામે પ્રતિરોધક ટીબીમાં બીજી દવાઓ જોઈએ છે.', 'टीबी का इलाज खास एंटीबायोटिक से होता है, जो 4 से 6 महीने रोज़ लेनी होती है। दवा-प्रतिरोधी टीबी में अलग दवाएं चाहिए।'],
      ],
      prevention: [
        ['who', 'Get checked if you live or work with someone who has TB. If a doctor prescribes preventive treatment, complete the full course.', 'ટીબીવાળી વ્યક્તિ સાથે રહેતા કે કામ કરતા હો તો તપાસ કરાવો. ડૉક્ટર બચાવની સારવાર આપે તો આખો કોર્સ પૂરો કરો.', 'टीबी वाले व्यक्ति के साथ रहते या काम करते हैं तो जांच कराएं। डॉक्टर बचाव का इलाज दें तो पूरा कोर्स करें।'],
      ],
      recovery: [
        ['who', 'TB is curable when the medicines are taken every day for the full time.', 'દવાઓ પૂરા સમય સુધી દરરોજ લેવાય તો ટીબી મટી શકે છે.', 'दवाएं पूरे समय तक रोज़ ली जाएं तो टीबी ठीक हो सकती है।'],
      ],
      do: [
        ['who', 'Take the medicines every day until your doctor says the treatment is complete.', 'ડૉક્ટર સારવાર પૂરી થયાનું કહે ત્યાં સુધી દવા દરરોજ લો.', 'जब तक डॉक्टर इलाज पूरा होने को न कहें, दवा रोज़ लें।'],
      ],
      dont: [
        ['who', 'Do not stop the medicines early or without medical advice. The bacteria can become resistant.', 'દવા વહેલી કે ડૉક્ટરની સલાહ વિના બંધ ન કરો. બેક્ટેરિયા દવા સામે પ્રતિરોધક બની શકે છે.', 'दवा जल्दी या डॉक्टर की सलाह के बिना बंद न करें। बैक्टीरिया दवा-प्रतिरोधी हो सकते हैं।'],
      ],
      hygiene: [
        ['who', 'Wear a mask, cover your mouth and nose when coughing or sneezing, avoid close contact, and throw away used tissues properly.', 'માસ્ક પહેરો, ઉધરસ કે છીંક વખતે મોં-નાક ઢાંકો, નજીકનો સંપર્ક ટાળો અને વપરાયેલા ટિશ્યૂનો યોગ્ય નિકાલ કરો.', 'मास्क पहनें, खांसते या छींकते समय मुंह-नाक ढकें, नज़दीकी संपर्क से बचें और इस्तेमाल किए टिशू ठीक से फेंकें।'],
      ],
      seekHelp: [
        ['who', 'See a doctor for a long-lasting cough, fever or weight loss without a reason. Early treatment improves recovery and stops the spread.', 'લાંબી ઉધરસ, તાવ કે કારણ વિના વજન ઘટે તો ડૉક્ટરને બતાવો. વહેલી સારવારથી સાજા થવાની શક્યતા વધે છે અને ફેલાવો અટકે છે.', 'लंबी खांसी, बुखार या बिना कारण वज़न घटने पर डॉक्टर को दिखाएं। जल्दी इलाज से ठीक होने की संभावना बढ़ती है और फैलाव रुकता है।'],
      ],
    },
  },
  {
    id: 'typhoid',
    name: { en: 'Typhoid fever', gu: 'ટાઇફોઇડ', hi: 'टाइफाइड' },
    match: /typhoid|enteric fever|ટાઇફોઇડ|ટાઈફોઈડ|टाइफाइड|टाइफ़ाइड|टायफाइड|मियादी बुखार/i,
    review: null,
    sources: { who: who('typhoid', 'Typhoid', '2023-03-30') },
    sections: {
      overview: [
        ['who', 'Typhoid fever is a life-threatening infection caused by Salmonella Typhi bacteria. It can be treated with antibiotics.', 'ટાઇફોઇડ સાલ્મોનેલા ટાઇફી બેક્ટેરિયાથી થતો જીવલેણ બની શકે તેવો ચેપ છે. તેની સારવાર એન્ટિબાયોટિક્સથી થઈ શકે છે.', 'टाइफाइड साल्मोनेला टाइफी बैक्टीरिया से होने वाला जानलेवा हो सकने वाला संक्रमण है। इसका इलाज एंटीबायोटिक से हो सकता है।'],
      ],
      causes: [
        ['who', 'The bacteria usually spread through contaminated food or water.', 'બેક્ટેરિયા સામાન્ય રીતે દૂષિત ખોરાક કે પાણીથી ફેલાય છે.', 'बैक्टीरिया आमतौर पर दूषित खाने या पानी से फैलते हैं।'],
      ],
      symptoms: [
        ['who', 'High fever that lasts, tiredness, headache, nausea, belly pain, and constipation or diarrhoea. Some people have a rash.', 'લાંબો સમય રહેતો વધારે તાવ, થાક, માથાનો દુખાવો, ઊબકા, પેટમાં દુખાવો, અને કબજિયાત કે ઝાડા. કેટલાકને ચકામા થાય છે.', 'लंबे समय तक तेज़ बुखार, थकान, सिरदर्द, मतली, पेट दर्द, और कब्ज़ या दस्त। कुछ लोगों को चकत्ते होते हैं।'],
      ],
      riskFactors: [
        ['who', 'The risk is higher without safe water and good sanitation. Children have the highest risk.', 'સલામત પાણી અને સારી સ્વચ્છતા ન હોય ત્યાં જોખમ વધારે છે. બાળકોને સૌથી વધારે જોખમ છે.', 'साफ़ पानी और अच्छी स्वच्छता न होने पर खतरा ज़्यादा है। बच्चों में सबसे ज़्यादा खतरा है।'],
      ],
      complications: [
        ['who', 'Severe typhoid can lead to serious complications or death.', 'ગંભીર ટાઇફોઇડથી ગંભીર તકલીફો કે મૃત્યુ થઈ શકે છે.', 'गंभीर टाइफाइड से गंभीर जटिलताएं या मौत हो सकती है।'],
      ],
      diagnosis: [['who', 'A blood test can confirm typhoid.', 'લોહીની તપાસથી ટાઇફોઇડની ખાતરી થઈ શકે છે.', 'खून की जांच से टाइफाइड की पुष्टि हो सकती है।']],
      treatment: [
        ['who', 'A doctor prescribes antibiotics. Some bacteria no longer respond to common antibiotics, which can make treatment harder.', 'ડૉક્ટર એન્ટિબાયોટિક્સ આપે છે. કેટલાક બેક્ટેરિયા પર સામાન્ય એન્ટિબાયોટિક્સ અસર કરતી નથી, તેથી સારવાર મુશ્કેલ બની શકે છે.', 'डॉक्टर एंटीबायोटिक देते हैं। कुछ बैक्टीरिया पर आम एंटीबायोटिक असर नहीं करते, जिससे इलाज कठिन हो सकता है।'],
      ],
      prevention: [
        ['who', 'Safe water, sanitation, clean food handling and typhoid vaccination prevent typhoid. Ask a doctor about the vaccine.', 'સલામત પાણી, સ્વચ્છતા, ખોરાકની ચોખ્ખાઈ અને ટાઇફોઇડની રસી ટાઇફોઇડથી બચાવે છે. રસી વિશે ડૉક્ટરને પૂછો.', 'साफ़ पानी, स्वच्छता, खाने की सफ़ाई और टाइफाइड का टीका टाइफाइड से बचाते हैं। टीके के बारे में डॉक्टर से पूछें।'],
      ],
      recovery: [
        ['who', 'You can still carry and spread the bacteria after the symptoms have gone.', 'લક્ષણો જતાં રહ્યાં પછી પણ શરીરમાં બેક્ટેરિયા રહી શકે છે અને ફેલાઈ શકે છે.', 'लक्षण जाने के बाद भी शरीर में बैक्टीरिया रह सकते हैं और फैल सकते हैं।'],
      ],
      do: [
        ['who', 'Take the antibiotics for as long as the doctor prescribed.', 'ડૉક્ટરે કહ્યું હોય તેટલો સમય એન્ટિબાયોટિક્સ લો.', 'डॉक्टर ने जितने समय कहा हो, उतने समय एंटीबायोटिक लें।'],
      ],
      dont: [
        ['who', 'Do not prepare or serve food for other people while you are being treated.', 'સારવાર ચાલે ત્યાં સુધી બીજા માટે ખોરાક ન બનાવો કે ન પીરસો.', 'इलाज के दौरान दूसरों के लिए खाना न बनाएं और न परोसें।'],
      ],
      diet: [
        ['who', 'Eat food that is well cooked and still hot. Drink boiled or pasteurised milk, and boil water if you are not sure it is safe.', 'સારી રીતે રાંધેલો અને ગરમ ખોરાક ખાઓ. ઉકાળેલું કે પાશ્ચરાઇઝ્ડ દૂધ પીઓ, અને પાણી સલામત હોવાની ખાતરી ન હોય તો ઉકાળો.', 'अच्छी तरह पका और गरम खाना खाएं। उबला या पाश्चुरीकृत दूध पिएं, और पानी साफ़ होने का भरोसा न हो तो उबालें।'],
      ],
      hygiene: [
        ['who', 'Wash your hands with soap and water after using the toilet. Wash fruit and vegetables carefully.', 'શૌચાલયના ઉપયોગ પછી સાબુ અને પાણીથી હાથ ધોવો. ફળ અને શાકભાજી બરાબર ધોવો.', 'शौचालय के बाद साबुन और पानी से हाथ धोएं। फल और सब्ज़ियां अच्छी तरह धोएं।'],
      ],
      monitoring: [
        ['who', 'Have your doctor test that no typhoid bacteria remain in your body.', 'શરીરમાં ટાઇફોઇડના બેક્ટેરિયા બાકી નથી તેની તપાસ ડૉક્ટર પાસે કરાવો.', 'शरीर में टाइफाइड के बैक्टीरिया बाकी नहीं हैं, इसकी जांच डॉक्टर से कराएं।'],
      ],
    },
  },
  {
    id: 'diarrhoea',
    name: { en: 'Diarrhoea', gu: 'ઝાડા (ડાયેરિયા)', hi: 'दस्त (डायरिया)' },
    match: /diarrh|gastroenteritis|loose (?:motion|stool)|dysentery|ઝાડા|ડાયેરિયા|ડાયરિયા|दस्त|डायरिया|पेचिश/i,
    review: null,
    sources: {
      who: who('diarrhoeal-disease', 'Diarrhoeal disease', '2024-03-07'),
      treat: niddk('treatment', 'Treatment of Diarrhea'),
      signs: niddk('symptoms-causes', 'Symptoms & Causes of Diarrhea'),
      food: niddk('eating-diet-nutrition', 'Eating, Diet, & Nutrition for Diarrhea'),
    },
    sections: {
      overview: [
        ['who', 'Diarrhoea means 3 or more loose or liquid stools in a day. The greatest danger is losing too much water and salt (dehydration).', 'દિવસમાં 3 કે વધુ વાર પાતળા ઝાડા થાય તેને ડાયેરિયા કહે છે. સૌથી મોટું જોખમ શરીરમાંથી વધારે પાણી અને મીઠું નીકળી જવાનું છે (ડિહાઇડ્રેશન).', 'दिन में 3 या ज़्यादा बार पतला मल आना दस्त है। सबसे बड़ा खतरा शरीर से ज़्यादा पानी और नमक निकल जाना है (डिहाइड्रेशन)।'],
      ],
      causes: [
        ['who', 'Usually an infection by bacteria, viruses or parasites from contaminated food or water, or from another person when hygiene is poor.', 'સામાન્ય રીતે દૂષિત ખોરાક કે પાણીથી, અથવા સ્વચ્છતા ન હોય ત્યારે બીજી વ્યક્તિથી લાગતો બેક્ટેરિયા, વાયરસ કે પરોપજીવીનો ચેપ.', 'आमतौर पर दूषित खाने या पानी से, या सफ़ाई न होने पर दूसरे व्यक्ति से होने वाला बैक्टीरिया, वायरस या परजीवी का संक्रमण।'],
      ],
      symptoms: [
        ['signs', 'Loose, watery stools, belly cramps, an urgent need for the toilet and nausea. Some infections also cause fever, vomiting or blood in the stool.', 'પાતળા પાણી જેવા ઝાડા, પેટમાં ચૂંક, તરત શૌચાલય જવાની જરૂર અને ઊબકા. કેટલાક ચેપમાં તાવ, ઊલટી કે મળમાં લોહી પણ હોય છે.', 'पतला पानी जैसा मल, पेट में मरोड़, तुरंत शौचालय जाने की ज़रूरत और मतली। कुछ संक्रमणों में बुखार, उल्टी या मल में खून भी होता है।'],
        ['signs', 'Signs of dehydration are great thirst, dry mouth, less or dark urine, dizziness and sunken eyes.', 'ડિહાઇડ્રેશનનાં ચિહ્નો: ખૂબ તરસ, મોં સુકાવું, ઓછો કે ઘેરો પેશાબ, ચક્કર અને ઊંડી ગયેલી આંખો.', 'डिहाइड्रेशन के लक्षण: बहुत प्यास, मुंह सूखना, कम या गहरा पेशाब, चक्कर और धंसी हुई आंखें।'],
      ],
      riskFactors: [
        ['signs', 'Pregnant women, people over 65, people taking antibiotics and people with a weak immune system are more likely to have problems.', 'ગર્ભવતી મહિલાઓ, 65 વર્ષથી મોટા લોકો, એન્ટિબાયોટિક્સ લેતા લોકો અને નબળી રોગપ્રતિકારક શક્તિવાળા લોકોને તકલીફ થવાની શક્યતા વધારે છે.', 'गर्भवती महिलाओं, 65 साल से बड़े लोगों, एंटीबायोटिक लेने वालों और कमज़ोर रोग-प्रतिरोधक क्षमता वालों को दिक्कत होने की संभावना ज़्यादा है।'],
        ['who', 'Children who are malnourished are most at risk of life-threatening diarrhoea.', 'કુપોષિત બાળકોને જીવલેણ ઝાડાનું જોખમ સૌથી વધારે છે.', 'कुपोषित बच्चों में जानलेवा दस्त का खतरा सबसे ज़्यादा है।'],
      ],
      complications: [
        ['who', 'Severe dehydration can be fatal. Repeated diarrhoea is a leading cause of malnutrition in small children.', 'ગંભીર ડિહાઇડ્રેશન જીવલેણ બની શકે છે. વારંવાર ઝાડા નાનાં બાળકોમાં કુપોષણનું મોટું કારણ છે.', 'गंभीर डिहाइड्रेशन जानलेवा हो सकता है। बार-बार दस्त छोटे बच्चों में कुपोषण का बड़ा कारण है।'],
      ],
      treatment: [
        ['who', 'Oral rehydration solution (ORS) replaces lost water and salts. A drip is used in severe dehydration.', 'ઓરલ રિહાઇડ્રેશન સોલ્યુશન (ORS) ગુમાવેલું પાણી અને ક્ષાર પાછા આપે છે. ગંભીર ડિહાઇડ્રેશનમાં બાટલો ચઢાવાય છે.', 'ओरल रिहाइड्रेशन घोल (ORS) खोया पानी और लवण वापस देता है। गंभीर डिहाइड्रेशन में ड्रिप लगाई जाती है।'],
      ],
      prevention: [
        ['who', 'Safe drinking water, clean toilets, hand washing with soap, clean food and rotavirus vaccination for babies.', 'પીવાનું સલામત પાણી, સ્વચ્છ શૌચાલય, સાબુથી હાથ ધોવા, ચોખ્ખો ખોરાક અને શિશુઓ માટે રોટાવાયરસની રસી.', 'पीने का साफ़ पानी, साफ़ शौचालय, साबुन से हाथ धोना, साफ़ खाना और शिशुओं के लिए रोटावायरस का टीका।'],
      ],
      homeManagement: [
        ['treat', 'Most short-lasting diarrhoea gets better at home by drinking enough to replace what is lost.', 'થોડા સમયના મોટા ભાગના ઝાડા ઘરે પૂરતું પ્રવાહી પીવાથી સારા થાય છે.', 'थोड़े समय के ज़्यादातर दस्त घर पर पर्याप्त तरल पीने से ठीक हो जाते हैं।'],
      ],
      recovery: [['treat', 'Most short-lasting diarrhoea goes away on its own.', 'થોડા સમયના મોટા ભાગના ઝાડા પોતાની મેળે મટે છે.', 'थोड़े समय के ज़्यादातर दस्त अपने आप ठीक हो जाते हैं।']],
      emergency: [
        ['who', 'Signs of severe dehydration: very drowsy or unconscious, sunken eyes, unable to drink, or pinched skin that goes back very slowly.', 'ગંભીર ડિહાઇડ્રેશનનાં ચિહ્નો: ખૂબ સુસ્તી કે બેભાન થવું, ઊંડી ગયેલી આંખો, પી ન શકવું, અથવા ચપટી ભરેલી ચામડી ખૂબ ધીમે પાછી જવી.', 'गंभीर डिहाइड्रेशन के लक्षण: बहुत सुस्ती या बेहोशी, धंसी आंखें, पी न पाना, या चुटकी से उठाई त्वचा का बहुत धीरे वापस जाना।'],
      ],
      do: [
        ['treat', 'Drink plenty of water and rehydration drinks. Older people and those with diabetes or kidney disease should ask a doctor which drink and how much.', 'પુષ્કળ પાણી અને ORS પીઓ. મોટી ઉંમરના તથા ડાયાબિટીસ કે કિડનીની બીમારીવાળા લોકોએ શું અને કેટલું પીવું તે ડૉક્ટરને પૂછવું.', 'खूब पानी और ORS पिएं। बुज़ुर्ग और डायबिटीज़ या गुर्दे की बीमारी वाले लोग डॉक्टर से पूछें कि क्या और कितना पिएं।'],
      ],
      dont: [
        ['treat', 'Do not give babies or children medicines to stop diarrhoea unless a doctor says so. Adults with fever or bloody stools should not take them either.', 'ડૉક્ટર કહે નહીં ત્યાં સુધી શિશુઓ કે બાળકોને ઝાડા બંધ કરવાની દવા ન આપો. તાવ કે લોહીવાળા ઝાડા હોય તો મોટા લોકોએ પણ ન લેવી.', 'डॉक्टर के कहे बिना शिशुओं या बच्चों को दस्त रोकने की दवा न दें। बुखार या खून वाले दस्त हों तो बड़े भी न लें।'],
      ],
      diet: [
        ['food', 'Eat your normal food when your appetite returns. Avoid alcohol, caffeine, very sweet drinks and fatty food, and milk if it makes things worse.', 'ભૂખ લાગે ત્યારે રોજનો ખોરાક ખાઓ. દારૂ, કેફીન, ખૂબ ગળ્યાં પીણાં અને ચરબીવાળો ખોરાક ટાળો, અને દૂધથી તકલીફ વધે તો તે પણ.', 'भूख लौटने पर सामान्य खाना खाएं। शराब, कैफ़ीन, बहुत मीठे पेय और चिकनाई वाला खाना न लें, और दूध से तकलीफ़ बढ़े तो वह भी।'],
        ['food', 'Keep giving babies breast milk or formula, and children their usual food.', 'શિશુને માતાનું દૂધ કે ફોર્મ્યુલા, અને બાળકોને રોજનો ખોરાક આપવાનું ચાલુ રાખો.', 'शिशु को मां का दूध या फ़ॉर्मूला, और बच्चों को सामान्य खाना देते रहें।'],
      ],
      hygiene: [
        ['treat', 'Wash your hands with soap for at least 20 seconds after the toilet and before preparing food.', 'શૌચાલય પછી અને રસોઈ પહેલાં ઓછામાં ઓછી 20 સેકન્ડ સાબુથી હાથ ધોવો.', 'शौचालय के बाद और खाना बनाने से पहले कम से कम 20 सेकंड साबुन से हाथ धोएं।'],
      ],
      monitoring: [
        ['signs', 'Watch for signs of dehydration, such as passing less urine than usual. In a baby, no wet nappy for 3 hours or more is a sign.', 'ડિહાઇડ્રેશનનાં ચિહ્નો જુઓ, જેમ કે રોજ કરતાં ઓછો પેશાબ. શિશુમાં 3 કલાક કે વધુ સમય નૅપી ભીની ન થાય તે એક ચિહ્ન છે.', 'डिहाइड्रेशन के लक्षण देखें, जैसे सामान्य से कम पेशाब। शिशु में 3 घंटे या ज़्यादा समय तक नैपी गीली न होना एक लक्षण है।'],
      ],
      seekHelp: [
        ['signs', 'See a doctor right away for signs of dehydration, frequent vomiting, severe belly pain, black or bloody stools, high fever, or diarrhoea for more than 2 days in an adult or more than 1 day in a child.', 'ડિહાઇડ્રેશનનાં ચિહ્નો, વારંવાર ઊલટી, પેટમાં તીવ્ર દુખાવો, કાળો કે લોહીવાળો મળ, વધારે તાવ, અથવા મોટાને 2 દિવસથી અને બાળકને 1 દિવસથી વધુ ઝાડા રહે તો તરત ડૉક્ટરને બતાવો.', 'डिहाइड्रेशन के लक्षण, बार-बार उल्टी, पेट में तेज़ दर्द, काला या खून वाला मल, तेज़ बुखार, या बड़ों में 2 दिन से और बच्चों में 1 दिन से ज़्यादा दस्त हों तो तुरंत डॉक्टर को दिखाएं।'],
      ],
    },
  },
];

function niddk(page: string, title: string): Source {
  return {
    title,
    publisher: 'NIDDK, US National Institutes of Health',
    url: `https://www.niddk.nih.gov/health-information/digestive-diseases/diarrhea/${page}`,
    publishedOn: '2024-09-01',
    checkedOn: '2026-12-28',
  };
}
