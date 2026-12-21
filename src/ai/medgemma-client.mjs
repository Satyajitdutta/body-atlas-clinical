/**
 * Local Ollama / Free Google Colab T4 (MedGemma-4B-IT) Connector
 * Strictly constrained to plain-language explanations & Q&A on top of deterministic CDSS output.
 * INDIA DPDP PRIVACY: Strips patient name, initials, ABHA ID, Lab Order #, and lab brand before
 * sending ANY clinical context to a remote/cloud endpoint.
 * Falls back cleanly to a Deterministic Clinical Explainer when no AI endpoint is connected.
 */

import { MARKERS } from '../fhir/loinc-ucum.mjs';
import { PMH_LABELS, ROS_LABELS } from '../cdss/packs/pack6-ros-multispecialty.mjs';

const DEFAULT_OLLAMA_URL = 'http://127.0.0.1:11434';

let runtimeConfig = {
  endpointUrl: (process.env.MEDGEMMA_URL || DEFAULT_OLLAMA_URL).replace(/\/+$/, ''),
  apiKey: process.env.MEDGEMMA_API_KEY || '',
};

export function getAiConfig() {
  const isRemote = !/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/i.test(runtimeConfig.endpointUrl);
  return {
    endpointUrl: runtimeConfig.endpointUrl,
    hasApiKey: Boolean(runtimeConfig.apiKey),
    isRemote,
    providerType: isRemote ? 'colab-or-cloud' : 'local-ollama',
  };
}

export function setAiConfig({ endpointUrl = '', apiKey } = {}) {
  const raw = String(endpointUrl || '').trim().replace(/\/+$/, '');
  if (!raw) {
    runtimeConfig.endpointUrl = DEFAULT_OLLAMA_URL;
  } else if (/^https?:\/\/[a-zA-Z0-9.-]+(:\d+)?(\/.*)?$/.test(raw)) {
    runtimeConfig.endpointUrl = raw;
  } else {
    throw new Error('Invalid endpoint URL. Use https://xxxx.trycloudflare.com or http://127.0.0.1:11434.');
  }
  if (typeof apiKey === 'string') {
    runtimeConfig.apiKey = apiKey.trim();
  }
  return getAiConfig();
}

function authHeaders(extra = {}) {
  const h = { ...extra };
  if (runtimeConfig.apiKey) h.Authorization = `Bearer ${runtimeConfig.apiKey}`;
  return h;
}

/**
 * Pure helper — builds a strictly DE-IDENTIFIED clinical prompt context (DPDP-compliant).
 * NEVER includes patient name, initials, ABHA ID, order ID, or diagnostic lab name.
 */
export function buildDeidentifiedPromptContext({ organ = 'overview', question = '', ctx = {}, evalResult = {} }) {
  const patient = ctx.patient || {};
  const relevantCards = (evalResult.cards || []).filter((c) => {
    if (organ === 'overview') return true;
    const target = c.extension?.organ || '';
    if (organ === 'pancreas' || organ === 'metabolic') return target === 'metabolic' || target === 'pancreas';
    return target === organ;
  });

  const relevantMarkers = Object.values(ctx.latest || {}).filter((m) => {
    const meta = MARKERS[m.key];
    if (!meta) return false;
    if (organ === 'overview') return true;
    if (organ === 'pancreas') return meta.system === 'metabolic';
    return meta.system === organ;
  });

  const positivePmh = Object.entries(patient.pastHistory || {})
    .filter(([, v]) => Boolean(v))
    .map(([k]) => PMH_LABELS[k] || k);

  const positiveRos = Object.entries(patient.ros || {})
    .filter(([, v]) => Boolean(v))
    .map(([k]) => ROS_LABELS[k] || k);

  const painPinSites = (ctx.painPins || []).map((p) => `${p.structureName} (${p.painType}, ${p.severity}/10, ${p.duration})`);

  const deidentifiedData = {
    age: patient.age ?? null,
    sex: patient.sex ?? null,
    weightKg: patient.weightKg ?? null,
    waistCm: patient.waistCm ?? null,
    organFocus: organ,
    triageLevel: evalResult.triage?.level || 'P3',
    triageLabel: evalResult.triage?.label || 'Preventive & Monitor',
    positivePmh,
    positiveRos,
    painPinSites,
    relevantMarkers: relevantMarkers.map((m) => ({
      name: MARKERS[m.key]?.name || m.key,
      value: m.value,
      unit: m.unit,
      refLow: m.refLow,
      refHigh: m.refHigh,
    })),
    relevantCards: relevantCards.slice(0, 6).map((c) => ({
      priority: c.extension?.priority,
      summary: c.summary,
      patientTranslation: c.extension?.patientTranslation,
    })),
  };

  const prompt = [
    'You are a patient health-literacy assistant sitting strictly on top of a deterministic clinical decision support system (CDSS).',
    'STRICT SAFETY RULES: Never invent numbers, never change P0-P3 priority levels, never diagnose disease or cancer, and never prescribe or change medication doses.',
    `Patient Demographics (De-identified): ${deidentifiedData.age ?? 'Unknown'}y ${deidentifiedData.sex ?? 'unknown'}${deidentifiedData.weightKg ? `, ${deidentifiedData.weightKg} kg` : ''}${deidentifiedData.waistCm ? `, waist ${deidentifiedData.waistCm} cm` : ''}.`,
    `Organ Focus: ${organ}.`,
    `Patient Question: ${question || 'Explain what matters most for this system in calm, plain language.'}`,
    `Deterministic Max Priority: ${deidentifiedData.triageLevel} (${deidentifiedData.triageLabel}).`,
    `Relevant Verified Lab Values: ${deidentifiedData.relevantMarkers.map((m) => `${m.name}: ${m.value} ${m.unit} (ref ${m.refLow}-${m.refHigh})`).join('; ') || 'None on file'}.`,
    `Known PMH: ${positivePmh.join(', ') || 'None reported'}.`,
    `Positive Symptoms (ROS): ${positiveRos.join(', ') || 'None reported'}.`,
    `3D Pain Pin Locations: ${painPinSites.join('; ') || 'None logged'}.`,
    `Active CDSS Alert Cards: ${deidentifiedData.relevantCards.map((c) => `[${c.priority}] ${c.summary}`).join(' | ') || 'None'}.`,
    'Write a calm, clear 3-5 sentence plain-English explanation plus 2 specific questions the patient should ask their doctor.',
  ].join('\n');

  return { deidentifiedData, prompt, relevantCards, relevantMarkers };
}

export async function probeMedGemma() {
  const cfg = getAiConfig();
  const isCustomPort = !/:11434(\/|$)/.test(cfg.endpointUrl);

  // 1. Remote / Google Colab T4 FastAPI endpoint probe (/health)
  if (cfg.isRemote || isCustomPort) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      const res = await fetch(`${cfg.endpointUrl}/health`, {
        signal: controller.signal,
        headers: authHeaders({ Accept: 'application/json' }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const json = await res.json();
        if (json?.status === 'ok') {
          return {
            connected: true,
            model: json.model || 'google/medgemma-4b-it',
            provider: 'colab-or-cloud',
            url: cfg.endpointUrl,
            mode: 'live-cloud-medgemma',
          };
        }
      }
    } catch {
      // Fall through cleanly
    }
    return {
      connected: false,
      model: null,
      provider: 'colab-or-cloud',
      configuredUrl: cfg.endpointUrl,
      mode: 'deterministic-fallback',
    };
  }

  // 2. Local Ollama probe (/api/tags)
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 1200);
    const res = await fetch(`${cfg.endpointUrl}/api/tags`, { signal: controller.signal });
    clearTimeout(timer);
    if (!res.ok) return { connected: false, model: null, mode: 'deterministic-fallback', configuredUrl: cfg.endpointUrl };
    const json = await res.json();
    const models = (json.models || []).map((m) => m.name);
    const preferred = models.find((m) => /medgemma/i.test(m)) || models.find((m) => /gemma/i.test(m)) || null;
    if (!preferred) {
      return { connected: false, model: null, availableModels: models, mode: 'deterministic-fallback', configuredUrl: cfg.endpointUrl };
    }
    return { connected: true, model: preferred, provider: 'local-ollama', url: cfg.endpointUrl, mode: 'live-local-medgemma' };
  } catch {
    return { connected: false, model: null, mode: 'deterministic-fallback', configuredUrl: cfg.endpointUrl };
  }
}

export async function explainOrganOrQuestion({ organ = 'overview', question = '', ctx, evalResult }) {
  const status = await probeMedGemma();
  const { prompt, relevantCards } = buildDeidentifiedPromptContext({ organ, question, ctx, evalResult });

  // 1. Live Google Colab Free T4 / Cloud FastAPI endpoint
  if (status.connected && status.provider === 'colab-or-cloud') {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 45000);
      const res = await fetch(`${status.url}/explain`, {
        method: 'POST',
        signal: controller.signal,
        headers: authHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ prompt, max_new_tokens: 260 }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const out = await res.json();
        const text = String(out.response || out.answer || '').trim();
        if (text) {
          return {
            mode: 'live-cloud-medgemma',
            badge: `Live MedGemma (Colab T4)`,
            answer: text,
          };
        }
      }
    } catch {
      // Fall through cleanly to deterministic explainer
    }
  }

  // 2. Live Local Ollama endpoint
  if (status.connected && status.provider === 'local-ollama' && status.model) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 30000);
      const res = await fetch(`${status.url}/api/generate`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ model: status.model, prompt, stream: false }),
      });
      clearTimeout(timer);
      if (res.ok) {
        const out = await res.json();
        return {
          mode: 'live-local-medgemma',
          badge: `Live Local ${status.model}`,
          answer: out.response?.trim() || '',
        };
      }
    } catch {
      // Fall through cleanly to deterministic explainer
    }
  }

  // 3. Honest Deterministic Clinical Explainer Fallback
  const lines = [];
  if (relevantCards.length > 0) {
    lines.push(`For your **${organ.toUpperCase()}** system, ${relevantCards.length} deterministic rule${relevantCards.length > 1 ? 's are' : ' is'} currently active:`);
    for (const c of relevantCards.slice(0, 4)) {
      lines.push(`• [${c.extension.priority}] ${c.summary}: ${c.extension.patientTranslation}`);
    }
  } else {
    lines.push(`No warning rules are currently active for your **${organ.toUpperCase()}** system based on uploaded values.`);
  }

  if (ctx.patient?.ultrasoundNote && organ === 'liver') {
    lines.push(`Ultrasound on file: ${ctx.patient.ultrasoundNote}`);
  }
  if (ctx.carePlan) {
    lines.push(`Doctor-approved CarePlan (${ctx.carePlan.signedBy}): BP target ${ctx.carePlan.bpTarget}, HbA1c target ${ctx.carePlan.hba1cTarget}, next retest due ${ctx.carePlan.retestDueDate}.`);
  }
  if (question.trim()) {
    lines.push(`Note on "${question.trim()}": Click **Connect Colab** above and paste your free Google Colab T4 URL (₹0) to switch to live MedGemma-4B-IT Q&A — PII is automatically stripped before sending.`);
  }
  lines.push('Smart disclaimer: Routine blood tests cannot rule out silent plaque, nodules, or solid tumors — discuss persistent symptoms directly with your physician.');

  return {
    mode: 'deterministic-fallback',
    badge: 'Deterministic Explainer',
    answer: lines.join('\n'),
  };
}
