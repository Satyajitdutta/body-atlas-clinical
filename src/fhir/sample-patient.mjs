/**
 * Realistic anonymized Indian sample patient (FHIR R4 ABDM-aligned)
 * Demonstrates longitudinal lab drift, home BP hypertension, Samsung Watch RHR shift,
 * and active medications for Pack 5 order-select safety hooks.
 */

export function createSampleStore() {
  const today = new Date();
  const daysAgo = (d) => {
    const dt = new Date(today);
    dt.setDate(dt.getDate() - d);
    return dt.toISOString().slice(0, 10);
  };

  const reportOldDate = daysAgo(182);
  const reportNewDate = daysAgo(4);

  // Build 14 days of realistic home BP readings (recent 7-day avg ~142/91 mmHg)
  const bpPairs = [
    [134, 86, 68], [136, 87, 67], [133, 85, 69], [138, 88, 70], [135, 86, 68], [139, 89, 71], [137, 88, 70],
    [141, 90, 73], [144, 92, 74], [139, 89, 72], [145, 93, 76], [142, 91, 75], [140, 90, 74], [143, 92, 76],
  ];
  const bpReadings = bpPairs.map(([sys, dia, pulse], idx) => ({
    id: `bp-${idx + 1}`,
    measuredAt: `${daysAgo(13 - idx)}T08:15:00+05:30`,
    sys,
    dia,
    pulse,
    posture: 'seated-rest-5m',
    source: 'home-cuff-ocr',
  }));

  // Build 28 days of Samsung Watch daily summary (last 7 days show RHR creep 66->75 & fewer steps)
  const wearableDaily = Array.from({ length: 28 }, (_, i) => {
    const dayOffset = 27 - i;
    const recent = dayOffset < 7;
    return {
      date: daysAgo(dayOffset),
      restingHr: recent ? 73 + (i % 4) : 65 + (i % 3),
      steps: recent ? 4300 + (i % 3) * 350 : 7900 + (i % 4) * 500,
      sleepHours: recent ? 5.6 + (i % 2) * 0.4 : 7.0 + (i % 3) * 0.25,
      spo2Min: recent ? 92 + (i % 2) : 95 + (i % 2),
      source: 'samsung-health-export',
    };
  });

  return {
    patient: {
      id: 'pat-aarav-001',
      name: 'Aarav Sharma',
      initials: 'AS',
      abhaId: '91-4821-7390-1124',
      age: 41,
      sex: 'male',
      waistCm: 96,
      weightKg: 81.5,
      heightCm: 173,
      ultrasoundNote: 'Grade 2 Diffuse Hepatic Steatosis (Fatty Liver) — progression from Grade 1 six months prior.',
      lastRetestDate: reportNewDate,
      familyHistory: {
        earlyHeartDisease: true,
        diabetes: true,
        thyroid: false,
        cancerColonBreast: false,
      },
      symptoms: {
        chestPain: false,
        severeBreathlessness: false,
        unexplainedWeightLoss: false,
        giBleeding: false,
        persistentCough3Wks: false,
        neckLump: false,
        snoringFatigue: true,
      },
      smokingStatus: 'never',
      alcoholUnitsPerWeek: 2,
    },
    reports: [
      {
        id: 'rep-2026-h1',
        date: reportOldDate,
        labName: 'Dr Lal PathLabs (Demo)',
        sourceType: 'pdf-verified',
        notes: 'Routine Executive Package — Baseline',
        results: [
          { key: 'alt', value: 54, unit: 'U/L', refLow: 0, refHigh: 45, page: 2, verified: true },
          { key: 'ast', value: 42, unit: 'U/L', refLow: 0, refHigh: 40, page: 2, verified: true },
          { key: 'ggt', value: 58, unit: 'U/L', refLow: 0, refHigh: 55, page: 2, verified: true },
          { key: 'bilirubinTotal', value: 0.8, unit: 'mg/dL', refLow: 0.1, refHigh: 1.2, page: 2, verified: true },
          { key: 'platelets', value: 210, unit: '10^3/uL', refLow: 150, refHigh: 410, page: 1, verified: true },
          { key: 'hemoglobin', value: 14.3, unit: 'g/dL', refLow: 13.0, refHigh: 17.0, page: 1, verified: true },
          { key: 'mcv', value: 87, unit: 'fL', refLow: 80, refHigh: 100, page: 1, verified: true },
          { key: 'wbc', value: 6.8, unit: '10^3/uL', refLow: 4.0, refHigh: 11.0, page: 1, verified: true },
          { key: 'hba1c', value: 5.8, unit: '%', refLow: 4.0, refHigh: 5.6, page: 3, verified: true },
          { key: 'fastingGlucose', value: 104, unit: 'mg/dL', refLow: 70, refHigh: 99, page: 3, verified: true },
          { key: 'fastingInsulin', value: 13.2, unit: 'uIU/mL', refLow: 2.6, refHigh: 24.9, page: 3, verified: true },
          { key: 'totalChol', value: 212, unit: 'mg/dL', refLow: 0, refHigh: 200, page: 4, verified: true },
          { key: 'ldl', value: 136, unit: 'mg/dL', refLow: 0, refHigh: 100, page: 4, verified: true },
          { key: 'hdl', value: 38, unit: 'mg/dL', refLow: 40, refHigh: 100, page: 4, verified: true },
          { key: 'triglycerides', value: 195, unit: 'mg/dL', refLow: 0, refHigh: 150, page: 4, verified: true },
          { key: 'creatinine', value: 0.94, unit: 'mg/dL', refLow: 0.7, refHigh: 1.3, page: 5, verified: true },
          { key: 'potassium', value: 4.3, unit: 'mEq/L', refLow: 3.5, refHigh: 5.1, page: 5, verified: true },
          { key: 'sodium', value: 140, unit: 'mEq/L', refLow: 136, refHigh: 145, page: 5, verified: true },
          { key: 'tsh', value: 4.2, unit: 'mIU/L', refLow: 0.4, refHigh: 4.5, page: 6, verified: true },
          { key: 'vitaminD', value: 22, unit: 'ng/mL', refLow: 30, refHigh: 100, page: 6, verified: true },
          { key: 'vitaminB12', value: 340, unit: 'pg/mL', refLow: 211, refHigh: 911, page: 6, verified: true },
        ],
      },
      {
        id: 'rep-2026-h2',
        date: reportNewDate,
        labName: 'Thyrocare Aarogyam (Demo)',
        sourceType: 'pdf-verified',
        notes: '6-Month Follow-Up Panel + Urine Microalbumin',
        results: [
          { key: 'alt', value: 68, unit: 'U/L', refLow: 0, refHigh: 45, page: 2, verified: true },
          { key: 'ast', value: 52, unit: 'U/L', refLow: 0, refHigh: 40, page: 2, verified: true },
          { key: 'ggt', value: 74, unit: 'U/L', refLow: 0, refHigh: 55, page: 2, verified: true },
          { key: 'alp', value: 98, unit: 'U/L', refLow: 40, refHigh: 129, page: 2, verified: true },
          { key: 'bilirubinTotal', value: 0.9, unit: 'mg/dL', refLow: 0.1, refHigh: 1.2, page: 2, verified: true },
          { key: 'albumin', value: 4.3, unit: 'g/dL', refLow: 3.5, refHigh: 5.2, page: 2, verified: true },
          { key: 'platelets', value: 185, unit: '10^3/uL', refLow: 150, refHigh: 410, page: 1, verified: true },
          { key: 'hemoglobin', value: 13.8, unit: 'g/dL', refLow: 13.0, refHigh: 17.0, page: 1, verified: true },
          { key: 'mcv', value: 86, unit: 'fL', refLow: 80, refHigh: 100, page: 1, verified: true },
          { key: 'wbc', value: 7.4, unit: '10^3/uL', refLow: 4.0, refHigh: 11.0, page: 1, verified: true },
          { key: 'ferritin', value: 215, unit: 'ng/mL', refLow: 30, refHigh: 400, page: 1, verified: true },
          { key: 'hba1c', value: 6.2, unit: '%', refLow: 4.0, refHigh: 5.6, page: 3, verified: true },
          { key: 'fastingGlucose', value: 116, unit: 'mg/dL', refLow: 70, refHigh: 99, page: 3, verified: true },
          { key: 'fastingInsulin', value: 16.5, unit: 'uIU/mL', refLow: 2.6, refHigh: 24.9, page: 3, verified: true },
          { key: 'totalChol', value: 225, unit: 'mg/dL', refLow: 0, refHigh: 200, page: 4, verified: true },
          { key: 'ldl', value: 142, unit: 'mg/dL', refLow: 0, refHigh: 100, page: 4, verified: true },
          { key: 'hdl', value: 35, unit: 'mg/dL', refLow: 40, refHigh: 100, page: 4, verified: true },
          { key: 'triglycerides', value: 238, unit: 'mg/dL', refLow: 0, refHigh: 150, page: 4, verified: true },
          { key: 'hsCrp', value: 2.8, unit: 'mg/L', refLow: 0, refHigh: 3.0, page: 4, verified: true },
          { key: 'creatinine', value: 1.06, unit: 'mg/dL', refLow: 0.7, refHigh: 1.3, page: 5, verified: true },
          { key: 'urineAcr', value: 38, unit: 'mg/g', refLow: 0, refHigh: 30, page: 5, verified: true },
          { key: 'potassium', value: 4.4, unit: 'mEq/L', refLow: 3.5, refHigh: 5.1, page: 5, verified: true },
          { key: 'sodium', value: 139, unit: 'mEq/L', refLow: 136, refHigh: 145, page: 5, verified: true },
          { key: 'calcium', value: 9.4, unit: 'mg/dL', refLow: 8.5, refHigh: 10.5, page: 5, verified: true },
          { key: 'tsh', value: 5.6, unit: 'mIU/L', refLow: 0.4, refHigh: 4.5, page: 6, verified: true },
          { key: 'vitaminD', value: 18, unit: 'ng/mL', refLow: 30, refHigh: 100, page: 6, verified: true },
          { key: 'vitaminB12', value: 295, unit: 'pg/mL', refLow: 211, refHigh: 911, page: 6, verified: true },
        ],
      },
    ],
    bpReadings,
    wearableDaily,
    medications: [
      { id: 'med-1', name: 'Atorvastatin 10mg', generic: 'atorvastatin', class: 'statin', dose: '10 mg OD night', status: 'active', startedAt: reportOldDate },
      { id: 'med-2', name: 'Metformin 500mg', generic: 'metformin', class: 'biguanide', dose: '500 mg OD dinner', status: 'active', startedAt: reportOldDate },
    ],
    carePlan: null,
  };
}
