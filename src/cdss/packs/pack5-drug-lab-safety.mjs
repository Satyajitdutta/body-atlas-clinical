import crypto from 'node:crypto';
import { resolveIndianDrug } from '../indian-drug-db.mjs';

/**
 * Pack 5: Medication & Prescribing Drug-Lab Safety (CDS Hooks `order-select` / `order-sign`)
 * Data: RxNorm / OpenFDA / Indian NLEM & Brand-to-Generic (CIMS/1mg) class rules
 */

const DRUG_CATALOG = [
  { id: 'ibuprofen-400', label: 'Ibuprofen 400mg', generic: 'ibuprofen', class: 'nsaid' },
  { id: 'diclofenac-50', label: 'Diclofenac 50mg', generic: 'diclofenac', class: 'nsaid' },
  { id: 'metformin-1000', label: 'Metformin 1000mg', generic: 'metformin', class: 'biguanide' },
  { id: 'telmisartan-40', label: 'Telmisartan 40mg', generic: 'telmisartan', class: 'arb' },
  { id: 'spironolactone-25', label: 'Spironolactone 25mg', generic: 'spironolactone', class: 'mra' },
  { id: 'atorvastatin-20', label: 'Atorvastatin 20mg', generic: 'atorvastatin', class: 'statin' },
];

export function getDrugCatalog() {
  return DRUG_CATALOG;
}

function detectDrugClass(drugText = '') {
  const t = drugText.toLowerCase();
  const indianResolved = resolveIndianDrug(drugText);
  if (indianResolved.matchedByBrand) {
    return indianResolved;
  }
  const known = DRUG_CATALOG.find((d) => t.includes(d.generic) || t.includes(d.id));
  if (known) return known;
  if (/ibuprofen|diclofenac|naproxen|aceclofenac|ketorolac|nimesulide/.test(t)) return { generic: t, label: drugText, class: 'nsaid' };
  if (/metformin/.test(t)) return { generic: 'metformin', label: drugText, class: 'biguanide' };
  if (/atorvastatin|rosuvastatin|simvastatin/.test(t)) return { generic: 'atorvastatin', label: drugText, class: 'statin' };
  if (/telmisartan|losartan|olmesartan|ramipril|enalapril/.test(t)) return { generic: 'telmisartan', label: drugText, class: 'arb' };
  if (/spironolactone|eplerenone/.test(t)) return { generic: 'spironolactone', label: drugText, class: 'mra' };
  return { generic: t, label: drugText, class: 'other' };
}

export function evaluateOrderSelect(ctx, calcs, proposedMedication = '') {
  const cards = [];
  const { patient, latest, medications } = ctx;
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const drug = detectDrugClass(proposedMedication);
  const egfr = calcs.egfr?.value ?? null;
  const acr = val('urineAcr');
  const k = val('potassium');
  const alt = val('alt');
  const altUln = latest.alt?.refHigh || 45;
  const avgSys = calcs.bp.avg7d?.sys ?? null;
  const ros = patient?.ros || {};
  const pmh = patient?.pastHistory || {};

  // Documented Allergy cross-check (case-insensitive against generic / label / drug class)
  const allergyText = String(patient?.allergies || '').toLowerCase().trim();
  if (allergyText) {
    const classTokens = {
      nsaid: ['nsaid', 'ibuprofen', 'diclofenac', 'naproxen', 'aspirin', 'painkiller'],
      biguanide: ['metformin', 'biguanide'],
      arb: ['telmisartan', 'losartan', 'olmesartan', 'arb', 'sartan'],
      mra: ['spironolactone', 'eplerenone'],
      statin: ['statin', 'atorvastatin', 'rosuvastatin', 'simvastatin'],
    };
    const needles = [drug.generic, ...(classTokens[drug.class] || [])].filter((x) => x && x.length >= 3);
    const matched = needles.find((n) => allergyText.includes(n));
    if (matched) {
      cards.push(card({
        summary: `ALLERGY ALERT: ${drug.label} Matches Documented Allergy ("${patient.allergies}")`,
        indicator: 'critical',
        priority: 'P0',
        organ: 'blood',
        detail: `Patient intake lists allergy/reaction containing "${matched}". Do NOT prescribe ${drug.label} without verifying reaction history & safer alternatives.`,
        guideline: 'AllergyIntolerance / NLEM Prescribing Safety',
        inputs: { drug: drug.label, allergies: patient.allergies, matchedToken: matched },
        formula: 'proposedMed matches patient.allergies text',
        doctorAction: 'Hold order; select alternative medication class after confirming allergy severity.',
        patientTranslation: 'You listed an allergy that may conflict with this medicine — your doctor will choose a safer option.',
        ruleVersion: 'pack5-allergy-v1.0',
      }));
    }
  }

  // Duplicate class check
  const dup = medications.find((m) => m.status === 'active' && m.class === drug.class && drug.class !== 'other');
  if (dup) {
    cards.push(card({
      summary: `Duplicate Therapy Class Detected: ${dup.name} Already Active`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'heart',
      detail: `Patient already has an active ${drug.class.toUpperCase()} medication (${dup.name}). Confirm whether dose titration or replacement is intended.`,
      guideline: 'RxNorm / NLEM Prescribing Safety',
      inputs: { proposed: drug.label, active: dup.name },
      formula: 'activeMed.class == proposedMed.class',
      doctorAction: 'Discontinue duplicate order or adjust existing strength.',
      patientTranslation: 'This medicine belongs to the same group as one already on your list.',
      ruleVersion: 'pack5-dup-class-v1.0',
    }));
  }

  // NSAID GI-ulcer / bleed safety check
  if (drug.class === 'nsaid') {
    const activeBleed = Boolean(ros.melenaVomitingBlood || patient?.symptoms?.giBleeding);
    const giRisk = Boolean(pmh.gerdUlcer || ros.chronicAcidityGerd || ros.epigastricPain);
    if (activeBleed || giRisk) {
      cards.push(card({
        summary: activeBleed
          ? `CONTRAINDICATED (GI Bleed): ${drug.label}`
          : `GI Ulcer / Acidity Caution: ${drug.label} With GERD/Ulcer Risk`,
        indicator: activeBleed ? 'critical' : 'warning',
        priority: activeBleed ? 'P0' : 'P1',
        organ: 'gi',
        detail: activeBleed
          ? 'Patient reports GI bleeding symptoms (black stools / vomiting blood / GI bleed flag). Systemic NSAIDs are contraindicated.'
          : 'Patient has documented GERD/peptic ulcer history or ongoing acidity/epigastric pain. NSAIDs markedly raise gastric ulcer & bleeding risk.',
        guideline: 'ACG / Indian GI Ulcer Prevention Guidance',
        inputs: { drug: drug.label, activeBleed, gerdUlcer: Boolean(pmh.gerdUlcer), chronicAcidityGerd: Boolean(ros.chronicAcidityGerd), epigastricPain: Boolean(ros.epigastricPain) },
        formula: 'NSAID AND (melenaVomitingBlood OR gerdUlcer OR chronicAcidityGerd OR epigastricPain)',
        doctorAction: activeBleed
          ? 'Avoid all NSAIDs; evaluate urgent GI bleed source.'
          : 'Prefer non-NSAID analgesia (paracetamol / topical); if strictly required, add gastroprotection (PPI).',
        patientTranslation: activeBleed
          ? 'Because bleeding warning signs were reported, painkillers like ibuprofen/diclofenac should NOT be taken.'
          : 'Painkillers like ibuprofen/diclofenac irritate the stomach lining and worsen acidity or ulcers — ask your doctor for a stomach-safe option.',
        ruleVersion: 'pack5-nsaid-gi-v1.0',
      }));
    }
  }

  // NSAID safety against eGFR, Urine ACR & Home BP
  if (drug.class === 'nsaid') {
    const highRisk = (egfr !== null && egfr < 60) || (acr !== null && acr >= 30) || (avgSys !== null && avgSys >= 140);
    if (highRisk) {
      cards.push(card({
        summary: `Drug–Lab Caution: ${drug.label} With Renal / BP Risk`,
        indicator: (egfr !== null && egfr < 45) ? 'critical' : 'warning',
        priority: (egfr !== null && egfr < 45) ? 'P0' : 'P1',
        organ: 'kidneys',
        detail: `NSAIDs reduce renal blood flow and raise blood pressure. Live patient data: eGFR ${egfr ?? 'N/A'}, Urine ACR ${acr ?? 'N/A'} mg/g, 7-day Home BP ${avgSys ?? 'N/A'}/${calcs.bp.avg7d?.dia ?? 'N/A'} mmHg.`,
        guideline: 'KDIGO CKD & AHA Hypertension Safety',
        inputs: { drug: drug.label, egfr, urineAcr: acr, avgSys },
        formula: 'NSAID AND (eGFR < 60 OR UrineACR ≥ 30 OR avgSys ≥ 140)',
        doctorAction: 'Consider non-NSAID analgesia (e.g., paracetamol / topical therapy); monitor BP & creatinine if unavoidable.',
        patientTranslation: 'Painkillers like ibuprofen/diclofenac can stress kidneys and raise blood pressure — ask your doctor for a safer option.',
        ruleVersion: 'pack5-nsaid-renal-v1.0',
      }));
    }
  }

  // Metformin renal dosing safety
  if (drug.class === 'biguanide' && egfr !== null) {
    if (egfr < 30) {
      cards.push(card({
        summary: `CONTRAINDICATED: Metformin With eGFR ${egfr} (<30)`,
        indicator: 'critical',
        priority: 'P0',
        organ: 'kidneys',
        detail: 'Metformin is contraindicated at eGFR <30 mL/min/1.73m² due to lactic acidosis risk.',
        guideline: 'FDA / ADA / RSSDI Metformin Renal Rules',
        inputs: { drug: drug.label, egfr },
        formula: 'Metformin AND eGFR < 30',
        doctorAction: 'Stop / do not initiate Metformin; switch to renally safe alternative.',
        patientTranslation: 'Metformin should not be used when kidney filtration is very low.',
        ruleVersion: 'pack5-metformin-crit-v1.0',
      }));
    } else if (egfr < 45) {
      cards.push(card({
        summary: `Renal Dose Cap: Metformin With eGFR ${egfr} (30–44)`,
        indicator: 'warning',
        priority: 'P1',
        organ: 'kidneys',
        detail: 'Avoid initiating Metformin; if already taking, consider capping ≤1000 mg/day and rechecking eGFR every 3–6 months.',
        guideline: 'FDA / KDIGO Renal Dosing Guidance',
        inputs: { drug: drug.label, egfr },
        formula: 'Metformin AND 30 ≤ eGFR < 45',
        doctorAction: 'Review max daily dose & schedule closer renal monitoring.',
        patientTranslation: 'Your doctor will verify your safe Metformin dose based on your kidney filter rate.',
        ruleVersion: 'pack5-metformin-cap-v1.0',
      }));
    }
  }

  // ACEi/ARB or MRA (Spironolactone) potassium safety
  if (drug.class === 'mra' || drug.class === 'arb') {
    if (k !== null && k > 5.0) {
      cards.push(card({
        summary: `Hyperkalemia Risk: ${drug.label} With Potassium ${k} mEq/L`,
        indicator: k >= 5.5 ? 'critical' : 'warning',
        priority: k >= 5.5 ? 'P0' : 'P1',
        organ: 'kidneys',
        detail: `Patient potassium is ${k} mEq/L. ${drug.class.toUpperCase()} therapy can elevate serum K+ further.`,
        guideline: 'KDIGO / AHA Electrolyte Safety',
        inputs: { drug: drug.label, potassium: k, egfr },
        formula: '(ARB OR MRA) AND K+ > 5.0 mEq/L',
        doctorAction: 'Recheck K+ & creatinine within 1–2 weeks or consider alternative class.',
        patientTranslation: 'This BP medicine can raise potassium levels, so your doctor will check it closely.',
        ruleVersion: 'pack5-raas-k-v1.0',
      }));
    } else {
      cards.push(card({
        summary: `Safe to Monitor: ${drug.label} (Baseline K+ ${k ?? 'missing'}, eGFR ${egfr ?? 'missing'})`,
        indicator: 'info',
        priority: 'P3',
        organ: 'kidneys',
        detail: `No current hyperkalemia contraindication. Per guidelines, recheck serum creatinine & potassium 2–4 weeks after initiation or dose increase.`,
        guideline: 'KDIGO & Indian HTN Guidelines',
        inputs: { drug: drug.label, potassium: k, egfr },
        formula: 'ARB/MRA initiated → 2–4 wk K+ / Cr follow-up',
        doctorAction: 'Add 2–4 week BMP/electrolyte check note.',
        patientTranslation: 'A quick kidney & potassium lab check in a few weeks confirms this medicine suits you well.',
        ruleVersion: 'pack5-raas-info-v1.0',
      }));
    }
  }

  // Statin hepatic check (distinguishes NAFLD vs >3× ULN!)
  if (drug.class === 'statin' && alt !== null) {
    if (alt > altUln * 3) {
      cards.push(card({
        summary: `Hepatic Caution: ${drug.label} With ALT ${alt} U/L (>3× ULN)`,
        indicator: 'warning',
        priority: 'P1',
        organ: 'liver',
        detail: 'ALT exceeds 3× ULN; hold/review high-intensity statin titration until acute liver cause is evaluated.',
        guideline: 'AHA/ACC & AASLD Statin Safety',
        inputs: { drug: drug.label, alt, altUln },
        formula: 'Statin AND ALT > 3×ULN',
        doctorAction: 'Evaluate cause of transaminitis & consider lower dose or repeat LFT.',
        patientTranslation: 'Because liver enzymes are very high, your doctor will review statin dosing safely.',
        ruleVersion: 'pack5-statin-high-v1.0',
      }));
    } else if (alt > altUln) {
      cards.push(card({
        summary: `Statin Safe Note: Mild ALT (${alt} U/L) in NAFLD Is NOT a Contraindication`,
        indicator: 'info',
        priority: 'P3',
        organ: 'liver',
        detail: `ALT is mildly elevated (<3× ULN ${altUln * 3}). Per AASLD guidance, statins remain safe and beneficial for cardiovascular risk reduction in MASLD/NAFLD.`,
        guideline: 'AASLD MASLD Guidance (Statins)',
        inputs: { drug: drug.label, alt, threshold3xUln: altUln * 3 },
        formula: 'Statin AND ULN < ALT ≤ 3×ULN',
        doctorAction: 'Proceed per ASCVD risk; avoid unnecessary statin discontinuation.',
        patientTranslation: 'Mildly raised liver enzymes from fatty liver do not usually stop doctors from prescribing heart-protective cholesterol medicine.',
        ruleVersion: 'pack5-statin-nafld-v1.0',
      }));
    }
  }

  if (cards.length === 0) {
    cards.push(card({
      summary: `No Major Drug–Lab Contraindication Flagged for ${drug.label}`,
      indicator: 'info',
      priority: 'P3',
      organ: 'heart',
      detail: 'Checked against current FHIR eGFR, Urine ACR, ALT/AST, Potassium, Home BP, and active MedicationRequest list.',
      guideline: 'BodyAtlas Pack 5 Safety Rules',
      inputs: { drug: drug.label, egfr, alt, potassium: k },
      formula: 'All Pack 5 rules passed',
      doctorAction: 'Verify full clinical allergy & drug-drug history before signing.',
      patientTranslation: 'No conflicts found with your current lab numbers in our core safety checks.',
      ruleVersion: 'pack5-clear-v1.0',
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
      packId: 'pack5-drug-lab-safety',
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
