import { normalizeMarkerName, convertToCanonicalUnit } from '../fhir/loinc-ucum.mjs';

const NOISE_TOKENS_RE = /\b(serum|edta|whole blood|plasma|urine|fluoride|spot|fasting specimen|photometry|clia|eclia|hplc|calculated|immunoturbidimetry|hexokinase|spectrophotometry|enzymatic|colorimetric|kinetic|ifcc|kinetic uv|borderline|high|low|normal|abnormal|critical|desirable|optimal)\b/gi;

const MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

function parseDateTokenToIso(raw) {
  if (!raw) return null;
  // e.g. "28/Oct/2026" or "28-Oct-2026" or "28 Oct 2026"
  const m1 = String(raw).match(/(\d{1,2})[\/\- ]([A-Za-z]{3,9})[\/\- ](\d{4})/);
  if (m1) {
    const mon = MONTHS[m1[2].slice(0, 3).toLowerCase()];
    if (mon) return `${m1[3]}-${mon}-${String(m1[1]).padStart(2, '0')}`;
  }
  // e.g. "2026-10-28"
  const m2 = String(raw).match(/(\d{4})-(\d{2})-(\d{2})/);
  if (m2) return `${m2[1]}-${m2[2]}-${m2[3]}`;
  // e.g. "28/10/2026"
  const m3 = String(raw).match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m3) return `${m3[3]}-${String(m3[2]).padStart(2, '0')}-${String(m3[1]).padStart(2, '0')}`;
  return null;
}

/**
 * Extracts structured text from a PDF buffer using pdfjs-dist legacy build (offline, zero Python).
 */
export async function extractTextFromPdfBuffer(buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: false,
    disableFontFace: true,
    isEvalSupported: false,
    disableWorker: true,
    verbosity: 0,
  });
  const doc = await loadingTask.promise;
  const pages = [];
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      const rows = new Map();
      for (const item of content.items) {
        if (!item.str || !item.str.trim()) continue;
        const y = Math.round(item.transform[5] / 5) * 5;
        if (!rows.has(y)) rows.set(y, []);
        rows.get(y).push({ x: item.transform[4], text: item.str.trim() });
      }
      const lines = [...rows.entries()]
        .sort((a, b) => b[0] - a[0])
        .map(([, items]) => items.sort((a, b) => a.x - b.x).map((t) => t.text).join('  '));
      pages.push({ pageNumber: i, lines });
    }
  } finally {
    try { await doc.destroy(); } catch {}
  }
  const fullText = pages.map((p) => p.lines.join('\n')).join('\n');
  const totalChars = fullText.replace(/\s+/g, '').length;
  return {
    pages,
    fullText,
    totalChars,
    isLikelyScanned: totalChars < 40,
  };
}

/**
 * Auto-fetches patient demographics, lab brand, sample collection date, booking ID,
 * and weight/height across Healthians, Lal PathLabs, Thyrocare, Apollo, Metropolis, Tata 1mg, etc.
 */
export function extractPatientHeader(rawText = '') {
  const full = String(rawText);
  const header = {
    name: null,
    age: null,
    sex: null,
    labName: null,
    reportDate: null,
    orderId: null,
    weightKg: null,
    heightCm: null,
  };

  // Name: "Patient Name : Meera Nair" (stops before multi-space, newline, Barcode, Age, etc.)
  const nameMatch = full.match(/(?:patient\s*name|name)\s*[:\-]\s*(?:mr\.?|mrs\.?|ms\.?|dr\.?)?\s*([A-Za-z][A-Za-z\s.]{2,42}?)(?:\s{2,}|\n|\r|barcode|age|sex|gender|pid|uhid|ref|order|lab|$)/i);
  if (nameMatch) {
    header.name = nameMatch[1].replace(/\s+/g, ' ').trim();
  }

  // Age/Gender formats:
  // 1) "Age/Gender : 70Y 0M 0D /Female"
  // 2) "Female, 70 Yrs"
  // 3) "Age: 42 Yrs / Male"
  const ag1 = full.match(/(?:age\s*\/?\s*(?:gender|sex)|age)\s*[:\-]?\s*(\d{1,3})\s*(?:y|yrs?|years?)(?:\s*\d+\s*m)?(?:\s*\d+\s*d)?\s*[\/,\-\s]+(male|female|m|f)\b/i);
  const ag2 = full.match(/\b(male|female)\s*,\s*(\d{1,3})\s*(?:yrs?|years?|y)\b/i);
  if (ag1) {
    const a = Number(ag1[1]);
    if (a >= 1 && a <= 120) header.age = a;
    header.sex = /^f/i.test(ag1[2]) ? 'female' : 'male';
  } else if (ag2) {
    const a = Number(ag2[2]);
    if (a >= 1 && a <= 120) header.age = a;
    header.sex = /^f/i.test(ag2[1]) ? 'female' : 'male';
  } else {
    const ageOnly = full.match(/\bage\s*[:\-]\s*(\d{1,3})\b/i);
    if (ageOnly) header.age = Number(ageOnly[1]);
    const sexOnly = full.match(/(?:sex|gender)\s*[:\-]\s*(male|female|m|f)\b/i);
    if (sexOnly) header.sex = /^f/i.test(sexOnly[1]) ? 'female' : 'male';
  }

  // Sample collection date
  const dtMatch = full.match(/(?:sample\s*collection\s*date|sample\s*collected\s*on|report\s*date|collected\s*on)\s*[:\-]?\s*([0-9A-Za-z\/\- ]{8,14})/i);
  if (dtMatch) {
    header.reportDate = parseDateTokenToIso(dtMatch[1]);
  }

  // Booking / Order ID
  const idMatch = full.match(/(?:booking\s*id|order\s*id)\s*[:\-]\s*([A-Z0-9\-]{5,24})/i);
  if (idMatch) header.orderId = idMatch[1];

  // Weight & Height (e.g. "59 Weight (kgs.)", "5'1\" Height (ft/in)")
  const wtMatch = full.match(/\b(\d{2,3}(?:\.\d+)?)\s*(?:kgs?\.?\s*)?weight\b/i) || full.match(/weight\s*(?:\(kgs?\.?\))?\s*[:\-]?\s*(\d{2,3}(?:\.\d+)?)/i);
  if (wtMatch) {
    const w = Number(wtMatch[1]);
    if (w >= 20 && w <= 250) header.weightKg = w;
  }
  const htMatch = full.match(/(\d)\s*'\s*(\d{1,2})\s*"?\s*height/i) || full.match(/height\s*(?:\(ft\/in\))?\s*[:\-]?\s*(\d)\s*'\s*(\d{1,2})/i);
  if (htMatch) {
    const ft = Number(htMatch[1]);
    const inch = Number(htMatch[2]);
    if (ft >= 3 && ft <= 8 && inch < 12) {
      header.heightCm = Math.round((ft * 12 + inch) * 2.54);
    }
  }

  // Known Indian diagnostic labs
  if (/healthians/i.test(full)) header.labName = 'Healthians Labs';
  else if (/lal\s*pathlabs/i.test(full)) header.labName = 'Dr Lal PathLabs';
  else if (/thyrocare/i.test(full)) header.labName = 'Thyrocare';
  else if (/apollo/i.test(full)) header.labName = 'Apollo Diagnostics';
  else if (/metropolis/i.test(full)) header.labName = 'Metropolis Healthcare';
  else if (/tata\s*1mg|1mg/i.test(full)) header.labName = 'Tata 1mg Labs';
  else if (/srl|agilus/i.test(full)) header.labName = 'Agilus / SRL Diagnostics';
  else if (/orange\s*health/i.test(full)) header.labName = 'Orange Health Labs';

  return header;
}

function cleanLineForParsing(line = '') {
  return String(line)
    .replace(/[|]/g, '  ')
    .replace(NOISE_TOKENS_RE, ' ')
    .replace(/\s+\*\s+/g, ' ')
    .replace(/\s+[HL]\s+(?=\d)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isMetadataOrProseLine(line = '') {
  const s = line.trim();
  if (!s) return true;
  if (s.length > 98) return true; // skip narrative footnote paragraphs
  if (/^\d+\.\s+[A-Z]/.test(s)) return true; // skip numbered remarks ("1. HbA1c is used...")
  if (/^(patient\s*name|referred\s*by|sample\s*collected|sample\s*received|report\s*generated|sample\s*temperature|report\s*status|sample\s*type|customer\s*since|booking\s*id|order\s*id|barcode|sin\s*no|age\s*[:\/]|sex\s*[:\-]|method\s*:|machine\s*:|description\s*:|frequency\s*of|no\.\s*of\s*test|performed\s*test|reference\s*:|interpretation\s*:|remarks)/i.test(s)) {
    return true;
  }
  return false;
}

/**
 * Deterministic Indian lab table parser supporting:
 * - Single-line rows ("ALT (SGPT)   Serum   68.4   U/L   0 - 45")
 * - Multi-line Healthians rows (Name \n Method: ... \n Machine: ... \n Value Unit RefLow - RefHigh)
 * - Summary colon rows ("ALT/SGPT : 9 U/L") — detailed rows with ref ranges ALWAYS overwrite summary rows.
 */
export function parseLabText(rawText, fallbackReportDate = new Date().toISOString().slice(0, 10)) {
  const rawLines = String(rawText || '').split(/\r?\n/);
  const byKey = new Map();
  const patientHeader = extractPatientHeader(rawText);

  const upsertResult = (nameCandidate, restStr, originalLine, hasExplicitRangeHint = false) => {
    const marker = normalizeMarkerName(nameCandidate);
    if (!marker) return false;

    const m = String(restStr).trim().match(/^([<>]?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d+)?|\d+(?:\.\d+)?)\s*(?:[*HL!]\s*)?([A-Za-zµμ/%^*0-9./]+)?(?:\s+(\d+(?:\.\d+)?)\s*[-–to]+\s*(\d+(?:\.\d+)?))?/);
    if (!m) return false;

    const rawValStr = m[1].replace(/[<>,\s]/g, '');
    const rawVal = Number(rawValStr);
    if (!Number.isFinite(rawVal)) return false;

    const rawUnit = m[2] && !/^\d/.test(m[2]) && !/^[*HL!]$/.test(m[2]) ? m[2] : marker.unit;
    const conv = convertToCanonicalUnit(marker.key, rawVal, rawUnit);

    const parsedRefPresent = m[3] !== undefined && m[4] !== undefined;
    const refLow = parsedRefPresent && Number.isFinite(Number(m[3])) ? Number(m[3]) : marker.refLow;
    const refHigh = parsedRefPresent && Number.isFinite(Number(m[4])) ? Number(m[4]) : marker.refHigh;

    const existing = byKey.get(marker.key);
    // Keep detailed department row with explicit ref range over summary/marketing mention
    if (existing && existing.hasExplicitRange && !parsedRefPresent && !hasExplicitRangeHint) {
      return true;
    }

    const hasInequality = /[<>]/.test(m[1]);
    const outOfRange = conv.value < refLow || conv.value > refHigh;
    const needsReview = hasInequality || conv.converted || outOfRange;

    byKey.set(marker.key, {
      key: marker.key,
      loinc: marker.loinc,
      name: marker.name,
      rawName: nameCandidate,
      rawLine: originalLine.slice(0, 140),
      value: conv.value,
      unit: conv.unit,
      converted: conv.converted,
      originalUnit: conv.originalUnit || null,
      refLow,
      refHigh,
      hasExplicitRange: parsedRefPresent || hasExplicitRangeHint,
      page: 1,
      confidence: needsReview ? 'needs_review' : 'high',
      needsReview,
      outOfRange,
    });
    return true;
  };

  for (let i = 0; i < rawLines.length; i++) {
    const rawLine = rawLines[i].trim();
    if (isMetadataOrProseLine(rawLine) || rawLine.length < 3) continue;

    // Pattern A: Summary colon format ("Alanine Aminotransferase (ALT/SGPT) : 9 U/L")
    const colonMatch = rawLine.match(/^([A-Za-z][A-Za-z0-9\s()\-.,/+%]{2,55}?)\s*:\s*([<>]?\s*\d+(?:\.\d+)?\s*[A-Za-zµμ/%^*0-9./]*)/);
    if (colonMatch && !/ratio|target|goal|risk|optimal|moderate|high|low/i.test(colonMatch[1])) {
      if (upsertResult(colonMatch[1].trim(), colonMatch[2], rawLine, false)) continue;
    }

    const cleaned = cleanLineForParsing(rawLine);

    // Pattern B: Single-line "Test Name   Value   Unit   RefLow - RefHigh"
    const singleMatch = cleaned.match(/^([A-Za-z][A-Za-z0-9\s()\-.,/+%]*?)\s+([<>]?\s*\d{1,3}(?:,\d{2,3})*(?:\.\d+)?\b.*)/);
    if (singleMatch) {
      const namePart = singleMatch[1].replace(/[:\-]+$/, '').trim();
      if (upsertResult(namePart, singleMatch[2], rawLine)) continue;
    }

    // Pattern C: Multi-line Healthians format — scan ahead up to 4 lines skipping "Method:" / "Machine:"
    const nameCandidate = cleaned.replace(/[:\-]+$/, '').trim();
    if (nameCandidate.length <= 58 && normalizeMarkerName(nameCandidate)) {
      for (let look = 1; look <= 4 && i + look < rawLines.length; look++) {
        const nextRaw = rawLines[i + look].trim();
        if (!nextRaw) continue;
        if (/^(method|machine|derived|calculated)\s*[:\-]/i.test(nextRaw)) continue;
        const nextClean = cleanLineForParsing(nextRaw);
        if (/^[<>]?\s*\d/.test(nextClean)) {
          if (upsertResult(nameCandidate, nextClean, `${rawLine} → ${nextRaw}`, nextClean.includes('-'))) {
            i += look;
            break;
          }
        }
        // Stop scanning if we hit a totally different label
        break;
      }
    }
  }

  const results = [...byKey.values()];
  return {
    reportDate: patientHeader.reportDate || fallbackReportDate,
    patientHeader,
    count: results.length,
    needsReviewCount: results.filter((r) => r.needsReview).length,
    results,
  };
}

/**
 * Parses Samsung Health CSV exports (handles top metadata line + daily aggregation).
 */
export function parseSamsungHealthCsv(csvText) {
  const rawLines = String(csvText || '').split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (rawLines.length < 2) return { rows: [], detectedColumns: [] };

  let headerIdx = 0;
  if (rawLines[0].toLowerCase().startsWith('com.samsung.') && rawLines.length >= 3) {
    headerIdx = 1;
  }

  const headers = rawLines[headerIdx].split(',').map((h) => h.trim().replace(/^"|"$/g, '').toLowerCase());
  const findCol = (patterns) => headers.findIndex((h) => patterns.some((p) => h.includes(p)));

  const dateCol = findCol(['date', 'start_time', 'day_time', 'update_time', 'timestamp']);
  const rhrCol = findCol(['resting', 'heart_rate', 'rhr', 'pulse', 'bpm']);
  const stepsCol = findCol(['step_count', 'steps', 'count']);
  const sleepCol = findCol(['sleep_hours', 'sleep_duration', 'sleep']);
  const spo2Col = findCol(['spo2', 'oxygen']);

  const byDate = new Map();

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const cols = rawLines[i].split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (cols.length < 2) continue;

    const rawDate = dateCol >= 0 ? cols[dateCol] : cols[0];
    const dateMatch = String(rawDate).match(/(\d{4}-\d{2}-\d{2})/);
    if (!dateMatch) continue;
    const date = dateMatch[1];

    const entry = byDate.get(date) || { date, rhrSamples: [], steps: 0, sleepHours: null, spo2Min: null, source: 'samsung-health-csv' };

    if (rhrCol >= 0 && cols[rhrCol] !== '') {
      const hr = Number(cols[rhrCol]);
      if (Number.isFinite(hr) && hr >= 35 && hr <= 190) entry.rhrSamples.push(hr);
    }
    if (stepsCol >= 0 && cols[stepsCol] !== '') {
      const st = Number(cols[stepsCol]);
      if (Number.isFinite(st) && st >= 0 && st <= 80000) entry.steps += st;
    }
    if (sleepCol >= 0 && cols[sleepCol] !== '') {
      let sl = Number(cols[sleepCol]);
      if (Number.isFinite(sl) && sl > 0) {
        if (sl > 24 && sl < 1500) sl = sl / 60;
        else if (sl >= 1500) sl = sl / 3600000;
        entry.sleepHours = Math.round(sl * 10) / 10;
      }
    }
    if (spo2Col >= 0 && cols[spo2Col] !== '') {
      const sp = Number(cols[spo2Col]);
      if (Number.isFinite(sp) && sp >= 70 && sp <= 100) {
        entry.spo2Min = entry.spo2Min === null ? sp : Math.min(entry.spo2Min, sp);
      }
    }

    byDate.set(date, entry);
  }

  const rows = [...byDate.values()].map((d) => ({
    date: d.date,
    ...(d.rhrSamples.length ? { restingHr: Math.round(d.rhrSamples.reduce((a, b) => a + b, 0) / d.rhrSamples.length) } : {}),
    ...(d.steps > 0 ? { steps: Math.round(d.steps) } : {}),
    ...(d.sleepHours !== null ? { sleepHours: d.sleepHours } : {}),
    ...(d.spo2Min !== null ? { spo2Min: Math.round(d.spo2Min) } : {}),
    source: d.source,
  })).sort((a, b) => a.date.localeCompare(b.date));

  return { rows, detectedColumns: headers };
}
