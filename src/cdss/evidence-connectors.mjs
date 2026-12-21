/**
 * Free Official Evidence & Coding Connectors (Database-Grounded, Zero LLM Hallucination)
 * 1) NCBI PubMed E-utilities (35M+ peer-reviewed papers, no API key needed)
 * 2) NLM Clinical Tables ICD-10-CM Official API
 *
 * Includes in-memory TTL caching, strict AbortController timeouts, and honest offline fallbacks.
 */

const NLM_ICD10_URL = 'https://clinicaltables.nlm.nih.gov/api/icd10cm/v3/search';
const PUBMED_ESEARCH_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi';
const PUBMED_ESUMMARY_URL = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi';

const ICD_CACHE_TTL_MS = 15 * 60 * 1000;
const PUBMED_CACHE_TTL_MS = 30 * 60 * 1000;
const icdCache = new Map();
const pubmedCache = new Map();

// Curated subset used strictly for offline fallback when NLM API cannot be reached
const CURATED_ICD10 = [
  { code: 'D72.1', name: 'Eosinophilia' },
  { code: 'E78.1', name: 'Pure hyperglyceridemia' },
  { code: 'E78.00', name: 'Pure hypercholesterolemia, unspecified' },
  { code: 'R73.03', name: 'Prediabetes' },
  { code: 'E11.9', name: 'Type 2 diabetes mellitus without complications' },
  { code: 'E88.810', name: 'Metabolic syndrome' },
  { code: 'R77.8', name: 'Other specified abnormalities of plasma proteins' },
  { code: 'K76.0', name: 'Fatty (change of) liver, not elsewhere classified' },
  { code: 'I10', name: 'Essential (primary) hypertension' },
  { code: 'R80.9', name: 'Proteinuria, unspecified' },
  { code: 'N18.9', name: 'Chronic kidney disease, unspecified' },
  { code: 'E03.9', name: 'Hypothyroidism, unspecified' },
  { code: 'D64.9', name: 'Anemia, unspecified' },
  { code: 'K21.9', name: 'Gastro-esophageal reflux disease without esophagitis' },
  { code: 'R10.13', name: 'Epigastric pain' },
  { code: 'K92.1', name: 'Melena' },
  { code: 'R13.10', name: 'Dysphagia, unspecified' },
  { code: 'J30.9', name: 'Allergic rhinitis, unspecified' },
  { code: 'K12.1', name: 'Other forms of stomatitis' },
  { code: 'R49.0', name: 'Dysphonia' },
  { code: 'M25.50', name: 'Pain in unspecified joint' },
  { code: 'R20.2', name: 'Paresthesia of skin' },
  { code: 'R29.6', name: 'Repeated falls' },
  { code: 'R06.83', name: 'Snoring' },
  { code: 'L50.9', name: 'Urticaria, unspecified' },
];

function getCached(cache, key, ttlMs) {
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > ttlMs) {
    cache.delete(key);
    return null;
  }
  return entry.data;
}

async function fetchJsonWithTimeout(url, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { Accept: 'application/json' } });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Pure parser for NLM Clinical Tables ICD-10-CM response tuple:
 * [totalCount, codesArray, null, displayPairsArray]
 */
export function parseIcd10Payload(rawJson, query = '') {
  if (!Array.isArray(rawJson)) {
    return { source: 'NLM Clinical Tables ICD-10-CM (Live)', mode: 'live', query, total: 0, results: [] };
  }
  const total = Number(rawJson[0]) || 0;
  const displayPairs = Array.isArray(rawJson[3]) ? rawJson[3] : [];
  const codes = Array.isArray(rawJson[1]) ? rawJson[1] : [];

  const results = displayPairs.length
    ? displayPairs.map((pair) => ({
      code: String(pair?.[0] || '').trim(),
      name: String(pair?.[1] || '').trim(),
    })).filter((r) => r.code)
    : codes.map((c) => ({ code: String(c).trim(), name: '' })).filter((r) => r.code);

  return {
    source: 'NLM Clinical Tables ICD-10-CM (Live)',
    mode: 'live',
    query,
    total,
    results,
  };
}

/**
 * Pure parser combining NCBI PubMed esearch + esummary responses
 */
export function parsePubMedSummaryPayload(esearchJson, esummaryJson, query = '') {
  const idList = esearchJson?.esearchresult?.idlist || [];
  const total = Number(esearchJson?.esearchresult?.count) || idList.length;
  const summaryRoot = esummaryJson?.result || {};

  const results = idList
    .map((id) => {
      const rec = summaryRoot[String(id)];
      if (!rec) return null;
      const authors = Array.isArray(rec.authors) && rec.authors.length
        ? rec.authors.slice(0, 3).map((a) => a.name).join(', ') + (rec.authors.length > 3 ? ' et al.' : '')
        : 'Authors listed on PubMed';
      const articleIds = Array.isArray(rec.articleids) ? rec.articleids : [];
      const doiObj = articleIds.find((a) => a.idtype === 'doi');
      return {
        pmid: String(id),
        title: String(rec.title || 'Untitled PubMed Article').replace(/\.$/, '').trim(),
        journal: String(rec.fulljournalname || rec.source || 'PubMed Indexed Journal').trim(),
        pubDate: String(rec.pubdate || rec.sortpubdate || '').trim(),
        authors,
        doi: doiObj?.value || null,
        url: `https://pubmed.ncbi.nlm.nih.gov/${id}/`,
      };
    })
    .filter(Boolean);

  return {
    source: 'NCBI PubMed E-utilities (Live)',
    mode: 'live',
    query,
    total,
    results,
  };
}

export async function lookupIcd10(rawQuery = '', maxList = 8) {
  const q = String(rawQuery || '').trim();
  const limit = Math.max(1, Math.min(20, Number(maxList) || 8));
  if (!q) {
    return { source: 'NLM Clinical Tables ICD-10-CM (Live)', mode: 'live', query: '', total: 0, results: [] };
  }

  const cacheKey = `${q.toLowerCase()}::${limit}`;
  const cached = getCached(icdCache, cacheKey, ICD_CACHE_TTL_MS);
  if (cached) return cached;

  try {
    const url = `${NLM_ICD10_URL}?sf=code,name&terms=${encodeURIComponent(q)}&maxList=${limit}`;
    const raw = await fetchJsonWithTimeout(url, 6000);
    const parsed = parseIcd10Payload(raw, q);
    icdCache.set(cacheKey, { at: Date.now(), data: parsed });
    return parsed;
  } catch (err) {
    const ql = q.toLowerCase();
    const matches = CURATED_ICD10.filter((item) => (
      item.code.toLowerCase().includes(ql) || item.name.toLowerCase().includes(ql)
    )).slice(0, limit);
    return {
      source: 'Curated Local ICD-10 Subset (Offline Fallback)',
      mode: 'offline-fallback',
      query: q,
      total: matches.length,
      results: matches,
      error: `NLM API unreachable (${err?.message || 'network error'}). Showing local fallback subset.`,
    };
  }
}

export async function searchPubMed(rawQuery = '', maxResults = 3) {
  const q = String(rawQuery || '').trim();
  const limit = Math.max(1, Math.min(10, Number(maxResults) || 3));
  if (!q) {
    return { source: 'NCBI PubMed E-utilities (Live)', mode: 'live', query: '', total: 0, results: [] };
  }

  const cacheKey = `${q.toLowerCase()}::${limit}`;
  const cached = getCached(pubmedCache, cacheKey, PUBMED_CACHE_TTL_MS);
  if (cached) return cached;

  try {
    const esearchUrl = `${PUBMED_ESEARCH_URL}?db=pubmed&retmode=json&sort=relevance&retmax=${limit}&tool=BodyAtlasIndiaCDSS&email=clinical@bodyatlas.local&term=${encodeURIComponent(q)}`;
    const esearchJson = await fetchJsonWithTimeout(esearchUrl, 7000);
    const idList = esearchJson?.esearchresult?.idlist || [];
    if (!idList.length) {
      const empty = { source: 'NCBI PubMed E-utilities (Live)', mode: 'live', query: q, total: 0, results: [] };
      pubmedCache.set(cacheKey, { at: Date.now(), data: empty });
      return empty;
    }

    const esummaryUrl = `${PUBMED_ESUMMARY_URL}?db=pubmed&retmode=json&tool=BodyAtlasIndiaCDSS&email=clinical@bodyatlas.local&id=${idList.join(',')}`;
    const esummaryJson = await fetchJsonWithTimeout(esummaryUrl, 7000);
    const parsed = parsePubMedSummaryPayload(esearchJson, esummaryJson, q);
    pubmedCache.set(cacheKey, { at: Date.now(), data: parsed });
    return parsed;
  } catch (err) {
    return {
      source: 'NCBI PubMed',
      mode: 'offline',
      query: q,
      total: 0,
      results: [],
      error: `Unable to reach NCBI PubMed (${err?.message || 'check internet connection'}).`,
    };
  }
}

/**
 * Generates a focused peer-reviewed PubMed search query for any CDS Hooks card
 */
export function buildPubMedQueryForCard(card = {}) {
  const s = `${card.summary || ''} ${card.extension?.ruleVersion || ''}`.toLowerCase();

  if (/eosinophilia/.test(s) && /allergy|sinus|rash/.test(s)) return 'allergic rhinitis peripheral eosinophilia clinical evaluation';
  if (/eosinophilia/.test(s)) return 'eosinophilia outpatient clinical evaluation guideline';
  if (/triglyceride|vldl/.test(s)) return 'hypertriglyceridemia South Asian cardiovascular risk';
  if (/metabolic cluster|metabolic syndrome/.test(s)) return 'metabolic syndrome South Asian guidelines management';
  if (/prediabetes|hba1c/.test(s)) return 'prediabetes HbA1c lifestyle intervention South Asian';
  if (/fib-4|masld|nafld|steatosis/.test(s)) return 'MASLD FIB-4 screening AASLD guideline';
  if (/dexa|osteoporosis|senior women/.test(s)) return 'osteoporosis DEXA screening older women USPSTF';
  if (/a\/g ratio|globulin/.test(s)) return 'albumin globulin ratio clinical significance inflammation';
  if (/urine acr|microalbumin/.test(s)) return 'albuminuria urine ACR screening CKD KDIGO';
  if (/egfr|creatinine|kidney/.test(s)) return 'CKD-EPI 2021 eGFR chronic kidney disease guideline';
  if (/tsh|thyroid/.test(s)) return 'subclinical hypothyroidism TSH older adults management';
  if (/gi bleed|melena/.test(s)) return 'acute upper gastrointestinal bleeding guideline';
  if (/gerd|acidity|epigastric/.test(s)) return 'gastroesophageal reflux disease outpatient management';
  if (/oral ulcer|hoarseness|dysphagia/.test(s)) return 'persistent hoarseness dysphagia head neck red flags';
  if (/stroke|weakness|thunderclap/.test(s)) return 'acute stroke FAST recognition outpatient triage';
  if (/joint|morning stiffness|rheumat/.test(s)) return 'early rheumatoid arthritis morning stiffness evaluation';
  if (/numbness|tingling|neuropath/.test(s)) return 'peripheral neuropathy vitamin B12 diabetes screening';
  if (/fall-risk|balance/.test(s)) return 'older adult fall prevention guideline AGS';
  if (/sleep apnea|snoring|osa/.test(s)) return 'obstructive sleep apnea hypertension STOP-BANG screening';
  if (/blood pressure|hypertension|bp /.test(s)) return 'home blood pressure monitoring hypertension guideline';
  if (/lp\(a\)|apob/.test(s)) return 'lipoprotein a ApoB cardiovascular risk South Asian';
  if (/preventive screening/.test(s)) return 'preventive health screening older adults guidelines';
  if (/statin/.test(s)) return 'statin safety MASLD NAFLD elevated ALT';
  if (/nsaid/.test(s)) return 'NSAID renal gastrointestinal bleeding risk elderly';

  // Fallback: extract meaningful clinical keywords
  const cleaned = String(card.summary || '')
    .replace(/\[P[0-3]\]/gi, '')
    .replace(/[^a-zA-Z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 3 && !/^(with|from|your|high|low|mild|flag|risk|check|review|card|note|detected|elevated|panel|alert)$/i.test(w))
    .slice(0, 5)
    .join(' ');
  return cleaned || 'outpatient preventive medicine guideline';
}

// ABDM / NRCeS / IRDAI-compliant WHO ICD-10 & SNOMED CT mappings
const WHO_SNOMED_MAP = {
  'D72.1': { whoIcd10: 'D72.1', snomedCt: '191306005', snomedTerm: 'Eosinophilia (disorder)' },
  'E78.1': { whoIcd10: 'E78.1', snomedCt: '302870006', snomedTerm: 'Hypertriglyceridemia (disorder)' },
  'E78.00': { whoIcd10: 'E78.0', snomedCt: '13644009', snomedTerm: 'Hypercholesterolemia (disorder)' },
  'R73.03': { whoIcd10: 'R73.0', snomedCt: '714628002', snomedTerm: 'Prediabetes (finding)' },
  'E11.9': { whoIcd10: 'E11.9', snomedCt: '44054006', snomedTerm: 'Diabetes mellitus type 2 (disorder)' },
  'E88.810': { whoIcd10: 'E88.8', snomedCt: '237602007', snomedTerm: 'Metabolic syndrome X (disorder)' },
  'R77.8': { whoIcd10: 'R77.8', snomedCt: '165745001', snomedTerm: 'Abnormal albumin/globulin ratio (finding)' },
  'K76.0': { whoIcd10: 'K76.0', snomedCt: '197321007', snomedTerm: 'Steatosis of liver (disorder)' },
  'I10': { whoIcd10: 'I10', snomedCt: '59621000', snomedTerm: 'Essential hypertension (disorder)' },
  'R80.9': { whoIcd10: 'R80.9', snomedCt: '29738008', snomedTerm: 'Proteinuria (finding)' },
  'N18.9': { whoIcd10: 'N18.9', snomedCt: '709044004', snomedTerm: 'Chronic kidney disease (disorder)' },
  'E03.9': { whoIcd10: 'E03.9', snomedCt: '40930008', snomedTerm: 'Hypothyroidism (disorder)' },
  'D64.9': { whoIcd10: 'D64.9', snomedCt: '271737000', snomedTerm: 'Anemia (disorder)' },
  'K21.9': { whoIcd10: 'K21.9', snomedCt: '235595009', snomedTerm: 'Gastroesophageal reflux disease (disorder)' },
  'R10.13': { whoIcd10: 'R10.1', snomedCt: '79922009', snomedTerm: 'Epigastric pain (finding)' },
  'K92.1': { whoIcd10: 'K92.1', snomedCt: '2901004', snomedTerm: 'Melena (disorder)' },
  'R13.10': { whoIcd10: 'R13', snomedCt: '40739000', snomedTerm: 'Dysphagia (disorder)' },
  'J30.9': { whoIcd10: 'J30.4', snomedCt: '61582004', snomedTerm: 'Allergic rhinitis (disorder)' },
  'K12.1': { whoIcd10: 'K12.1', snomedCt: '61170000', snomedTerm: 'Stomatitis (disorder)' },
  'R49.0': { whoIcd10: 'R49.0', snomedCt: '50219008', snomedTerm: 'Hoarse (finding)' },
  'M25.50': { whoIcd10: 'M25.5', snomedCt: '57676002', snomedTerm: 'Arthralgia (finding)' },
  'R20.2': { whoIcd10: 'R20.2', snomedCt: '91019004', snomedTerm: 'Paresthesia (finding)' },
  'R29.6': { whoIcd10: 'R29.6', snomedCt: '161898004', snomedTerm: 'Falls (finding)' },
  'R06.83': { whoIcd10: 'R06.5', snomedCt: '72863001', snomedTerm: 'Snoring (finding)' },
  'L50.9': { whoIcd10: 'L50.9', snomedCt: '126485001', snomedTerm: 'Urticaria (disorder)' },
};

/**
 * Deterministic candidate ICD-10-CM + WHO ICD-10 + SNOMED CT (ABDM/NRCeS) code suggestions
 * derived from verified labs, PMH & ROS. Always presented as clinician-verified candidates.
 */
export function suggestIcd10ForPatient(ctx, evalResult) {
  const { patient = {}, latest = {} } = ctx || {};
  const pmh = patient.pastHistory || {};
  const ros = patient.ros || {};
  const calcs = evalResult?.calculators || {};
  const val = (k) => (latest[k] ? Number(latest[k].value) : null);

  const byCode = new Map();
  const add = (code, name, reason) => {
    if (!byCode.has(code)) {
      const abdm = WHO_SNOMED_MAP[code] || { whoIcd10: code, snomedCt: null, snomedTerm: name };
      byCode.set(code, { code, name, reason, ...abdm });
    }
  };

  // Lab-driven candidates
  const eos = val('eosinophils');
  const aec = val('aec');
  if ((eos !== null && eos > 6) || (aec !== null && aec > 0.5)) {
    add('D72.1', 'Eosinophilia', `Eos ${eos ?? '—'}%, AEC ${aec ?? '—'}`);
  }
  const tg = val('triglycerides');
  if (tg !== null && tg >= 150) add('E78.1', 'Pure hyperglyceridemia', `TG ${tg} mg/dL`);
  const ldl = val('ldl');
  if (ldl !== null && ldl >= 130) add('E78.00', 'Pure hypercholesterolemia, unspecified', `LDL ${ldl} mg/dL`);
  const hba1c = val('hba1c');
  const fbs = val('fastingGlucose');
  if ((hba1c !== null && hba1c >= 6.5) || pmh.diabetes) {
    add('E11.9', 'Type 2 diabetes mellitus without complications', hba1c >= 6.5 ? `HbA1c ${hba1c}%` : 'PMH');
  } else if ((hba1c !== null && hba1c >= 5.7) || (fbs !== null && fbs >= 100)) {
    add('R73.03', 'Prediabetes', hba1c >= 5.7 ? `HbA1c ${hba1c}%` : `FBS ${fbs} mg/dL`);
  }
  if (calcs.metabolic?.metabolicSyndrome) {
    add('E88.810', 'Metabolic syndrome', `SA Cluster ${calcs.metabolic.count}/5`);
  }
  const ag = val('agRatio');
  if (ag !== null && ag < 1.0) add('R77.8', 'Other specified abnormalities of plasma proteins', `A/G Ratio ${ag}`);
  const alt = val('alt');
  const ast = val('ast');
  if ((alt !== null && alt > (latest.alt?.refHigh || 45)) || (ast !== null && ast > (latest.ast?.refHigh || 40)) || pmh.liverDisease) {
    add('K76.0', 'Fatty (change of) liver, not elsewhere classified', pmh.liverDisease ? 'PMH' : `ALT ${alt ?? '—'} / AST ${ast ?? '—'}`);
  }
  const avgSys = calcs.bp?.avg7d?.sys ?? null;
  const avgDia = calcs.bp?.avg7d?.dia ?? null;
  if ((avgSys !== null && avgSys >= 135) || (avgDia !== null && avgDia >= 85) || pmh.hypertension) {
    add('I10', 'Essential (primary) hypertension', pmh.hypertension ? 'PMH' : `7d Home BP ${avgSys}/${avgDia}`);
  }
  const acr = val('urineAcr');
  if (acr !== null && acr >= 30) add('R80.9', 'Proteinuria, unspecified', `Urine ACR ${acr} mg/g`);
  const egfr = calcs.egfr?.value ?? null;
  if ((egfr !== null && egfr < 60) || pmh.kidneyDisease) {
    add('N18.9', 'Chronic kidney disease, unspecified', pmh.kidneyDisease ? 'PMH' : `eGFR ${egfr}`);
  }
  const tsh = val('tsh');
  if ((tsh !== null && tsh > 4.5) || pmh.thyroid) {
    add('E03.9', 'Hypothyroidism, unspecified', pmh.thyroid ? 'PMH' : `TSH ${tsh}`);
  }
  const hb = val('hemoglobin');
  const hbLow = patient.sex === 'female' ? 12.0 : 13.0;
  if (hb !== null && hb < hbLow) add('D64.9', 'Anemia, unspecified', `Hb ${hb} g/dL`);

  // Positive ROS & PMH candidates
  if (ros.chronicAcidityGerd || pmh.gerdUlcer) add('K21.9', 'GERD without esophagitis', ros.chronicAcidityGerd ? 'ROS' : 'PMH');
  if (ros.epigastricPain) add('R10.13', 'Epigastric pain', 'ROS');
  if (ros.melenaVomitingBlood) add('K92.1', 'Melena', 'ROS');
  if (ros.dysphagiaSwallowing) add('R13.10', 'Dysphagia, unspecified', 'ROS');
  if (ros.chronicSinusAllergy) add('J30.9', 'Allergic rhinitis, unspecified', 'ROS');
  if (ros.oralUlcer2Wks) add('K12.1', 'Other forms of stomatitis', 'ROS');
  if (ros.hoarseness2Wks) add('R49.0', 'Dysphonia', 'ROS');
  if (ros.morningJointStiffness30m || ros.jointSwelling) add('M25.50', 'Pain in unspecified joint', 'ROS');
  if (ros.feetNumbnessTingling) add('R20.2', 'Paresthesia of skin', 'ROS');
  if (ros.fallsBalanceIssues) add('R29.6', 'Repeated falls', 'ROS');
  if (ros.snoringFatigue) add('R06.83', 'Snoring', 'ROS');
  if (ros.skinRashHives) add('L50.9', 'Urticaria, unspecified', 'ROS');

  return [...byCode.values()];
}
