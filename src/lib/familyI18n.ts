import type { Language } from '../types';

export const FAMILY_I18N: Record<
  Language,
  {
    title: string;
    subtitle: string;
    tabs: {
      dashboard: string;
      myPhone: string;
      invite: string;
      medicines: string;
      reports: string;
    };
    roles: {
      owner: string;
      family_member: string;
      caregiver: string;
    };
    status: {
      invited: string;
      otp_verified: string;
      active: string;
      declined: string;
      revoked: string;
      taken: string;
      pending: string;
      missed: string;
      skipped: string;
      snoozed: string;
    };
    actions: {
      taken: string;
      snooze: string;
      skip: string;
      addMember: string;
      sendInvite: string;
      sendCode: string;
      resendInvite: string;
      verifyOtp: string;
      acceptInvite: string;
      declineInvite: string;
      revokeAccess: string;
      registerPhone: string;
      addMedicine: string;
      saveMedicine: string;
      pause: string;
      resume: string;
      discontinue: string;
      edit: string;
      testAlert: string;
      backToOwner: string;
    };
    labels: {
      name: string;
      relationship: string;
      email: string;
      role: string;
      enterOtp: string;
      medName: string;
      strength: string;
      dose: string;
      type: string;
      foodTiming: string;
      beforeFood: string;
      afterFood: string;
      withFood: string;
      startDate: string;
      endDate: string;
      doctor: string;
      instructions: string;
      reminderTimes: string;
      consentTitle: string;
      shareSchedule: string;
      shareReports: string;
      missedAlerts: string;
      aiSafetyNote: string;
      noMembers: string;
      noSchedule: string;
      connectedDevices: string;
      deliveryHistory: string;
      adherenceRate: string;
    };
  }
> = {
  en: {
    title: 'Family Medicine Care',
    subtitle:
      'Add family members with their email address, verify with a code, and deliver medicine reminders directly to each member’s own phone with consent.',
    tabs: {
      dashboard: 'Family Dashboard',
      myPhone: 'My Phone Alerts',
      invite: 'Add & Verify',
      medicines: 'Medicines',
      reports: 'Reports & Security',
    },
    roles: {
      owner: 'Owner',
      family_member: 'Family Member',
      caregiver: 'Caregiver',
    },
    status: {
      invited: 'Invited',
      otp_verified: 'OTP Verified',
      active: 'Active',
      declined: 'Declined',
      revoked: 'Access Revoked',
      taken: 'Taken',
      pending: 'Pending',
      missed: 'Missed',
      skipped: 'Skipped',
      snoozed: 'Snoozed',
    },
    actions: {
      taken: 'Taken',
      snooze: 'Snooze',
      skip: 'Skip',
      addMember: 'Add Family Member',
      sendInvite: 'Send Invitation',
      sendCode: 'Email me a code',
      resendInvite: 'Send invitation again',
      verifyOtp: 'Verify OTP & Connect',
      acceptInvite: 'Accept Invitation',
      declineInvite: 'Decline',
      revokeAccess: 'Revoke Access',
      registerPhone: 'Enable Alerts on This Phone',
      addMedicine: 'Add Medicine',
      saveMedicine: 'Save Medicine',
      pause: 'Pause',
      resume: 'Resume',
      discontinue: 'Discontinue',
      edit: 'Edit',
      testAlert: 'Send Test Alert',
      backToOwner: 'Switch to Owner View',
    },
    labels: {
      name: 'Full Name',
      relationship: 'Relationship (e.g., Mother, Father)',
      email: 'Email address',
      role: 'Access Role',
      enterOtp: '6-Digit OTP',
      medName: 'Medicine Name',
      strength: 'Strength (e.g., 500 mg)',
      dose: 'Prescribed Dose',
      type: 'Medicine Type',
      foodTiming: 'Food Instruction',
      beforeFood: 'Before Food',
      afterFood: 'After Food',
      withFood: 'With Food',
      startDate: 'Start Date',
      endDate: 'End Date (optional)',
      doctor: 'Doctor Name',
      instructions: 'Doctor Instructions',
      reminderTimes: 'Reminder Times',
      consentTitle: 'Consent & Privacy Controls',
      shareSchedule: 'Allow Owner to manage my medicine schedule',
      shareReports: 'Allow authorized caregivers to view adherence reports',
      missedAlerts: 'Send missed-dose alerts to caregivers',
      aiSafetyNote: 'Safety rule: AI never changes prescribed medicine doses. Always follow your doctor.',
      noMembers: 'No family members connected yet. Tap "Add & Verify" to invite someone.',
      noSchedule: 'No medicines scheduled for today yet.',
      connectedDevices: 'Registered Phones',
      deliveryHistory: 'Notification Delivery History',
      adherenceRate: 'Today’s Adherence',
    },
  },
  gu: {
    title: 'પરિવાર દવા વ્યવસ્થાપન',
    subtitle:
      'ઇમેઇલથી પરિવારના સભ્યોને ઉમેરો, કોડ ચકાસો અને દરેક સભ્યના પોતાના ફોન પર દવાના રિમાઇન્ડર મોકલો.',
    tabs: {
      dashboard: 'પરિવાર ડેશબોર્ડ',
      myPhone: 'મારા ફોનના એલર્ટ',
      invite: 'ઉમેરો અને OTP',
      medicines: 'દવાઓ',
      reports: 'રિપોર્ટ અને સુરક્ષા',
    },
    roles: {
      owner: 'મુખ્ય વપરાશકર્તા (Owner)',
      family_member: 'પરિવારના સભ્ય',
      caregiver: 'સંભાળ રાખનાર (Caregiver)',
    },
    status: {
      invited: 'આમંત્રણ મોકલેલ',
      otp_verified: 'OTP ચકાસાયું',
      active: 'સક્રિય',
      declined: 'નકારાયેલ',
      revoked: 'મંજૂરી રદ કરેલ',
      taken: 'લીધી',
      pending: 'બાકી',
      missed: 'ચૂકી ગયા',
      skipped: 'છોડી',
      snoozed: 'પછી યાદ અપાવો',
    },
    actions: {
      taken: 'દવા લીધી',
      snooze: 'થોડી વાર પછી',
      skip: 'છોડો',
      addMember: 'સભ્ય ઉમેરો',
      sendInvite: 'આમંત્રણ મોકલો',
      sendCode: 'ઇમેઇલથી કોડ મોકલો',
      resendInvite: 'આમંત્રણ ફરી મોકલો',
      verifyOtp: 'OTP ચકાસો અને જોડો',
      acceptInvite: 'આમંત્રણ સ્વીકારો',
      declineInvite: 'નકારો',
      revokeAccess: 'મંજૂરી રદ કરો',
      registerPhone: 'આ ફોન પર એલર્ટ ચાલુ કરો',
      addMedicine: 'દવા ઉમેરો',
      saveMedicine: 'દવા સાચવો',
      pause: 'થોભો',
      resume: 'ફરી ચાલુ',
      discontinue: 'બંધ કરો',
      edit: 'ફેરફાર',
      testAlert: 'ટેસ્ટ એલર્ટ મોકલો',
      backToOwner: 'Owner વ્યૂ પર પાછા જાઓ',
    },
    labels: {
      name: 'પૂરું નામ',
      relationship: 'સંબંધ (દા.ત., માતા, પિતા)',
      email: 'ઇમેઇલ સરનામું',
      role: 'ભૂમિકા (Role)',
      enterOtp: '6-અંકનો OTP',
      medName: 'દવાનું નામ',
      strength: 'પાવર (દા.ત., 500 mg)',
      dose: 'ડૉક્ટરનો ડોઝ',
      type: 'દવાનો પ્રકાર',
      foodTiming: 'ભોજન સાથે સમય',
      beforeFood: 'જમ્યા પહેલા',
      afterFood: 'જમ્યા પછી',
      withFood: 'જમતા સમયે',
      startDate: 'શરૂ તારીખ',
      endDate: 'છેલ્લી તારીખ (મરજિયાત)',
      doctor: 'ડૉક્ટરનું નામ',
      instructions: 'ડૉક્ટરની સૂચના',
      reminderTimes: 'રિમાઇન્ડરનો સમય',
      consentTitle: 'મંજૂરી અને ગોપનીયતા નિયંત્રણ',
      shareSchedule: 'મુખ્ય સભ્યને મારી દવાનો સમય બદલવાની પરવાનગી આપો',
      shareReports: 'સંભાળ રાખનારને દવાનો રિપોર્ટ જોવાની પરવાનગી આપો',
      missedAlerts: 'દવા ચૂકી જાવ તો સંભાળ રાખનારને એલર્ટ મોકલો',
      aiSafetyNote: 'સુરક્ષા નિયમ: AI ક્યારેય ડૉક્ટરે લખેલી દવાનો ડોઝ બદલતું નથી.',
      noMembers: 'હજુ કોઈ સભ્ય જોડાયેલા નથી. ઉપરથી નવા સભ્યને આમંત્રિત કરો.',
      noSchedule: 'આજ માટે કોઈ દવા નિર્ધારિત નથી.',
      connectedDevices: 'નોંધાયેલા ફોન',
      deliveryHistory: 'નોટિફિકેશન ઇતિહાસ',
      adherenceRate: 'આજની નિયમિતતા',
    },
  },
  hi: {
    title: 'परिवार दवा प्रबंधन',
    subtitle:
      'ईमेल से परिवार के सदस्यों को जोड़ें, कोड सत्यापित करें और हर सदस्य के अपने फ़ोन पर सहमति के साथ दवा रिमाइंडर भेजें।',
    tabs: {
      dashboard: 'परिवार डैशबोर्ड',
      myPhone: 'मेरे फ़ोन अलर्ट',
      invite: 'जोड़ें और OTP',
      medicines: 'दवाएं',
      reports: 'रिपोर्ट और सुरक्षा',
    },
    roles: {
      owner: 'मुख्य उपयोगकर्ता (Owner)',
      family_member: 'परिवार सदस्य',
      caregiver: 'देखभालकर्ता (Caregiver)',
    },
    status: {
      invited: 'आमंत्रित',
      otp_verified: 'OTP सत्यापित',
      active: 'सक्रिय',
      declined: 'अस्वीकृत',
      revoked: 'अनुमति रद्द',
      taken: 'ली गई',
      pending: 'बाकी',
      missed: 'छूट गई',
      skipped: 'छोड़ी गई',
      snoozed: 'थोड़ी देर बाद',
    },
    actions: {
      taken: 'दवा ली',
      snooze: 'बाद में याद दिलाएं',
      skip: 'छोड़ें',
      addMember: 'सदस्य जोड़ें',
      sendInvite: 'आमंत्रण भेजें',
      sendCode: 'ईमेल से कोड भेजें',
      resendInvite: 'आमंत्रण फिर से भेजें',
      verifyOtp: 'OTP सत्यापित करें',
      acceptInvite: 'आमंत्रण स्वीकारें',
      declineInvite: 'अस्वीकार करें',
      revokeAccess: 'अनुमति रद्द करें',
      registerPhone: 'इस फ़ोन पर अलर्ट चालू करें',
      addMedicine: 'दवा जोड़ें',
      saveMedicine: 'दवा सेव करें',
      pause: 'रोकें',
      resume: 'फिर शुरू करें',
      discontinue: 'बंद करें',
      edit: 'बदलें',
      testAlert: 'टेस्ट अलर्ट भेजें',
      backToOwner: 'Owner व्यू पर लौटें',
    },
    labels: {
      name: 'पूरा नाम',
      relationship: 'रिश्ता (जैसे: माँ, पिता)',
      email: 'ईमेल पता',
      role: 'भूमिका (Role)',
      enterOtp: '6-अंकों का OTP',
      medName: 'दवा का नाम',
      strength: 'मात्रा/शक्ति (जैसे: 500 mg)',
      dose: 'निर्धारित खुराक',
      type: 'दवा का प्रकार',
      foodTiming: 'भोजन का निर्देश',
      beforeFood: 'खाने से पहले',
      afterFood: 'खाने के बाद',
      withFood: 'खाने के साथ',
      startDate: 'शुरुआत की तारीख',
      endDate: 'समाप्ति तारीख (वैकल्पिक)',
      doctor: 'डॉक्टर का नाम',
      instructions: 'डॉक्टर के निर्देश',
      reminderTimes: 'रिमाइंडर समय',
      consentTitle: 'सहमति और गोपनीयता नियंत्रण',
      shareSchedule: 'मुख्य सदस्य को मेरी दवा का समय बदलने की अनुमति दें',
      shareReports: 'अधिकृत देखभालकर्ता को रिपोर्ट देखने की अनुमति दें',
      missedAlerts: 'दवा छूटने पर देखभालकर्ता को अलर्ट भेजें',
      aiSafetyNote: 'सुरक्षा नियम: AI कभी भी डॉक्टर द्वारा लिखी दवा की खुराक नहीं बदलता।',
      noMembers: 'अभी कोई सदस्य जुड़ा नहीं है। "जोड़ें और OTP" से आमंत्रित करें।',
      noSchedule: 'आज के लिए कोई दवा निर्धारित नहीं है।',
      connectedDevices: 'पंजीकृत फ़ोन',
      deliveryHistory: 'नोटिफिकेशन इतिहास',
      adherenceRate: 'आज का पालन',
    },
  },
};
