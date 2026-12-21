import { PAN_INDIA_VOICE_RULES } from './indian-languages.mjs';

/**
 * WhatsApp + Camera + Voice Ingestion Pipeline (DPDP-Compliant)
 * - Local PII Redaction Engine before any external Vision/LLM call
 * - Device Snap OCR Parser (Omron BP Monitor / Accu-Chek Glucometer)
 * - Multilingual English / Hindi / Hinglish Voice-to-ROS Symptom Mapper
 * - 8 Broad Tap Zones for Guided Plain-Language Patient Body Explorer
 * - Idempotent LOINC Deduplication & Confidence Scoring
 */

/**
 * Strip PII (Names, Indian phone numbers, Aadhaar/ABHA/Lab IDs, Addresses)
 * before sending text or OCR crops to any external AI model.
 */
export function redactPii(text = '') {
  let out = String(text || '');
  // Indian mobile numbers (+91, 0, or 10-digit starting 6-9)
  out = out.replace(/(?:\+?91[\s-]?)?[6-9]\d{4}[\s-]?\d{5}\b/g, '[PHONE_REDACTED]');
  // Aadhaar-like 12-digit numbers & ABHA 14-digit IDs
  out = out.replace(/\b\d{4}[\s-]?\d{4}[\s-]?\d{4}(?:[\s-]?\d{2})?\b/g, '[ID_REDACTED]');
  // Patient Name / Address / Ref By / Lab ID lines
  out = out.replace(/^(?:Patient\s*Name|Name|Address|Email|Phone|Mobile|ABHA|UHID|Lab\s*ID|Reg(?:istration)?\s*No)\s*[:\-].*$/gim, (m) => {
    const label = m.split(/[:\-]/)[0];
    return `${label}: [REDACTED]`;
  });
  // Email addresses
  out = out.replace(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g, '[EMAIL_REDACTED]');
  return out;
}

/**
 * Parse OCR text from a home BP monitor (Omron) or Glucometer (Accu-Chek) screen.
 * Examples:
 *   "SYS 142 DIA 91 PULSE 78"
 *   "138 / 86 mmHg  74 bpm"
 *   "Blood Glucose 164 mg/dL"
 */
export function parseDeviceReading(text = '') {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  if (!t) return { deviceType: 'unknown', confidence: 0, values: null };

  // BP Monitor pattern 1: explicit SYS / DIA
  const sysMatch = t.match(/(?:SYS|SYSTOLIC)\s*[:\-]?\s*(\d{2,3})/i);
  const diaMatch = t.match(/(?:DIA|DIASTOLIC)\s*[:\-]?\s*(\d{2,3})/i);
  const pulseMatch = t.match(/(?:PULSE|PR|HR|BPM)\s*[:\-]?\s*(\d{2,3})/i) || t.match(/(\d{2,3})\s*bpm/i);

  if (sysMatch && diaMatch) {
    const sys = Number(sysMatch[1]);
    const dia = Number(diaMatch[1]);
    const pulse = pulseMatch ? Number(pulseMatch[1]) : null;
    if (sys >= 60 && sys <= 280 && dia >= 30 && dia <= 180) {
      return {
        deviceType: 'bp_monitor',
        confidence: 0.94,
        needsReview: sys >= 180 || dia >= 120,
        values: { sys, dia, pulse },
      };
    }
  }

  // BP Monitor pattern 2: "142/91" or "142 / 91"
  const slashBp = t.match(/\b(\d{2,3})\s*\/\s*(\d{2,3})\b/);
  if (slashBp) {
    const sys = Number(slashBp[1]);
    const dia = Number(slashBp[2]);
    const pulse = pulseMatch ? Number(pulseMatch[1]) : null;
    if (sys >= 60 && sys <= 280 && dia >= 30 && dia <= 180) {
      return {
        deviceType: 'bp_monitor',
        confidence: 0.9,
        needsReview: sys >= 180 || dia >= 120,
        values: { sys, dia, pulse },
      };
    }
  }

  // Glucometer pattern: "164 mg/dL" or "GLU 164"
  const gluMatch = t.match(/(?:GLU(?:COSE)?|SUGAR|BG)?\s*[:\-]?\s*(\d{2,3})\s*(?:mg\/dl|mg%)?/i);
  if (gluMatch && /glu|sugar|bg|mg\/dl|accu/i.test(t)) {
    const glucose = Number(gluMatch[1]);
    if (glucose >= 25 && glucose <= 700) {
      return {
        deviceType: 'glucometer',
        confidence: 0.91,
        needsReview: glucose < 70 || glucose >= 250,
        values: { glucose, unit: 'mg/dL' },
      };
    }
  }

  return { deviceType: 'unknown', confidence: 0.35, needsReview: true, values: null };
}

/**
 * 8 Broad Plain-Language Body Zones for Mobile "Tap Where It Hurts"
 * Replaces 557-muscle jargon for older Indian patients while mapping cleanly
 * to the 14 clinical body systems & Pack 6 ROS keys.
 */
export const PLAIN_LANGUAGE_ZONES = [
  {
    id: 'head_ent',
    systemId: 'ent',
    en: 'Head, Throat & Eyes',
    hi: 'सिर, गला और आँखें',
    questions: [
      { key: 'dysphagia', en: 'Trouble or pain while swallowing food?', hi: 'खाना निगलने में दर्द या अटकना?', redFlag: true },
      { key: 'voiceChange', en: 'Hoarse voice lasting > 2 weeks?', hi: '2 हफ्ते से ज़्यादा आवाज़ भारी रहना?', redFlag: false },
      { key: 'mouthUlcer', en: 'Painful mouth ulcer or sore?', hi: 'मुँह में छाले या घाव?', redFlag: false },
      { key: 'focalWeakness', en: 'Sudden face droop, slurred speech, or arm weakness?', hi: 'अचानक चेहरे में टेढ़ापन, बोलने में दिक्कत या हाथ में कमज़ोरी?', redFlag: true },
    ],
  },
  {
    id: 'chest_heart',
    systemId: 'heart',
    en: 'Chest & Breathing',
    hi: 'सीना और साँस',
    questions: [
      { key: 'chestPain', en: 'Chest tightness, pressure, or pain?', hi: 'सीने में जकड़न, भारीपन या दर्द?', redFlag: true },
      { key: 'dyspnea', en: 'Shortness of breath while walking or lying flat?', hi: 'चलने या लेटने पर साँस फूलना?', redFlag: true },
      { key: 'syncope', en: 'Fainting or sudden blackouts?', hi: 'अचानक चक्कर आकर बेहोश होना?', redFlag: true },
    ],
  },
  {
    id: 'stomach_gut',
    systemId: 'gi',
    en: 'Stomach & Digestion',
    hi: 'पेट और पाचन',
    questions: [
      { key: 'heartburn', en: 'Burning or acidity after meals?', hi: 'खाने के बाद सीने/पेट में जलन या एसिडिटी?', redFlag: false },
      { key: 'melenaVomitingBlood', en: 'Black tarry stools or vomiting blood?', hi: 'काले रंग का मल या खून की उल्टी?', redFlag: true },
      { key: 'epigastricPain', en: 'Upper stomach pain?', hi: 'ऊपरी पेट में दर्द?', redFlag: false },
    ],
  },
  {
    id: 'back_joints',
    systemId: 'musculoskeletal',
    en: 'Back, Knees & Joints',
    hi: 'कमर, घुटने और जोड़',
    questions: [
      { key: 'jointPain', en: 'Knee, hip, or back pain?', hi: 'घुटनों, कमर या जोड़ों में दर्द?', redFlag: false },
      { key: 'morningStiffness', en: 'Stiff joints in the morning (> 30 min)?', hi: 'सुबह उठने पर जोड़ों में अकड़न?', redFlag: false },
      { key: 'falls', en: 'Any fall or near-fall in the last 6 months?', hi: 'पिछले 6 महीने में कभी गिरे या फिसले?', redFlag: false },
    ],
  },
  {
    id: 'skin_allergy',
    systemId: 'skin',
    en: 'Skin, Rash & Allergy',
    hi: 'त्वचा, खुजली और एलर्जी',
    questions: [
      { key: 'rash', en: 'Itchy skin rash, hives, or redness?', hi: 'त्वचा पर खुजली, दाने या लाल चकत्ते?', redFlag: false },
      { key: 'allergyFlare', en: 'Sneezing, watery eyes, or allergy flare?', hi: 'बार-बार छींक आना या एलर्जी बढ़ना?', redFlag: false },
    ],
  },
  {
    id: 'urination_pelvic',
    systemId: 'kidneys',
    en: 'Urination & Kidneys',
    hi: 'पेशाब और किडनी',
    questions: [
      { key: 'dysuria', en: 'Burning or pain while passing urine?', hi: 'पेशाब में जलन या दर्द?', redFlag: false },
      { key: 'nocturia', en: 'Waking up 2+ times at night to urinate?', hi: 'रात में 2 या ज़्यादा बार पेशाब के लिए उठना?', redFlag: false },
    ],
  },
  {
    id: 'sleep_mood',
    systemId: 'brain',
    en: 'Sleep, Nerves & Mood',
    hi: 'नींद, नसें और मन',
    questions: [
      { key: 'snoring', en: 'Loud snoring or feeling tired all day?', hi: 'तेज़ खर्राटे या दिन भर थकान रहना?', redFlag: false },
      { key: 'numbnessTingling', en: 'Tingling or numbness in hands or feet?', hi: 'हाथों या पैरों में झुनझुनी या सुन्नपन?', redFlag: false },
    ],
  },
  {
    id: 'general_fever',
    systemId: 'immune',
    en: 'Fever & General Health',
    hi: 'बुखार और सामान्य स्वास्थ्य',
    questions: [
      { key: 'fever', en: 'Fever or chills in the last 7 days?', hi: 'पिछले 7 दिनों में बुखार या ठंड लगना?', redFlag: false },
      { key: 'unintendedWeightLoss', en: 'Unexplained weight loss recently?', hi: 'बिना कोशिश के वज़न कम होना?', redFlag: true },
    ],
  },
];

const VOICE_SYMPTOM_RULES = [
  { pattern: /chest\s*pain|chest\s*tight|seene\s*mein\s*dard|chhati\s*mein\s*dard|सीने\s*में\s*दर्द/i, rosKey: 'chestPain', zoneId: 'chest_heart', label: 'Chest pain / tightness' },
  { pattern: /breath|dyspnea|saans\s*phool|saans\s*lene|साँस\s*फूल/i, rosKey: 'dyspnea', zoneId: 'chest_heart', label: 'Shortness of breath' },
  { pattern: /faint|blackout|behosh|chakkar|बेहोश|चक्कर/i, rosKey: 'syncope', zoneId: 'chest_heart', label: 'Fainting / dizziness' },
  { pattern: /swallow|dysphagia|nigalne|गले\s*में\s*अटक/i, rosKey: 'dysphagia', zoneId: 'head_ent', label: 'Trouble swallowing' },
  { pattern: /acid|heartburn|jalan|pet\s*mein\s*jalan|एसिडिटी|जलन/i, rosKey: 'heartburn', zoneId: 'stomach_gut', label: 'Acidity / heartburn' },
  { pattern: /stomach\s*pain|pet.*dard|pet\s*mein|rib\s*cage|pasli|dahine\s*taraf|epigastric|पेट.*दर्द|पसली/i, rosKey: 'epigastricPain', zoneId: 'stomach_gut', label: 'Upper stomach / rib-cage pain' },
  { pattern: /black\s*stool|vomit.*blood|kala\s*mal|khoon\s*ki\s*ulti|काले\s*रंग|खून\s*की\s*उल्टी/i, rosKey: 'melenaVomitingBlood', zoneId: 'stomach_gut', label: 'Black stool / vomiting blood (P0)' },
  { pattern: /knee|joint|back\s*pain|kamar\s*dard|ghutne|जोड़ों|कमर\s*दर्द|घुटने/i, rosKey: 'jointPain', zoneId: 'back_joints', label: 'Joint / back pain' },
  { pattern: /fall|slipped|gir\s*gaya|gir\s*gayi|गिरे/i, rosKey: 'falls', zoneId: 'back_joints', label: 'Recent fall' },
  { pattern: /rash|itch|khujli|daane|खुजली|दाने/i, rosKey: 'rash', zoneId: 'skin_allergy', label: 'Skin rash / itching' },
  { pattern: /sneez|allergy|chheenk|छींक|एलर्जी/i, rosKey: 'allergyFlare', zoneId: 'skin_allergy', label: 'Allergy flare' },
  { pattern: /urine\s*burn|peshab.*jalan|पेशाब.*जलन/i, rosKey: 'dysuria', zoneId: 'urination_pelvic', label: 'Burning urination' },
  { pattern: /snor|kharrate|खर्राटे/i, rosKey: 'snoring', zoneId: 'sleep_mood', label: 'Snoring' },
  { pattern: /tingl|numb|jhunjhuni|sunn|झुनझुनी|सुन्न/i, rosKey: 'numbnessTingling', zoneId: 'sleep_mood', label: 'Tingling / numbness' },
  { pattern: /fever|bukhar|बुखार/i, rosKey: 'fever', zoneId: 'general_fever', label: 'Fever' },
];

/**
 * Convert spoken English / Hindi / Hinglish transcript into structured ROS flags & matched zone.
 */
export function parseVoiceSymptoms(transcript = '') {
  const text = String(transcript || '').trim();
  const matched = [];
  const rosUpdates = {};
  const zoneCounts = {};

  const combinedRules = [...VOICE_SYMPTOM_RULES, ...PAN_INDIA_VOICE_RULES];
  const seenRos = new Set();
  for (const rule of combinedRules) {
    if (!seenRos.has(rule.rosKey) && rule.pattern.test(text)) {
      seenRos.add(rule.rosKey);
      rosUpdates[rule.rosKey] = true;
      matched.push({ rosKey: rule.rosKey, zoneId: rule.zoneId, label: rule.label });
      zoneCounts[rule.zoneId] = (zoneCounts[rule.zoneId] || 0) + 1;
    }
  }
  const primaryZone = Object.entries(zoneCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || null;
  return {
    transcript: text,
    matchedCount: matched.length,
    matched,
    rosUpdates,
    primaryZone,
  };
}

/**
 * Deduplicate lab results by (loinc/key, date, numeric value) for idempotent WhatsApp + App ingestion.
 */
export function deduplicateLabResults(existingResults = [], incomingResults = [], reportDate = '') {
  const seen = new Set(
    existingResults.map((r) => `${r.loinc || r.key}|${r.date || reportDate}|${Number(r.value)}`)
  );
  const unique = [];
  let duplicatesSkipped = 0;
  for (const r of incomingResults) {
    const sig = `${r.loinc || r.key}|${r.date || reportDate}|${Number(r.value)}`;
    if (seen.has(sig)) {
      duplicatesSkipped++;
      continue;
    }
    seen.add(sig);
    unique.push({
      ...r,
      confidenceScore: r.confidenceScore ?? (r.converted ? 0.92 : 0.96),
      needsReview: Boolean((r.confidenceScore ?? 0.96) < 0.85),
    });
  }
  return { unique, duplicatesSkipped };
}
