import crypto from 'node:crypto';

/**
 * Pack 4: Pulmonology, Non-Blood Red Flags, Wearable Drift & Preventive Screening
 * Guidelines: USPSTF, ICMR Screening, GOLD/GINA
 * NEVER claims cancer detection from routine blood tests.
 */
export function evaluatePack4(ctx, calcs) {
  const cards = [];
  const { patient } = ctx;
  const s = patient.symptoms || {};
  const w = calcs.wearable;

  // 1. Acute Emergency Symptoms (P0)
  if (s.chestPain || s.severeBreathlessness) {
    cards.push(card({
      summary: 'URGENT Symptom Red Flag Reported',
      indicator: 'critical',
      priority: 'P0',
      organ: 'heart',
      detail: 'Chest pressure or severe breathlessness requires immediate emergency evaluation (ECG + Troponin). Blood reports/watches cannot rule out acute heart or lung events.',
      guideline: 'Emergency Triage Protocol',
      inputs: { chestPain: Boolean(s.chestPain), severeBreathlessness: Boolean(s.severeBreathlessness) },
      formula: 'chestPain == true OR severeBreathlessness == true',
      doctorAction: 'Direct to ER / immediate 12-lead ECG & cardiac workup.',
      patientTranslation: 'You reported an urgent symptom (chest pain or severe breathlessness). Seek emergency medical care immediately.',
      ruleVersion: 'pack4-acute-sym-v1.0',
    }));
  }

  // 2. Constitutional Non-Blood Red Flags (P1) — never labeled "cancer"
  if (s.unexplainedWeightLoss || s.giBleeding || s.persistentCough3Wks) {
    const triggers = [];
    if (s.unexplainedWeightLoss) triggers.push('unexplained weight loss >5%');
    if (s.giBleeding) triggers.push('blood in stool/urine');
    if (s.persistentCough3Wks) triggers.push('cough >3 weeks');
    cards.push(card({
      summary: `Non-Blood Clinical Red Flag: ${triggers.join(', ')}`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'lungs',
      detail: 'These symptoms require clinical exam / targeted imaging regardless of normal routine blood panels.',
      guideline: 'Primary Care Red-Flag Triage (ICMR / NICE)',
      inputs: { triggers },
      formula: 'unexplainedWeightLoss OR giBleeding OR persistentCough3Wks',
      doctorAction: 'Book physical evaluation within 1–2 weeks (e.g., CXR/spirometry for cough, GI/urology eval for bleeding).',
      patientTranslation: 'You checked an important symptom that routine blood tests cannot explain. Please see a doctor within 1–2 weeks for a proper checkup.',
      ruleVersion: 'pack4-constitutional-v1.0',
    }));
  }

  // 3. Wearable SpO2 & Sleep Apnea Screening Prompt
  if (w && w.spo2Min7d !== null && w.spo2Min7d < 90) {
    cards.push(card({
      summary: `Low Oxygen Saturation Logged (SpO2 ${w.spo2Min7d}%)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'lungs',
      detail: 'Verify with a medical-grade fingertip pulse oximeter immediately. Sustained resting SpO2 <90% requires urgent care.',
      guideline: 'Pulmonary Oxygenation Safety Cutoff',
      inputs: { spo2Min7d: w.spo2Min7d },
      formula: 'verified/logged SpO2 < 90%',
      doctorAction: 'Confirm with fingertip oximeter; urgent review if confirmed <92%.',
      patientTranslation: 'A very low oxygen reading was recorded. Double-check right away with a fingertip oximeter and seek urgent care if still low.',
      ruleVersion: 'pack4-spo2-crit-v1.0',
    }));
  } else if (s.snoringFatigue && (calcs.bp.avg7d?.sys >= 130 || (w && w.spo2Min7d !== null && w.spo2Min7d <= 93))) {
    cards.push(card({
      summary: 'Sleep Apnea Screening Prompt (Snoring + HTN / Overnight SpO2 Dips)',
      indicator: 'warning',
      priority: 'P2',
      organ: 'lungs',
      detail: `Snoring/fatigue paired with elevated BP${w?.spo2Min7d ? ` and watch min SpO2 ${w.spo2Min7d}%` : ''} is a major hidden driver of resistant BP & fatty liver.`,
      guideline: 'AASM / Indian OSA Screening Criteria',
      inputs: { snoringFatigue: true, avgBp: calcs.bp.avg7d, spo2Min7d: w?.spo2Min7d ?? null },
      formula: 'snoringFatigue AND (BP ≥ 130/85 OR watch min SpO2 ≤ 93%)',
      doctorAction: 'Consider STOP-BANG score & Home Sleep Study (polysomnography).',
      patientTranslation: 'Snoring plus daytime tiredness and higher blood pressure can point to sleep apnea. Ask your doctor if a simple home sleep test makes sense.',
      ruleVersion: 'pack4-osa-v1.0',
    }));
  }

  // 4. Rolling 28-Day Wearable Baseline Drift (EWMA/Mean Shift — transparent, no TimesFM)
  if (w && w.rhrDriftAlert) {
    cards.push(card({
      summary: `Samsung Watch Drift: Resting HR +${w.rhrDelta} bpm vs 28-Day Baseline`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'heart',
      detail: `7-day avg Resting HR rose from ${w.baselineRhr} → ${w.recentRhr7d} bpm${w.lowSleepAlert ? `, sleep dropped to ${w.recentSleep7d} h` : ''}${w.lowStepsAlert ? `, steps down to ${w.recentSteps7d}/day` : ''}. Wellness drift prompt — not diagnostic.`,
      guideline: 'Rolling 28-Day Personal Baseline Shift',
      inputs: { baselineRhr: w.baselineRhr, recentRhr7d: w.recentRhr7d, recentSleep7d: w.recentSleep7d, recentSteps7d: w.recentSteps7d },
      formula: 'RHR_7d − RHR_baseline28d ≥ +6 bpm',
      doctorAction: 'Correlate with stress, infection, thyroid shift, anemia, or uncontrolled BP.',
      patientTranslation: 'Your smartwatch shows your resting heart rate is higher than your usual monthly baseline this week, alongside lower sleep/activity. Focus on recovery and mention it if it persists.',
      ruleVersion: 'pack4-watch-drift-v1.0',
    }));
  }

  // 4.5. Patient-Pinpointed 3D Pain / Issue Markers (from interactive 3D BodyAtlas)
  for (const pin of (ctx.painPins || [])) {
    const site = String(pin.structureName || '').toLowerCase();
    const isChestHeart = /heart|chest|sternum|pectoral|thorax|left rib/.test(site) || pin.organId === 'heart';
    const isSeverePressureOrSharp = /pressure|tight|sharp/i.test(pin.painType || '') && pin.severity >= 7;
    const isLump = /lump|swelling/i.test(pin.painType || '');

    if (isChestHeart && isSeverePressureOrSharp) {
      cards.push(card({
        summary: `URGENT 3D Pain Pin: ${pin.structureName} (${pin.painType}, ${pin.severity}/10)`,
        indicator: 'critical',
        priority: 'P0',
        organ: 'heart',
        detail: `Patient pinpointed severe ${pin.painType.toLowerCase()} (${pin.severity}/10, ${pin.duration}) at ${pin.structureName}.${pin.note ? ` Note: "${pin.note}"` : ''}`,
        guideline: 'Emergency Acute Chest Pain Protocol',
        inputs: { structureName: pin.structureName, severity: pin.severity, painType: pin.painType, duration: pin.duration },
        formula: 'Chest/Heart site AND (Pressure OR Sharp) AND severity ≥ 7/10',
        doctorAction: 'Immediate same-day ER / 12-lead ECG & Troponin assessment.',
        patientTranslation: 'Severe chest pressure or sharp pain needs emergency medical care right away — do not wait for a routine visit.',
        ruleVersion: 'pack4-pin-chest-v1.0',
      }));
    } else if (isLump) {
      cards.push(card({
        summary: `3D Pinpoint Lump/Swelling: ${pin.structureName} (${pin.severity}/10)`,
        indicator: 'warning',
        priority: 'P1',
        organ: pin.organId || 'lungs',
        detail: `Patient marked a lump or swelling (${pin.duration}) at ${pin.structureName}.${pin.note ? ` Note: "${pin.note}"` : ''} Routine blood tests cannot evaluate masses.`,
        guideline: 'Primary Care Physical Exam & Targeted Imaging',
        inputs: { structureName: pin.structureName, severity: pin.severity, painType: pin.painType, duration: pin.duration },
        formula: 'painPin.painType == Lump/swelling',
        doctorAction: 'Schedule hands-on physical exam & targeted ultrasound/imaging within 1–2 weeks.',
        patientTranslation: 'You marked a lump or swelling. Please have a doctor examine it in person within 1–2 weeks.',
        ruleVersion: 'pack4-pin-lump-v1.0',
      }));
    } else if (pin.severity >= 6 || /week|month/i.test(pin.duration || '')) {
      cards.push(card({
        summary: `3D Pain Location: ${pin.structureName} (${pin.painType}, ${pin.severity}/10)`,
        indicator: 'warning',
        priority: 'P2',
        organ: pin.organId || 'liver',
        detail: `Patient pinpointed ${pin.painType.toLowerCase()} (${pin.severity}/10, ${pin.duration}) on ${pin.layer} layer at ${pin.structureName}.${pin.note ? ` Note: "${pin.note}"` : ''}`,
        guideline: 'Patient-Reported Anatomical Site Summary',
        inputs: { structureName: pin.structureName, layer: pin.layer, severity: pin.severity, painType: pin.painType, duration: pin.duration },
        formula: 'severity ≥ 6/10 OR duration ≥ 1 week',
        doctorAction: 'Perform focused physical exam of marked region during consult.',
        patientTranslation: 'Your exact pain location is saved for your doctor to examine at your upcoming visit.',
        ruleVersion: 'pack4-pin-site-v1.0',
      }));
    }
  }

  // 5. Preventive Screening Reminders (P3 Info — honest age/sex schedule)
  const reminders = [];
  if (patient.age >= 45) reminders.push('Colorectal screening (FIT / colonoscopy discussion)');
  if (patient.sex === 'female' && patient.age >= 25) reminders.push('Cervical screening (Pap / HPV)');
  if (patient.sex === 'female' && patient.age >= 40) reminders.push('Breast screening (mammogram discussion)');
  reminders.push('One-time Hepatitis B (HBsAg) & Hepatitis C screen if never done');
  reminders.push('90-day cardio-metabolic lab retest (HbA1c, LFT, Lipids, Urine ACR)');

  cards.push(card({
    summary: `Preventive Screening & 90-Day Retest Schedule (${reminders.length} Items)`,
    indicator: 'info',
    priority: 'P3',
    organ: 'lungs',
    detail: `Routine blood tests cannot screen for solid tumors or plaque. Suggested guideline schedule: ${reminders.join(' · ')}.`,
    guideline: 'USPSTF & ICMR Preventive Guidelines',
    inputs: { age: patient.age, sex: patient.sex },
    formula: 'Age/Sex Preventive Schedule Lookup',
    doctorAction: 'Review due preventive screens & set 90-day retest date in CarePlan.',
    patientTranslation: 'Stay ahead with age-appropriate preventive checks and a 90-day lab retest to confirm your progress.',
    ruleVersion: 'pack4-preventive-v1.0',
  }));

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
      packId: 'pack4-screening-symptoms',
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
