import type { Language } from '../../types';
import type { ChatItem } from './conversation';

export const SPEAK_UI: Record<
  Language,
  {
    modeOn: string;
    modeOff: string;
    modeHint: string;
    preparing: string;
    stop: string;
    emergencyVoice: string;
    followUpPrefix: string;
    possiblePrefix: string;
    homeCarePrefix: string;
    medPrefix: string;
    foodPrefix: string;
    doctorPrefix: string;
  }
> = {
  en: {
    modeOn: 'Speaking Mode ON',
    modeOff: 'Answer in Speaking Mode',
    modeHint: 'Replies will be spoken aloud clearly in English.',
    preparing: 'Preparing voice...',
    stop: 'Stop Voice',
    emergencyVoice:
      'Emergency alert. Your symptoms may need urgent medical care right now. Please call 108 or 112 immediately, or go to the nearest emergency hospital with a family member.',
    followUpPrefix: 'Please answer these questions:',
    possiblePrefix: 'Possible causes to discuss with a doctor:',
    homeCarePrefix: 'Simple home care:',
    medPrefix: 'Suggested medicines to confirm with a doctor first:',
    foodPrefix: 'Helpful food guidance:',
    doctorPrefix: 'Recommended specialist to visit:',
  },
  gu: {
    modeOn: 'બોલતો જવાબ ચાલુ છે',
    modeOff: 'બોલીને જવાબ સાંભળો',
    modeHint: 'જવાબ ગુજરાતીમાં સ્પષ્ટ રીતે બોલીને સંભળાવવામાં આવશે.',
    preparing: 'અવાજ તૈયાર થઈ રહ્યો છે...',
    stop: 'અવાજ બંધ કરો',
    emergencyVoice:
      'કટોકટીની ચેતવણી. તમારા લક્ષણો માટે તરત જ ડૉક્ટરની મદદ જરૂરી છે. કૃપા કરીને તરત જ 108 અથવા 112 પર ફોન કરો અથવા પરિવારના સભ્ય સાથે નજીકની હોસ્પિટલ જાઓ.',
    followUpPrefix: 'કૃપા કરીને આ પ્રશ્નોના જવાબ આપો:',
    possiblePrefix: 'ડૉક્ટર સાથે ચર્ચા કરવા માટેના સંભવિત કારણો:',
    homeCarePrefix: 'ઘરે રાખવાની સરળ કાળજી:',
    medPrefix: 'પહેલા ડૉક્ટરને પૂછીને લેવાની દવાઓ:',
    foodPrefix: 'ઉપયોગી ખોરાકની સલાહ:',
    doctorPrefix: 'કયા ડૉક્ટરને બતાવવું:',
  },
  hi: {
    modeOn: 'बोलने का मोड चालू है',
    modeOff: 'बोलकर जवाब सुनें',
    modeHint: 'जवाब हिंदी में साफ आवाज़ में बोलकर सुनाया जाएगा।',
    preparing: 'आवाज़ तैयार हो रही है...',
    stop: 'आवाज़ रोकें',
    emergencyVoice:
      'आपातकालीन चेतावनी। आपके लक्षणों के लिए तुरंत डॉक्टर की मदद ज़रूरी हो सकती है। कृपया तुरंत 108 या 112 पर कॉल करें या परिवार के साथ नज़दीकी अस्पताल जाएं।',
    followUpPrefix: 'कृपया इन सवालों के जवाब दें:',
    possiblePrefix: 'डॉक्टर से चर्चा करने योग्य संभावित कारण:',
    homeCarePrefix: 'घर पर साधारण देखभाल:',
    medPrefix: 'पहले डॉक्टर से पूछकर लेने वाली दवाएं:',
    foodPrefix: 'मददगार भोजन सलाह:',
    doctorPrefix: 'किस डॉक्टर को दिखाएं:',
  },
};

export function spokenAnswer(msg: ChatItem, language: Language): string {
  const ui = SPEAK_UI[language];
  const s = msg.answer;
  if (!s) return msg.text;
  if (s.stage === 'emergency') {
    return `${ui.emergencyVoice} ${s.reply || ''}`.trim();
  }
  const parts: string[] = [];
  if (msg.text) parts.push(msg.text);
  if (s.followUpQuestions && s.followUpQuestions.length > 0) {
    parts.push(`${ui.followUpPrefix} ${s.followUpQuestions.slice(0, 4).join('. ')}`);
  }
  if (s.stage === 'analysis') {
    if (s.possibleConditions?.length) {
      parts.push(
        `${ui.possiblePrefix} ${s.possibleConditions
          .slice(0, 2)
          .map((c) => c.name)
          .join(', ')}.`
      );
    }
    if (s.homeCare?.doList?.length) {
      parts.push(`${ui.homeCarePrefix} ${s.homeCare.doList.slice(0, 2).join('. ')}`);
    }
    if (s.suggestedMedicines?.length) {
      parts.push(
        `${ui.medPrefix} ${s.suggestedMedicines
          .slice(0, 2)
          .map((m) => m.name)
          .join(', ')}.`
      );
    }
    if (s.recommendedSpecialist) {
      parts.push(`${ui.doctorPrefix} ${s.recommendedSpecialist}.`);
    }
  }
  return parts.join(' ').trim().slice(0, 900);
}
