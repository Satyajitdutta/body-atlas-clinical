import crypto from 'node:crypto';

/**
 * Pack 6: 10-Specialty Outpatient Review of Systems (ROS) & Preventive Senior Health
 * Deterministic red-flag & cross-specialty clinical triage rules.
 * Co-authored baseline for clinical review with Dr. Sidharth Pani.
 * NEVER diagnoses cancer or stroke; routes symptoms to appropriate specialty exam.
 */

export const PMH_LABELS = {
  diabetes: 'Diabetes Mellitus',
  hypertension: 'Hypertension (High BP)',
  heartDisease: 'Heart Disease / CAD',
  asthmaCopd: 'Asthma / COPD',
  thyroid: 'Thyroid Disorder',
  kidneyDisease: 'Chronic Kidney Disease',
  liverDisease: 'Fatty Liver / Liver Disease',
  gerdUlcer: 'GERD / Peptic Ulcer',
  arthritis: 'Arthritis / Osteoporosis',
  cancer: 'Prior Malignancy',
};

export const ROS_LABELS = {
  // Cardio
  chestPain: 'Chest pain / pressure',
  syncopeFainting: 'Fainting / sudden dizziness (syncope)',
  ankleSwellingOrthopnea: 'Ankle swelling / breathless lying flat',
  palpitations: 'Racing / irregular heartbeat',
  // Respiratory
  severeBreathlessness: 'Severe breathlessness',
  persistentCough3Wks: 'Cough >3 weeks',
  wheezing: 'Wheezing / chest tightness',
  // Stomach & GI
  melenaVomitingBlood: 'Black tarry stools / vomiting blood',
  dysphagiaSwallowing: 'Difficulty swallowing (dysphagia)',
  chronicAcidityGerd: 'Frequent acidity / heartburn (GERD)',
  epigastricPain: 'Upper stomach pain / fullness',
  chronicBowelChange: 'Persistent constipation / loose stools (>4 wks)',
  nauseaBloating: 'Recurrent nausea / bloating',
  // ENT
  oralUlcer2Wks: 'Non-healing mouth ulcer >2 weeks',
  hoarseness2Wks: 'Voice change / hoarseness >2 weeks',
  neckLump: 'Neck lump / swelling',
  chronicSinusAllergy: 'Chronic sinus congestion / sneezing allergy',
  earPainHearingLoss: 'Ear pain / ringing / hearing drop',
  // Brain, Nerves & Vision
  suddenWeaknessSpeech: 'Sudden face droop, arm weakness, or slurred speech',
  suddenSevereHeadache: 'Sudden worst-ever headache',
  feetNumbnessTingling: 'Numbness / tingling / burning in feet or hands',
  blurredVisionFloaters: 'Blurred vision / new floaters / glare',
  memoryConfusion: 'New memory loss / frequent confusion',
  // Kidneys, Urinary & Women's
  bloodInUrine: 'Blood in urine',
  postmenopausalBleeding: 'Postmenopausal / abnormal bleeding',
  burningUrinationNocturia: 'Burning urination / waking >2× at night',
  // Bones, Joints & Muscles
  morningJointStiffness30m: 'Morning joint stiffness >30 min',
  jointSwelling: 'Swollen / warm / painful joint',
  chronicBackKneePain: 'Chronic back / knee / hip pain',
  // Skin & Allergies
  changingMoleNonHealingSore: 'Changing mole / non-healing skin sore',
  skinRashHives: 'Itchy skin rash / hives / eczema flare',
  // Thyroid & Endocrine
  heatColdIntolerance: 'Unusual cold/heat intolerance or hair fall',
  excessThirstUrination: 'Excessive thirst / frequent urination',
  unexplainedWeightLoss: 'Unexplained weight loss >5%',
  // Sleep, Mood & Senior Health
  snoringFatigue: 'Snoring / daytime fatigue',
  fallsBalanceIssues: 'Unsteady walking / recent fall',
  lowMoodAnxiety: 'Persistent low mood / anxiety / poor sleep',
};

export const LEGACY_SYMPTOM_KEYS = [
  'chestPain',
  'severeBreathlessness',
  'unexplainedWeightLoss',
  'giBleeding',
  'persistentCough3Wks',
  'neckLump',
  'snoringFatigue',
];

export function evaluatePack6(ctx, calcs) {
  const cards = [];
  const { patient, latest } = ctx;
  const ros = patient.ros || {};
  const pmh = patient.pastHistory || {};
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const eos = val('eosinophils');
  const aec = val('aec');
  const hasEosinophilia = (eos !== null && eos > 6) || (aec !== null && aec > 0.5);

  // ── P0: NEUROLOGICAL / STROKE (FAST) ──
  if (ros.suddenWeaknessSpeech || ros.suddenSevereHeadache) {
    const hits = [];
    if (ros.suddenWeaknessSpeech) hits.push('sudden weakness / speech change');
    if (ros.suddenSevereHeadache) hits.push('sudden severe headache');
    cards.push(card({
      summary: `URGENT Neurological Red Flag: ${hits.join(', ')}`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'neuro',
      detail: 'Acute focal weakness, slurred speech, or thunderclap headache requires immediate emergency brain imaging (CT/MRI) and stroke-protocol triage.',
      guideline: 'AHA/ASA FAST Stroke & Headache Red-Flag Protocol',
      inputs: { triggers: hits },
      formula: 'suddenWeaknessSpeech OR suddenSevereHeadache',
      doctorAction: 'Immediate ER referral for acute stroke/SAH exclusion.',
      patientTranslation: 'These brain/nerve warning signs need emergency hospital care immediately. Do not wait or sleep it off.',
      ruleVersion: 'pack6-neuro-p0-v1.0',
    }));
  }

  // ── P0: ACUTE GI BLEED ──
  if (ros.melenaVomitingBlood) {
    cards.push(card({
      summary: 'URGENT GI Bleed Warning: Black Stools / Vomiting Blood',
      indicator: 'critical',
      priority: 'P0',
      organ: 'gi',
      detail: 'Melena (black tarry stools) or hematemesis indicates possible active upper/lower GI bleeding — urgent hemodynamic & hemoglobin assessment required.',
      guideline: 'ACG / Indian Society of Gastroenterology Bleed Protocol',
      inputs: { melenaVomitingBlood: true, hemoglobin: val('hemoglobin') },
      formula: 'melenaVomitingBlood == true',
      doctorAction: 'Same-day ER / urgent CBC, vitals, GI endoscopy triage; hold NSAIDs/antiplatelets after clinical review.',
      patientTranslation: 'Black tarry stools or vomiting blood is an urgent warning sign. Seek same-day emergency medical evaluation.',
      ruleVersion: 'pack6-gi-bleed-p0-v1.0',
    }));
  }

  // ── P1: ENT / UPPER GI ALARM ──
  if (ros.oralUlcer2Wks || ros.hoarseness2Wks || ros.dysphagiaSwallowing || ros.neckLump) {
    const hits = [];
    if (ros.oralUlcer2Wks) hits.push('oral ulcer >2 wks');
    if (ros.hoarseness2Wks) hits.push('hoarseness >2 wks');
    if (ros.dysphagiaSwallowing) hits.push('difficulty swallowing');
    if (ros.neckLump) hits.push('neck lump');
    cards.push(card({
      summary: `ENT / Swallowing Priority Exam: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'ent',
      detail: 'Persistent oral lesions, voice change, neck lump, or dysphagia warrant direct ENT/GI clinical exam regardless of normal routine blood tests.',
      guideline: 'AAO-HNS / ICMR Head & Neck Alarm Guidance',
      inputs: { triggers: hits },
      formula: 'oralUlcer2Wks OR hoarseness2Wks OR dysphagiaSwallowing OR neckLump',
      doctorAction: 'Schedule ENT/laryngoscopy or upper GI evaluation within 1–2 weeks.',
      patientTranslation: 'A throat, mouth, or swallowing issue lasting over 2 weeks should be examined directly by a doctor or ENT specialist soon.',
      ruleVersion: 'pack6-ent-p1-v1.0',
    }));
  }

  // ── P1: GYNECOLOGY / UROLOGY ALARM ──
  if (ros.postmenopausalBleeding || ros.bloodInUrine) {
    const hits = [];
    if (ros.postmenopausalBleeding) hits.push('postmenopausal / abnormal bleeding');
    if (ros.bloodInUrine) hits.push('blood in urine');
    cards.push(card({
      summary: `Urgent Specialty Evaluation: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'kidneys',
      detail: 'Visible hematuria or postmenopausal bleeding requires targeted pelvic/urology exam and ultrasound imaging within 1–2 weeks.',
      guideline: 'ACOG / AUA Primary Care Alarm Guidance',
      inputs: { triggers: hits, age: patient.age, sex: patient.sex },
      formula: 'postmenopausalBleeding OR bloodInUrine',
      doctorAction: 'Prompt urinalysis/imaging or gynecology ultrasound within 1–2 weeks.',
      patientTranslation: 'Unexpected urinary or postmenopausal bleeding needs a prompt in-person doctor check and scan within 1–2 weeks.',
      ruleVersion: 'pack6-uro-gyn-p1-v1.0',
    }));
  }

  // ── P1: DERMATOLOGY ALARM ──
  if (ros.changingMoleNonHealingSore) {
    cards.push(card({
      summary: 'Dermatology Priority Check: Changing Mole / Non-Healing Sore',
      indicator: 'warning',
      priority: 'P1',
      organ: 'skin',
      detail: 'A mole changing in size/border/color or a non-healing skin sore warrants direct visual dermoscopy examination.',
      guideline: 'AAD / NICE Skin Lesion Triage',
      inputs: { changingMoleNonHealingSore: true },
      formula: 'changingMoleNonHealingSore == true',
      doctorAction: 'In-person dermatology / dermoscopy exam within 1–2 weeks.',
      patientTranslation: 'A changing spot or sore that does not heal should be checked in person by a doctor or skin specialist.',
      ruleVersion: 'pack6-skin-p1-v1.0',
    }));
  }

  // ── P1: CARDIO / HEART FAILURE ALARM ──
  if (ros.syncopeFainting || ros.ankleSwellingOrthopnea) {
    const hits = [];
    if (ros.syncopeFainting) hits.push('fainting / syncope');
    if (ros.ankleSwellingOrthopnea) hits.push('ankle swelling / breathless lying flat');
    cards.push(card({
      summary: `Cardiology Priority Review: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'heart',
      detail: 'Syncope or signs of fluid overload (ankle edema + orthopnea) require focused cardiac exam, ECG, and possible echocardiogram/BNP.',
      guideline: 'ACC/AHA Heart Failure & Syncope Evaluation',
      inputs: { triggers: hits, avgBp: calcs.bp?.avg7d ?? null },
      formula: 'syncopeFainting OR ankleSwellingOrthopnea',
      doctorAction: 'Clinical volume assessment, 12-lead ECG, orthostatic vitals; consider echo/NT-proBNP.',
      patientTranslation: 'Fainting spells or leg swelling with trouble breathing flat need a timely heart checkup within 1–2 weeks.',
      ruleVersion: 'pack6-cardio-hf-p1-v1.0',
    }));
  }

  // ── P2: STOMACH & GI ROUTINE ──
  if (ros.chronicAcidityGerd || ros.epigastricPain || ros.chronicBowelChange) {
    const hits = [];
    if (ros.chronicAcidityGerd) hits.push('chronic acidity/GERD');
    if (ros.epigastricPain) hits.push('epigastric pain/fullness');
    if (ros.chronicBowelChange) hits.push('bowel habit change >4 wks');
    cards.push(card({
      summary: `Stomach & GI Review: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'gi',
      detail: `Upper GI symptoms or altered bowel habits deserve structured clinical review${pmh.gerdUlcer ? ' (known GERD/ulcer history on file — avoid OTC NSAIDs)' : ''}.${patient.age >= 50 && ros.chronicBowelChange ? ' Note age ≥50: discuss FIT/colonoscopy screening.' : ''}`,
      guideline: 'ACG / Indian GI Outpatient Dyspepsia & Bowel Guidance',
      inputs: { triggers: hits, priorGerdUlcer: Boolean(pmh.gerdUlcer), age: patient.age },
      formula: 'chronicAcidityGerd OR epigastricPain OR chronicBowelChange',
      doctorAction: 'Assess alarm features, medication triggers (NSAIDs), H. pylori or FIT/USG as indicated.',
      patientTranslation: 'Ongoing acidity, stomach discomfort, or bowel changes should be discussed at your doctor visit — and avoid painkillers like ibuprofen until checked.',
      ruleVersion: 'pack6-gi-p2-v1.0',
    }));
  }

  // ── P2: ENT SINUS / SKIN ALLERGY (CROSS-LINKED WITH LAB EOSINOPHILIA!) ──
  if (ros.chronicSinusAllergy || ros.skinRashHives) {
    const hits = [];
    if (ros.chronicSinusAllergy) hits.push('chronic sinus/allergy');
    if (ros.skinRashHives) hits.push('skin rash/hives');
    const organ = ros.skinRashHives && !ros.chronicSinusAllergy ? 'skin' : 'ent';
    cards.push(card({
      summary: hasEosinophilia
        ? `Allergy Symptom + Lab Eosinophilia Match: ${hits.join(', ')}`
        : `Allergy / ENT-Skin Review: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P2',
      organ,
      detail: hasEosinophilia
        ? `Reported ${hits.join(' & ')} directly correlates with elevated blood eosinophils (Eos ${eos ?? '—'}%, AEC ${aec ?? '—'} ×10³/µL). Evaluate allergic rhinitis/asthma/atopy, drug sensitivity, or parasitic causes.`
        : `Ongoing ${hits.join(' & ')} warrants routine clinical review for allergic triggers, sinusitis, or dermatitis.`,
      guideline: 'EAACI / Indian Allergy & Eosinophilia Correlation',
      inputs: { triggers: hits, eosinophils: eos, aec },
      formula: '(chronicSinusAllergy OR skinRashHives) [cross-linked w/ Eos >6% or AEC >0.5]',
      doctorAction: hasEosinophilia
        ? 'Correlate atopic history, current meds, stool ova/cysts if indicated; consider IgE / repeat CBC in 4–6 wks.'
        : 'Review allergen exposure, nasal/skin exam, and symptom duration.',
      patientTranslation: hasEosinophilia
        ? 'Your sinus/skin allergy symptoms line up with your high eosinophil blood count — good clue to share with your doctor!'
        : 'Share how long these sinus or skin symptoms last and any triggers you notice.',
      ruleVersion: 'pack6-allergy-eos-p2-v1.0',
    }));
  }

  // ── P2: BONES, JOINTS & MUSCLES (RHEUMATOLOGY / MSK) ──
  if (ros.morningJointStiffness30m || ros.jointSwelling) {
    const hits = [];
    if (ros.morningJointStiffness30m) hits.push('morning stiffness >30m');
    if (ros.jointSwelling) hits.push('joint swelling');
    cards.push(card({
      summary: `Joint / Rheumatology Review: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'msk',
      detail: 'Prolonged morning stiffness (>30 min) or swollen joints may point toward inflammatory arthritis (RA/gout) rather than routine wear-and-tear.',
      guideline: 'EULAR / IRA Inflammatory Arthritis Prompt',
      inputs: { triggers: hits, uricAcid: val('uricAcid') },
      formula: 'morningJointStiffness30m OR jointSwelling',
      doctorAction: 'Joint exam; consider ESR, CRP, Uric Acid, RF / Anti-CCP if clinically symmetric/inflammatory.',
      patientTranslation: 'Stiff or swollen joints in the morning can be a treatable joint inflammation — mention it so your doctor can check the right blood markers.',
      ruleVersion: 'pack6-msk-p2-v1.0',
    }));
  }

  // ── P2: NEURO / VISION ──
  if (ros.feetNumbnessTingling || ros.blurredVisionFloaters) {
    const hits = [];
    if (ros.feetNumbnessTingling) hits.push('feet numbness / tingling');
    if (ros.blurredVisionFloaters) hits.push('blurred vision / floaters');
    const hba1c = val('hba1c');
    const b12 = val('vitaminB12');
    cards.push(card({
      summary: `Nerve / Vision Check: ${hits.join(', ')}`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'neuro',
      detail: `Peripheral tingling or visual changes warrant targeted exam${hba1c ? ` (HbA1c ${hba1c}%)` : ''}${b12 ? ` (B12 ${b12} pg/mL)` : ' (Vitamin B12 often unmeasured in standard panels)'}.`,
      guideline: 'ADA Neuropathy & Ophthalmic Review Prompt',
      inputs: { triggers: hits, hba1c, vitaminB12: b12 },
      formula: 'feetNumbnessTingling OR blurredVisionFloaters',
      doctorAction: 'Monofilament/vibration exam, check B12 & thyroid if unmeasured; dilated eye exam for vision/floaters.',
      patientTranslation: 'Tingling feet or blurry vision can relate to blood sugar, Vitamin B12, or eye health. Ask your doctor to check both.',
      ruleVersion: 'pack6-neuro-p2-v1.0',
    }));
  }

  // ── P2: SENIOR FALLS & BALANCE ──
  if (ros.fallsBalanceIssues) {
    cards.push(card({
      summary: 'Senior Fall-Risk & Balance Review Needed',
      indicator: 'warning',
      priority: 'P2',
      organ: 'senior',
      detail: 'Unsteady gait or recent falls merit medication review (orthostatic BP/sedatives), vision check, Vitamin D/B12 levels, and bone density protection.',
      guideline: 'AGS / WHO Senior Fall Prevention Protocol',
      inputs: { fallsBalanceIssues: true, age: patient.age },
      formula: 'fallsBalanceIssues == true',
      doctorAction: 'Perform Timed Up-and-Go test, orthostatic BP, review polypharmacy & DEXA/Vit D status.',
      patientTranslation: 'Unsteady walking is preventable — your doctor can review medicines, eye power, Vitamin D, and home safety.',
      ruleVersion: 'pack6-senior-falls-p2-v1.0',
    }));
  }

  // ── P3: PREVENTIVE SENIOR WOMEN HEALTH (AGE ≥ 65F) ──
  if (patient.age >= 65 && patient.sex === 'female') {
    cards.push(card({
      summary: 'Senior Women Preventive Panel: DEXA Bone Density, Vit D & B12',
      indicator: 'info',
      priority: 'P3',
      organ: 'senior',
      detail: `At age ${patient.age}F, routine blood panels often skip bone health and neuropathy micronutrients. Discuss baseline DEXA scan (osteoporosis screen), 25-OH Vitamin D, Vitamin B12, dilated eye exam, and fall-safety review.`,
      guideline: 'USPSTF Osteoporosis (≥65F) & Indian Menopause Society',
      inputs: { age: patient.age, sex: patient.sex, vitaminD: val('vitaminD'), vitaminB12: val('vitaminB12') },
      formula: 'age >= 65 AND sex == female',
      doctorAction: 'Order DEXA scan if not done in past 2 yrs; fill Vit D/B12 gaps & review calcium intake.',
      patientTranslation: 'For women 65+, checking bone strength (DEXA scan), Vitamin D, and Vitamin B12 helps protect mobility and independence.',
      ruleVersion: 'pack6-senior-65f-p3-v1.0',
    }));
  }

  return cards;
}

function card({ summary, indicator, priority, organ, detail, guideline, inputs, formula, doctorAction, patientTranslation, ruleVersion }) {
  return {
    uuid: `card-${crypto.randomUUID().slice(0, 8)}`,
    summary,
    indicator,
    detail,
    source: { label: guideline },
    extension: {
      packId: 'pack6-ros-multispecialty',
      priority,
      organ,
      inputs,
      formula,
      ruleVersion,
      doctorAction,
      patientTranslation,
    },
  };
}
