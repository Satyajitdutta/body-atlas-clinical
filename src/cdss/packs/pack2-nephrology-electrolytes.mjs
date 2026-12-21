import crypto from 'node:crypto';
import { calcEgfrCkdEpi2021 } from '../calculators.mjs';

/**
 * Pack 2: Nephrology & Critical Electrolytes
 * Guidelines: KDIGO CKD, Indian Society of Nephrology, Panic Lab Safety
 */
export function evaluatePack2(ctx, calcs) {
  const cards = [];
  const { patient, latest, previous } = ctx;
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const k = val('potassium');
  const gluc = val('fastingGlucose');
  const acr = val('urineAcr');
  const egfrNow = calcs.egfr?.value ?? null;

  let egfrDropPct = null;
  if (egfrNow !== null && previous.creatinine) {
    const prevEgfr = calcEgfrCkdEpi2021({
      creatinineMgDl: Number(previous.creatinine.value),
      age: patient.age,
      sex: patient.sex,
    });
    if (prevEgfr && prevEgfr.value > 0) {
      egfrDropPct = Math.round(((prevEgfr.value - egfrNow) / prevEgfr.value) * 1000) / 10;
    }
  }

  // 1. Critical Potassium (P0)
  if (k !== null && (k < 2.8 || k > 6.0)) {
    cards.push(card({
      summary: `CRITICAL Potassium Panic Value (${k} mEq/L)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'kidneys',
      detail: `Serum potassium ${k} mEq/L is outside safe limits (<2.8 or >6.0) — arrhythmia risk. Verify against original report and seek urgent care.`,
      guideline: 'Standard Critical Laboratory Panic Values',
      inputs: { potassium: k },
      formula: 'K+ < 2.8 OR K+ > 6.0 mEq/L',
      doctorAction: 'Immediate same-day repeat stat electrolyte + ECG; rule out pseudohyperkalemia.',
      patientTranslation: 'Your potassium value is in a critical zone. Please verify it against the original PDF and seek urgent medical evaluation today.',
      ruleVersion: 'pack2-k-panic-v1.0',
    }));
  }

  // 2. Critical Glucose (P0)
  if (gluc !== null && (gluc < 55 || gluc > 300)) {
    cards.push(card({
      summary: `CRITICAL Blood Glucose (${gluc} mg/dL)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'metabolic',
      detail: `Glucose ${gluc} mg/dL crosses urgent threshold (<55 hypoglycemia / >300 severe hyperglycemia).`,
      guideline: 'ADA Emergency Glycemic Thresholds',
      inputs: { fastingGlucose: gluc },
      formula: 'Glucose < 55 OR > 300 mg/dL',
      doctorAction: 'Same-day urgent assessment & ketone/hydration check.',
      patientTranslation: 'Your blood sugar reading is critically outside the safe range. Please seek immediate medical advice today.',
      ruleVersion: 'pack2-gluc-panic-v1.0',
    }));
  }

  // 3. eGFR Thresholds & Longitudinal Decline
  if (egfrNow !== null && (egfrNow < 45 || (egfrDropPct !== null && egfrDropPct > 15))) {
    cards.push(card({
      summary: `Significant eGFR Reduction (${egfrNow} mL/min${egfrDropPct !== null ? `, −${egfrDropPct}%` : ''})`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'kidneys',
      detail: `Kidney filtration rate dropped sharply or is <45 mL/min/1.73m². Review NSAIDs, hydration, BP control & nephrotoxic exposures.`,
      guideline: 'KDIGO CKD Evaluation Guidelines',
      inputs: { egfrNow, egfrDropPct, creatinine: val('creatinine') },
      formula: 'eGFR < 45 OR longitudinal decline > 15%',
      doctorAction: 'Repeat creatinine/eGFR + Urine ACR within 1–2 weeks; avoid NSAIDs; consider nephrology.',
      patientTranslation: 'Your estimated kidney filter rate has decreased meaningfully. Book a doctor visit within 1–2 weeks and avoid over-the-counter painkillers (like ibuprofen/diclofenac) until reviewed.',
      ruleVersion: 'pack2-egfr-drop-v1.0',
    }));
  } else if (egfrNow !== null && egfrNow < 60) {
    cards.push(card({
      summary: `Reduced eGFR (${egfrNow} mL/min/1.73m²)`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'kidneys',
      detail: `CKD-EPI 2021 eGFR is below 60 mL/min/1.73m². Confirm persistence over 3 months.`,
      guideline: 'KDIGO CKD Staging',
      inputs: { egfrNow, creatinine: val('creatinine') },
      formula: 'eGFR < 60 mL/min/1.73m²',
      doctorAction: 'Routine review in 30–60 days; check Urine ACR & adjust renally cleared doses.',
      patientTranslation: 'Your estimated kidney filtration rate is mildly reduced. Stay well hydrated and review it at your next doctor visit.',
      ruleVersion: 'pack2-egfr-mod-v1.0',
    }));
  }

  // 4. Urine ACR Early Silent Kidney Leakage
  if (acr !== null && acr >= 30) {
    cards.push(card({
      summary: `Elevated Urine ACR (${acr} mg/g) — Early Kidney Strain`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'kidneys',
      detail: `Urine albumin-to-creatinine ratio ≥30 mg/g detects silent kidney leakage years before creatinine crosses normal lab limits.`,
      guideline: 'KDIGO & ADA Kidney Protection Guidelines',
      inputs: { urineAcr: acr, egfr: egfrNow },
      formula: 'Urine ACR ≥ 30 mg/g',
      doctorAction: 'Confirm with repeat morning spot Urine ACR; optimize BP (<130/80) & evaluate ACEi/ARB or SGLT2i indication.',
      patientTranslation: 'A small amount of protein is appearing in your urine — an early sign that blood pressure or sugar is putting extra load on your kidneys. Good news: caught early, doctors can protect them effectively.',
      ruleVersion: 'pack2-acr-v1.0',
    }));
  } else if (acr === null && ((val('hba1c') !== null && val('hba1c') >= 5.7) || (calcs.bp.avg7d && calcs.bp.avg7d.sys >= 135))) {
    cards.push(card({
      summary: 'Missing Early Kidney Screen: Urine ACR',
      indicator: 'info',
      priority: 'P3',
      organ: 'kidneys',
      detail: 'Elevated HbA1c or home BP warrants annual Urine ACR screening — creatinine alone misses early kidney stress.',
      guideline: 'KDIGO / ADA Standards',
      inputs: { hba1c: val('hba1c'), avgBp: calcs.bp.avg7d },
      formula: '(HbA1c ≥ 5.7% OR 7d SYS ≥ 135) AND missing Urine ACR',
      doctorAction: 'Add morning spot Urine ACR at next lab draw.',
      patientTranslation: 'Ask your doctor about adding a simple Urine ACR test at your next checkup.',
      ruleVersion: 'pack2-acr-missing-v1.0',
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
      packId: 'pack2-nephrology-electrolytes',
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
