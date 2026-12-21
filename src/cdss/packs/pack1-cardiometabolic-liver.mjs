import crypto from 'node:crypto';

/**
 * Pack 1: Cardio-Metabolic & Hepatology (MASLD / NAFLD, Home HTN, Diabetes, Lipids)
 * Guidelines: INASL, AASLD, RSSDI, AHA/ACC, Indian HTN, CSI
 */
export function evaluatePack1(ctx, calcs) {
  const cards = [];
  const { patient, latest, previous } = ctx;
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const alt = val('alt');
  const ast = val('ast');
  const altPrev = previous.alt ? Number(previous.alt.value) : null;
  const hba1c = val('hba1c');
  const ldl = val('ldl');
  const tg = val('triglycerides');

  // 1. FIB-4 Liver Fibrosis Scoring
  if (calcs.fib4) {
    if (calcs.fib4.value > 2.67) {
      cards.push(card({
        summary: `Elevated FIB-4 Fibrosis Score (${calcs.fib4.value})`,
        indicator: 'warning',
        priority: 'P1',
        organ: 'liver',
        detail: `Calculated FIB-4 is ${calcs.fib4.value} (>2.67 high-risk threshold). Consider hepatology evaluation and transient elastography (FibroScan).`,
        guideline: 'AASLD / INASL MASLD Practice Guidance',
        inputs: calcs.fib4.inputs,
        formula: calcs.fib4.formula,
        doctorAction: 'Schedule FibroScan / elastography & hepatitis B/C screen within 1–2 weeks.',
        patientTranslation: 'Your liver stiffness risk score is elevated. Please book a doctor visit within 1–2 weeks to discuss a painless liver scan (FibroScan).',
        ruleVersion: 'pack1-fib4-v1.0',
      }));
    } else if (calcs.fib4.value >= (calcs.fib4.lowCutoff || 1.3)) {
      cards.push(card({
        summary: `Indeterminate FIB-4 Liver Score (${calcs.fib4.value})`,
        indicator: 'warning',
        priority: 'P2',
        organ: 'liver',
        detail: `FIB-4 is ${calcs.fib4.value} (${calcs.fib4.lowCutoff || 1.3}–2.67 indeterminate zone). Routine blood ALT cannot rule out fibrosis. Discuss FibroScan / Ultrasound.`,
        guideline: 'AASLD / INASL MASLD Guidance (Age-Adjusted)',
        inputs: calcs.fib4.inputs,
        formula: calcs.fib4.formula,
        doctorAction: 'Assess for FibroScan / ultrasound grading + HBsAg / Anti-HCV if untested.',
        patientTranslation: 'Your liver risk score is in the watch zone. A routine follow-up visit in 30–60 days can confirm if a liver scan is helpful.',
        ruleVersion: 'pack1-fib4-v1.1',
      }));
    }
  }

  // 2. ALT/AST > 3× ULN or progressive rise
  const altUln = latest.alt?.refHigh || 45;
  const astUln = latest.ast?.refHigh || 40;
  if ((alt !== null && alt > altUln * 3) || (ast !== null && ast > astUln * 3)) {
    cards.push(card({
      summary: `Marked Transaminase Elevation (ALT ${alt ?? '—'}, AST ${ast ?? '—'} U/L)`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'liver',
      detail: `Liver enzymes exceed 3× upper limit of normal. Review hepatotoxic drugs, alcohol, viral hepatitis & acute steatohepatitis.`,
      guideline: 'INASL / AASLD Hepatotoxicity Threshold',
      inputs: { alt, ast, altUln, astUln },
      formula: 'ALT > 3×ULN OR AST > 3×ULN',
      doctorAction: 'Review statin/herbals/alcohol; repeat LFT + viral serology within 1–2 weeks.',
      patientTranslation: 'Your liver enzymes are significantly above normal. Contact your doctor within 1–2 weeks before changing any medicines.',
      ruleVersion: 'pack1-transaminitis-v1.0',
    }));
  } else if (alt !== null && (alt > altUln || (alt > 33 && altPrev !== null && alt - altPrev >= 10))) {
    const deltaNote = altPrev !== null && alt !== altPrev ? ` (prior ${altPrev} → ${alt} U/L)` : ` (lab ref ≤${altUln} U/L)`;
    cards.push(card({
      summary: `Elevated Liver Enzyme ALT (${alt} U/L)${alt > altUln ? ' — Above Lab Range' : ' — Upward Trend'}`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'liver',
      detail: `ALT is ${alt} U/L${deltaNote}.${patient.ultrasoundNote ? ` Ultrasound: ${patient.ultrasoundNote}` : ' Discuss abdominal ultrasound / FibroScan to evaluate fatty liver.'}`,
      guideline: 'AASLD / INASL South Asian Cutoffs',
      inputs: { altPrev, alt, altUln, ultrasoundNote: patient.ultrasoundNote || 'none' },
      formula: 'ALT > ULN OR (ALT > 33 U/L AND ΔALT ≥ +10 U/L)',
      doctorAction: 'Confirm lifestyle targets (5–10% weight loss, 150 min/wk Zone 2); discuss Abdominal Ultrasound / FibroScan.',
      patientTranslation: `Your liver enzyme (ALT ${alt} U/L) is above the normal lab limit (${altUln} U/L). Regular brisk walks, weight management, and cutting refined carbs strongly help reverse early fatty liver.`,
      ruleVersion: 'pack1-alt-trend-v1.1',
    }));
  }

  // 3. South Asian Metabolic Syndrome Cluster (catches normal-ALT NAFLD)
  if (calcs.metabolic.metabolicSyndrome) {
    cards.push(card({
      summary: `South Asian Metabolic Cluster (${calcs.metabolic.count}/5 Flags Met)`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'metabolic',
      detail: `Metabolic criteria met: ${calcs.metabolic.flags.map((f) => f.name).join(' · ')}. Elevated MASLD & cardiovascular risk even if ALT appears mild.`,
      guideline: 'ICMR / RSSDI / IDF South Asian Criteria',
      inputs: { count: calcs.metabolic.count, flags: calcs.metabolic.flags.map((f) => f.name) },
      formula: 'Count(Waist≥90/80, TG≥150, HDL<40/50, HbA1c≥5.7/FBS≥100, BP≥130/85) ≥ 3',
      doctorAction: 'Discuss Abdominal Ultrasound (if not recent), ApoB / Lp(a) risk refinement, and 90-day lifestyle CarePlan.',
      patientTranslation: `${calcs.metabolic.count} out of 5 key metabolic markers (waist, sugar, fats, BP) are above ideal South Asian targets. Improving them together protects both your liver and heart.`,
      ruleVersion: 'pack1-sa-metabolic-v1.0',
    }));
  }

  // 4. Home BP Monitor Averages & Crisis
  const { bp } = calcs;
  if (bp.crisis) {
    cards.push(card({
      summary: `Hypertensive Crisis Reading (${bp.latest.sys}/${bp.latest.dia} mmHg)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'heart',
      detail: `Latest home BP reading is ${bp.latest.sys}/${bp.latest.dia} mmHg (≥180/120). Re-check after 5 min seated rest; seek urgent same-day care.`,
      guideline: 'AHA/ACC & Indian Hypertension Guidelines',
      inputs: { latestBp: bp.latest },
      formula: 'SYS ≥ 180 OR DIA ≥ 120 mmHg',
      doctorAction: 'Urgent same-day clinical assessment to rule out end-organ damage.',
      patientTranslation: 'Your latest blood pressure reading is dangerously high. Sit quietly for 5 minutes and recheck — if still ≥180/120 or you have chest/head symptoms, seek urgent care today.',
      ruleVersion: 'pack1-bp-crisis-v1.0',
    }));
  } else if (bp.avg7d && (bp.avg7d.sys >= 160 || bp.avg7d.dia >= 100)) {
    cards.push(card({
      summary: `Stage 2 Home Hypertension (7-Day Avg ${bp.avg7d.sys}/${bp.avg7d.dia} mmHg)`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'heart',
      detail: `7-day seated home BP average across ${bp.sampleCount7d} readings is ≥160/100 mmHg. Prompt evaluation & medication titration review needed.`,
      guideline: 'AHA/ACC & Indian HTN Guidelines',
      inputs: { avg7d: bp.avg7d, count: bp.sampleCount7d },
      formula: '7-day mean SYS ≥ 160 OR DIA ≥ 100',
      doctorAction: 'Review within 1–2 weeks; assess adherence, sodium intake, ECG, and Urine ACR.',
      patientTranslation: 'Your 7-day average home blood pressure is persistently high. Book a doctor visit within 1–2 weeks.',
      ruleVersion: 'pack1-bp-stage2-v1.0',
    }));
  } else if (bp.avg7d && (bp.avg7d.sys >= 135 || bp.avg7d.dia >= 85)) {
    cards.push(card({
      summary: `Sustained Home Hypertension (7-Day Avg ${bp.avg7d.sys}/${bp.avg7d.dia} mmHg)`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'heart',
      detail: `Home BP cutoff is lower than clinic (≥135/85 mmHg). Combined with metabolic risk, BP drives heart & silent kidney strain.`,
      guideline: 'AHA/ACC Home BP Thresholds',
      inputs: { avg7d: bp.avg7d, count: bp.sampleCount7d },
      formula: '7-day mean SYS ≥ 135 OR DIA ≥ 85',
      doctorAction: 'Routine review in 30–60 days; discuss 12-lead ECG, Urine ACR, and DASH/low-sodium target.',
      patientTranslation: 'Your average home blood pressure over the past week is above the ideal 135/85 home limit. Bring this log to a routine checkup.',
      ruleVersion: 'pack1-bp-home-v1.0',
    }));
  }

  // 5. Glycemic Status (HbA1c)
  if (hba1c !== null) {
    if (hba1c >= 8.0) {
      cards.push(card({
        summary: `Uncontrolled HbA1c (${hba1c}%)`,
        indicator: 'warning',
        priority: 'P1',
        organ: 'metabolic',
        detail: `HbA1c ≥8.0% indicates sustained hyperglycemia requiring prompt therapy optimization.`,
        guideline: 'ADA / RSSDI Standards of Care',
        inputs: { hba1c, fastingGlucose: val('fastingGlucose') },
        formula: 'HbA1c ≥ 8.0%',
        doctorAction: 'Review glycemic regimen, renal status (eGFR/ACR), and retinal/foot screen within 1–2 weeks.',
        patientTranslation: 'Your 3-month average blood sugar is significantly elevated. See your doctor soon to adjust your plan safely.',
        ruleVersion: 'pack1-hba1c-high-v1.0',
      }));
    } else if (hba1c >= 5.7) {
      const label = hba1c >= 6.5 ? 'Diabetes Range' : 'Prediabetes Range';
      cards.push(card({
        summary: `HbA1c in ${label} (${hba1c}%${previous.hba1c ? `, prior ${previous.hba1c.value}%` : ''})`,
        indicator: 'warning',
        priority: 'P2',
        organ: 'metabolic',
        detail: `HOMA-IR: ${calcs.homaIr ? calcs.homaIr.value : 'N/A'}. Post-meal 15-min walks & weight reduction directly lower HbA1c.`,
        guideline: 'ADA / RSSDI Standards of Care',
        inputs: { hba1c, fastingGlucose: val('fastingGlucose'), homaIr: calcs.homaIr?.value ?? null },
        formula: '5.7% ≤ HbA1c < 8.0%',
        doctorAction: 'Confirm personal HbA1c target, order Urine ACR if missing, and retest in 90 days.',
        patientTranslation: `Your 3-month sugar average (${hba1c}%) is in the ${label.toLowerCase()}. Daily post-dinner walks and fiber-first meals help bring it down steadily.`,
        ruleVersion: 'pack1-hba1c-mod-v1.0',
      }));
    }
  }

  // 6. Severe & Moderate-High Lipids
  if ((ldl !== null && ldl >= 190) || (tg !== null && tg >= 500)) {
    cards.push(card({
      summary: `Severe Dyslipidemia (LDL ${ldl ?? '—'}, TG ${tg ?? '—'} mg/dL)`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'heart',
      detail: `LDL ≥190 mg/dL raises long-term ASCVD risk; Triglycerides ≥500 mg/dL raises acute pancreatitis risk.`,
      guideline: 'AHA/ACC & CSI Lipid Consensus',
      inputs: { ldl, tg, nonHdl: calcs.lipids.nonHdl },
      formula: 'LDL ≥ 190 OR TG ≥ 500 mg/dL',
      doctorAction: 'Prompt lipid-lowering therapy review within 1–2 weeks; check secondary causes (TSH, HbA1c).',
      patientTranslation: 'Your cholesterol or triglyceride level is very high and deserves a doctor visit within 1–2 weeks.',
      ruleVersion: 'pack1-lipids-severe-v1.0',
    }));
  } else if (tg !== null && tg >= 200) {
    cards.push(card({
      summary: `Elevated Triglycerides (${tg} mg/dL${val('vldl') !== null ? `, VLDL ${val('vldl')}` : ''})`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'heart',
      detail: `Triglycerides 200–499 mg/dL (lab ref <150) increase long-term cardiovascular & fatty liver risk. Confirm fasting status (9–12h) and review sugar/refined-carb intake.`,
      guideline: 'AHA/ACC & CSI Lipid Guidelines',
      inputs: { triglycerides: tg, vldl: val('vldl'), hdl: val('hdl'), nonHdl: calcs.lipids.nonHdl },
      formula: '200 ≤ Triglycerides < 500 mg/dL',
      doctorAction: 'Confirm fasting sample; reinforce lifestyle levers & assess overall ASCVD risk (especially if diabetic/prediabetic or age ≥65).',
      patientTranslation: `Your blood fats (triglycerides ${tg} mg/dL) are above the <150 target. Reducing refined carbs, sweets, and fried foods plus daily walking lowers triglycerides effectively.`,
      ruleVersion: 'pack1-tg-mod-v1.0',
    }));
  }

  // 7. Missing ApoB/Lp(a) prompt (info only)
  if (patient.age >= 40 && !latest.apob && !latest.lpa && (calcs.metabolic.count >= 2 || patient.familyHistory?.earlyHeartDisease)) {
    cards.push(card({
      summary: 'Optional Risk Refinement: ApoB & Lp(a) Not On File',
      indicator: 'info',
      priority: 'P3',
      organ: 'heart',
      detail: 'Standard lipid panels miss inherited Lp(a) and total atherogenic particle count (ApoB), both high-yield in South Asians.',
      guideline: 'CSI / AHA/ACC Risk Enhancers',
      inputs: { age: patient.age, familyHistoryEarlyHD: Boolean(patient.familyHistory?.earlyHeartDisease) },
      formula: 'Age ≥ 40 AND (MetabolicFlags ≥ 2 OR FamilyHxEarlyCHD) AND missing ApoB/Lp(a)',
      doctorAction: 'Consider adding one-time Lp(a) & ApoB at next routine draw; discuss CAC score if borderline.',
      patientTranslation: 'Ask your doctor at your next routine checkup whether one-time ApoB and Lp(a) tests make sense for your family history.',
      ruleVersion: 'pack1-apob-prompt-v1.0',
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
      packId: 'pack1-cardiometabolic-liver',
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
