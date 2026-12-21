import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { FhirStore } from './fhir/store.mjs';
import { MARKERS, BODY_SYSTEMS } from './fhir/loinc-ucum.mjs';
import { getCdsServicesDiscovery, evaluatePatientView, evaluateOrderSelectHook } from './cdss/hooks-engine.mjs';
import { PMH_LABELS, ROS_LABELS } from './cdss/packs/pack6-ros-multispecialty.mjs';
import { lookupIcd10, searchPubMed, suggestIcd10ForPatient, buildPubMedQueryForCard } from './cdss/evidence-connectors.mjs';
import { extractTextFromPdfBuffer, parseLabText, parseSamsungHealthCsv } from './cdss/lab-parser.mjs';
import { probeMedGemma, explainOrganOrQuestion, getAiConfig, setAiConfig } from './ai/medgemma-client.mjs';
import { INDIAN_BRAND_DB, parseRxTextToMeds } from './cdss/indian-drug-db.mjs';
import { redactPii, parseDeviceReading, parseVoiceSymptoms, PLAIN_LANGUAGE_ZONES, deduplicateLabResults } from './cdss/ingestion-pipeline.mjs';
import { INDIAN_LANGUAGES, ZONE_TITLES_BY_LANG, buildTtsHealthSummary, buildVoiceReply, analyzeFreeformSymptom } from './cdss/indian-languages.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(__dirname, 'public');
const NODE_MODULES = path.join(PROJECT_ROOT, 'node_modules');

const PORT = Number(process.env.PORT || 3456);
const HOST = process.env.HOST || '0.0.0.0';
const defaultStore = new FhirStore(path.join(PROJECT_ROOT, 'data', 'fhir-store.json'));
if (!process.env.MEDGEMMA_URL && defaultStore.getSavedAiConfig()?.endpointUrl) {
  try { setAiConfig({ endpointUrl: defaultStore.getSavedAiConfig().endpointUrl }); } catch {}
}

const workspaceStores = new Map([['default', defaultStore]]);
const shareCodeToWorkspace = new Map();
const opdTokenToWorkspace = new Map();

export function sanitizeWorkspaceId(raw) {
  const val = String(raw || '').trim();
  if (!val || val === 'default') return 'default';
  return /^[a-zA-Z0-9_-]{3,48}$/.test(val) ? val : 'default';
}

export function getStoreForWorkspace(rawId) {
  const wsId = sanitizeWorkspaceId(rawId);
  if (workspaceStores.has(wsId)) return workspaceStores.get(wsId);
  const filePath = path.join(PROJECT_ROOT, 'data', 'workspaces', `${wsId}.json`);
  const wsStore = new FhirStore(filePath);
  workspaceStores.set(wsId, wsStore);
  return wsStore;
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.wasm': 'application/wasm',
  '.bin': 'application/octet-stream',
};

function sendJson(res, status, data) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(data, null, 2));
}

function readJsonBody(req, maxBytes = 25 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    let tooLarge = false;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new Error('File too large (max ~18 MB PDF). Try compressing or pasting text.'));
        return;
      }
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch {
        reject(new Error('Invalid JSON payload'));
      }
    });
    req.on('error', reject);
  });
}

function serveStaticFile(res, filePath) {
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(filePath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(filePath).pipe(res);
}

async function buildHydratedState(activeStore = defaultStore) {
  const ctx = activeStore.getPatientContext();
  const cdss = evaluatePatientView(ctx);
  cdss.cards = cdss.cards.map((c) => ({
    ...c,
    extension: {
      ...c.extension,
      pubmedQuery: buildPubMedQueryForCard(c),
    },
  }));
  const suggestedIcd10 = suggestIcd10ForPatient(ctx, cdss);
  const medgemma = await probeMedGemma();
  return {
    patient: ctx.patient,
    reports: ctx.reports,
    latest: ctx.latest,
    previous: ctx.previous,
    history: ctx.history,
    medications: ctx.medications,
    painPins: ctx.painPins || [],
    carePlan: ctx.carePlan,
    markers: MARKERS,
    bodySystems: BODY_SYSTEMS,
    pmhLabels: PMH_LABELS,
    rosLabels: ROS_LABELS,
    suggestedIcd10,
    aiConfig: getAiConfig(),
    medgemma,
    cdss,
    familyProfiles: activeStore.getFamilyProfiles(),
    latestPushback: activeStore.getLatestPushback(),
    auditLogs: activeStore.getAuditLogs().slice(0, 20),
    plainLanguageZones: PLAIN_LANGUAGE_ZONES,
    indianLanguages: INDIAN_LANGUAGES,
    zoneTitlesByLang: ZONE_TITLES_BY_LANG,
    indianBrands: INDIAN_BRAND_DB.slice(0, 12),
  };
}

const server = http.createServer(async (req, res) => {
  try {
    const urlObj = new URL(req.url || '/', `http://localhost:${PORT}`);
    const pathname = urlObj.pathname;
    const wsId = sanitizeWorkspaceId(req.headers['x-bodyatlas-workspace'] || urlObj.searchParams.get('ws') || 'default');
    const store = getStoreForWorkspace(wsId);

    // ── HL7 CDS Hooks v2.0 Standard Endpoints ──
    if (req.method === 'GET' && pathname === '/cds-services') {
      return sendJson(res, 200, getCdsServicesDiscovery());
    }
    if (req.method === 'POST' && (pathname === '/cds-services/patient-view' || pathname === '/cds-services/bodyatlas-patient-view')) {
      const ctx = store.getPatientContext();
      const result = evaluatePatientView(ctx);
      return sendJson(res, 200, { cards: result.cards, triage: result.triage, calculators: result.calculators });
    }
    if (req.method === 'POST' && (pathname === '/cds-services/order-select' || pathname === '/cds-services/bodyatlas-order-select')) {
      const body = await readJsonBody(req);
      const proposed = body.proposedMedication
        || body.context?.draftOrders?.entry?.[0]?.resource?.medicationCodeableConcept?.text
        || body.medication
        || '';
      const ctx = store.getPatientContext();
      const result = evaluateOrderSelectHook(ctx, proposed);
      return sendJson(res, 200, result);
    }

    // ── Live Free Official Clinical Connectors (PubMed + NLM ICD-10-CM) ──
    if (req.method === 'GET' && pathname === '/api/connectors/icd10') {
      const q = urlObj.searchParams.get('q') || '';
      const max = Number(urlObj.searchParams.get('max') || 8);
      return sendJson(res, 200, await lookupIcd10(q, max));
    }
    if (req.method === 'GET' && pathname === '/api/connectors/pubmed') {
      const q = urlObj.searchParams.get('q') || '';
      const max = Number(urlObj.searchParams.get('max') || 3);
      return sendJson(res, 200, await searchPubMed(q, max));
    }

    // ── Application REST API ──
    if (req.method === 'GET' && pathname === '/api/state') {
      return sendJson(res, 200, await buildHydratedState(store));
    }
    if (req.method === 'GET' && pathname === '/api/fhir/bundle') {
      return sendJson(res, 200, store.getBundle());
    }
    if (req.method === 'POST' && pathname === '/api/labs/parse') {
      const body = await readJsonBody(req);
      let rawText = body.rawText || '';
      let pagesMeta = null;
      if (body.pdfBase64) {
        const cleanB64 = body.pdfBase64.replace(/^data:application\/pdf;base64,/, '');
        const buf = Buffer.from(cleanB64, 'base64');
        const extracted = await extractTextFromPdfBuffer(buf);
        pagesMeta = extracted.pages.map((p) => ({ pageNumber: p.pageNumber, lineCount: p.lines.length }));
        rawText = extracted.fullText;
        const parsed = parseLabText(rawText, body.reportDate);
        return sendJson(res, 200, {
          ...parsed,
          pagesMeta,
          totalChars: extracted.totalChars,
          isLikelyScanned: extracted.isLikelyScanned,
          rawPreview: rawText.slice(0, 2200),
        });
      }
      const parsed = parseLabText(rawText, body.reportDate);
      const totalChars = rawText.replace(/\s+/g, '').length;
      return sendJson(res, 200, {
        ...parsed,
        pagesMeta: body.pagesMeta || pagesMeta,
        totalChars,
        isLikelyScanned: typeof body.isLikelyScanned === 'boolean' ? body.isLikelyScanned : false,
        rawPreview: rawText.slice(0, 2200),
      });
    }
    if (req.method === 'POST' && pathname === '/api/labs/commit') {
      const body = await readJsonBody(req);
      const report = body.replaceDemo
        ? store.replaceWithUserReport(body)
        : store.addVerifiedLabObservations(body);
      return sendJson(res, 200, { report, replacedDemo: Boolean(body.replaceDemo), state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/bp') {
      const body = await readJsonBody(req);
      const entry = store.addBpReading(body);
      return sendJson(res, 200, { entry, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/watch/import') {
      const body = await readJsonBody(req);
      const parsed = parseSamsungHealthCsv(body.csvText || '');
      const saved = store.addWearableMetrics(parsed.rows);
      return sendJson(res, 200, { ...saved, detectedColumns: parsed.detectedColumns, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/checkin') {
      const body = await readJsonBody(req);
      const patient = store.updateSymptomsAndProfile(body);
      return sendJson(res, 200, { patient, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/doctor/careplan') {
      const body = await readJsonBody(req);
      const carePlan = store.saveDoctorCarePlan(body);
      return sendJson(res, 200, { carePlan, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/pain-pins') {
      const body = await readJsonBody(req);
      const pin = store.addPainPin(body);
      return sendJson(res, 200, { pin, state: await buildHydratedState(store) });
    }
    if (req.method === 'DELETE' && pathname.startsWith('/api/pain-pins/')) {
      const id = pathname.slice('/api/pain-pins/'.length);
      const removed = store.deletePainPin(id);
      return sendJson(res, 200, { removed, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/ai/config') {
      const body = await readJsonBody(req);
      const aiConfig = setAiConfig(body);
      store.saveAiConfig({ endpointUrl: aiConfig.isRemote ? aiConfig.endpointUrl : '' });
      const medgemma = await probeMedGemma();
      return sendJson(res, 200, { aiConfig, medgemma, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/ai/explain') {
      const body = await readJsonBody(req);
      const ctx = store.getPatientContext();
      const evalResult = evaluatePatientView(ctx);
      const out = await explainOrganOrQuestion({ organ: body.organ || 'overview', question: body.question || '', ctx, evalResult });
      return sendJson(res, 200, out);
    }
    if (req.method === 'POST' && pathname === '/api/reset') {
      store.resetToSample();
      return sendJson(res, 200, await buildHydratedState(store));
    }

    // ── Clinic Pilot v1 APIs: Zero-Login QR + PIN, Rx Pushback, Health Connect, WhatsApp/Device Ingestion, Profiles ──
    const clientIp = req.socket?.remoteAddress || '127.0.0.1';

    if (req.method === 'GET' && pathname === '/api/v1/profiles') {
      return sendJson(res, 200, store.getFamilyProfiles());
    }
    if (req.method === 'POST' && pathname === '/api/v1/profiles/switch') {
      const body = await readJsonBody(req);
      store.switchFamilyProfile(body.profileKey || 'mom');
      return sendJson(res, 200, await buildHydratedState(store));
    }
    if (req.method === 'GET' && pathname === '/api/v1/audit-logs') {
      return sendJson(res, 200, { logs: store.getAuditLogs() });
    }
    if (req.method === 'POST' && pathname === '/api/v1/share/create') {
      const body = await readJsonBody(req);
      const session = store.createShareSession({
        scopes: body.scopes || {},
        ttlMinutes: body.ttlMinutes || 120,
        ipAddress: clientIp,
      });
      shareCodeToWorkspace.set(session.shortCode, wsId);
      return sendJson(res, 200, { ...session, auditLogs: store.getAuditLogs().slice(0, 10) });
    }
    if (req.method === 'POST' && pathname === '/api/v1/share/revoke') {
      const body = await readJsonBody(req);
      const resRevoke = store.revokeShareSession(body.sessionId, clientIp);
      return sendJson(res, 200, { ...resRevoke, auditLogs: store.getAuditLogs().slice(0, 10) });
    }
    if (req.method === 'POST' && pathname === '/api/v1/opd/unlock') {
      const body = await readJsonBody(req);
      const targetWs = shareCodeToWorkspace.get(String(body.shortCode || '').trim().toUpperCase()) || wsId;
      const targetStore = getStoreForWorkspace(targetWs);
      const unlocked = targetStore.unlockShareSession({
        shortCode: body.shortCode,
        pin: body.pin,
        ipAddress: clientIp,
      });
      opdTokenToWorkspace.set(unlocked.opdToken, targetWs);
      return sendJson(res, 200, unlocked);
    }
    if (req.method === 'GET' && pathname === '/api/v1/opd/brief') {
      const auth = req.headers.authorization || '';
      const token = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (urlObj.searchParams.get('token') || '');
      const targetWs = opdTokenToWorkspace.get(token) || wsId;
      const targetStore = getStoreForWorkspace(targetWs);
      const session = targetStore.validateOpdToken(token);
      if (!session) return sendJson(res, 401, { error: 'Invalid, expired, or revoked OPD session token.' });

      const hydrated = await buildHydratedState(targetStore);
      return sendJson(res, 200, {
        session: {
          sessionId: session.sessionId,
          shortCode: session.shortCode,
          allowedScopes: session.allowedScopes,
          expiresAt: session.expiresAt,
        },
        patient: hydrated.patient,
        latest: session.allowedScopes.shareLabs ? hydrated.latest : {},
        painPins: session.allowedScopes.sharePainPins ? hydrated.painPins : [],
        cdss: {
          triage: hydrated.cdss.triage,
          calculators: session.allowedScopes.shareVitals ? hydrated.cdss.calculators : { ...hydrated.cdss.calculators, bp: { count: 0, latest: null, avg7d: null, crisis: false } },
          cards: hydrated.cdss.cards,
        },
        suggestedIcd10: hydrated.suggestedIcd10,
      });
    }
    if (req.method === 'POST' && pathname === '/api/v1/opd/pushback') {
      const body = await readJsonBody(req);
      const ctx = store.getPatientContext();
      const meds = parseRxTextToMeds(body.rxText || '');
      const safetyWarnings = [];
      for (const med of meds) {
        const check = evaluateOrderSelectHook(ctx, med.raw);
        for (const c of check.cards) {
          if (c.indicator === 'critical' || c.indicator === 'warning') {
            safetyWarnings.push({
              medication: med.raw,
              brand: med.brand,
              generic: med.generic,
              priority: c.extension?.priority || 'P1',
              summary: c.summary,
              detail: c.detail,
            });
          }
        }
      }
      if (safetyWarnings.length > 0 && !body.forceApprove) {
        return sendJson(res, 200, {
          requiresClinicianAck: true,
          parsedMedications: meds,
          safetyWarnings,
        });
      }
      const pushback = store.saveDoctorPushback({
        sessionId: body.sessionId || null,
        rxImageDataUrl: body.rxImageDataUrl || null,
        rxText: body.rxText || '',
        extractedMedications: meds,
        orderedTests: body.orderedTests || [],
        lifestyleNudges: body.lifestyleNudges || [],
        followupDays: body.followupDays || 30,
        signedBy: body.signedBy || 'Dr. Sidharth Pani',
        doctorNote: body.doctorNote || '',
        ipAddress: clientIp,
      });
      return sendJson(res, 200, {
        requiresClinicianAck: false,
        pushback,
        safetyWarnings,
        state: await buildHydratedState(store),
      });
    }
    if (req.method === 'POST' && pathname === '/api/v1/vitals/batch') {
      const body = await readJsonBody(req);
      const result = store.ingestVitalsBatch(body.readings || []);
      return sendJson(res, 200, { ...result, state: await buildHydratedState(store) });
    }
    if (req.method === 'POST' && pathname === '/api/v1/intake/voice-symptoms') {
      const body = await readJsonBody(req);
      const transcript = String(body.transcript || '').trim();
      const parsed = parseVoiceSymptoms(transcript);
      if (body.applyToProfile && transcript) {
        const currentCc = store.getPatientContext().patient?.chiefComplaint || '';
        const updatedCc = currentCc && !currentCc.toLowerCase().includes(transcript.toLowerCase())
          ? `${currentCc}; Voice note: ${transcript}`.slice(0, 400)
          : transcript.slice(0, 400);
        store.updateSymptomsAndProfile({
          chiefComplaint: updatedCc,
          ...(parsed.matchedCount > 0 ? { ros: parsed.rosUpdates } : {}),
        });
      }
      const nextState = body.applyToProfile ? await buildHydratedState(store) : undefined;
      const evalResult = nextState?.cdss || evaluatePatientView(store.getPatientContext());
      const freeform = analyzeFreeformSymptom({
        transcript,
        matched: parsed.matched,
        evalResult,
        langCode: body.langCode || 'en',
      });
      // If a remote/local LLM (MedGemma / Ollama) is reachable, let it enrich the reply naturally
      let ttsReply = freeform.reply;
      if (transcript) {
        const aiOut = await explainOrganOrQuestion({
          organ: freeform.organ,
          question: `Patient spoke in ${body.langCode || 'en'}: "${transcript}". Give a concise 2-sentence empathetic response in simple language (no diagnosis), connecting any relevant lab flags and asking 1 clarifying question.`,
          ctx: store.getPatientContext(),
          evalResult,
        });
        if ((aiOut?.mode === 'live-cloud-medgemma' || aiOut?.mode === 'medgemma-live') && aiOut.answer) {
          ttsReply = aiOut.answer;
        }
      }
      const englishReply = analyzeFreeformSymptom({
        transcript,
        matched: parsed.matched,
        evalResult,
        langCode: 'en',
      }).reply;
      return sendJson(res, 200, {
        ...parsed,
        primaryZone: parsed.primaryZone || freeform.zoneId,
        inferredOrgan: freeform.organ,
        ttsReply,
        englishReply,
        state: nextState,
      });
    }
    if (req.method === 'GET' && pathname === '/api/v1/tts/summary') {
      const langCode = urlObj.searchParams.get('lang') || 'en';
      const ctx = store.getPatientContext();
      const cdss = evaluatePatientView(ctx);
      const text = buildTtsHealthSummary({
        triageLevel: cdss.triage.level,
        patientName: ctx.patient.name,
        cardsCount: cdss.cards.length,
        langCode,
      });
      return sendJson(res, 200, { langCode, text });
    }
    if (req.method === 'POST' && (pathname === '/api/v1/ingest/document' || pathname === '/api/v1/ingest/whatsapp-webhook')) {
      const body = await readJsonBody(req);
      const docType = body.docType || 'lab_report';
      const redactedText = redactPii(body.rawText || '');

      if (docType === 'device_snap') {
        const device = parseDeviceReading(redactedText);
        if (device.deviceType === 'bp_monitor' && device.values && body.autoCommit !== false) {
          store.addBpReading({ ...device.values, source: 'omron-ocr' });
        }
        return sendJson(res, 200, {
          channel: pathname.includes('whatsapp') ? 'whatsapp' : 'mobile_camera',
          piiRedacted: true,
          redactedPreview: redactedText.slice(0, 400),
          device,
          state: await buildHydratedState(store),
        });
      }

      const parsed = parseLabText(redactedText, body.reportDate);
      const existingLatest = Object.values(store.getMarkerTimeline().latest || {});
      const { unique, duplicatesSkipped } = deduplicateLabResults(existingLatest, parsed.results, parsed.reportDate);
      let committed = null;
      if (body.autoCommit && unique.length > 0) {
        committed = store.addVerifiedLabObservations({
          labName: body.labName || (pathname.includes('whatsapp') ? 'WhatsApp Lab Forward' : 'Mobile Camera OCR'),
          date: parsed.reportDate,
          results: unique,
        });
      }
      const whatsappReply = unique.length
        ? `Got your report! ${unique.filter((r) => !r.outOfRange).length} markers normal, ${unique.filter((r) => r.outOfRange).length} markers flagged for doctor review.${duplicatesSkipped ? ` (${duplicatesSkipped} duplicate markers skipped)` : ''}`
        : 'Report received, please verify unclear numbers in the app.';

      return sendJson(res, 200, {
        channel: pathname.includes('whatsapp') ? 'whatsapp' : 'mobile_camera',
        piiRedacted: true,
        redactedPreview: redactedText.slice(0, 500),
        parsed: { ...parsed, results: unique, duplicatesSkipped },
        committed,
        whatsappReply,
        state: committed ? await buildHydratedState(store) : undefined,
      });
    }
    if (req.method === 'POST' && pathname === '/api/v1/ingest/ocr-image') {
      const body = await readJsonBody(req);
      const ocrUrl = (process.env.OCR_SERVICE_URL || '').trim().replace(/\/+$/, '');
      if (!ocrUrl) {
        return sendJson(res, 200, {
          ocrConfigured: false,
          message: 'Scanned/image PDF detected. Deploy ocr-service (OCRia-nano-1) and set OCR_SERVICE_URL in Railway to auto-OCR scanned pages.',
          results: [],
          count: 0,
        });
      }
      const pages = Array.isArray(body.images) ? body.images : (body.imageBase64 ? [body.imageBase64] : []);
      if (!pages.length) return sendJson(res, 400, { error: 'No page images provided.' });
      const texts = [];
      for (let idx = 0; idx < pages.length; idx++) {
        const resp = await fetch(`${ocrUrl}/ocr`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ imageBase64: pages[idx], filename: `page-${idx + 1}.jpg` }),
        });
        if (!resp.ok) throw new Error(`OCRia-nano-1 returned HTTP ${resp.status}`);
        const data = await resp.json();
        if (data.text) texts.push(data.text);
      }
      const redactedText = redactPii(texts.join('\n'));
      const parsed = parseLabText(redactedText, body.reportDate);
      return sendJson(res, 200, {
        ocrConfigured: true,
        engine: 'ocria-nano-1',
        piiRedacted: true,
        fullText: redactedText,
        rawPreview: redactedText.slice(0, 2200),
        ...parsed,
      });
    }

    // ── Offline Local Vendor Modules (Zero CDN) ──
    if (pathname.startsWith('/vendor/three/')) {
      const rel = pathname.replace('/vendor/three/', '');
      const safe = path.normalize(path.join(NODE_MODULES, 'three', rel));
      if (!safe.startsWith(path.join(NODE_MODULES, 'three'))) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return serveStaticFile(res, safe);
    }
    if (pathname.startsWith('/vendor/gsap/')) {
      const rel = pathname.replace('/vendor/gsap/', '');
      const safe = path.normalize(path.join(NODE_MODULES, 'gsap', rel));
      if (!safe.startsWith(path.join(NODE_MODULES, 'gsap'))) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return serveStaticFile(res, safe);
    }
    if (pathname.startsWith('/vendor/pdfjs/')) {
      const rel = pathname.replace('/vendor/pdfjs/', '');
      const safe = path.normalize(path.join(NODE_MODULES, 'pdfjs-dist', rel));
      if (!safe.startsWith(path.join(NODE_MODULES, 'pdfjs-dist'))) {
        res.writeHead(403);
        return res.end('Forbidden');
      }
      return serveStaticFile(res, safe);
    }

    // ── Static Frontend ──
    if (pathname === '/' || pathname === '/index.html') {
      return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
    }
    const staticPath = path.normalize(path.join(PUBLIC_DIR, pathname.slice(1)));
    if (staticPath.startsWith(PUBLIC_DIR) && fs.existsSync(staticPath)) {
      return serveStaticFile(res, staticPath);
    }

    // SPA fallback
    return serveStaticFile(res, path.join(PUBLIC_DIR, 'index.html'));
  } catch (err) {
    console.error('[server error]', err);
    return sendJson(res, 400, { error: err?.message || 'Request failed' });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`BodyAtlas India CDSS listening on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}`);
});
