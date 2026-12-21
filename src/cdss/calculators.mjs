/**
 * Deterministic Clinical Calculators (0% LLM Arithmetic)
 * Grounded in published formulas: FIB-4, CKD-EPI 2021, HOMA-IR, Non-HDL, TG/HDL,
 * South Asian Metabolic Syndrome Cluster, 7-Day Home BP Avg & 28-Day Wearable Drift.
 */

export function calcFib4({ age, ast, alt, platelets }) {
  if (![age, ast, alt, platelets].every((v) => Number.isFinite(v) && v > 0)) return null;
  const value = (age * ast) / (platelets * Math.sqrt(alt));
  const rounded = Math.round(value * 100) / 100;
  // AASLD age-adjusted rule: cutoff rises from 1.3 to 2.0 for age >= 65 to prevent false positives in older adults
  const lowCutoff = age >= 65 ? 2.0 : 1.3;
  let tier = 'low';
  let label = `Low advanced-fibrosis risk (<${lowCutoff}${age >= 65 ? ', age ≥65 cutoff' : ''})`;
  if (rounded > 2.67) {
    tier = 'high';
    label = 'High advanced-fibrosis risk (>2.67)';
  } else if (rounded >= lowCutoff) {
    tier = 'indeterminate';
    label = `Indeterminate fibrosis risk (${lowCutoff}–2.67)`;
  }
  return {
    value: rounded,
    tier,
    lowCutoff,
    label,
    formula: '(Age × AST) / (Platelets[10³/µL] × √ALT)',
    inputs: { age, ast, alt, platelets, lowCutoff },
  };
}

/**
 * Race-free CKD-EPI 2021 Creatinine Equation (mL/min/1.73m²)
 */
export function calcEgfrCkdEpi2021({ creatinineMgDl, age, sex = 'male' }) {
  if (!Number.isFinite(creatinineMgDl) || creatinineMgDl <= 0 || !Number.isFinite(age) || age <= 0) {
    return null;
  }
  const isFemale = String(sex).toLowerCase() === 'female';
  const kappa = isFemale ? 0.7 : 0.9;
  const alpha = isFemale ? -0.241 : -0.302;
  const sexFactor = isFemale ? 1.012 : 1.0;

  const ratio = creatinineMgDl / kappa;
  const egfr = 142 * Math.pow(Math.min(ratio, 1), alpha) * Math.pow(Math.max(ratio, 1), -1.2) * Math.pow(0.9938, age) * sexFactor;
  const rounded = Math.round(egfr * 10) / 10;

  let stage = 'G1 (Normal or high, ≥90)';
  if (rounded < 15) stage = 'G5 (Kidney failure, <15)';
  else if (rounded < 30) stage = 'G4 (Severely decreased, 15–29)';
  else if (rounded < 45) stage = 'G3b (Moderately–severely decreased, 30–44)';
  else if (rounded < 60) stage = 'G3a (Mildly–moderately decreased, 45–59)';
  else if (rounded < 90) stage = 'G2 (Mildly decreased, 60–89)';

  return {
    value: rounded,
    stage,
    formula: 'CKD-EPI 2021: 142 × min(Scr/κ,1)^α × max(Scr/κ,1)^-1.2 × 0.9938^Age × sex',
    inputs: { creatinineMgDl, age, sex: isFemale ? 'female' : 'male', kappa, alpha, sexFactor },
  };
}

export function calcHomaIr({ fastingGlucoseMgDl, fastingInsulin }) {
  if (!Number.isFinite(fastingGlucoseMgDl) || !Number.isFinite(fastingInsulin) || fastingGlucoseMgDl <= 0 || fastingInsulin <= 0) {
    return null;
  }
  const value = Math.round(((fastingGlucoseMgDl * fastingInsulin) / 405) * 100) / 100;
  let tier = 'sensitive';
  if (value >= 2.9) tier = 'significant-resistance';
  else if (value >= 1.9) tier = 'early-resistance';
  return {
    value,
    tier,
    formula: '(Fasting Glucose[mg/dL] × Fasting Insulin[µIU/mL]) / 405',
    inputs: { fastingGlucoseMgDl, fastingInsulin },
  };
}

export function calcLipidRatios({ totalChol, hdl, triglycerides }) {
  const nonHdl = Number.isFinite(totalChol) && Number.isFinite(hdl) ? Math.round((totalChol - hdl) * 10) / 10 : null;
  const tgHdlRatio = Number.isFinite(triglycerides) && Number.isFinite(hdl) && hdl > 0
    ? Math.round((triglycerides / hdl) * 100) / 100
    : null;
  return { nonHdl, tgHdlRatio };
}

export function calcHomeBpSummary(bpReadings = []) {
  if (!Array.isArray(bpReadings) || bpReadings.length === 0) {
    return { count: 0, latest: null, avg7d: null, crisis: false };
  }
  const sorted = [...bpReadings].sort((a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime());
  const latest = sorted[sorted.length - 1];
  const last7 = sorted.slice(-7);
  const avgSys = Math.round(last7.reduce((s, r) => s + r.sys, 0) / last7.length);
  const avgDia = Math.round(last7.reduce((s, r) => s + r.dia, 0) / last7.length);
  const pulseVals = last7.filter((r) => Number.isFinite(r.pulse));
  const avgPulse = pulseVals.length ? Math.round(pulseVals.reduce((s, r) => s + r.pulse, 0) / pulseVals.length) : null;

  return {
    count: sorted.length,
    sampleCount7d: last7.length,
    latest,
    avg7d: { sys: avgSys, dia: avgDia, pulse: avgPulse },
    crisis: latest.sys >= 180 || latest.dia >= 120,
    readings: sorted.slice(-14),
  };
}

export function calcSouthAsianMetabolicCluster({ triglycerides, hdl, hba1c, fastingGlucose, avgSys, avgDia, waistCm, sex = 'male' }) {
  const isFemale = String(sex).toLowerCase() === 'female';
  const waistCutoff = isFemale ? 80 : 90;
  const hdlCutoff = isFemale ? 50 : 40;

  const flags = [];
  if (Number.isFinite(waistCm) && waistCm >= waistCutoff) {
    flags.push({ name: `Waist ${waistCm} cm (South Asian cutoff ≥${waistCutoff} cm)` });
  }
  if (Number.isFinite(triglycerides) && triglycerides >= 150) {
    flags.push({ name: `Triglycerides ${triglycerides} mg/dL (≥150)` });
  }
  if (Number.isFinite(hdl) && hdl < hdlCutoff) {
    flags.push({ name: `Low HDL ${hdl} mg/dL (<${hdlCutoff})` });
  }
  if ((Number.isFinite(hba1c) && hba1c >= 5.7) || (Number.isFinite(fastingGlucose) && fastingGlucose >= 100)) {
    const label = Number.isFinite(hba1c) && hba1c >= 5.7 ? `HbA1c ${hba1c}% (≥5.7%)` : `FBS ${fastingGlucose} mg/dL (≥100)`;
    flags.push({ name: label });
  }
  if ((Number.isFinite(avgSys) && avgSys >= 130) || (Number.isFinite(avgDia) && avgDia >= 85)) {
    flags.push({ name: `Home BP ${avgSys}/${avgDia} mmHg (≥130/85)` });
  }

  return {
    count: flags.length,
    totalCriteria: 5,
    metabolicSyndrome: flags.length >= 3,
    flags,
  };
}

/**
 * Rolling 28-day baseline vs recent 7-day average + EWMA drift detection (no black-box TimesFM)
 */
export function calcWearableDrift(dailyMetrics = []) {
  if (!Array.isArray(dailyMetrics) || dailyMetrics.length === 0) {
    return null;
  }
  const sorted = [...dailyMetrics].sort((a, b) => a.date.localeCompare(b.date));
  const recent7 = sorted.slice(-7);
  const baseline = sorted.length > 7 ? sorted.slice(-28, -7) : sorted;

  const mean = (arr, key) => {
    const vals = arr.map((r) => r[key]).filter((v) => Number.isFinite(v));
    if (!vals.length) return null;
    return Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10;
  };

  const rhrBase = mean(baseline, 'restingHr');
  const rhr7 = mean(recent7, 'restingHr');
  const rhrDelta = rhrBase !== null && rhr7 !== null ? Math.round((rhr7 - rhrBase) * 10) / 10 : null;

  const stepsBase = mean(baseline, 'steps');
  const steps7 = mean(recent7, 'steps');

  const sleepBase = mean(baseline, 'sleepHours');
  const sleep7 = mean(recent7, 'sleepHours');

  const spo2Vals = recent7.map((r) => r.spo2Min).filter((v) => Number.isFinite(v));
  const spo2Min7 = spo2Vals.length ? Math.min(...spo2Vals) : null;

  return {
    daysCount: sorted.length,
    baselineRhr: rhrBase,
    recentRhr7d: rhr7,
    rhrDelta,
    baselineSteps: stepsBase !== null ? Math.round(stepsBase) : null,
    recentSteps7d: steps7 !== null ? Math.round(steps7) : null,
    baselineSleep: sleepBase,
    recentSleep7d: sleep7,
    spo2Min7d: spo2Min7,
    rhrDriftAlert: rhrDelta !== null && rhrDelta >= 6,
    lowSleepAlert: sleep7 !== null && sleep7 < 6.2,
    lowStepsAlert: steps7 !== null && steps7 < 5500,
    daily: sorted.slice(-28),
  };
}

export function computeAllCalculators(ctx) {
  const { patient, latest, bpReadings, wearableDaily } = ctx;
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const bp = calcHomeBpSummary(bpReadings);
  const wearable = calcWearableDrift(wearableDaily);
  const fib4 = calcFib4({
    age: patient.age,
    ast: val('ast'),
    alt: val('alt'),
    platelets: val('platelets'),
  });
  const egfr = calcEgfrCkdEpi2021({
    creatinineMgDl: val('creatinine'),
    age: patient.age,
    sex: patient.sex,
  });
  const homaIr = calcHomaIr({
    fastingGlucoseMgDl: val('fastingGlucose'),
    fastingInsulin: val('fastingInsulin'),
  });
  const lipids = calcLipidRatios({
    totalChol: val('totalChol'),
    hdl: val('hdl'),
    triglycerides: val('triglycerides'),
  });
  const metabolic = calcSouthAsianMetabolicCluster({
    triglycerides: val('triglycerides'),
    hdl: val('hdl'),
    hba1c: val('hba1c'),
    fastingGlucose: val('fastingGlucose'),
    avgSys: bp.avg7d?.sys ?? null,
    avgDia: bp.avg7d?.dia ?? null,
    waistCm: patient.waistCm,
    sex: patient.sex,
  });

  return { fib4, egfr, homaIr, lipids, metabolic, bp, wearable };
}
