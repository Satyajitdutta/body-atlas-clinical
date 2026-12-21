import crypto from 'node:crypto';

/**
 * Pack 3: Endocrinology & Hematology (Thyroid, Anemia workup, Critical CBC)
 * Guidelines: ATA, Indian Thyroid Society, ICMR Hematology
 */
export function evaluatePack3(ctx) {
  const cards = [];
  const { patient, latest } = ctx;
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const hb = val('hemoglobin');
  const mcv = val('mcv');
  const plt = val('platelets');
  const tsh = val('tsh');
  const freeT4 = val('freeT4');
  const vitD = val('vitaminD');

  // 1. Critical CBC Panic Values (P0)
  if (hb !== null && hb < 7.0) {
    cards.push(card({
      summary: `CRITICAL Hemoglobin (${hb} g/dL)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'heart',
      detail: 'Hemoglobin <7.0 g/dL carries severe anemia and cardiac strain risk. Verify report and seek urgent medical evaluation.',
      guideline: 'Standard Critical Hematology Threshold',
      inputs: { hemoglobin: hb },
      formula: 'Hb < 7.0 g/dL',
      doctorAction: 'Immediate same-day clinical evaluation; evaluate active bleeding & transfusion threshold.',
      patientTranslation: 'Your hemoglobin is critically low. Verify against your report PDF and seek urgent care today.',
      ruleVersion: 'pack3-hb-panic-v1.0',
    }));
  }

  if (plt !== null && plt < 50) {
    cards.push(card({
      summary: `CRITICAL Platelets (${plt} ×10³/µL)`,
      indicator: 'critical',
      priority: 'P0',
      organ: 'heart',
      detail: 'Platelet count <50,000/µL increases bleeding risk. Rule out lab clumping, viral causes (dengue) or marrow suppression.',
      guideline: 'Standard Critical Hematology Threshold',
      inputs: { platelets: plt },
      formula: 'Platelets < 50 ×10³/µL',
      doctorAction: 'Same-day repeat CBC with peripheral smear.',
      patientTranslation: 'Your platelet count is critically low. Please seek urgent medical evaluation today.',
      ruleVersion: 'pack3-plt-panic-v1.0',
    }));
  }

  // 2. Microcytic Anemia Red Flag (P1)
  const anemiaCutoff = patient.sex === 'female' ? 12.0 : 13.0;
  if (hb !== null && hb >= 7.0 && hb < anemiaCutoff && mcv !== null && mcv < 80) {
    cards.push(card({
      summary: `New Microcytic Anemia Pattern (Hb ${hb} g/dL, MCV ${mcv} fL)`,
      indicator: 'warning',
      priority: 'P1',
      organ: 'heart',
      detail: 'Low Hb + low MCV points toward iron deficiency or thalassemia trait. Avoid blind iron supplementation before physician evaluation.',
      guideline: 'ICMR / AGA Iron-Deficiency Anemia Workup',
      inputs: { hemoglobin: hb, mcv, ferritin: val('ferritin') },
      formula: `Hb < ${anemiaCutoff} g/dL AND MCV < 80 fL`,
      doctorAction: 'Order ferritin, iron panel, peripheral smear; evaluate GI bleeding source in men/post-menopausal women.',
      patientTranslation: 'Your red blood cells are low and smaller than usual. See a doctor within 1–2 weeks to find the cause rather than starting iron pills on your own.',
      ruleVersion: 'pack3-microcytic-v1.0',
    }));
  }

  // 3. Thyroid TSH Drift (P2)
  if (tsh !== null && (tsh > 4.5 || tsh < 0.4)) {
    const dir = tsh > 4.5 ? 'Elevated' : 'Suppressed';
    const note = patient.symptoms?.neckLump
      ? ' Neck lump symptom reported — Thyroid Ultrasound recommended.'
      : ' Normal TSH does not rule out thyroid nodules.';
    cards.push(card({
      summary: `${dir} TSH (${tsh} mIU/L${freeT4 !== null ? `, FT4 ${freeT4}` : ''})`,
      indicator: 'warning',
      priority: patient.symptoms?.neckLump ? 'P1' : 'P2',
      organ: 'thyroid',
      detail: `${dir} TSH outside standard lab range (0.4–4.5).${note}`,
      guideline: 'ATA & Indian Thyroid Society',
      inputs: { tsh, freeT4, neckLump: Boolean(patient.symptoms?.neckLump) },
      formula: 'TSH > 4.5 OR TSH < 0.4 mIU/L',
      doctorAction: freeT4 === null
        ? 'Order Free T4 + Anti-TPO; repeat TSH in 6–8 weeks if subclinical.'
        : 'Correlate symptoms with FT4 & Anti-TPO for treatment threshold.',
      patientTranslation: `Your thyroid thermostat signal (TSH) is slightly ${tsh > 4.5 ? 'high (sluggish)' : 'low (overactive)'}. Discuss Free T4 and Anti-TPO testing at your next doctor visit.`,
      ruleVersion: 'pack3-tsh-v1.0',
    }));
  }

  // 4. Eosinophilia (P2) — commonly glossed over by blended "90/100" lab wellness scores!
  const eos = val('eosinophils');
  const aec = val('aec');
  if ((eos !== null && eos > 6) || (aec !== null && aec > 0.5)) {
    cards.push(card({
      summary: `Eosinophilia Detected (Eos ${eos ?? '—'}%${aec !== null ? `, AEC ${aec} ×10³/µL` : ''})`,
      indicator: 'warning',
      priority: 'P2',
      organ: 'blood',
      detail: `Elevated eosinophils (>6% or AEC >0.5 ×10³/µL). Common benign causes include allergies, asthma/sinusitis, skin conditions, parasitic exposure, or medication reactions. Persistent elevation warrants physician correlation.`,
      guideline: 'ICSH / Primary Care Hematology',
      inputs: { eosinophils: eos, aec, lymphocytes: val('lymphocytes') },
      formula: 'Eosinophils > 6% OR AEC > 0.5 ×10³/µL',
      doctorAction: 'Review allergy/atopy history, medications, travel/stool exposure; consider repeat CBC + peripheral smear in 4–6 weeks.',
      patientTranslation: `A specific type of immune cell (eosinophils${eos !== null ? ` ${eos}%` : ''}) is above the normal range. This often relates to allergies, mild infection, or a medicine — worth discussing at a routine doctor visit.`,
      ruleVersion: 'pack3-eosinophilia-v1.0',
    }));
  }

  // 5. Low Albumin/Globulin Ratio (< 1.0) — info note
  const agRatio = val('agRatio');
  if (agRatio !== null && agRatio < 1.0) {
    cards.push(card({
      summary: `Low Albumin/Globulin (A/G) Ratio (${agRatio})`,
      indicator: 'info',
      priority: 'P3',
      organ: 'liver',
      detail: `A/G ratio <1.0 (albumin ${val('albumin') ?? '—'}, globulin ${val('globulin') ?? '—'} g/dL) can reflect mild chronic inflammation, nutrition, or protein shifts. Discuss alongside clinical context.`,
      guideline: 'Routine Protein Panel Interpretation',
      inputs: { agRatio, albumin: val('albumin'), globulin: val('globulin') },
      formula: 'A/G Ratio < 1.0',
      doctorAction: 'Correlate with total protein, inflammatory markers, and nutrition; SPEP only if clinically indicated.',
      patientTranslation: 'The balance between two blood proteins (albumin and globulin) is slightly low. Your doctor can interpret this in context during a routine visit.',
      ruleVersion: 'pack3-ag-ratio-v1.0',
    }));
  }

  // 6. Vitamin D Deficiency (P3 Info)
  if (vitD !== null && vitD < 20) {
    cards.push(card({
      summary: `Vitamin D Deficiency (${vitD} ng/mL)`,
      indicator: 'info',
      priority: 'P3',
      organ: 'metabolic',
      detail: '25-OH Vitamin D <20 ng/mL is common in urban India. Avoid megadose self-prescribing; confirm dosing with clinician.',
      guideline: 'Endocrine Society / ICMR',
      inputs: { vitaminD: vitD },
      formula: 'Vitamin D < 20 ng/mL',
      doctorAction: 'Discuss evidence-based cholecalciferol repletion & retest in 90–120 days.',
      patientTranslation: 'Your Vitamin D is low. Ask your doctor for the right safe supplement plan and recheck in 3–4 months.',
      ruleVersion: 'pack3-vitd-v1.0',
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
      packId: 'pack3-endo-hematology',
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
