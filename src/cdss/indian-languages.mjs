/**
 * Google-Supported Indian Languages & Dialects (BCP-47 STT + TTS)
 * Covers 13 major Indian languages/scripts with transliterated + native-script
 * symptom recognition (STT) and plain-language spoken health summaries (TTS).
 */

export const INDIAN_LANGUAGES = [
  { code: 'en', bcp47: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)', greeting: 'Hello' },
  { code: 'hi', bcp47: 'hi-IN', label: 'Hindi / Hinglish', nativeLabel: 'हिन्दी', greeting: 'नमस्ते' },
  { code: 'bn', bcp47: 'bn-IN', label: 'Bengali', nativeLabel: 'বাংলা', greeting: 'নমস্কার' },
  { code: 'te', bcp47: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు', greeting: 'నమస్కారం' },
  { code: 'mr', bcp47: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी', greeting: 'नमस्कार' },
  { code: 'ta', bcp47: 'ta-IN', label: 'Tamil', nativeLabel: 'தமிழ்', greeting: 'வணக்கம்' },
  { code: 'gu', bcp47: 'gu-IN', label: 'Gujarati', nativeLabel: 'ગુજરાતી', greeting: 'નમસ્તે' },
  { code: 'kn', bcp47: 'kn-IN', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ', greeting: 'ನಮಸ್ಕಾರ' },
  { code: 'ml', bcp47: 'ml-IN', label: 'Malayalam', nativeLabel: 'മലയാളം', greeting: 'നമസ്കാരം' },
  { code: 'pa', bcp47: 'pa-IN', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ', greeting: 'ਸਤ ਸ੍ਰੀ ਅਕਾਲ' },
  { code: 'or', bcp47: 'or-IN', label: 'Odia', nativeLabel: 'ଓଡ଼ିଆ', greeting: 'ନମସ୍କାର' },
  { code: 'as', bcp47: 'as-IN', label: 'Assamese', nativeLabel: 'অসমীয়া', greeting: 'নমস্কাৰ' },
  { code: 'ur', bcp47: 'ur-IN', label: 'Urdu', nativeLabel: 'اردو', greeting: 'آداب' },
];

export function getLanguageMeta(code = 'en') {
  return INDIAN_LANGUAGES.find((l) => l.code === code || l.bcp47 === code) || INDIAN_LANGUAGES[0];
}

export const ZONE_TITLES_BY_LANG = {
  head_ent: {
    en: 'Head, Throat & Eyes',
    hi: 'सिर, गला और आँखें',
    bn: 'মাথা, গলা ও চোখ',
    te: 'తల, గొంతు & కళ్ళు',
    mr: 'डोके, घसा आणि डोळे',
    ta: 'தலை, தொண்டை & கண்கள்',
    gu: 'માથું, ગળું અને આંખો',
    kn: 'ತಲೆ, ಗಂಟಲು ಮತ್ತು ಕಣ್ಣುಗಳು',
    ml: 'തല, തൊണ്ട, കണ്ണുകൾ',
    pa: 'ਸਿਰ, ਗਲਾ ਅਤੇ ਅੱਖਾਂ',
    or: 'ମୁଣ୍ଡ, ଗଳା ଓ ଆଖି',
    as: 'মূৰ, ডিঙি আৰু চকু',
    ur: 'سر، گلا اور آنکھیں',
  },
  chest_heart: {
    en: 'Chest & Breathing',
    hi: 'सीना और साँस',
    bn: 'বুক ও শ্বাসকষ্ট',
    te: 'ఛాతీ & శ్వాస',
    mr: 'छाती आणि श्वास',
    ta: 'மார்பு & மூச்சு',
    gu: 'છાતી અને શ્વાસ',
    kn: 'ಎದೆ ಮತ್ತು ಉಸಿರಾಟ',
    ml: 'നെഞ്ചും ശ്വാസവും',
    pa: 'ਛਾਤੀ ਅਤੇ ਸਾਹ',
    or: 'ଛାତି ଓ ନିଶ୍ୱାସ',
    as: 'বুকু আৰু উশাহ',
    ur: 'سینہ اور سانس',
  },
  stomach_gut: {
    en: 'Stomach & Digestion',
    hi: 'पेट और पाचन',
    bn: 'পেট ও হজম',
    te: 'కడుపు & జీర్ణం',
    mr: 'पोट आणि पचन',
    ta: 'வயிறு & செரிமானம்',
    gu: 'પેટ અને પાચન',
    kn: 'ಹೊಟ್ಟೆ ಮತ್ತು ಜೀರ್ಣಕ್ರಿಯೆ',
    ml: 'വയറും ദഹനവും',
    pa: 'ਪੇਟ ਅਤੇ ਹਾਜ਼ਮਾ',
    or: 'ପେଟ ଓ ହଜମ',
    as: 'পেট আৰু হজম',
    ur: 'پیٹ اور ہاضمہ',
  },
  back_joints: {
    en: 'Back, Knees & Joints',
    hi: 'कमर, घुटने और जोड़',
    bn: 'কোমর, হাঁটু ও গাঁট',
    te: 'నడుము, మోకాళ్ళు & కీళ్ళు',
    mr: 'पाठ, गुडघे आणि सांधे',
    ta: 'முதுகு, மூட்டு வலி',
    gu: 'કમર, ઘૂંટણ અને સાંધા',
    kn: 'ಬೆನ್ನು, ಮಂಡಿ ಮತ್ತು ಕೀಲುಗಳು',
    ml: 'നടുവ്, കാൽമുട്ട്, സന്ധികൾ',
    pa: 'ਕਮਰ, ਗੋਡੇ ਅਤੇ ਜੋੜ',
    or: 'ଅଣ୍ଟା, ଆଣ୍ଠୁ ଓ ଗଣ୍ଠି',
    as: 'কঁকাল, আঁঠু আৰু গাঁঠি',
    ur: 'کمر، گھٹنے اور جوڑ',
  },
  skin_allergy: {
    en: 'Skin, Rash & Allergy',
    hi: 'त्वचा, खुजली और एलर्जी',
    bn: 'ত্বক, চুলকানি ও অ্যালার্জি',
    te: 'చర్మం, దురద & అలర్జీ',
    mr: 'त्वचा, खाज आणि ऍलर्जी',
    ta: 'தோல், அரிப்பு & அலர்ஜி',
    gu: 'ત્વચા, ખંજવાળ અને એલર્જી',
    kn: 'ಚರ್ಮ, ತುರಿಕೆ ಮತ್ತು ಅಲರ್ಜಿ',
    ml: 'ചർമ്മം, ചൊറിച്ചിൽ, അലർജി',
    pa: 'ਚਮੜੀ, ਖੁਜਲੀ ਅਤੇ ਐਲਰਜੀ',
    or: 'ଚର୍ମ, କୁଣ୍ଡାଇ ଓ ଆଲର୍ଜି',
    as: 'ছাল, খজুৱতি আৰু এলাৰ্জি',
    ur: 'جلد، خارش اور الرجی',
  },
  urination_pelvic: {
    en: 'Urination & Kidneys',
    hi: 'पेशाब और किडनी',
    bn: 'প্রস্রাব ও কিডনি',
    te: 'మూత్రం & కిడ్నీ',
    mr: 'लघवी आणि मूत्रपिंड',
    ta: 'சிறுநீர் & சிறுநீரகம்',
    gu: 'પેશાબ અને કિડની',
    kn: 'ಮೂತ್ರ ಮತ್ತು ಕಿಡ್ನಿ',
    ml: 'മൂത്രവും വൃക്കയും',
    pa: 'ਪਿਸ਼ਾਬ ਅਤੇ ਗੁਰਦੇ',
    or: 'ପରିସ୍ରା ଓ କିଡନୀ',
    as: 'প্ৰস্ৰাৱ আৰু বৃক্ক',
    ur: 'پیشاب اور گردے',
  },
  sleep_mood: {
    en: 'Sleep, Nerves & Mood',
    hi: 'नींद, नसें और मन',
    bn: 'ঘুম, স্নায়ু ও মন',
    te: 'నిద్ర, నరాలు & మనసు',
    mr: 'झोप, नसा आणि मन',
    ta: 'தூக்கம், நரம்பு & மனம்',
    gu: 'ઊંઘ, નસો અને મન',
    kn: 'ನಿದ್ರೆ, ನರಗಳು ಮತ್ತು ಮನಸ್ಸು',
    ml: 'ഉറക്കം, ഞരമ്പ്, മനസ്സ്',
    pa: 'ਨੀਂਦ, ਨਾੜੀਆਂ ਅਤੇ ਮਨ',
    or: 'ନିଦ, ସ୍ନାୟୁ ଓ ମନ',
    as: 'টোপনি, স্নায়ু আৰু মন',
    ur: 'نیند، اعصاب اور مزاج',
  },
  general_fever: {
    en: 'Fever & General Health',
    hi: 'बुखार और सामान्य स्वास्थ्य',
    bn: 'জ্বর ও সাধারণ স্বাস্থ্য',
    te: 'జ్వరం & సాధారణ ఆరోగ్యం',
    mr: 'ताप आणि सामान्य आरोग्य',
    ta: 'காய்ச்சல் & பொது நலம்',
    gu: 'તાવ અને સામાન્ય આરોગ્ય',
    kn: 'ಜ್ವರ ಮತ್ತು ಸಾಮಾನ್ಯ ಆರೋಗ್ಯ',
    ml: 'പനിയും പൊതു ആരോഗ്യവും',
    pa: 'ਬੁਖਾਰ ਅਤੇ ਆਮ ਸਿਹਤ',
    or: 'ଜ୍ୱର ଓ ସାଧାରଣ ସ୍ୱାସ୍ଥ୍ୟ',
    as: 'জ্বৰ আৰু সাধাৰণ স্বাস্থ্য',
    ur: 'بخار اور عمومی صحت',
  },
};

/**
 * Broad pan-India STT symptom patterns (native scripts + common transliterations).
 */
export const PAN_INDIA_VOICE_RULES = [
  {
    pattern: /chest\s*pain|chest\s*tight|seene\s*mein\s*dard|chhati|सीने\s*में\s*दर्द|बुके\s*ব্যথা|বুকে\s*ব্যথা|ఛాతీ\s*నొప్పి|gunde\s*noppi|nenju\s*vali|நெஞ்சு\s*வலி|छातीत\s*दुख|છાતીમાં\s*દુખ|ಎದೆ\s*ನೋವು|ede\s*novu|നെഞ്ചുവേദന|چھاتی\s*میں\s*درد/i,
    rosKey: 'chestPain',
    zoneId: 'chest_heart',
    label: 'Chest pain / tightness',
  },
  {
    pattern: /breath|dyspnea|saans|साँस|শ্বাসকষ্ট|shash|శ్వాస|మూச்சு|moochu|دم|शवास|શ્વાસ|ಉಸಿರಾಟ|ശ്വാസം|ਸਾਹ/i,
    rosKey: 'dyspnea',
    zoneId: 'chest_heart',
    label: 'Shortness of breath',
  },
  {
    pattern: /faint|blackout|behosh|chakkar|बेहोश|चक्कर|মাথা\s*ঘোরা|తిరుగు|தலை\s*சுற்றல்|चक्कर|ચક્કર|ತಲೆಸುತ್ತು|തലകറക്കം|ਚੱਕਰ|چکر/i,
    rosKey: 'syncope',
    zoneId: 'chest_heart',
    label: 'Dizziness / fainting',
  },
  {
    pattern: /swallow|dysphagia|nigalne|गले|গিলতে|మింగ|விழுங்க|गिळायला|ગળવામાં|ನುಂಗಲು|വിഴുങ്ങാൻ|ਨਿਗਲਣ/i,
    rosKey: 'dysphagia',
    zoneId: 'head_ent',
    label: 'Trouble swallowing',
  },
  {
    pattern: /acid|heartburn|jalan|pet\s*mein\s*jalan|एसिडिटी|जलन|অম্বল|গ্যাস|కడుపు\s*మంట|நெஞ்செரிச்சல்|जळजळ|બળતરા|ಹೊಟ್ಟೆ\s*ಉರಿ|നെഞ്ചെരിച്ചിൽ|ਤੇਜ਼ਾਬ|جلن/i,
    rosKey: 'heartburn',
    zoneId: 'stomach_gut',
    label: 'Acidity / heartburn',
  },
  {
    pattern: /black\s*stool|vomit.*blood|kala\s*mal|khoon\s*ki\s*ulti|काले\s*रंग|खून\s*की\s*उल्टी|রক্ত\s*বমি|రక్త\s*వాంతి|ரத்த\s*வாந்தி/i,
    rosKey: 'melenaVomitingBlood',
    zoneId: 'stomach_gut',
    label: 'Black stool / vomiting blood (P0)',
  },
  {
    pattern: /knee|joint|back\s*pain|kamar\s*dard|ghutne|जोड़ों|कमर\s*दर्द|घुटने|হাঁটু|কোমর|మోకాలు|నడుము|மூட்டு|முதுகு|गुडघे|पाठ|ઘૂંટણ|ಮಂಡಿ|ಬೆನ್ನು|കാൽമുട്ട്|ਗੋਡੇ|کمر/i,
    rosKey: 'jointPain',
    zoneId: 'back_joints',
    label: 'Joint / back pain',
  },
  {
    pattern: /rash|itch|khujli|daane|खुजली|दाने|চুলকানি|దురద|அரிப்பு|खाज|ખંજવાળ|ತುರಿಕೆ|ചൊറിച്ചിൽ|ਖੁਜਲੀ|خارش/i,
    rosKey: 'rash',
    zoneId: 'skin_allergy',
    label: 'Skin rash / itching',
  },
  {
    pattern: /urine\s*burn|peshab.*jalan|पेशाब.*जलन|প্রস্রাব.*জ্বালা|మూత్రం\s*మంట|சிறுநீர்\s*எரிச்சல்|लघवी\s*जळजळ|પેશાબમાં\s*બળતરા|ಮೂತ್ರ\s*ಉರಿ|മൂത്രച്ചൂട്/i,
    rosKey: 'dysuria',
    zoneId: 'urination_pelvic',
    label: 'Burning urination',
  },
  {
    pattern: /fever|bukhar|बुखार|জ্বর|jor|జ్వరం|jwaram|காய்ச்சல்|kaichal|ताप|taap|તાવ|tav|ಜ್ವರ|jvara|പനി|pani|ਬੁਖਾਰ|ଜ୍ୱର|بخار/i,
    rosKey: 'fever',
    zoneId: 'general_fever',
    label: 'Fever',
  },
];

/**
 * Build a short, plain-language TTS spoken summary in the selected Indian language.
 */
export function buildTtsHealthSummary({ triageLevel = 'P2', patientName = '', cardsCount = 0, langCode = 'en' } = {}) {
  const meta = getLanguageMeta(langCode);
  const namePart = patientName ? `${patientName}` : '';
  const statusMap = {
    en: triageLevel === 'P0' || triageLevel === 'P1'
      ? `${meta.greeting} ${namePart}. Urgent check recommended. Please visit your doctor soon.`
      : triageLevel === 'P2'
        ? `${meta.greeting} ${namePart}. ${cardsCount} health markers need a routine doctor check in 30 to 60 days.`
        : `${meta.greeting} ${namePart}. Everything looks stable.`,
    hi: triageLevel === 'P0' || triageLevel === 'P1'
      ? `${meta.greeting} ${namePart}। कृपया जल्द से जल्द डॉक्टर से मिलें।`
      : triageLevel === 'P2'
        ? `${meta.greeting} ${namePart}। आपकी ${cardsCount} रिपोर्ट के लिए 30 से 60 दिनों में डॉक्टर की सलाह लें।`
        : `${meta.greeting} ${namePart}। आपकी सेहत सामान्य है।`,
    bn: `${meta.greeting} ${namePart}। আপনার ${cardsCount}টি রিপোর্টের জন্য ডাক্তারের পরামর্শ নিন।`,
    te: `${meta.greeting} ${namePart}. మీ ${cardsCount} ఆరోగ్య సూచికల కోసం వైద్యుడిని సంప్రదించండి.`,
    mr: `${meta.greeting} ${namePart}. तुमच्या ${cardsCount} रिपोर्ट्ससाठी डॉक्टरांचा सल्ला घ्या.`,
    ta: `${meta.greeting} ${namePart}. உங்கள் ${cardsCount} பரிசோதனைகளுக்கு மருத்துவரை அணுகவும்.`,
    gu: `${meta.greeting} ${namePart}. તમારા ${cardsCount} રિપોર્ટ માટે ડૉક્ટરની સલાહ લો.`,
    kn: `${meta.greeting} ${namePart}. ನಿಮ್ಮ ${cardsCount} ವರದಿಗಳಿಗಾಗಿ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.`,
    ml: `${meta.greeting} ${namePart}. നിങ്ങളുടെ ${cardsCount} റിപ്പോർട്ടുകൾക്കായി ഡോക്ടറെ കാണുക.`,
    pa: `${meta.greeting} ${namePart}। ਆਪਣੀਆਂ ${cardsCount} ਰਿਪੋਰਟਾਂ ਲਈ ਡਾਕਟਰ ਦੀ ਸਲਾਹ ਲਓ।`,
    or: `${meta.greeting} ${namePart}। ଆପଣଙ୍କ ${cardsCount}ଟି ରିପୋର୍ଟ ପାଇଁ ଡାକ୍ତରଙ୍କ ପରାମର୍ଶ ନିଅନ୍ତୁ।`,
    as: `${meta.greeting} ${namePart}। আপোনাৰ ${cardsCount}টা ৰিপোৰ্টৰ বাবে চিকিৎসকৰ পৰামৰ্শ লওক।`,
    ur: `${meta.greeting} ${namePart}۔ اپنی ${cardsCount} رپورٹس کے لیے ڈاکٹر سے مشورہ کریں۔`,
  };
  return statusMap[meta.code] || statusMap.en;
}

/**
 * Build a localized Speech-to-Speech reply after STT symptom capture.
 */
export function buildVoiceReply({ matched = [], triageLevel = 'P2', langCode = 'en' } = {}) {
  const meta = getLanguageMeta(langCode);
  const count = matched.length;
  const labels = matched.map((m) => m.label).join(', ');

  if (count === 0) {
    const noMatch = {
      en: `${meta.greeting}. I did not catch a specific symptom. Please tap a body zone or try speaking again.`,
      hi: `${meta.greeting}। कोई स्पष्ट लक्षण समझ नहीं आया। कृपया दोबारा बोलें या बॉडी ज़ोन चुनें।`,
      bn: `${meta.greeting}। কোনো নির্দিষ্ট লক্ষণ বোঝা যায়নি। অনুগ্রহ করে আবার বলুন।`,
      te: `${meta.greeting}. స్పష్టమైన లక్షణం అర్థం కాలేదు. దయచేసి మళ్ళీ చెప్పండి.`,
      mr: `${meta.greeting}. कोणतेही स्पष्ट लक्षण समजले नाही. कृपया पुन्हा बोला.`,
      ta: `${meta.greeting}. அறிகுறி தெளிவாகப் புரியவில்லை. தயவுசெய்து மீண்டும் சொல்லவும்.`,
      gu: `${meta.greeting}. કોઈ સ્પષ્ટ લક્ષણ સમજાયું નથી. કૃપા કરીને ફરીથી બોલો.`,
      kn: `${meta.greeting}. ಯಾವುದೇ ಸ್ಪಷ್ಟ ಲಕ್ಷಣ ತಿಳಿಯಲಿಲ್ಲ. ದಯವಿಟ್ಟು ಮತ್ತೆ ಹೇಳಿ.`,
      ml: `${meta.greeting}. വ്യക്തമായ ലക്ഷണം മനസ്സിലായില്ല. ദയവായി വീണ്ടും പറയുക.`,
      pa: `${meta.greeting}। ਕੋਈ ਸਪਸ਼ਟ ਲੱਛਣ ਸਮਝ ਨਹੀਂ ਆਇਆ। ਕਿਰਪਾ ਕਰਕੇ ਦੁਬਾਰਾ ਬੋਲੋ।`,
      or: `${meta.greeting}। କୌଣସି ସ୍ପଷ୍ଟ ଲକ୍ଷଣ ଜଣାପଡ଼ିଲା ନାହିଁ। ଦୟାକରି ପୁଣି କୁହନ୍ତୁ।`,
      as: `${meta.greeting}। কোনো স্পষ্ট লক্ষণ বুজা নগ'ল। অনুগ্ৰহ কৰি আকৌ কওক।`,
      ur: `${meta.greeting}۔ کوئی واضح علامت سمجھ نہیں آئی۔ براہ کرم دوبارہ بولیں۔`,
    };
    return noMatch[meta.code] || noMatch.en;
  }

  const urgentNote = triageLevel === 'P0' || triageLevel === 'P1'
    ? {
        en: 'Urgent check recommended. Please visit a doctor soon.',
        hi: 'कृपया जल्द से जल्द डॉक्टर से मिलें।',
        bn: 'অনুগ্রহ করে দ্রুত ডাক্তার দেখান।',
        te: 'దయచేసి వెంటనే వైద్యుడిని కలవండి.',
        mr: 'कृपया लवकरात लवकर डॉक्टरांना भेटा.',
        ta: 'தயவுசெய்து விரைவில் மருத்துவரை அணுகவும்.',
        gu: 'કૃપા કરીને જલ્દી ડૉક્ટરને મળો.',
        kn: 'ದಯವಿಟ್ಟು ಶೀಘ್ರದಲ್ಲೇ ವೈದ್ಯರನ್ನು ಭೇಟಿ ಮಾಡಿ.',
        ml: 'ദയവായി ഉടൻ ഡോക്ടറെ കാണുക.',
        pa: 'ਕਿਰਪਾ ਕਰਕੇ ਜਲਦੀ ਡਾਕਟਰ ਨੂੰ ਮਿਲੋ।',
        or: 'ଦୟାକରି ଶୀଘ୍ର ଡାକ୍ତରଙ୍କୁ ଦେଖାନ୍ତୁ।',
        as: 'অনুগ্ৰহ কৰি শীঘ্ৰে চিকিৎসকক দেখুৱাওক।',
        ur: 'براہ کرم جلد ڈاکٹر سے رجوع کریں۔',
      }[meta.code] || 'Please visit a doctor soon.'
    : {
        en: 'Your doctor brief has been updated.',
        hi: 'आपकी डॉक्टर रिपोर्ट अपडेट कर दी गई है।',
        bn: 'আপনার ডাক্তারের রিপোর্ট আপডেট করা হয়েছে।',
        te: 'మీ డాక్టర్ రిపోర్ట్ అప్‌డేట్ చేయబడింది.',
        mr: 'तुमचा डॉक्टर अहवाल अपडेट केला आहे.',
        ta: 'உங்கள் மருத்துவ அறிக்கை புதுப்பிக்கப்பட்டது.',
        gu: 'તમારો ડૉક્ટર રિપોર્ટ અપડેટ થયો છે.',
        kn: 'ನಿಮ್ಮ ವೈದ್ಯರ ವರದಿಯನ್ನು ನವೀಕರಿಸಲಾಗಿದೆ.',
        ml: 'നിങ്ങളുടെ ഡോക്ടർ റിപ്പോർട്ട് അപ്ഡേറ്റ് ചെയ്തു.',
        pa: 'ਤੁਹਾਡੀ ਡਾਕਟਰ ਰਿਪੋਰਟ ਅੱਪਡੇਟ ਕਰ ਦਿੱਤੀ ਗਈ ਹੈ।',
        or: 'ଆପଣଙ୍କ ଡାକ୍ତର ରିପୋର୍ଟ ଅପଡେଟ୍ ହୋଇଛି।',
        as: 'আপোনাৰ চিকিৎসকৰ ৰিপোৰ্ট আপডেট কৰা হৈছে।',
        ur: 'آپ کی ڈاکٹر رپورٹ اپ ڈیٹ کر دی گئی ہے۔',
      }[meta.code] || 'Your doctor brief has been updated.';

  const ackMap = {
    en: `Noted ${count} symptom${count > 1 ? 's' : ''}: ${labels}. ${urgentNote}`,
    hi: `${count} लक्षण दर्ज किए गए। ${urgentNote}`,
    bn: `${count}টি লক্ষণ নথিভুক্ত হয়েছে। ${urgentNote}`,
    te: `${count} లక్షణాలు నమోదు చేయబడ్డాయి. ${urgentNote}`,
    mr: `${count} लक्षणे नोंदवली आहेत. ${urgentNote}`,
    ta: `${count} அறிகுறிகள் பதிவு செய்யப்பட்டுள்ளன. ${urgentNote}`,
    gu: `${count} લક્ષણો નોંધાયા છે. ${urgentNote}`,
    kn: `${count} ಲಕ್ಷಣಗಳನ್ನು ದಾಖಲಿಸಲಾಗಿದೆ. ${urgentNote}`,
    ml: `${count} ലക്ഷണങ്ങൾ രേഖപ്പെടുത്തി. ${urgentNote}`,
    pa: `${count} ਲੱਛਣ ਦਰਜ ਕੀਤੇ ਗਏ ਹਨ। ${urgentNote}`,
    or: `${count}ଟି ଲକ୍ଷଣ ପଞ୍ଜୀକୃତ ହୋଇଛି। ${urgentNote}`,
    as: `${count}টা লক্ষণ পঞ্জীয়ন কৰা হৈছে। ${urgentNote}`,
    ur: `${count} علامات درج کر لی گئی ہیں۔ ${urgentNote}`,
  };
  return ackMap[meta.code] || ackMap.en;
}

const FREEFORM_ANATOMY_HINTS = [
  { pattern: /rib\s*cage|right\s*side|dahine|pasli|liver|gallbladder|upper\s*belly|पसली|दाहिने|लिवर/i, organ: 'liver', zoneId: 'stomach_gut', areaEn: 'right upper abdomen / rib-cage area', areaHi: 'दाहिनी पसली और ऊपरी पेट के हिस्से' },
  { pattern: /stomach|belly|abdomen|gut|acidity|gas|bloating|nausea|vomit|pet|पेट|गैस|उल्टी/i, organ: 'gi', zoneId: 'stomach_gut', areaEn: 'stomach & digestive area', areaHi: 'पेट और पाचन तंत्र' },
  { pattern: /chest|heart|palpitation|breath|lung|cough|seena|chhati|सीना|छाती|दिल|खांसी/i, organ: 'heart', zoneId: 'chest_heart', areaEn: 'chest & breathing area', areaHi: 'सीने और साँस के हिस्से' },
  { pattern: /head|migraine|dizzy|eye|ear|throat|neck|sir|gala|aankh|सिर|गला|आँख/i, organ: 'ent', zoneId: 'head_ent', areaEn: 'head, throat & ENT area', areaHi: 'सिर, गले और आँख-कान के हिस्से' },
  { pattern: /shoulder|arm|elbow|wrist|hand|hip|knee|leg|ankle|foot|back|spine|muscle|kamar|kandha|pair|कमर|कंधे|पैर|हाथ|घुटने/i, organ: 'musculoskeletal', zoneId: 'back_joints', areaEn: 'muscles, spine & joints', areaHi: 'मांसपेशियों, कमर और जोड़ों' },
  { pattern: /urine|bladder|kidney|pelvic|flank|peshab|पेशाब|किडनी/i, organ: 'kidneys', zoneId: 'urination_pelvic', areaEn: 'urinary & kidney area', areaHi: 'पेशाब और किडनी के हिस्से' },
  { pattern: /skin|rash|itch|spot|swelling|twacha|दाने|खुजली|सूजन/i, organ: 'skin', zoneId: 'skin_allergy', areaEn: 'skin & soft tissue', areaHi: 'त्वचा' },
  { pattern: /sleep|tired|fatigue|weak|stress|mood|neend|thakan|कमज़ोरी|थकान|नींद/i, organ: 'brain', zoneId: 'sleep_mood', areaEn: 'sleep, energy & nerves', areaHi: 'नींद, ऊर्जा और नसों' },
];

/**
 * Understand ANY free-form patient speech (even outside predefined ROS checkboxes),
 * connect it to the relevant body system + any active lab alerts, and build a helpful spoken reply.
 */
export function analyzeFreeformSymptom({ transcript = '', matched = [], evalResult = {}, langCode = 'en' } = {}) {
  const text = String(transcript || '').trim();
  const meta = getLanguageMeta(langCode);
  if (!text) {
    return {
      organ: 'overview',
      zoneId: null,
      reply: buildVoiceReply({ matched: [], triageLevel: evalResult?.triage?.level || 'P2', langCode }),
    };
  }

  const hint = FREEFORM_ANATOMY_HINTS.find((h) => h.pattern.test(text));
  const organ = hint?.organ || 'overview';
  const zoneId = matched[0]?.zoneId || hint?.zoneId || null;

  const relevantCard = (evalResult?.cards || []).find((c) => {
    const o = c.extension?.organ;
    if (organ === 'liver' && (o === 'liver' || o === 'metabolic')) return true;
    return o === organ;
  });

  if (matched.length > 0 && !relevantCard) {
    return {
      organ,
      zoneId,
      reply: buildVoiceReply({ matched, triageLevel: evalResult?.triage?.level || 'P2', langCode }),
    };
  }

  const areaLabel = meta.code === 'hi' ? (hint?.areaHi || 'आपके बताए गए हिस्से') : (hint?.areaEn || 'the area you described');
  const labNoteEn = relevantCard ? ` Note: your lab brief already flags "${relevantCard.summary}".` : '';
  const labNoteHi = relevantCard ? ` ध्यान दें: आपकी रिपोर्ट में पहले से "${relevantCard.summary}" दर्ज है।` : '';

  const reply = meta.code === 'hi'
    ? `मैंने आपकी बात ("${text.slice(0, 80)}") नोट कर ली है। यह ${areaLabel} से जुड़ा हो सकता है।${labNoteHi} डॉक्टर के लिए यह मुख्य शिकायत में जोड़ दिया गया है — क्या यह दर्द खाने के बाद या दबाने पर बढ़ता है?`
    : `I've saved what you described ("${text.slice(0, 80)}") to your doctor brief. This relates to ${areaLabel}.${labNoteEn} Does it worsen after meals, with movement, or when pressing the spot?`;

  return { organ, zoneId, relevantCardSummary: relevantCard?.summary || null, reply };
}
