/**
 * Canonical LOINC & UCUM Normalization Dictionary
 * Tailored for Indian diagnostic labs (Lal PathLabs, Thyrocare, Tata 1mg, Metropolis, Apollo)
 */

export const BODY_SYSTEMS = {
  overview: { id: 'overview', label: 'Overview', organ: 'overview' },
  heart: { id: 'heart', label: 'Heart & Cardiovascular', organ: 'heart' },
  lungs: { id: 'lungs', label: 'Lungs & Respiratory', organ: 'lungs' },
  gi: { id: 'gi', label: 'Stomach & GI', organ: 'gi' },
  liver: { id: 'liver', label: 'Liver & Biliary', organ: 'liver' },
  metabolic: { id: 'metabolic', label: 'Metabolic & Sugar', organ: 'pancreas' },
  kidneys: { id: 'kidneys', label: 'Kidneys & Urinary', organ: 'kidneys' },
  thyroid: { id: 'thyroid', label: 'Thyroid & Endocrine', organ: 'thyroid' },
  blood: { id: 'blood', label: 'Blood, Immune & Allergy', organ: 'blood' },
  ent: { id: 'ent', label: 'ENT (Ear, Nose & Throat)', organ: 'ent' },
  neuro: { id: 'neuro', label: 'Brain, Nerves & Vision', organ: 'neuro' },
  msk: { id: 'msk', label: 'Bones, Joints & Muscles', organ: 'msk' },
  skin: { id: 'skin', label: 'Skin & Dermatology', organ: 'skin' },
  senior: { id: 'senior', label: 'Sleep, Mood & Senior Health', organ: 'senior' },
};

export const MARKERS = {
  alt: {
    key: 'alt',
    loinc: '1742-6',
    name: 'ALT (SGPT)',
    unit: 'U/L',
    ucum: 'U/L',
    system: 'liver',
    refLow: 0,
    refHigh: 45,
    healthyOptimalHigh: 33, // AASLD male hint
    aliases: ['alt', 'sgpt', 'alanine aminotransferase', 'alanine transaminase', 'alt (sgpt)', 'sgpt (alt)', 'sgpt / alt', 'alt / sgpt', 'sgpt - alt', 'alt, serum', 'alanine aminotransferase (alt/sgpt)'],
    plainExplain: 'A liver enzyme that rises when liver cells are stressed or inflamed (commonly fatty liver, alcohol, or medications).',
  },
  ast: {
    key: 'ast',
    loinc: '1920-8',
    name: 'AST (SGOT)',
    unit: 'U/L',
    ucum: 'U/L',
    system: 'liver',
    refLow: 0,
    refHigh: 40,
    aliases: ['ast', 'sgot', 'aspartate aminotransferase', 'aspartate transaminase', 'ast (sgot)', 'sgot (ast)', 'sgot / ast', 'ast / sgot', 'sgot - ast', 'ast, serum', 'aspartate aminotransferase (ast/sgot)'],
    plainExplain: 'An enzyme found in liver and muscle cells. Compared alongside ALT and platelets inside the FIB-4 fibrosis score.',
  },
  ggt: {
    key: 'ggt',
    loinc: '2324-2',
    name: 'GGT',
    unit: 'U/L',
    ucum: 'U/L',
    system: 'liver',
    refLow: 0,
    refHigh: 55,
    aliases: ['ggt', 'gamma gt', 'gamma glutamyl transferase', 'gamma-glutamyl transferase'],
    plainExplain: 'Reflects bile duct stress, fatty liver, oxidative load, or alcohol intake.',
  },
  alp: {
    key: 'alp',
    loinc: '6768-6',
    name: 'Alkaline Phosphatase (ALP)',
    unit: 'U/L',
    ucum: 'U/L',
    system: 'liver',
    refLow: 40,
    refHigh: 129,
    aliases: ['alp', 'alkaline phosphatase', 'alk phos'],
    plainExplain: 'Enzyme related to bile ducts and bone turnover.',
  },
  bilirubinTotal: {
    key: 'bilirubinTotal',
    loinc: '1975-2',
    name: 'Total Bilirubin',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'liver',
    refLow: 0.1,
    refHigh: 1.2,
    aliases: ['total bilirubin', 'bilirubin total', 'bilirubin, total', 't. bilirubin', 't bilirubin', 'bilirubin - total', 'serum bilirubin total', 'serum bilirubin, (total)'],
    plainExplain: 'Measures how well the liver clears waste pigment from old red blood cells.',
  },
  albumin: {
    key: 'albumin',
    loinc: '1751-7',
    name: 'Serum Albumin',
    unit: 'g/dL',
    ucum: 'g/dL',
    system: 'liver',
    refLow: 3.5,
    refHigh: 5.2,
    aliases: ['albumin', 'serum albumin', 's. albumin'],
    plainExplain: 'Main protein produced by the liver; reflects synthetic liver function and nutrition.',
  },
  platelets: {
    key: 'platelets',
    loinc: '777-3',
    name: 'Platelet Count',
    unit: '10^3/uL',
    ucum: '10*3/uL',
    system: 'blood',
    refLow: 150,
    refHigh: 410,
    aliases: ['platelets', 'platelet count', 'plt', 'thrombocytes', 'platelet count(plt)'],
    plainExplain: 'Clotting cells in blood. Low counts can affect bleeding risk and also feed into the FIB-4 liver score.',
  },
  hemoglobin: {
    key: 'hemoglobin',
    loinc: '718-7',
    name: 'Hemoglobin (Hb)',
    unit: 'g/dL',
    ucum: 'g/dL',
    system: 'blood',
    refLow: 13.0,
    refHigh: 17.0,
    aliases: ['hemoglobin', 'haemoglobin', 'hb', 'hgb', 'hb%'],
    plainExplain: 'Oxygen-carrying protein in red blood cells. Low levels indicate anemia.',
  },
  mcv: {
    key: 'mcv',
    loinc: '787-2',
    name: 'MCV',
    unit: 'fL',
    ucum: 'fL',
    system: 'blood',
    refLow: 80,
    refHigh: 100,
    aliases: ['mcv', 'mean corpuscular volume', 'mean corp volume (mcv)'],
    plainExplain: 'Average size of red blood cells. Small cells suggest iron deficiency/thalassemia trait; large suggest B12/folate.',
  },
  wbc: {
    key: 'wbc',
    loinc: '6690-2',
    name: 'WBC / Total Leucocyte Count',
    unit: '10^3/uL',
    ucum: '10*3/uL',
    system: 'blood',
    refLow: 4.0,
    refHigh: 11.0,
    aliases: ['wbc', 'tlc', 'total leucocyte count', 'total leukocyte count', 'white blood cell', 'white blood cells'],
    plainExplain: 'Immune cells that rise with infection, inflammation, or stress.',
  },
  ferritin: {
    key: 'ferritin',
    loinc: '2276-4',
    name: 'Ferritin',
    unit: 'ng/mL',
    ucum: 'ng/mL',
    system: 'blood',
    refLow: 30,
    refHigh: 400,
    aliases: ['ferritin', 'serum ferritin', 's. ferritin'],
    plainExplain: 'Stored iron level inside the body. Low ferritin causes fatigue before hemoglobin drops.',
  },
  vitaminB12: {
    key: 'vitaminB12',
    loinc: '2132-9',
    name: 'Vitamin B12',
    unit: 'pg/mL',
    ucum: 'pg/mL',
    system: 'blood',
    refLow: 211,
    refHigh: 911,
    aliases: ['vitamin b12', 'vit b12', 'b12', 'cyanocobalamin', 'cobalamin'],
    plainExplain: 'Essential for nerve health, energy, and red blood cell production (commonly low in vegetarian diets).',
  },
  vitaminD: {
    key: 'vitaminD',
    loinc: '1989-3',
    name: 'Vitamin D (25-OH)',
    unit: 'ng/mL',
    ucum: 'ng/mL',
    system: 'metabolic',
    refLow: 30,
    refHigh: 100,
    aliases: ['vitamin d', 'vit d', '25-oh vitamin d', '25 hydroxy vitamin d', 'vitamin d total', '25-oh-d'],
    plainExplain: 'Supports bone strength, immunity, and muscle function; widely deficient across urban India.',
  },
  hba1c: {
    key: 'hba1c',
    loinc: '4548-4',
    name: 'HbA1c',
    unit: '%',
    ucum: '%',
    system: 'metabolic',
    refLow: 4.0,
    refHigh: 5.6,
    aliases: ['hba1c', 'hb a1c', 'glycated hemoglobin', 'glycosylated hemoglobin', 'a1c', 'hba1c (hplc)', 'hba1c hplc', 'glyco hemoglobin', 'hba1c (glycosylated hemoglobin)'],
    plainExplain: '3-month average blood sugar level. 5.7–6.4% signals prediabetes; ≥6.5% signals diabetes.',
  },
  fastingGlucose: {
    key: 'fastingGlucose',
    loinc: '1558-6',
    name: 'Fasting Glucose (FBS)',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'metabolic',
    refLow: 70,
    refHigh: 99,
    aliases: ['fasting glucose', 'fasting blood sugar', 'fbs', 'glucose fasting', 'glucose, fasting', 'blood glucose fasting', 'fasting blood glucose', 'glucose - fasting', 'glucose fasting plasma'],
    plainExplain: 'Overnight fasted blood sugar snapshot.',
  },
  fastingInsulin: {
    key: 'fastingInsulin',
    loinc: '2484-4',
    name: 'Fasting Insulin',
    unit: 'uIU/mL',
    ucum: 'u[IU]/mL',
    system: 'metabolic',
    refLow: 2.6,
    refHigh: 24.9,
    aliases: ['fasting insulin', 'insulin fasting', 'serum insulin fasting'],
    plainExplain: 'Shows how hard the pancreas works to control sugar; paired with fasting glucose for HOMA-IR.',
  },
  totalChol: {
    key: 'totalChol',
    loinc: '2093-3',
    name: 'Total Cholesterol',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 200,
    aliases: ['total cholesterol', 'cholesterol total', 'cholesterol, total', 'serum cholesterol', 'cholesterol - total', 'cholesterol'],
    plainExplain: 'Sum of all blood cholesterol fractions.',
  },
  ldl: {
    key: 'ldl',
    loinc: '13457-7',
    name: 'LDL Cholesterol',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 100,
    aliases: ['ldl', 'ldl cholesterol', 'ldl-c', 'direct ldl', 'ldl direct', 'ldl cholesterol - direct', 'cholesterol ldl', 'ldl cholesterol calculated'],
    plainExplain: 'Primary artery-plaque-building cholesterol particle. Targets depend on overall heart risk.',
  },
  hdl: {
    key: 'hdl',
    loinc: '2085-9',
    name: 'HDL Cholesterol',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 40,
    refHigh: 100,
    aliases: ['hdl', 'hdl cholesterol', 'hdl-c', 'direct hdl', 'hdl cholesterol - direct', 'cholesterol hdl', 'serum hdl cholesterol'],
    plainExplain: 'Protective cholesterol fraction; often low in South Asian metabolic syndrome.',
  },
  triglycerides: {
    key: 'triglycerides',
    loinc: '2571-8',
    name: 'Triglycerides',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 150,
    aliases: ['triglycerides', 'triglyceride', 'tg', 'tgl', 'triacylglycerol', 'serum triglycerides', 'triglycerides serum'],
    plainExplain: 'Blood fats strongly driven by refined carbs, sugar, alcohol, and fatty liver.',
  },
  apob: {
    key: 'apob',
    loinc: '1884-6',
    name: 'ApoB',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 90,
    aliases: ['apob', 'apo b', 'apolipoprotein b'],
    plainExplain: 'Direct count of all atherogenic (plaque-causing) particles — sharper than LDL alone.',
  },
  lpa: {
    key: 'lpa',
    loinc: '10835-7',
    name: 'Lipoprotein(a)',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 30,
    aliases: ['lp(a)', 'lpa', 'lipoprotein a', 'lipoprotein (a)', 'lipoprotein(a)'],
    plainExplain: 'Inherited cardiovascular risk particle (one-time genetic blood marker often elevated in Indians).',
  },
  hsCrp: {
    key: 'hsCrp',
    loinc: '30522-7',
    name: 'hs-CRP',
    unit: 'mg/L',
    ucum: 'mg/L',
    system: 'heart',
    refLow: 0,
    refHigh: 3.0,
    aliases: ['hs-crp', 'hscrp', 'high sensitivity crp', 'c-reactive protein high sensitivity'],
    plainExplain: 'Low-grade vascular/systemic inflammation marker. Temporary spikes happen with minor colds.',
  },
  creatinine: {
    key: 'creatinine',
    loinc: '2160-0',
    name: 'Serum Creatinine',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'kidneys',
    refLow: 0.7,
    refHigh: 1.3,
    aliases: ['creatinine', 'serum creatinine', 's. creatinine', 's creatinine', 'creatinine serum', 'creatinine, serum'],
    plainExplain: 'Waste product filtered by the kidneys. Converted with age and sex into eGFR.',
  },
  egfr: {
    key: 'egfr',
    loinc: '98979-8',
    name: 'eGFR (CKD-EPI 2021)',
    unit: 'mL/min/1.73m2',
    ucum: 'mL/min/{1.73_m2}',
    system: 'kidneys',
    refLow: 90,
    refHigh: 150,
    aliases: ['egfr', 'estimated gfr', 'gfr', 'gfr, estimated'],
    plainExplain: 'Estimated kidney filtering rate. Computed deterministically via race-free CKD-EPI 2021.',
  },
  urineAcr: {
    key: 'urineAcr',
    loinc: '9318-7',
    name: 'Urine ACR',
    unit: 'mg/g',
    ucum: 'mg/g',
    system: 'kidneys',
    refLow: 0,
    refHigh: 30,
    aliases: ['urine acr', 'uacr', 'microalbumin/creatinine ratio', 'albumin creatinine ratio', 'acr'],
    plainExplain: 'Earliest silent sign of kidney filter leakage — catches stress years before creatinine rises.',
  },
  sodium: {
    key: 'sodium',
    loinc: '2951-2',
    name: 'Sodium (Na+)',
    unit: 'mEq/L',
    ucum: 'meq/L',
    system: 'kidneys',
    refLow: 136,
    refHigh: 145,
    aliases: ['sodium', 'na+', 'na', 'serum sodium'],
    plainExplain: 'Key electrolyte governing hydration, blood pressure, and nerve signals.',
  },
  potassium: {
    key: 'potassium',
    loinc: '2823-3',
    name: 'Potassium (K+)',
    unit: 'mEq/L',
    ucum: 'meq/L',
    system: 'kidneys',
    refLow: 3.5,
    refHigh: 5.1,
    aliases: ['potassium', 'k+', 'k', 'serum potassium'],
    plainExplain: 'Critical heart-rhythm electrolyte regulated by the kidneys and affected by BP medications.',
  },
  calcium: {
    key: 'calcium',
    loinc: '17861-6',
    name: 'Calcium (Total)',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'kidneys',
    refLow: 8.5,
    refHigh: 10.5,
    aliases: ['calcium', 'serum calcium', 'total calcium', 'ca'],
    plainExplain: 'Mineral critical for bone strength, muscle contraction, and nerve function.',
  },
  tsh: {
    key: 'tsh',
    loinc: '3016-3',
    name: 'TSH',
    unit: 'mIU/L',
    ucum: 'm[IU]/L',
    system: 'thyroid',
    refLow: 0.4,
    refHigh: 4.5,
    aliases: ['tsh', 'thyroid stimulating hormone', 'ultrasensitive tsh', 'tsh 3rd gen', 'tsh ultrasensitive', 'thyroid stimulating hormone (tsh)', 'tsh - ultrasensitive', 'thyroid stimulating hormone (tsh)-ultrasensitive'],
    plainExplain: 'Master thermostat signal controlling thyroid hormone output. High TSH = sluggish thyroid.',
  },
  freeT4: {
    key: 'freeT4',
    loinc: '3024-7',
    name: 'Free T4',
    unit: 'ng/dL',
    ucum: 'ng/dL',
    system: 'thyroid',
    refLow: 0.8,
    refHigh: 1.8,
    aliases: ['free t4', 'ft4', 't4 free', 'free thyroxine'],
    plainExplain: 'Active circulating thyroid hormone checked whenever TSH drifts out of range.',
  },
  freeT3: {
    key: 'freeT3',
    loinc: '3051-0',
    name: 'Free T3',
    unit: 'pg/mL',
    ucum: 'pg/mL',
    system: 'thyroid',
    refLow: 2.3,
    refHigh: 4.2,
    aliases: ['free t3', 'ft3', 't3 free'],
    plainExplain: 'Potent tissue-active thyroid hormone.',
  },
  antiTpo: {
    key: 'antiTpo',
    loinc: '8099-4',
    name: 'Anti-TPO Antibody',
    unit: 'IU/mL',
    ucum: '[IU]/mL',
    system: 'thyroid',
    refLow: 0,
    refHigh: 34,
    aliases: ['anti-tpo', 'anti tpo', 'tpo antibody', 'thyroid peroxidase antibody'],
    plainExplain: 'Checks whether thyroid changes have an autoimmune (Hashimoto) root.',
  },
  bpSystolic: {
    key: 'bpSystolic',
    loinc: '8480-6',
    name: 'Systolic BP',
    unit: 'mmHg',
    ucum: 'mm[Hg]',
    system: 'heart',
    refLow: 90,
    refHigh: 134,
    aliases: ['systolic', 'sys', 'sbp'],
    plainExplain: 'Peak arterial pressure when the heart contracts.',
  },
  bpDiastolic: {
    key: 'bpDiastolic',
    loinc: '8462-4',
    name: 'Diastolic BP',
    unit: 'mmHg',
    ucum: 'mm[Hg]',
    system: 'heart',
    refLow: 60,
    refHigh: 84,
    aliases: ['diastolic', 'dia', 'dbp'],
    plainExplain: 'Resting arterial pressure between heartbeats.',
  },
  restingHr: {
    key: 'restingHr',
    loinc: '40443-4',
    name: 'Resting Heart Rate',
    unit: 'bpm',
    ucum: '/min',
    system: 'heart',
    refLow: 50,
    refHigh: 85,
    aliases: ['resting hr', 'rhr', 'resting heart rate', 'pulse'],
    plainExplain: 'Heartbeats per minute at rest; sustained rises can signal stress, infection, anemia, or thyroid shift.',
  },
  spo2: {
    key: 'spo2',
    loinc: '59408-5',
    name: 'Oxygen Saturation (SpO2)',
    unit: '%',
    ucum: '%',
    system: 'lungs',
    refLow: 95,
    refHigh: 100,
    aliases: ['spo2', 'oxygen saturation', 'o2 sat'],
    plainExplain: 'Percentage of oxygen carried by blood. Sustained readings <94% warrant clinical evaluation.',
  },
  waistCm: {
    key: 'waistCm',
    loinc: '8280-0',
    name: 'Waist Circumference',
    unit: 'cm',
    ucum: 'cm',
    system: 'metabolic',
    refLow: 60,
    refHigh: 89,
    aliases: ['waist', 'waist circumference'],
    plainExplain: 'South Asian visceral fat indicator (cutoffs: ≥90 cm men, ≥80 cm women) — sharper than BMI.',
  },
  eosinophils: {
    key: 'eosinophils',
    loinc: '713-8',
    name: 'Eosinophils (%)',
    unit: '%',
    ucum: '%',
    system: 'blood',
    refLow: 1,
    refHigh: 6,
    aliases: ['eosinophils', 'eosinophil'],
    plainExplain: 'White blood cells involved in allergies, asthma, drug sensitivities, and parasitic infections.',
  },
  aec: {
    key: 'aec',
    loinc: '711-2',
    name: 'Absolute Eosinophil Count (AEC)',
    unit: '10^3/uL',
    ucum: '10*3/uL',
    system: 'blood',
    refLow: 0.02,
    refHigh: 0.5,
    aliases: ['absolute eosinophil count (aec)', 'absolute eosinophil count', 'aec'],
    plainExplain: 'Exact number of eosinophil immune cells. >0.5 ×10³/µL confirms eosinophilia and deserves clinical correlation.',
  },
  lymphocytes: {
    key: 'lymphocytes',
    loinc: '736-9',
    name: 'Lymphocytes (%)',
    unit: '%',
    ucum: '%',
    system: 'blood',
    refLow: 20,
    refHigh: 40,
    aliases: ['lymphocytes', 'lymphocyte'],
    plainExplain: 'Percent share of lymphocyte immune cells; mild dips often reflect relative shifts when another WBC type rises.',
  },
  mpv: {
    key: 'mpv',
    loinc: '32623-1',
    name: 'MPV (Mean Platelet Volume)',
    unit: 'fL',
    ucum: 'fL',
    system: 'blood',
    refLow: 7,
    refHigh: 9,
    aliases: ['mpv', 'mean platelet volume'],
    plainExplain: 'Average size of platelets; mildly higher MPV with normal platelet count is common and usually needs clinical context only.',
  },
  vldl: {
    key: 'vldl',
    loinc: '13458-5',
    name: 'VLDL Cholesterol',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'heart',
    refLow: 0,
    refHigh: 30,
    aliases: ['vldl', 'vldl cholesterol', 'vldl cholesterol calculated'],
    plainExplain: 'Triglyceride-rich blood fat fraction calculated roughly as Triglycerides ÷ 5.',
  },
  uricAcid: {
    key: 'uricAcid',
    loinc: '3084-1',
    name: 'Uric Acid',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'kidneys',
    refLow: 2.6,
    refHigh: 6.0,
    aliases: ['uric acid', 'serum uric acid'],
    plainExplain: 'Waste product cleared by kidneys; high levels raise gout and kidney stone risk.',
  },
  totalProtein: {
    key: 'totalProtein',
    loinc: '2885-2',
    name: 'Serum Total Protein',
    unit: 'g/dL',
    ucum: 'g/dL',
    system: 'liver',
    refLow: 6.6,
    refHigh: 8.3,
    aliases: ['total protein', 'serum total protein'],
    plainExplain: 'Combined sum of albumin and globulin proteins in the blood.',
  },
  globulin: {
    key: 'globulin',
    loinc: '10834-0',
    name: 'Serum Globulin',
    unit: 'g/dL',
    ucum: 'g/dL',
    system: 'liver',
    refLow: 3.0,
    refHigh: 4.2,
    aliases: ['globulin', 'serum globulin'],
    plainExplain: 'Immune and transport protein group; rises mildly with chronic inflammation or immune activation.',
  },
  agRatio: {
    key: 'agRatio',
    loinc: '1759-0',
    name: 'Albumin/Globulin (A/G) Ratio',
    unit: 'Ratio',
    ucum: '1',
    system: 'liver',
    refLow: 1.2,
    refHigh: 2.5,
    aliases: ['albumin/globulin ratio', 'a/g ratio', 'ag ratio', 'albumin globulin ratio'],
    plainExplain: 'Balance between albumin and globulin proteins; ratios <1.0 warrant routine clinician review alongside total protein.',
  },
  urea: {
    key: 'urea',
    loinc: '3094-0',
    name: 'Blood Urea',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'kidneys',
    refLow: 17,
    refHigh: 43,
    aliases: ['blood urea', 'urea', 'serum urea'],
    plainExplain: 'Nitrogen waste product from protein breakdown cleared by the kidneys.',
  },
  chloride: {
    key: 'chloride',
    loinc: '2075-0',
    name: 'Serum Chloride',
    unit: 'mmol/L',
    ucum: 'mmol/L',
    system: 'kidneys',
    refLow: 101,
    refHigh: 109,
    aliases: ['chloride', 'serum chloride'],
    plainExplain: 'Major electrolyte supporting fluid and acid-base balance.',
  },
  phosphorus: {
    key: 'phosphorus',
    loinc: '2777-1',
    name: 'Serum Phosphorus',
    unit: 'mg/dL',
    ucum: 'mg/dL',
    system: 'kidneys',
    refLow: 2.5,
    refHigh: 4.5,
    aliases: ['phosphorus', 'serum phosphorus', 'phosphate'],
    plainExplain: 'Essential mineral for bone health, energy, and kidney regulation.',
  },
  rbc: {
    key: 'rbc',
    loinc: '789-8',
    name: 'RBC Count',
    unit: '10^6/uL',
    ucum: '10*6/uL',
    system: 'blood',
    refLow: 3.8,
    refHigh: 4.8,
    aliases: ['rbc', 'red blood cell count (rbc)', 'red blood cell count', 'total rbc'],
    plainExplain: 'Count of oxygen-carrying red blood cells.',
  },
  pcv: {
    key: 'pcv',
    loinc: '4544-3',
    name: 'Hematocrit (PCV)',
    unit: '%',
    ucum: '%',
    system: 'blood',
    refLow: 36,
    refHigh: 46,
    aliases: ['pcv', 'hematocrit', 'hematocrit (pcv)', 'packed cell volume'],
    plainExplain: 'Percentage of blood volume made up of red blood cells.',
  },
};

export const MARKER_LIST = Object.values(MARKERS);

/**
 * Find canonical marker by raw test name from Indian lab reports
 */
export function normalizeMarkerName(rawName = '') {
  const clean = String(rawName)
    .toLowerCase()
    .replace(/[^a-z0-9()/\-\s+]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!clean) return null;

  // Exact alias pass first
  for (const m of MARKER_LIST) {
    if (m.aliases.includes(clean)) return m;
  }

  // Never let unmapped ratio lines (e.g. "AST/ALT Ratio", "SGOT/SGPT Ratio", "TC/HDL Ratio")
  // overwrite base enzymes/lipids/creatinine via substring fallback.
  const isRatioLine = /\bratio\b|\bast\s*\/\s*alt\b|\bsgot\s*\/\s*sgpt\b|\balt\s*\/\s*ast\b|\burea\s*\/\s*creat|\bbun\s*\/\s*creat|\btc\s*\/\s*hdl\b|\bldl\s*\/\s*hdl\b/.test(clean);
  if (isRatioLine) {
    for (const m of [MARKERS.agRatio, MARKERS.urineAcr]) {
      if (m.aliases.some((a) => clean.includes(a))) return m;
    }
    return null;
  }

  // Substring match (longest alias wins to avoid "hb" matching "hba1c")
  let best = null;
  let bestLen = 0;
  for (const m of MARKER_LIST) {
    for (const alias of m.aliases) {
      if (alias.length >= 3 && clean.includes(alias) && alias.length > bestLen) {
        best = m;
        bestLen = alias.length;
      }
    }
  }
  return best;
}

/**
 * Deterministic UCUM unit conversions to canonical marker unit
 */
export function convertToCanonicalUnit(markerKey, value, rawUnit = '') {
  const num = Number(value);
  if (!Number.isFinite(num)) return { value: num, unit: rawUnit, converted: false };

  const u = String(rawUnit || '').toLowerCase().replace(/\s+/g, '');

  // Glucose mmol/L -> mg/dL
  if (markerKey === 'fastingGlucose' && (u === 'mmol/l' || u === 'mmol')) {
    return { value: round2(num * 18.0182), unit: 'mg/dL', converted: true, originalUnit: rawUnit };
  }

  // Cholesterol / LDL / HDL / Non-HDL mmol/L -> mg/dL
  if (['totalChol', 'ldl', 'hdl'].includes(markerKey) && (u === 'mmol/l' || u === 'mmol')) {
    return { value: round2(num * 38.67), unit: 'mg/dL', converted: true, originalUnit: rawUnit };
  }

  // Triglycerides mmol/L -> mg/dL
  if (markerKey === 'triglycerides' && (u === 'mmol/l' || u === 'mmol')) {
    return { value: round2(num * 88.57), unit: 'mg/dL', converted: true, originalUnit: rawUnit };
  }

  // Creatinine umol/L -> mg/dL
  if (markerKey === 'creatinine' && (u.includes('umol') || u.includes('µmol') || u.includes('μmol'))) {
    return { value: round2(num / 88.4), unit: 'mg/dL', converted: true, originalUnit: rawUnit };
  }

  // Platelets lakhs/cumm or lakhs/uL -> 10^3/uL (e.g., 1.85 lakhs = 185 10^3/uL)
  if (markerKey === 'platelets' && (u.includes('lakh') || u.includes('lac'))) {
    return { value: round2(num * 100), unit: '10^3/uL', converted: true, originalUnit: rawUnit };
  }

  // Platelets raw /cumm (e.g., 185000 -> 185)
  if (markerKey === 'platelets' && num > 10000) {
    return { value: round2(num / 1000), unit: '10^3/uL', converted: true, originalUnit: rawUnit };
  }

  // WBC raw /cumm (e.g., 7400 -> 7.4)
  if (markerKey === 'wbc' && num > 1000) {
    return { value: round2(num / 1000), unit: '10^3/uL', converted: true, originalUnit: rawUnit };
  }

  // Vitamin D nmol/L -> ng/mL
  if (markerKey === 'vitaminD' && u.includes('nmol')) {
    return { value: round2(num / 2.496), unit: 'ng/mL', converted: true, originalUnit: rawUnit };
  }

  const canonical = MARKERS[markerKey];
  return {
    value: num,
    unit: canonical ? canonical.unit : rawUnit,
    converted: false,
  };
}

function round2(n) {
  return Math.round(n * 100) / 100;
}
