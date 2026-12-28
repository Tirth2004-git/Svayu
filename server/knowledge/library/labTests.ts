import type { LabPanel, Source } from './types.ts';

const lab = (title: string, path: string, publishedOn: string): Source => ({
  title,
  publisher: 'MedlinePlus, US National Library of Medicine',
  url: `https://medlineplus.gov/lab-tests/${path}/`,
  publishedOn,
  checkedOn: '2026-12-28',
});

/** No reference ranges here: they differ between laboratories, so the one printed on the report counts. */
export const LAB_PANELS: LabPanel[] = [
  {
    id: 'cbc',
    name: { en: 'Complete blood count (CBC)', gu: 'લોહીની સંપૂર્ણ તપાસ (CBC)', hi: 'खून की पूरी जांच (CBC)' },
    match: /\bCBC\b|blood count|h(?:a)?emoglobin|\bHb\b|platelet|\bWBC\b|\bRBC\b|h(?:a)?ematocrit|\bMCV\b|leu[ck]ocyte|હિમોગ્લોબિન|हीमोग्लोबिन|प्लेटलेट|પ્લેટલેટ/i,
    review: null,
    sources: { ml: lab('Complete Blood Count (CBC)', 'complete-blood-count-cbc', '2024-10-15') },
    sections: {
      about: [['ml', 'Counts the red cells, white cells and platelets in the blood, and measures haemoglobin, which carries oxygen.', 'લોહીના લાલ કણ, સફેદ કણ અને પ્લેટલેટ ગણે છે, અને ઓક્સિજન લઈ જતું હિમોગ્લોબિન માપે છે.', 'खून के लाल कण, सफ़ेद कण और प्लेटलेट गिनती है, और ऑक्सीजन ले जाने वाला हीमोग्लोबिन नापती है।']],
      abnormal: [['ml', 'A value outside the range does not always mean an illness. Diet, activity, medicines, a period or drinking too little water can change it.', 'રેન્જની બહારનું પરિણામ હંમેશાં બીમારી દર્શાવતું નથી. ખોરાક, પ્રવૃત્તિ, દવાઓ, માસિક કે ઓછું પાણી પીવાથી તે બદલાઈ શકે છે.', 'रेंज से बाहर का नतीजा हमेशा बीमारी नहीं बताता। खान-पान, गतिविधि, दवाएं, माहवारी या कम पानी पीने से यह बदल सकता है।']],
    },
  },
  {
    id: 'glucose',
    name: { en: 'Blood glucose (sugar)', gu: 'લોહીમાં શુગર', hi: 'खून में शुगर' },
    match: /glucose|blood sugar|\bFBS\b|\bPPBS\b|\bRBS\b|hba1c|\bA1C\b|શુગર|ગ્લુકોઝ|शुगर|ग्लूकोज/i,
    review: null,
    sources: { ml: lab('Blood Glucose Test', 'blood-glucose-test', '2024-12-30') },
    sections: {
      about: [['ml', 'Measures the sugar in the blood, the main source of energy for the body.', 'લોહીમાં શુગર માપે છે, જે શરીરની શક્તિનો મુખ્ય સ્ત્રોત છે.', 'खून में शुगर नापती है, जो शरीर की ऊर्जा का मुख्य स्रोत है।']],
      abnormal: [['ml', 'High sugar may be a sign of prediabetes or diabetes, but other conditions and some medicines can also raise it.', 'વધારે શુગર પ્રી-ડાયાબિટીસ કે ડાયાબિટીસનું ચિહ્ન હોઈ શકે, પણ બીજી સ્થિતિઓ અને કેટલીક દવાઓથી પણ તે વધી શકે છે.', 'ज़्यादा शुगर प्री-डायबिटीज़ या डायबिटीज़ का लक्षण हो सकती है, पर दूसरी स्थितियों और कुछ दवाओं से भी यह बढ़ सकती है।']],
    },
  },
  {
    id: 'lipid',
    name: { en: 'Cholesterol (lipid profile)', gu: 'કોલેસ્ટ્રોલ (લિપિડ પ્રોફાઇલ)', hi: 'कोलेस्ट्रॉल (लिपिड प्रोफ़ाइल)' },
    match: /lipid|cholesterol|triglycerid|\bLDL\b|\bHDL\b|કોલેસ્ટ્રોલ|લિપિડ|कोलेस्ट्रॉल|लिपिड/i,
    review: null,
    sources: { ml: lab('Cholesterol Levels', 'cholesterol-levels', '2024-10-15') },
    sections: {
      about: [['ml', 'Measures cholesterol and triglycerides, fats in the blood. High LDL raises the risk of heart disease; HDL helps to remove LDL.', 'લોહીની ચરબી, એટલે કોલેસ્ટ્રોલ અને ટ્રાઇગ્લિસરાઇડ માપે છે. વધારે LDL હૃદયરોગનું જોખમ વધારે છે; HDL તેને દૂર કરવામાં મદદ કરે છે.', 'खून की चर्बी, यानी कोलेस्ट्रॉल और ट्राइग्लिसराइड नापती है। ज़्यादा LDL दिल की बीमारी का खतरा बढ़ाता है; HDL उसे हटाने में मदद करता है।']],
      abnormal: [['ml', 'The right level for you depends on your age, family history, lifestyle and other heart risks. Ask your doctor.', 'તમારા માટે યોગ્ય સ્તર ઉંમર, પરિવારના ઇતિહાસ, જીવનશૈલી અને હૃદયનાં બીજાં જોખમો પર આધાર રાખે છે. ડૉક્ટરને પૂછો.', 'आपके लिए सही स्तर उम्र, पारिवारिक इतिहास, जीवनशैली और दिल के दूसरे खतरों पर निर्भर करता है। डॉक्टर से पूछें।']],
    },
  },
  {
    id: 'kidney',
    name: { en: 'Kidney function (creatinine)', gu: 'કિડનીની તપાસ (ક્રિએટિનિન)', hi: 'गुर्दे की जांच (क्रिएटिनिन)' },
    match: /creatinine|kidney function|renal|\bKFT\b|\bRFT\b|\beGFR\b|\bBUN\b|blood urea|ક્રિએટિનિન|કિડની|क्रिएटिनिन|गुर्दे|किडनी/i,
    review: null,
    sources: { ml: lab('Creatinine Test', 'creatinine-test', '2023-12-05') },
    sections: {
      about: [['ml', 'Measures creatinine, a waste product that healthy kidneys filter out. The eGFR calculated from it shows kidney health more accurately.', 'ક્રિએટિનિન માપે છે, જે નકામો પદાર્થ છે અને સ્વસ્થ કિડની તેને ગાળી કાઢે છે. તેમાંથી ગણેલું eGFR કિડનીની સ્થિતિ વધુ ચોક્કસ બતાવે છે.', 'क्रिएटिनिन नापती है, जो एक बेकार पदार्थ है और स्वस्थ गुर्दे इसे छान देते हैं। इससे निकाला गया eGFR गुर्दे की सेहत ज़्यादा सही बताता है।']],
      abnormal: [['ml', 'One high result cannot diagnose a condition. Too little water, hard exercise or eating a lot of meat can raise it. A normal result does not always mean the kidneys are healthy.', 'એક વધારે પરિણામથી બીમારીનું નિદાન થઈ શકતું નથી. ઓછું પાણી, ભારે કસરત કે વધારે માંસ ખાવાથી તે વધી શકે છે. સામાન્ય પરિણામનો અર્થ હંમેશાં કિડની સ્વસ્થ છે એવો નથી.', 'एक ज़्यादा नतीजे से बीमारी का निदान नहीं हो सकता। कम पानी, भारी व्यायाम या ज़्यादा मांस खाने से यह बढ़ सकता है। सामान्य नतीजे का मतलब हमेशा यह नहीं कि गुर्दे स्वस्थ हैं।']],
    },
  },
  {
    id: 'liver',
    name: { en: 'Liver function tests', gu: 'લિવરની તપાસ', hi: 'लिवर की जांच' },
    match: /liver|\bLFT\b|\bS?GPT\b|\bS?GOT\b|\bALT\b|\bAST\b|bilirubin|alkaline phosph|\bALP\b|\bGGT\b|albumin|લિવર|બિલિરુબિન|लिवर|बिलीरुबिन/i,
    review: null,
    sources: { ml: lab('Liver Function Tests', 'liver-function-tests', '2023-12-05') },
    sections: {
      about: [['ml', 'Measures several substances from the liver, such as ALT, AST, ALP, bilirubin and albumin.', 'લિવર સાથે જોડાયેલા કેટલાક પદાર્થો માપે છે, જેમ કે ALT, AST, ALP, બિલિરુબિન અને આલ્બ્યુમિન.', 'लिवर से जुड़े कई पदार्थ नापती है, जैसे ALT, AST, ALP, बिलीरुबिन और एल्ब्यूमिन।']],
      abnormal: [['ml', 'Doctors look at the pattern of all the results together. These tests alone usually cannot show which disease it is, and other conditions can change them too.', 'ડૉક્ટર બધાં પરિણામો સાથે મળીને જુએ છે. ફક્ત આ તપાસથી સામાન્ય રીતે કઈ બીમારી છે તે ખબર પડતી નથી, અને બીજી સ્થિતિઓથી પણ તે બદલાઈ શકે છે.', 'डॉक्टर सभी नतीजों को साथ में देखते हैं। केवल इन जांचों से आमतौर पर यह पता नहीं चलता कि कौन सी बीमारी है, और दूसरी स्थितियों से भी ये बदल सकते हैं।']],
    },
  },
];
