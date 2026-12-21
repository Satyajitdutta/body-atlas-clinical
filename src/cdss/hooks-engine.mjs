import { computeAllCalculators } from './calculators.mjs';
import { evaluatePack1 } from './packs/pack1-cardiometabolic-liver.mjs';
import { evaluatePack2 } from './packs/pack2-nephrology-electrolytes.mjs';
import { evaluatePack3 } from './packs/pack3-endo-hematology.mjs';
import { evaluatePack4 } from './packs/pack4-screening-symptoms.mjs';
import { evaluateOrderSelect, getDrugCatalog } from './packs/pack5-drug-lab-safety.mjs';
import { resolveIndianDrug } from './indian-drug-db.mjs';
import { evaluatePack6, PMH_LABELS, ROS_LABELS } from './packs/pack6-ros-multispecialty.mjs';
import { MARKERS } from '../fhir/loinc-ucum.mjs';

const PRIORITY_RANK = { P0: 0, P1: 1, P2: 2, P3: 3 };
const PRIORITY_META = {
  P0: { level: 'P0', label: 'Immediate / Urgent Care', window: 'Same Day', color: '#DC2626', bg: '#FEF2F2' },
  P1: { level: 'P1', label: 'High Priority Visit', window: 'Within 1–2 Weeks', color: '#EA580C', bg: '#FFF7ED' },
  P2: { level: 'P2', label: 'Routine Review', window: 'Within 30–60 Days', color: '#D97706', bg: '#FFFBEB' },
  P3: { level: 'P3', label: 'Preventive & Monitor', window: 'Retest in 90–180 Days', color: '#0284C7', bg: '#F0F9FF' },
};

const DEPT_BY_KEY = {
  // Hematology
  hemoglobin: 'Hematology', rbc: 'Hematology', pcv: 'Hematology', mcv: 'Hematology',
  wbc: 'Hematology', platelets: 'Hematology', mpv: 'Hematology',
  eosinophils: 'Hematology', aec: 'Hematology', lymphocytes: 'Hematology',
  ferritin: 'Hematology', vitaminB12: 'Hematology',
  // Lipids
  totalChol: 'Lipids & Cardiovascular', ldl: 'Lipids & Cardiovascular', hdl: 'Lipids & Cardiovascular',
  triglycerides: 'Lipids & Cardiovascular', vldl: 'Lipids & Cardiovascular',
  apob: 'Lipids & Cardiovascular', lpa: 'Lipids & Cardiovascular', hsCrp: 'Lipids & Cardiovascular',
  // Liver
  alt: 'Liver & Biliary', ast: 'Liver & Biliary', ggt: 'Liver & Biliary', alp: 'Liver & Biliary',
  bilirubinTotal: 'Liver & Biliary', albumin: 'Liver & Biliary', totalProtein: 'Liver & Biliary',
  globulin: 'Liver & Biliary', agRatio: 'Liver & Biliary',
  // Kidney & Electrolytes
  creatinine: 'Kidney & Electrolytes', egfr: 'Kidney & Electrolytes', urineAcr: 'Kidney & Electrolytes',
  urea: 'Kidney & Electrolytes', uricAcid: 'Kidney & Electrolytes',
  sodium: 'Kidney & Electrolytes', potassium: 'Kidney & Electrolytes', chloride: 'Kidney & Electrolytes',
  calcium: 'Kidney & Electrolytes', phosphorus: 'Kidney & Electrolytes',
  // Thyroid
  tsh: 'Thyroid & Endocrine', freeT4: 'Thyroid & Endocrine', freeT3: 'Thyroid & Endocrine', antiTpo: 'Thyroid & Endocrine',
  // Glycemic & Metabolic
  hba1c: 'Glycemic & Metabolic', fastingGlucose: 'Glycemic & Metabolic', fastingInsulin: 'Glycemic & Metabolic',
  vitaminD: 'Glycemic & Metabolic',
};

const DEPT_ORDER = [
  'Glycemic & Metabolic',
  'Lipids & Cardiovascular',
  'Liver & Biliary',
  'Kidney & Electrolytes',
  'Thyroid & Endocrine',
  'Hematology',
  'Other',
];

function buildClinicalSummary(ctx, cards) {
  const { patient, latest, previous, reports } = ctx;
  const rows = [];
  const abnormalList = [];
  const deptMap = {};

  for (const [key, item] of Object.entries(latest || {})) {
    const meta = MARKERS[key];
    if (!meta) continue;
    const refLow = Number.isFinite(Number(item.refLow)) ? Number(item.refLow) : meta.refLow;
    const refHigh = Number.isFinite(Number(item.refHigh)) ? Number(item.refHigh) : meta.refHigh;
    const val = Number(item.value);
    const flag = val > refHigh ? 'HIGH' : val < refLow ? 'LOW' : 'NORMAL';
    const prev = previous?.[key];
    const delta = prev ? Math.round((val - Number(prev.value)) * 100) / 100 : null;
    const department = DEPT_BY_KEY[key] || 'Other';

    const row = {
      key,
      name: meta.name,
      loinc: meta.loinc,
      value: val,
      unit: item.unit || meta.unit,
      refLow,
      refHigh,
      flag,
      priorValue: prev ? Number(prev.value) : null,
      delta,
      department,
      date: item.date,
    };
    rows.push(row);
    if (flag !== 'NORMAL') abnormalList.push(row);
    if (!deptMap[department]) deptMap[department] = [];
    deptMap[department].push(row);
  }

  // Sort abnormal rows (HIGH first then name), and group departments in clinical order
  abnormalList.sort((a, b) => (a.flag === b.flag ? a.name.localeCompare(b.name) : a.flag === 'HIGH' ? -1 : 1));
  const departments = DEPT_ORDER
    .filter((d) => deptMap[d]?.length)
    .map((name) => ({
      name,
      abnormalCount: deptMap[name].filter((r) => r.flag !== 'NORMAL').length,
      results: deptMap[name].sort((a, b) => a.name.localeCompare(b.name)),
    }));

  const positivePmh = Object.entries(patient.pastHistory || {})
    .filter(([, v]) => Boolean(v))
    .map(([k]) => ({ key: k, label: PMH_LABELS[k] || k }));

  const positiveRos = Object.entries(patient.ros || {})
    .filter(([, v]) => Boolean(v))
    .map(([k]) => ({ key: k, label: ROS_LABELS[k] || k }));

  const latestReport = reports?.length ? reports[reports.length - 1] : null;
  const totalMarkers = rows.length;
  const abnormalCount = abnormalList.length;
  const normalCount = totalMarkers - abnormalCount;
  const p0p1Count = cards.filter((c) => ['P0', 'P1'].includes(c.extension?.priority)).length;

  const topHighlights = abnormalList.slice(0, 4).map((r) => `${r.name} ${r.value} ${r.unit} (${r.flag})`).join(', ');
  const sentence1 = totalMarkers
    ? `${latestReport?.labName || 'Lab report'}${latestReport?.date ? ` (${latestReport.date})` : ''}: ${totalMarkers} markers reviewed — ${abnormalCount} out-of-range${abnormalCount ? ` (${topHighlights}${abnormalList.length > 4 ? `, +${abnormalList.length - 4} more` : ''})` : ''}, ${normalCount} within lab reference range.`
    : 'No verified lab markers on file yet.';
  const sentence2 = `${positiveRos.length ? `${positiveRos.length} positive ROS symptom(s) reported` : 'No additional ROS symptoms checked'}${patient.chiefComplaint ? ` · CC: "${patient.chiefComplaint}"` : ''}${p0p1Count ? ` · ${p0p1Count} urgent/high-priority alert(s) require attention.` : ' · No P0/P1 emergency alerts currently active.'}`;

  return {
    labName: latestReport?.labName || null,
    reportDate: latestReport?.date || null,
    totalMarkers,
    normalCount,
    abnormalCount,
    abnormalList,
    departments,
    positivePmh,
    positiveRos,
    positiveRosCount: positiveRos.length,
    chiefComplaint: patient.chiefComplaint || '',
    allergies: patient.allergies || '',
    overviewText: `${sentence1} ${sentence2}`,
  };
}

export function getCdsServicesDiscovery() {
  return {
    services: [
      {
        hook: 'patient-view',
        id: 'bodyatlas-patient-view',
        title: 'BodyAtlas India Multi-Specialty CDSS (Packs 1–4 & 6)',
        description: 'Evaluates ABDM-aligned FHIR R4 labs, home BP, Samsung Watch baseline drift, and 10-specialty outpatient ROS deterministically with full guideline citations.',
      },
      {
        hook: 'order-select',
        id: 'bodyatlas-order-select',
        title: 'BodyAtlas Prescribing Drug–Lab & Allergy Safety (Pack 5)',
        description: 'Checks proposed medication orders against live eGFR, Urine ACR, K+, ALT/AST, GI-ulcer/bleed risk, Home BP, allergies, and active medications.',
      },
      {
        hook: 'encounter-discharge',
        id: 'bodyatlas-encounter-discharge',
        title: 'BodyAtlas Bidirectional CarePlan Sync',
        description: 'Persists physician-approved FHIR R4 CarePlan targets, follow-up tests, and retest dates directly back into the Patient 3D BodyAtlas.',
      },
    ],
  };
}

/**
 * Evaluates patient-view hook across Packs 1–4 & 6.
 * Computes Max-Severity Triage (P0 > P1 > P2 > P3) — NEVER a blended 0–100 score!
 */
export function evaluatePatientView(ctx) {
  const calcs = computeAllCalculators(ctx);
  const cards = [
    ...evaluatePack1(ctx, calcs),
    ...evaluatePack2(ctx, calcs),
    ...evaluatePack3(ctx, calcs),
    ...evaluatePack4(ctx, calcs),
    ...evaluatePack6(ctx, calcs),
  ].sort((a, b) => PRIORITY_RANK[a.extension.priority] - PRIORITY_RANK[b.extension.priority]);

  // Max-Severity wins
  const highestLevel = cards.reduce((worst, c) => {
    const p = c.extension?.priority || 'P3';
    return PRIORITY_RANK[p] < PRIORITY_RANK[worst] ? p : worst;
  }, 'P3');

  // Map worst priority across all 13 specific body systems (14 with overview)
  const organStatus = {
    liver: 'ok',
    heart: 'ok',
    pancreas: 'ok',
    kidneys: 'ok',
    thyroid: 'ok',
    lungs: 'ok',
    blood: 'ok',
    gi: 'ok',
    ent: 'ok',
    neuro: 'ok',
    msk: 'ok',
    skin: 'ok',
    senior: 'ok',
  };

  const organAlias = {
    liver: 'liver',
    heart: 'heart',
    blood: 'blood',
    metabolic: 'pancreas',
    pancreas: 'pancreas',
    kidneys: 'kidneys',
    thyroid: 'thyroid',
    lungs: 'lungs',
    gi: 'gi',
    stomach: 'gi',
    intestines: 'gi',
    ent: 'ent',
    neuro: 'neuro',
    brain: 'neuro',
    msk: 'msk',
    skin: 'skin',
    senior: 'senior',
  };

  const rankState = { ok: 4, P3: 3, P2: 2, P1: 1, P0: 0 };
  for (const c of cards) {
    const target = organAlias[c.extension?.organ] || 'heart';
    const p = c.extension?.priority || 'P3';
    if (rankState[p] < rankState[organStatus[target]]) {
      organStatus[target] = p;
    }
  }

  return {
    hookInstance: `pv-${Date.now()}`,
    generatedAt: new Date().toISOString(),
    calculators: calcs,
    triage: PRIORITY_META[highestLevel],
    organStatus,
    clinicalSummary: buildClinicalSummary(ctx, cards),
    drugCatalog: getDrugCatalog(),
    cards,
  };
}

export function evaluateOrderSelectHook(ctx, proposedMedication) {
  const calcs = computeAllCalculators(ctx);
  const cards = evaluateOrderSelect(ctx, calcs, proposedMedication);
  const resolvedDrug = resolveIndianDrug(proposedMedication);
  return {
    hookInstance: `os-${Date.now()}`,
    proposedMedication,
    resolvedDrug,
    cards,
  };
}
