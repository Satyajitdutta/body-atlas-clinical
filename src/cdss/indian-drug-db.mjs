/**
 * Indian Brand-to-Generic Drug Mapping (CIMS / NLEM / 1mg-aligned)
 * Allows Indian OPD doctors to prescribe or check by familiar commercial brand names
 * (e.g., Dolo 650, Telma 40, Glycomet GP1, Zerodol SP, Ecosprin 75) while keeping
 * all Pack 5 prescribing safety rules deterministic on the underlying generic molecule & class.
 */

export const INDIAN_BRAND_DB = [
  { brand: 'Dolo 650', aliases: ['dolo', 'calpol', 'crocin', 'pacimol'], generic: 'paracetamol', class: 'analgesic', doseHint: '650 mg SOS' },
  { brand: 'Zerodol SP', aliases: ['zerodol', 'aceclofenac', 'hifenac'], generic: 'aceclofenac + serratiopeptidase', class: 'nsaid', doseHint: '100 mg BD' },
  { brand: 'Combiflam', aliases: ['combiflam', 'brufen', 'ibuprofen'], generic: 'ibuprofen + paracetamol', class: 'nsaid', doseHint: '400 mg SOS' },
  { brand: 'Voveran', aliases: ['voveran', 'volini', 'diclofenac', 'reactin'], generic: 'diclofenac', class: 'nsaid', doseHint: '50 mg SOS' },
  { brand: 'Nise', aliases: ['nise', 'nimulid', 'nimesulide'], generic: 'nimesulide', class: 'nsaid', doseHint: '100 mg SOS' },
  { brand: 'Ecosprin 75', aliases: ['ecosprin', 'loprin', 'disprin', 'aspirin'], generic: 'aspirin', class: 'nsaid', doseHint: '75 mg OD' },
  { brand: 'Telma 40', aliases: ['telma', 'telmikind', 'telsartan', 'telmisartan'], generic: 'telmisartan', class: 'arb', doseHint: '40 mg OD' },
  { brand: 'Telma H', aliases: ['telma h', 'telma-h', 'telmikind h'], generic: 'telmisartan + hydrochlorothiazide', class: 'arb', doseHint: '40/12.5 mg OD' },
  { brand: 'Repace 50', aliases: ['repace', 'losar', 'losacar', 'losartan'], generic: 'losartan', class: 'arb', doseHint: '50 mg OD' },
  { brand: 'Cardace 5', aliases: ['cardace', 'ramistar', 'ramipril'], generic: 'ramipril', class: 'arb', doseHint: '5 mg OD' },
  { brand: 'Glycomet 500', aliases: ['glycomet', 'glucophage', 'obimet', 'metformin'], generic: 'metformin', class: 'biguanide', doseHint: '500 mg BD' },
  { brand: 'Glycomet GP1', aliases: ['glycomet gp', 'glimi', 'amaryl m'], generic: 'metformin + glimepiride', class: 'biguanide', doseHint: '500/1 mg OD' },
  { brand: 'Janumet', aliases: ['janumet', 'istamet', 'galvus met'], generic: 'sitagliptin + metformin', class: 'biguanide', doseHint: '50/500 mg OD' },
  { brand: 'Atorva 20', aliases: ['atorva', 'tonact', 'lipitor', 'storvas', 'atorvastatin'], generic: 'atorvastatin', class: 'statin', doseHint: '20 mg HS' },
  { brand: 'Rosuvas 10', aliases: ['rosuvas', 'rozavel', 'crestor', 'rosuvastatin'], generic: 'rosuvastatin', class: 'statin', doseHint: '10 mg HS' },
  { brand: 'Aldactone 25', aliases: ['aldactone', 'spironolactone'], generic: 'spironolactone', class: 'mra', doseHint: '25 mg OD' },
  { brand: 'Lasix 40', aliases: ['lasix', 'frusenex', 'furosemide'], generic: 'furosemide', class: 'diuretic', doseHint: '40 mg OD' },
  { brand: 'Pan 40', aliases: ['pan 40', 'pan-d', 'pantocid', 'pantoprazole'], generic: 'pantoprazole', class: 'ppi', doseHint: '40 mg AC' },
  { brand: 'Augmentin 625', aliases: ['augmentin', 'moxikind cv', 'clavam'], generic: 'amoxicillin + clavulanate', class: 'antibiotic', doseHint: '625 mg BD' },
  { brand: 'Shelcal 500', aliases: ['shelcal', 'cipcal', 'calcimax'], generic: 'calcium + vitamin d3', class: 'supplement', doseHint: '500 mg OD' },
];

/**
 * Resolve a commercial Indian brand name or generic string into canonical { brand, generic, class, matchedByBrand }.
 */
export function resolveIndianDrug(input = '') {
  const raw = String(input || '').trim();
  const t = raw.toLowerCase();
  if (!t) return { brand: null, generic: '', class: 'other', label: raw, matchedByBrand: false };

  for (const entry of INDIAN_BRAND_DB) {
    if (t.includes(entry.brand.toLowerCase()) || entry.aliases.some((a) => t.includes(a))) {
      return {
        brand: entry.brand,
        generic: entry.generic,
        class: entry.class,
        label: raw,
        doseHint: entry.doseHint,
        matchedByBrand: true,
      };
    }
  }
  return { brand: null, generic: t, class: 'other', label: raw, matchedByBrand: false };
}

/**
 * Parse a multi-line or comma-separated prescription text (from doctor typing or Rx photo OCR)
 * into structured medication objects with brand + generic mapping.
 */
export function parseRxTextToMeds(rxText = '') {
  const lines = String(rxText || '')
    .split(/[\n,;]+/)
    .map((l) => l.trim())
    .filter((l) => l.length >= 2);

  const meds = [];
  const seen = new Set();
  for (const line of lines) {
    const resolved = resolveIndianDrug(line);
    const key = `${resolved.generic}|${line.toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    meds.push({
      raw: line,
      brand: resolved.brand || line,
      generic: resolved.generic,
      class: resolved.class,
      doseHint: resolved.doseHint || '',
      matchedByBrand: resolved.matchedByBrand,
    });
  }
  return meds;
}
