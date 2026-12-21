import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { normalizeMarkerName, convertToCanonicalUnit } from '../src/fhir/loinc-ucum.mjs';
import { FhirStore } from '../src/fhir/store.mjs';
import {
  calcFib4,
  calcEgfrCkdEpi2021,
  calcHomaIr,
  calcLipidRatios,
  calcSouthAsianMetabolicCluster,
  calcHomeBpSummary,
  calcWearableDrift,
} from '../src/cdss/calculators.mjs';
import { evaluatePatientView, evaluateOrderSelectHook, getCdsServicesDiscovery } from '../src/cdss/hooks-engine.mjs';
import {
  parseIcd10Payload,
  parsePubMedSummaryPayload,
  buildPubMedQueryForCard,
  suggestIcd10ForPatient,
} from '../src/cdss/evidence-connectors.mjs';
import { buildDeidentifiedPromptContext, setAiConfig, getAiConfig } from '../src/ai/medgemma-client.mjs';
import { parseLabText, parseSamsungHealthCsv } from '../src/cdss/lab-parser.mjs';
import { resolveIndianDrug, parseRxTextToMeds } from '../src/cdss/indian-drug-db.mjs';
import { redactPii, parseDeviceReading, parseVoiceSymptoms, deduplicateLabResults } from '../src/cdss/ingestion-pipeline.mjs';
import { INDIAN_LANGUAGES, ZONE_TITLES_BY_LANG, buildTtsHealthSummary, buildVoiceReply, analyzeFreeformSymptom } from '../src/cdss/indian-languages.mjs';

test('LOINC normalization & Indian lab aliases', () => {
  assert.equal(normalizeMarkerName('SGPT')?.loinc, '1742-6');
  assert.equal(normalizeMarkerName('SGOT (AST)')?.key, 'ast');
  assert.equal(normalizeMarkerName('Haemoglobin')?.key, 'hemoglobin');
  assert.equal(normalizeMarkerName('HbA1c')?.key, 'hba1c');
  assert.equal(normalizeMarkerName('FBS')?.key, 'fastingGlucose');
  assert.equal(normalizeMarkerName('Urine ACR')?.key, 'urineAcr');
});

test('Deterministic UCUM unit conversions', () => {
  const gluc = convertToCanonicalUnit('fastingGlucose', 6.8, 'mmol/L');
  assert.equal(gluc.unit, 'mg/dL');
  assert.ok(gluc.value > 120 && gluc.value < 125);

  const plt = convertToCanonicalUnit('platelets', 1.85, 'lakhs/uL');
  assert.equal(plt.unit, '10^3/uL');
  assert.equal(plt.value, 185);

  const cr = convertToCanonicalUnit('creatinine', 88.4, 'umol/L');
  assert.equal(cr.unit, 'mg/dL');
  assert.equal(cr.value, 1);
});

test('Deterministic clinical calculators (FIB-4, CKD-EPI 2021, HOMA-IR, lipids, metabolic cluster)', () => {
  const fib4 = calcFib4({ age: 50, ast: 60, alt: 49, platelets: 150 });
  // (50 * 60) / (150 * 7) = 3000 / 1050 = 2.86 -> high
  assert.equal(fib4.value, 2.86);
  assert.equal(fib4.tier, 'high');

  const egfrM = calcEgfrCkdEpi2021({ creatinineMgDl: 1.0, age: 41, sex: 'male' });
  const egfrF = calcEgfrCkdEpi2021({ creatinineMgDl: 1.0, age: 41, sex: 'female' });
  assert.ok(egfrM.value > 80 && egfrM.value < 110);
  assert.ok(egfrF.value > 60 && egfrF.value < 90);

  const homa = calcHomaIr({ fastingGlucoseMgDl: 100, fastingInsulin: 16.2 });
  assert.equal(homa.value, 4);
  assert.equal(homa.tier, 'significant-resistance');

  const lip = calcLipidRatios({ totalChol: 225, hdl: 35, triglycerides: 238 });
  assert.equal(lip.nonHdl, 190);
  assert.equal(lip.tgHdlRatio, 6.8);

  const sa = calcSouthAsianMetabolicCluster({
    triglycerides: 190, hdl: 36, hba1c: 5.9, fastingGlucose: 102, avgSys: 138, avgDia: 88, waistCm: 94, sex: 'male',
  });
  assert.equal(sa.count, 5);
  assert.equal(sa.metabolicSyndrome, true);
});

test('Max-Severity triage NEVER hides a critical P0 value behind green labs', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-test-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.addVerifiedLabObservations({
    labName: 'Panic Lab Test',
    date: '2026-12-20',
    results: [{ key: 'potassium', value: 6.3, unit: 'mEq/L', refLow: 3.5, refHigh: 5.1 }],
  });
  const res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P0');
  assert.ok(res.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('Potassium')));
  fs.unlinkSync(tmpFile);
});

test('BP crisis (≥180/120) triggers P0 immediately', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-bp-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.addBpReading({ sys: 186, dia: 122, pulse: 88 });
  const res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P0');
  assert.equal(res.calculators.bp.crisis, true);
  fs.unlinkSync(tmpFile);
});

test('Pack 5 order-select catches NSAID + renal/BP risk, Metformin <30, and Spironolactone + high K+', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-rx-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);

  // Sample patient already has Urine ACR 38 + Home BP ~142/91 -> NSAID should warn
  const nsaid = evaluateOrderSelectHook(store.getPatientContext(), 'Ibuprofen 400mg');
  assert.ok(nsaid.cards.some((c) => c.indicator === 'warning' || c.indicator === 'critical'));

  // Push statin note on mild NAFLD ALT (<3x ULN)
  const statin = evaluateOrderSelectHook(store.getPatientContext(), 'Atorvastatin 20mg');
  assert.ok(statin.cards.some((c) => c.summary.includes('NOT a Contraindication')));

  // Simulate eGFR < 30 & K+ = 5.7
  store.addVerifiedLabObservations({
    labName: 'Renal Check',
    date: '2026-12-20',
    results: [
      { key: 'creatinine', value: 3.1, unit: 'mg/dL', refLow: 0.7, refHigh: 1.3 },
      { key: 'potassium', value: 5.7, unit: 'mEq/L', refLow: 3.5, refHigh: 5.1 },
    ],
  });
  const met = evaluateOrderSelectHook(store.getPatientContext(), 'Metformin 1000mg');
  assert.ok(met.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('CONTRAINDICATED')));

  const spiro = evaluateOrderSelectHook(store.getPatientContext(), 'Spironolactone 25mg');
  assert.ok(spiro.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('Hyperkalemia')));
  fs.unlinkSync(tmpFile);
});

test('Lab text parser & Samsung Health CSV parser', () => {
  const parsedLab = parseLabText('SGPT (ALT) 74 U/L 0-45\nFasting Glucose 6.5 mmol/L 3.9-5.5\nPlatelets 1.6 lakhs/uL 1.5-4.1');
  assert.equal(parsedLab.count, 3);
  assert.ok(parsedLab.results.find((r) => r.key === 'alt')?.outOfRange);
  assert.ok(parsedLab.results.find((r) => r.key === 'fastingGlucose')?.converted);
  assert.equal(parsedLab.results.find((r) => r.key === 'platelets')?.value, 160);

  const csv = 'com.samsung.health.daily_summary,v1\ndate,resting_heart_rate,step_count,sleep_hours,spo2\n2026-12-19,75,4500,5.8,92\n2026-12-20,76,4200,5.5,91';
  const watch = parseSamsungHealthCsv(csv);
  assert.equal(watch.rows.length, 2);
  assert.equal(watch.rows[1].restingHr, 76);
  assert.equal(watch.rows[1].spo2Min, 91);
});

test('Bidirectional CarePlan sign-off persists into FHIR R4 Bundle & CDS Hooks discovery', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-cp-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.saveDoctorCarePlan({
    signedBy: 'Dr. Sidharth Pani',
    bpTarget: '< 130/80 mmHg',
    hba1cTarget: '< 6.0%',
    retestDays: 90,
    approvedTests: ['FibroScan'],
    doctorNote: 'Walk 15 min post dinner.',
  });
  const bundle = store.getBundle();
  const cp = bundle.entry.find((e) => e.resource.resourceType === 'CarePlan');
  assert.ok(cp);
  assert.equal(cp.resource.author.display, 'Dr. Sidharth Pani');
  assert.equal(getCdsServicesDiscovery().services.length, 3);
  fs.unlinkSync(tmpFile);
});

test('Multi-column Indian lab PDF formats, two-line splits & patient header detection', () => {
  const messy = [
    'Dr Lal PathLabs - Patient Report',
    'Patient Name : Mr. Karthik Rao   Age: 38 Yrs / Male',
    'SGPT (ALT)   Serum   Photometry   74.2   H   U/L   0 - 45',
    'HbA1c (HPLC)',
    '6.4 % 4.0-5.6',
    'LDL Cholesterol - Direct   Serum   158   mg/dL   0 - 100',
    'Serum Creatinine   0.92   mg/dL   0.7 - 1.3',
  ].join('\n');

  const parsed = parseLabText(messy);
  assert.equal(parsed.patientHeader.name, 'Karthik Rao');
  assert.equal(parsed.patientHeader.age, 38);
  assert.equal(parsed.patientHeader.sex, 'male');
  assert.equal(parsed.patientHeader.labName, 'Dr Lal PathLabs');
  assert.equal(parsed.count, 4);
  assert.equal(parsed.results.find((r) => r.key === 'alt')?.value, 74.2);
  assert.equal(parsed.results.find((r) => r.key === 'hba1c')?.value, 6.4);
  assert.equal(parsed.results.find((r) => r.key === 'ldl')?.value, 158);
  assert.equal(parsed.results.find((r) => r.key === 'creatinine')?.value, 0.92);
});

test('replaceWithUserReport clears hardcoded demo patient (Aarav Sharma) completely', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-rep-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.replaceWithUserReport({
    patientName: 'Satyajit Dutta',
    age: 39,
    sex: 'male',
    labName: 'Apollo Diagnostics',
    date: '2026-12-20',
    results: [
      { key: 'alt', value: 28, unit: 'U/L', refLow: 0, refHigh: 45 },
      { key: 'hba1c', value: 5.2, unit: '%', refLow: 4.0, refHigh: 5.6 },
    ],
  });
  const ctx = store.getPatientContext();
  assert.equal(ctx.patient.name, 'Satyajit Dutta');
  assert.equal(ctx.reports.length, 1);
  assert.equal(ctx.bpReadings.length, 0);
  assert.equal(ctx.wearableDaily.length, 0);
  assert.equal(ctx.medications.length, 0);
  assert.equal(ctx.patient.ultrasoundNote, '');
  fs.unlinkSync(tmpFile);
});

test('Healthians Smart Report 3.0 multi-line Method/Machine parsing & full auto-profile extraction', () => {
  const healthiansSample = [
    'Healthians Smart Report 3.0',
    'Booking ID : 20996109497',
    'Sample Collection Date : 28/Oct/2026',
    'Patient Name : Meera Nair',
    'Age/Gender : 70Y 0M 0D /Female',
    '23.94 Body Mass Index   5\'1" Height (ft/in)   59 Weight (kgs.)',
    'Hba1c (Glycosylated Hemoglobin)',
    'Method: HPLC',
    'Machine: TOSOH G11',
    '5.70 % 4.2 - 5.7',
    'Aspartate Aminotransferase (AST/SGOT)',
    'Method: IFCC',
    'Machine: Beckman Coulter AU 5800',
    '20.00 U/L 3 - 35',
    'Alanine Aminotransferase (ALT/SGPT)',
    'Method: IFCC',
    'Machine: Beckman Coulter AU 5800',
    '9 U/L 3 - 35',
    'Serum Triglycerides',
    'Method: Enzymatic',
    'Machine: Beckman Coulter AU 5800',
    '262.0 mg/dl 0 - 150',
    'Eosinophils',
    'Method: Flow-Cytometry DHSS',
    '12.4 % 1 - 6',
    'Absolute Eosinophil Count (AEC)',
    'Method: Calculated',
    '0.95 10^3/uL 0.02 - 0.5',
    '1. HbA1c may be falsely low in diabetics with hemolytic disease.',
  ].join('\n');

  const p = parseLabText(healthiansSample);
  assert.equal(p.patientHeader.name, 'Meera Nair');
  assert.equal(p.patientHeader.age, 70);
  assert.equal(p.patientHeader.sex, 'female');
  assert.equal(p.patientHeader.labName, 'Healthians Labs');
  assert.equal(p.patientHeader.reportDate, '2026-10-28');
  assert.equal(p.patientHeader.orderId, '20996109497');
  assert.equal(p.patientHeader.weightKg, 59);
  assert.equal(p.patientHeader.heightCm, 155);
  assert.equal(p.results.find((r) => r.key === 'hba1c')?.value, 5.7);
  assert.equal(p.results.find((r) => r.key === 'ast')?.value, 20);
  assert.equal(p.results.find((r) => r.key === 'alt')?.value, 9);
  assert.equal(p.results.find((r) => r.key === 'triglycerides')?.value, 262);
  assert.equal(p.results.find((r) => r.key === 'eosinophils')?.value, 12.4);
  assert.equal(p.results.find((r) => r.key === 'aec')?.value, 0.95);
});

test('Age >= 65 FIB-4 threshold prevents false liver alarm while flagging Eosinophilia & TG 262', () => {
  const fib4 = calcFib4({ age: 70, ast: 20, alt: 9, platelets: 236 });
  assert.equal(fib4.value, 1.98);
  assert.equal(fib4.lowCutoff, 2.0);
  assert.equal(fib4.tier, 'low');

  const tmpFile = path.join(os.tmpdir(), `bodyatlas-meera-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.replaceWithUserReport({
    patientName: 'Meera Nair',
    age: 70,
    sex: 'female',
    labName: 'Healthians Labs',
    date: '2026-10-28',
    results: [
      { key: 'ast', value: 20, unit: 'U/L', refLow: 3, refHigh: 35 },
      { key: 'alt', value: 9, unit: 'U/L', refLow: 3, refHigh: 35 },
      { key: 'platelets', value: 236, unit: '10^3/uL', refLow: 150, refHigh: 410 },
      { key: 'triglycerides', value: 262, unit: 'mg/dL', refLow: 0, refHigh: 150 },
      { key: 'hba1c', value: 5.7, unit: '%', refLow: 4.2, refHigh: 5.7 },
      { key: 'eosinophils', value: 12.4, unit: '%', refLow: 1, refHigh: 6 },
      { key: 'aec', value: 0.95, unit: '10^3/uL', refLow: 0.02, refHigh: 0.5 },
    ],
  });
  const res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P2');
  assert.ok(!res.cards.some((c) => c.summary.includes('FIB-4'))); // No false liver alarm at age 70!
  assert.ok(res.cards.some((c) => c.summary.includes('Eosinophilia')));
  assert.ok(res.cards.some((c) => c.summary.includes('Elevated Triglycerides')));
  assert.ok(res.cards.some((c) => c.summary.includes('Prediabetes')));
  fs.unlinkSync(tmpFile);
});

test('3D Pain Pin persists as FHIR R4 Observation (LOINC 72514-3) & triggers P0/P1 safety cards', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-pin-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);

  const chestPin = store.addPainPin({
    structureName: 'Left Pectoralis / Chest Wall',
    organId: 'heart',
    layer: 'muscles',
    position: { x: 0.14, y: 0.55, z: 0.25 },
    severity: 8,
    painType: 'Pressure / tightness',
    duration: 'Started today',
    note: 'Felt walking uphill',
  });
  const lumpPin = store.addPainPin({
    structureName: 'Right Neck / Thyroid Region',
    organId: 'thyroid',
    layer: 'skin',
    position: { x: -0.05, y: 1.25, z: 0.2 },
    severity: 3,
    painType: 'Lump / swelling',
    duration: '2+ weeks',
  });

  const bundle = store.getBundle();
  const obs = bundle.entry.filter((e) => e.resource.resourceType === 'Observation' && e.resource.code?.coding?.[0]?.code === '72514-3');
  assert.equal(obs.length, 2);

  const res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P0'); // Severe chest pressure >= 7 -> P0
  assert.ok(res.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('Chest')));
  assert.ok(res.cards.some((c) => c.extension.priority === 'P1' && c.summary.includes('Lump')));

  assert.equal(store.deletePainPin(chestPin.id), true);
  assert.equal(store.deletePainPin(lumpPin.id), true);
  assert.equal(store.getPatientContext().painPins.length, 0);
  fs.unlinkSync(tmpFile);
});

test('Pack 6 10-specialty ROS rules: GI bleed P0, stroke P0, ENT P1, allergy+eosinophilia P2, MSK P2, 70F DEXA P3', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-ros-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.replaceWithUserReport({
    patientName: 'Meera Nair',
    age: 70,
    sex: 'female',
    labName: 'Healthians Labs',
    date: '2026-10-28',
    results: [
      { key: 'triglycerides', value: 262, unit: 'mg/dL', refLow: 0, refHigh: 150 },
      { key: 'vldl', value: 52.4, unit: 'mg/dL', refLow: 0, refHigh: 30 },
      { key: 'eosinophils', value: 12.4, unit: '%', refLow: 1, refHigh: 6 },
      { key: 'aec', value: 0.95, unit: '10^3/uL', refLow: 0.02, refHigh: 0.5 },
      { key: 'lymphocytes', value: 18.7, unit: '%', refLow: 20, refHigh: 40 },
      { key: 'mpv', value: 12.1, unit: 'fL', refLow: 7, refHigh: 9 },
      { key: 'agRatio', value: 0.88, unit: 'Ratio', refLow: 1.2, refHigh: 2.5 },
    ],
  });

  // Base 70F check: DEXA P3 card + clinicalSummary abnormal list
  let res = evaluatePatientView(store.getPatientContext());
  assert.ok(res.cards.some((c) => c.extension.priority === 'P3' && c.summary.includes('DEXA')));
  assert.equal(res.clinicalSummary.totalMarkers, 7);
  assert.equal(res.clinicalSummary.abnormalCount, 7);
  assert.equal(res.clinicalSummary.normalCount, 0);
  const abnKeys = res.clinicalSummary.abnormalList.map((r) => r.key).sort();
  assert.deepEqual(abnKeys, ['aec', 'agRatio', 'eosinophils', 'lymphocytes', 'mpv', 'triglycerides', 'vldl']);

  // P2 Sinusitis + Eosinophilia cross-link + MSK morning stiffness
  store.updateSymptomsAndProfile({
    chiefComplaint: 'Morning knee stiffness & sneezing',
    allergies: 'Ibuprofen rash',
    pastHistory: { gerdUlcer: true },
    ros: { chronicSinusAllergy: true, morningJointStiffness30m: true },
  });
  res = evaluatePatientView(store.getPatientContext());
  assert.ok(res.cards.some((c) => c.extension.priority === 'P2' && c.summary.includes('Eosinophilia Match')));
  assert.ok(res.cards.some((c) => c.extension.priority === 'P2' && c.summary.includes('Joint / Rheumatology')));
  assert.equal(res.organStatus.ent, 'P2');
  assert.equal(res.organStatus.msk, 'P2');

  // Pack 5: Allergy P0 + GI ulcer P1 on Ibuprofen
  const rx = evaluateOrderSelectHook(store.getPatientContext(), 'Ibuprofen 400mg');
  assert.ok(rx.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('ALLERGY ALERT')));
  assert.ok(rx.cards.some((c) => c.extension.priority === 'P1' && c.summary.includes('GI Ulcer')));

  // FHIR Bundle contains AllergyIntolerance & Condition resources
  const bundle = store.getBundle();
  assert.ok(bundle.entry.some((e) => e.resource.resourceType === 'AllergyIntolerance'));
  assert.ok(bundle.entry.some((e) => e.resource.resourceType === 'Condition' && e.resource.code.text.includes('GERD')));
  assert.ok(bundle.entry.some((e) => e.resource.resourceType === 'Condition' && e.resource.code.text.includes('Chronic sinus')));

  // P1 ENT oral ulcer / dysphagia
  store.updateSymptomsAndProfile({ ros: { oralUlcer2Wks: true, dysphagiaSwallowing: true } });
  res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P1');
  assert.ok(res.cards.some((c) => c.extension.priority === 'P1' && c.summary.includes('ENT / Swallowing')));

  // P0 GI bleed & NSAID contraindication
  store.updateSymptomsAndProfile({ ros: { melenaVomitingBlood: true } });
  res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P0');
  assert.ok(res.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('GI Bleed')));
  const rxBleed = evaluateOrderSelectHook(store.getPatientContext(), 'Diclofenac 50mg');
  assert.ok(rxBleed.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('CONTRAINDICATED (GI Bleed)')));

  // P0 Stroke FAST
  store.updateSymptomsAndProfile({ ros: { melenaVomitingBlood: false, suddenWeaknessSpeech: true } });
  res = evaluatePatientView(store.getPatientContext());
  assert.equal(res.triage.level, 'P0');
  assert.ok(res.cards.some((c) => c.extension.priority === 'P0' && c.summary.includes('Neurological')));

  fs.unlinkSync(tmpFile);
});

test('Evidence connectors: ICD-10 & PubMed parsers, query builder, and Meera Nair candidate codes', () => {
  // Pure NLM ICD-10 parser
  const icdParsed = parseIcd10Payload([12, ['D72.1', 'E78.1'], null, [['D72.1', 'Eosinophilia'], ['E78.1', 'Pure hyperglyceridemia']]], 'eosinophilia');
  assert.equal(icdParsed.mode, 'live');
  assert.equal(icdParsed.total, 12);
  assert.deepEqual(icdParsed.results, [
    { code: 'D72.1', name: 'Eosinophilia' },
    { code: 'E78.1', name: 'Pure hyperglyceridemia' },
  ]);

  // Pure NCBI PubMed parser
  const pmParsed = parsePubMedSummaryPayload(
    { esearchresult: { count: '42', idlist: ['12345678'] } },
    {
      result: {
        12345678: {
          title: 'Evaluation of Eosinophilia in Older Adults.',
          fulljournalname: 'Journal of Clinical Hematology',
          pubdate: '2025 Jan',
          authors: [{ name: 'Smith A' }, { name: 'Patel R' }, { name: 'Kim J' }, { name: 'Lee D' }],
          articleids: [{ idtype: 'doi', value: '10.1000/test' }],
        },
      },
    },
    'eosinophilia elderly',
  );
  assert.equal(pmParsed.total, 42);
  assert.equal(pmParsed.results.length, 1);
  assert.equal(pmParsed.results[0].pmid, '12345678');
  assert.equal(pmParsed.results[0].url, 'https://pubmed.ncbi.nlm.nih.gov/12345678/');
  assert.equal(pmParsed.results[0].authors, 'Smith A, Patel R, Kim J et al.');

  // Focused PubMed query builder
  assert.ok(buildPubMedQueryForCard({ summary: 'Eosinophilia Detected (Eos 12.4%)' }).includes('eosinophilia'));
  assert.ok(buildPubMedQueryForCard({ summary: 'Elevated Triglycerides (262 mg/dL)' }).includes('hypertriglyceridemia'));
  assert.ok(buildPubMedQueryForCard({ summary: 'Senior Women Preventive Panel: DEXA' }).includes('osteoporosis'));

  // Candidate ICD-10 mapping on Meera Nair profile
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-icd-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  store.replaceWithUserReport({
    patientName: 'Meera Nair',
    age: 70,
    sex: 'female',
    labName: 'Healthians Labs',
    date: '2026-10-28',
    results: [
      { key: 'eosinophils', value: 12.4, unit: '%', refLow: 1, refHigh: 6 },
      { key: 'aec', value: 0.95, unit: '10^3/uL', refLow: 0.02, refHigh: 0.5 },
      { key: 'triglycerides', value: 262, unit: 'mg/dL', refLow: 0, refHigh: 150 },
      { key: 'hdl', value: 43.2, unit: 'mg/dL', refLow: 40, refHigh: 100 },
      { key: 'hba1c', value: 5.7, unit: '%', refLow: 4.2, refHigh: 5.7 },
      { key: 'agRatio', value: 0.88, unit: 'Ratio', refLow: 1.2, refHigh: 2.5 },
    ],
  });
  const ctx = store.getPatientContext();
  const res = evaluatePatientView(ctx);
  const codes = suggestIcd10ForPatient(ctx, res).map((x) => x.code);
  assert.ok(codes.includes('D72.1'));   // Eosinophilia
  assert.ok(codes.includes('E78.1'));   // Pure hyperglyceridemia
  assert.ok(codes.includes('R73.03'));  // Prediabetes
  assert.ok(codes.includes('E88.810')); // Metabolic syndrome
  assert.ok(codes.includes('R77.8'));   // Low A/G ratio
  fs.unlinkSync(tmpFile);
});

test('MedGemma Colab client strips all DPDP PII and validates remote endpoint URLs', () => {
  const ctx = {
    patient: {
      name: 'Meera Nair',
      initials: 'MN',
      abhaId: 'Lab Order #20996109497',
      age: 70,
      sex: 'female',
      weightKg: 59,
      waistCm: null,
      pastHistory: { gerdUlcer: true },
      ros: { chronicSinusAllergy: true },
    },
    latest: {
      triglycerides: { key: 'triglycerides', value: 262, unit: 'mg/dL', refLow: 0, refHigh: 150 },
      eosinophils: { key: 'eosinophils', value: 12.4, unit: '%', refLow: 1, refHigh: 6 },
    },
    painPins: [{ structureName: 'Right Knee', painType: 'Dull ache', severity: 5, duration: '2+ weeks' }],
  };
  const evalResult = {
    triage: { level: 'P2', label: 'Routine Review' },
    cards: [{ summary: 'Eosinophilia Detected', extension: { priority: 'P2', organ: 'blood', patientTranslation: 'High eosinophils.' } }],
  };

  const { prompt, deidentifiedData } = buildDeidentifiedPromptContext({ organ: 'overview', question: 'What should I ask?', ctx, evalResult });
  // Must NEVER leak PII
  assert.ok(!prompt.includes('Meera Nair'));
  assert.ok(!prompt.includes('20996109497'));
  assert.ok(!/\bMN\b/.test(prompt));
  assert.equal(deidentifiedData.name, undefined);
  assert.equal(deidentifiedData.abhaId, undefined);
  // Must preserve clinical context
  assert.ok(prompt.includes('70y female'));
  assert.ok(prompt.includes('262 mg/dL'));
  assert.ok(prompt.includes('Eosinophilia Detected'));
  assert.ok(prompt.includes('GERD / Peptic Ulcer'));

  // Endpoint config validation
  const remote = setAiConfig({ endpointUrl: 'https://test-tunnel.trycloudflare.com/' });
  assert.equal(remote.endpointUrl, 'https://test-tunnel.trycloudflare.com');
  assert.equal(remote.isRemote, true);
  assert.throws(() => setAiConfig({ endpointUrl: 'javascript:alert(1)' }));
  const reset = setAiConfig({ endpointUrl: '' });
  assert.equal(reset.isRemote, false);
  assert.equal(getAiConfig().providerType, 'local-ollama');
});


test('Indian Brand-to-Generic Drug DB & Pack 5 safety rules + WHO ICD-10/SNOMED CT', () => {
  const zerodol = resolveIndianDrug('Zerodol SP');
  assert.equal(zerodol.matchedByBrand, true);
  assert.equal(zerodol.class, 'nsaid');

  const tmpFile = path.join(os.tmpdir(), `bodyatlas-brand-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);
  // Sample patient has Urine ACR 38 + Home BP ~142/91 -> Zerodol SP (aceclofenac NSAID) must trigger warning
  const nsaidCheck = evaluateOrderSelectHook(store.getPatientContext(), 'Zerodol SP');
  assert.equal(nsaidCheck.resolvedDrug.matchedByBrand, true);
  assert.ok(nsaidCheck.cards.some((c) => c.indicator === 'warning' || c.indicator === 'critical'));

  // WHO ICD-10 & SNOMED CT codes attached
  const evalRes = evaluatePatientView(store.getPatientContext());
  const codes = suggestIcd10ForPatient(store.getPatientContext(), evalRes);
  assert.ok(codes.some((c) => c.whoIcd10 && c.snomedCt));

  const rxMeds = parseRxTextToMeds('Telma 40 OD\nAtorva 20 HS\nZerodol SP BD');
  assert.equal(rxMeds.length, 3);
  assert.equal(rxMeds[0].generic, 'telmisartan');
  fs.unlinkSync(tmpFile);
});

test('DPDP PII Redaction, Omron BP OCR, Hinglish Voice-to-ROS, and LOINC Deduplication', () => {
  const raw = 'Patient Name: Meera Nair\nMobile: +91 98765 43210\nABHA: 1234-5678-9012-34\nHbA1c 6.2 %';
  const redacted = redactPii(raw);
  assert.ok(!redacted.includes('Meera Nair'));
  assert.ok(!redacted.includes('98765'));
  assert.ok(!redacted.includes('1234-5678'));
  assert.ok(redacted.includes('HbA1c 6.2 %'));

  const bpOcr = parseDeviceReading('OMRON SYS 144 DIA 92 PULSE 76');
  assert.equal(bpOcr.deviceType, 'bp_monitor');
  assert.equal(bpOcr.values.sys, 144);
  assert.equal(bpOcr.values.dia, 92);

  const voice = parseVoiceSymptoms('Mujhe seene mein dard aur pet mein jalan hai, saans phool raha hai');
  assert.equal(voice.rosUpdates.chestPain, true);
  assert.equal(voice.rosUpdates.heartburn, true);
  assert.equal(voice.rosUpdates.dyspnea, true);
  assert.equal(voice.primaryZone, 'chest_heart');

  const existing = [{ key: 'hba1c', loinc: '4548-4', date: '2026-12-20', value: 6.1 }];
  const incoming = [
    { key: 'hba1c', loinc: '4548-4', value: 6.1 },
    { key: 'triglycerides', loinc: '2571-8', value: 210 },
  ];
  const dedup = deduplicateLabResults(existing, incoming, '2026-12-20');
  assert.equal(dedup.duplicatesSkipped, 1);
  assert.equal(dedup.unique.length, 1);
});

test('Zero-Login Doctor QR + PIN lifecycle, Audit Log, Rx Pushback, Health Connect & Profile Switch', () => {
  const tmpFile = path.join(os.tmpdir(), `bodyatlas-pilot-${Date.now()}.json`);
  const store = new FhirStore(tmpFile);

  // 1. Create QR + PIN session
  const session = store.createShareSession({ scopes: { shareLabs: true, shareVitals: true }, ttlMinutes: 60 });
  assert.equal(session.pin.length, 4);
  assert.equal(session.shortCode.length, 6);

  // Wrong PIN fails
  assert.throws(() => store.unlockShareSession({ shortCode: session.shortCode, pin: '0000' }));

  // Correct PIN unlocks & writes audit log
  const unlocked = store.unlockShareSession({ shortCode: session.shortCode, pin: session.pin });
  assert.ok(store.validateOpdToken(unlocked.opdToken));

  // 2. Doctor 10-second Rx pushback
  const pb = store.saveDoctorPushback({
    sessionId: session.sessionId,
    rxText: 'Telma 40 OD\nAtorva 20 HS',
    orderedTests: ['HbA1c', 'Urine ACR'],
    lifestyleNudges: ['15-min post-dinner walk'],
    followupDays: 30,
  });
  assert.equal(pb.extractedMedications.length, 2);
  assert.ok(store.getLatestPushback());

  // 3. Revoke session immediately invalidates token
  store.revokeShareSession(session.sessionId);
  assert.equal(store.validateOpdToken(unlocked.opdToken), null);
  const actions = store.getAuditLogs().map((l) => l.action);
  assert.ok(actions.includes('qr_created'));
  assert.ok(actions.includes('brief_viewed'));
  assert.ok(actions.includes('rx_pushed'));
  assert.ok(actions.includes('session_revoked'));

  // 4. Health Connect batch vitals deduplication
  const batch1 = store.ingestVitalsBatch([
    { metricType: 'bp', sys: 134, dia: 84, pulse: 72, recordedAt: '2026-12-21T08:00:00Z' },
    { metricType: 'heart_rate', value: 72, recordedAt: '2026-12-21T08:00:00Z' },
  ]);
  assert.equal(batch1.bpAdded, 1);
  const batch2 = store.ingestVitalsBatch([
    { metricType: 'bp', sys: 134, dia: 84, pulse: 72, recordedAt: '2026-12-21T08:00:00Z' },
  ]);
  assert.equal(batch2.duplicatesSkipped, 1);

  // 5. Family profile switcher
  store.switchFamilyProfile('self');
  assert.equal(store.getPatientContext().patient.name, 'Vikram Nair');
  store.switchFamilyProfile('mom');
  assert.equal(store.getFamilyProfiles().activeProfileKey, 'mom');
  assert.notEqual(store.getPatientContext().patient.name, 'Vikram Nair');

  fs.unlinkSync(tmpFile);
});


test('Pan-India Google STT/TTS Languages (13 languages), Multilingual Voice ROS, and TTS Summaries', () => {
  assert.equal(INDIAN_LANGUAGES.length, 13);
  const bcpCodes = INDIAN_LANGUAGES.map((l) => l.bcp47);
  for (const code of ['en-IN', 'hi-IN', 'bn-IN', 'te-IN', 'mr-IN', 'ta-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'pa-IN', 'or-IN', 'as-IN', 'ur-IN']) {
    assert.ok(bcpCodes.includes(code), `Missing ${code}`);
  }

  // Zone titles localized for every language
  for (const lang of INDIAN_LANGUAGES) {
    assert.ok(ZONE_TITLES_BY_LANG.chest_heart[lang.code], `Missing chest_heart title for ${lang.code}`);
  }

  // Multilingual STT symptom parsing (Tamil, Telugu, Bengali, Marathi, Kannada)
  assert.equal(parseVoiceSymptoms('நெஞ்சு வலி மற்றும் காய்ச்சல்').rosUpdates.chestPain, true);
  assert.equal(parseVoiceSymptoms('gunde noppi and jwaram').rosUpdates.fever, true);
  assert.equal(parseVoiceSymptoms('বুকে ব্যথা আর জ্বর').rosUpdates.chestPain, true);
  assert.equal(parseVoiceSymptoms('छातीत दुखत आहे आणि ताप').rosUpdates.fever, true);
  assert.equal(parseVoiceSymptoms('ಎದೆ ನೋವು ಮತ್ತು ಜ್ವರ').rosUpdates.chestPain, true);

  // TTS summary generation
  const taTts = buildTtsHealthSummary({ triageLevel: 'P2', patientName: 'Meera Nair', cardsCount: 3, langCode: 'ta' });
  assert.ok(taTts.includes('வணக்கம்') && taTts.includes('Meera Nair'));
  const bnTts = buildTtsHealthSummary({ triageLevel: 'P2', patientName: 'Meera Nair', cardsCount: 3, langCode: 'bn' });
  assert.ok(bnTts.includes('নমস্কার'));

  // Speech-to-Speech reply generation
  const hiReply = buildVoiceReply({ matched: [{ label: 'Chest pain' }], triageLevel: 'P0', langCode: 'hi' });
  assert.ok(hiReply.includes('1') && hiReply.includes('डॉक्टर'));
  const teEmpty = buildVoiceReply({ matched: [], triageLevel: 'P2', langCode: 'te' });
  assert.ok(teEmpty.includes('నమస్కారం'));

  // Free-form natural speech (not limited to fixed ROS keywords)
  const free = analyzeFreeformSymptom({
    transcript: 'mere pet ke dahine taraf rib cage ke neeche dard hai',
    matched: [],
    evalResult: {
      triage: { level: 'P2' },
      cards: [{ summary: 'Elevated Liver Enzyme ALT (68 U/L)', extension: { organ: 'liver' } }],
    },
    langCode: 'hi',
  });
  assert.equal(free.organ, 'liver');
  assert.ok(free.reply.includes('Elevated Liver Enzyme ALT'));
});


test('Ratio lines (AST/ALT Ratio, SGOT/SGPT Ratio, TC/HDL Ratio) never overwrite base ALT/AST/HDL', () => {
  assert.equal(normalizeMarkerName('SGOT / SGPT Ratio'), null);
  assert.equal(normalizeMarkerName('AST/ALT Ratio'), null);
  assert.equal(normalizeMarkerName('BUN / Creatinine Ratio'), null);
  assert.equal(normalizeMarkerName('Albumin/Globulin Ratio')?.key, 'agRatio');
  assert.equal(normalizeMarkerName('Microalbumin/Creatinine Ratio')?.key, 'urineAcr');

  const parsed = parseLabText('SGPT (ALT) 32 U/L 0-45\nSGOT / SGPT Ratio 0.89 0.7-1.4\nPlatelets 240 10^3/uL 150-410');
  assert.equal(parsed.results.find((r) => r.key === 'alt')?.value, 32);
});
