import { BodyAtlas3D } from '/body3d.js';

const SYSTEM_ORDER = [
  'overview', 'heart', 'lungs', 'gi', 'liver', 'metabolic',
  'kidneys', 'thyroid', 'blood', 'ent', 'neuro', 'msk', 'skin', 'senior',
];

// Relevant lab markers displayed per specialty system (canonical markers stay unchanged)
const SYSTEM_MARKERS = {
  overview: ['hba1c', 'triglycerides', 'ldl', 'alt', 'eosinophils', 'aec', 'tsh', 'urineAcr'],
  gi: ['bilirubinTotal', 'albumin', 'alp', 'hemoglobin', 'ferritin'],
  ent: ['eosinophils', 'aec', 'wbc', 'lymphocytes'],
  neuro: ['vitaminB12', 'tsh', 'hba1c', 'fastingGlucose', 'sodium'],
  msk: ['calcium', 'vitaminD', 'phosphorus', 'uricAcid', 'alp'],
  skin: ['eosinophils', 'aec', 'tsh', 'hba1c'],
  senior: ['vitaminD', 'vitaminB12', 'hemoglobin', 'tsh', 'albumin', 'creatinine'],
};

// Map each ROS symptom key to its clinical body system for right-panel display
const ROS_TO_SYSTEM = {
  chestPain: 'heart', syncopeFainting: 'heart', ankleSwellingOrthopnea: 'heart', palpitations: 'heart',
  severeBreathlessness: 'lungs', persistentCough3Wks: 'lungs', wheezing: 'lungs',
  melenaVomitingBlood: 'gi', dysphagiaSwallowing: 'gi', chronicAcidityGerd: 'gi', epigastricPain: 'gi', chronicBowelChange: 'gi', nauseaBloating: 'gi',
  oralUlcer2Wks: 'ent', hoarseness2Wks: 'ent', neckLump: 'ent', chronicSinusAllergy: 'ent', earPainHearingLoss: 'ent',
  suddenWeaknessSpeech: 'neuro', suddenSevereHeadache: 'neuro', feetNumbnessTingling: 'neuro', blurredVisionFloaters: 'neuro', memoryConfusion: 'neuro',
  bloodInUrine: 'kidneys', postmenopausalBleeding: 'kidneys', burningUrinationNocturia: 'kidneys',
  morningJointStiffness30m: 'msk', jointSwelling: 'msk', chronicBackKneePain: 'msk',
  changingMoleNonHealingSore: 'skin', skinRashHives: 'skin',
  unexplainedWeightLoss: 'thyroid', heatColdIntolerance: 'thyroid', excessThirstUrination: 'metabolic',
  snoringFatigue: 'senior', fallsBalanceIssues: 'senior', lowMoodAnxiety: 'senior',
};

let appState = null;
let selectedSystem = 'overview';
let labFilterMode = 'abnormal'; // 'abnormal' | 'all'
let viewer3d = null;
let parsedCandidates = [];
let pendingPin = null;

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => [...document.querySelectorAll(sel)];

function getWorkspaceId() {
  const key = 'ba_workspace_id';
  let id = localStorage.getItem(key);
  if (!id || !/^[a-zA-Z0-9_-]{3,48}$/.test(id)) {
    const rand = (window.crypto?.randomUUID ? window.crypto.randomUUID().slice(0, 12) : Math.random().toString(36).slice(2, 12));
    id = `ws-${rand}`;
    localStorage.setItem(key, id);
  }
  return id;
}
const WORKSPACE_ID = getWorkspaceId();

async function api(url, opts = {}) {
  const res = await fetch(url, {
    ...opts,
    headers: {
      'Content-Type': 'application/json',
      'X-BodyAtlas-Workspace': WORKSPACE_ID,
      ...(opts.headers || {}),
    },
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

function escapeHtml(str = '') {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function switchTab(view) {
  $$('.tab-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === view));
  $$('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${view}`));
  if (view === 'patient') setTimeout(() => viewer3d?.handleResize(), 60);
}

function systemOrganKey(sysId) {
  if (sysId === 'metabolic') return 'pancreas';
  return sysId;
}

async function init() {
  viewer3d = new BodyAtlas3D({
    container: $('#viewport3d'),
    fallbackContainer: $('#fallback2d'),
    labelsContainer: $('#floatingLabels'),
    onSelectOrgan: (organId) => {
      const mapped = organId === 'pancreas' ? 'metabolic' : organId;
      selectSystem(mapped);
    },
    onHoverStructure: (info) => {
      const el = $('#hoverReadout');
      if (!info) { el.classList.add('hidden'); return; }
      el.classList.remove('hidden');
      el.innerHTML = `${escapeHtml(info.name)}<span>${escapeHtml(info.layer)}</span>`;
    },
    onPeelChange: ({ count }) => {
      $('#peelCount').textContent = String(count);
      $('#restorePeelBtn').classList.toggle('hidden', count === 0);
    },
    onPinpointRequest: (data) => openPainModal(data),
    onSelectPainPin: (pin) => showToast(`Pin: ${pin.structureName} — ${pin.painType} (${pin.severity}/10)`),
  });

  bindNavAndControls();
  $('#labDateInput').value = new Date().toISOString().slice(0, 10);

  appState = await api('/api/state');
  renderAll();
}

function syncLayerSlidersFromViewer() {
  if (!viewer3d?.layerOpacity) return;
  Object.entries(viewer3d.layerOpacity).forEach(([layer, v]) => {
    const slider = $(`[data-op="${layer}"]`);
    const lbl = $(`[data-op-val="${layer}"]`);
    const pct = Math.round(v * 100);
    if (slider) slider.value = pct;
    if (lbl) lbl.textContent = `${pct}%`;
  });
}

function bindNavAndControls() {
  $$('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => switchTab(btn.dataset.view));
  });

  // Guide modal handlers
  const closeGuide = () => $('#guideModal').classList.add('hidden');
  $('#openGuideBtn').addEventListener('click', () => $('#guideModal').classList.remove('hidden'));
  $('#closeGuideBtn').addEventListener('click', closeGuide);
  $('#guideModal').addEventListener('click', (e) => { if (e.target.id === 'guideModal') closeGuide(); });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeGuide(); });
  $('#guideGoUploadBtn').addEventListener('click', () => { closeGuide(); switchTab('upload'); });
  $('#guideGoTwinBtn').addEventListener('click', () => { closeGuide(); switchTab('patient'); });
  $('#docJumpIntakeBtn').addEventListener('click', () => switchTab('upload'));

  $('#printBriefBtn').addEventListener('click', () => {
    switchTab('doctor');
    setTimeout(() => window.print(), 120);
  });

  // Guided Tour Back / Next across 14 systems
  $('#tourBackBtn').addEventListener('click', () => {
    const idx = SYSTEM_ORDER.indexOf(selectedSystem);
    selectSystem(SYSTEM_ORDER[(idx - 1 + SYSTEM_ORDER.length) % SYSTEM_ORDER.length]);
  });
  $('#tourNextBtn').addEventListener('click', () => {
    const idx = SYSTEM_ORDER.indexOf(selectedSystem);
    selectSystem(SYSTEM_ORDER[(idx + 1) % SYSTEM_ORDER.length]);
  });

  // Tool Mode Switcher (Explore | Dissect/Peel | Pinpoint Pain)
  $$('[data-tool]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const tool = btn.dataset.tool;
      $$('[data-tool]').forEach((b) => b.classList.toggle('active', b === btn));
      viewer3d.setToolMode(tool);
      if (tool === 'peel') showToast('Dissect mode: Click any muscle, rib, bone, or outer organ to peel it away.');
      if (tool === 'pinpoint') showToast('Pinpoint Pain mode: Click ANY exact spot on the body (even sliced interior!) to mark pain for your doctor.');
    });
  });

  $('#restorePeelBtn').addEventListener('click', () => viewer3d.restoreAllPeeled());

  // Deep Anatomy & Cross-Section Slicer Drawer
  $('#layersBtn').addEventListener('click', () => $('#anatomyDrawer').classList.toggle('hidden'));
  $('#closeDrawerBtn').addEventListener('click', () => $('#anatomyDrawer').classList.add('hidden'));

  $$('.preset-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      $$('.preset-btn').forEach((b) => b.classList.toggle('active', b === btn));
      viewer3d.applyPreset(btn.dataset.preset);
      syncLayerSlidersFromViewer();
    });
  });

  $$('[data-op]').forEach((slider) => {
    slider.addEventListener('input', (e) => {
      const layer = e.target.dataset.op;
      const pct = Number(e.target.value);
      $(`[data-op-val="${layer}"]`).textContent = `${pct}%`;
      viewer3d.setLayerOpacity(layer, pct / 100);
      $$('.preset-btn').forEach((b) => b.classList.remove('active'));
    });
  });

  $$('[data-slice]').forEach((slider) => {
    slider.addEventListener('input', (e) => {
      const axis = e.target.dataset.slice;
      const pct = Number(e.target.value);
      $(`[data-slice-val="${axis}"]`).textContent = pct >= 99 ? 'Off' : `${pct}%`;
      viewer3d.setSlice(axis, pct / 100);
    });
  });

  $('#resetSlicesBtn').addEventListener('click', () => {
    viewer3d.resetSlices();
    $$('[data-slice]').forEach((s) => { s.value = 100; });
    $$('[data-slice-val]').forEach((l) => { l.textContent = 'Off'; });
  });

  $('#toggleLabelsChk').addEventListener('change', (e) => viewer3d.setShowLabels(e.target.checked));

  $('#resetViewBtn').addEventListener('click', () => {
    $('#isolateBtn').classList.remove('active');
    viewer3d.setIsolated(false);
    viewer3d.restoreAllPeeled();
    viewer3d.resetSlices();
    $$('[data-slice]').forEach((s) => { s.value = 100; });
    $$('[data-slice-val]').forEach((l) => { l.textContent = 'Off'; });
    selectSystem('overview');
  });
  $('#isolateBtn').addEventListener('click', (e) => {
    const next = !e.currentTarget.classList.contains('active');
    e.currentTarget.classList.toggle('active', next);
    viewer3d.setIsolated(next);
  });
  $('#pauseBtn').addEventListener('click', (e) => {
    const paused = viewer3d.togglePause();
    e.currentTarget.textContent = paused ? 'Play' : 'Pause';
  });

  // Pain Pinpoint Modal
  const closePain = () => { $('#painModal').classList.add('hidden'); pendingPin = null; };
  $('#closePainBtn').addEventListener('click', closePain);
  $('#cancelPainBtn').addEventListener('click', closePain);
  $('#ppSeverity').addEventListener('input', (e) => { $('#ppSevVal').textContent = `${e.target.value} / 10`; });
  $('#savePainPinBtn').addEventListener('click', async () => {
    if (!pendingPin) return;
    const out = await api('/api/pain-pins', {
      method: 'POST',
      body: JSON.stringify({
        structureName: $('#ppSite').value.trim() || pendingPin.structureName,
        organId: pendingPin.organId,
        layer: pendingPin.layer,
        position: pendingPin.position,
        painType: $('#ppType').value,
        duration: $('#ppDuration').value,
        severity: Number($('#ppSeverity').value),
        note: $('#ppNote').value.trim(),
      }),
    });
    appState = out.state;
    closePain();
    renderAll();
    showToast(`Saved pain pin (${out.pin.structureName}, ${out.pin.severity}/10) to Doctor OPD Brief!`);
  });

  // System Explainer + Free Google Colab T4 MedGemma Connector
  $('#aiAskBtn').addEventListener('click', askAssistant);
  $('#aiQuestion').addEventListener('keydown', (e) => { if (e.key === 'Enter') askAssistant(); });

  $('#toggleColabBtn').addEventListener('click', () => {
    const row = $('#aiCfgRow');
    row.classList.toggle('hidden');
    if (!row.classList.contains('hidden') && appState?.aiConfig?.isRemote) {
      $('#colabUrlInput').value = appState.aiConfig.endpointUrl;
    }
  });
  $('#saveColabBtn').addEventListener('click', async () => {
    const url = $('#colabUrlInput').value.trim();
    if (!url) return showToast('Paste your https://xxxx.trycloudflare.com Colab URL first.');
    $('#saveColabBtn').textContent = 'Checking...';
    try {
      const out = await api('/api/ai/config', { method: 'POST', body: JSON.stringify({ endpointUrl: url }) });
      appState = out.state;
      renderAll();
      showToast(out.medgemma?.connected
        ? `Connected live to ${out.medgemma.model} (PII-stripped)!`
        : 'Saved URL, but /health did not respond yet. Check Cell 4 is running in Colab.');
    } catch (err) {
      showToast(`Colab config error: ${err.message}`);
    } finally {
      $('#saveColabBtn').textContent = 'Connect';
    }
  });
  $('#resetColabBtn').addEventListener('click', async () => {
    const out = await api('/api/ai/config', { method: 'POST', body: JSON.stringify({ endpointUrl: '' }) });
    appState = out.state;
    $('#colabUrlInput').value = '';
    renderAll();
    showToast('Reset to local Ollama / deterministic fallback.');
  });

  // Lab Report Table Filter Toggle (Abnormal Only vs All Results)
  $$('[data-labfilter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      labFilterMode = btn.dataset.labfilter;
      $$('[data-labfilter]').forEach((b) => b.classList.toggle('active', b === btn));
      renderLabReportTable();
    });
  });

  // Doctor order-select prescribing safety simulator (supports Indian brands & generics)
  $('#checkOrderBtn').addEventListener('click', async () => {
    const custom = $('#customBrandInput')?.value.trim();
    const med = custom || $('#drugSelect').value;
    const res = await api('/cds-services/order-select', {
      method: 'POST',
      body: JSON.stringify({ proposedMedication: med }),
    });
    renderCdsCards($('#orderCardsList'), res.cards);
    if (res.resolvedDrug?.matchedByBrand) {
      showToast(`Mapped ${res.resolvedDrug.brand} → ${res.resolvedDrug.generic} (${res.resolvedDrug.class.toUpperCase()})`);
    }
  });

  // Doctor 30-sec CarePlan sign-off
  $('#signCarePlanBtn').addEventListener('click', async () => {
    const approvedTests = $$('#cpTestsChecks input:checked').map((i) => i.value);
    const out = await api('/api/doctor/careplan', {
      method: 'POST',
      body: JSON.stringify({
        signedBy: $('#cpSignedBy').value.trim() || 'Dr. Sidharth Pani',
        bpTarget: $('#cpBpTarget').value.trim(),
        hba1cTarget: $('#cpHba1cTarget').value.trim(),
        retestDays: Number($('#cpRetestDays').value),
        approvedTests,
        doctorNote: $('#cpDoctorNote').value.trim(),
      }),
    });
    appState = out.state;
    renderAll();
    $('#cpStatusMsg').textContent = `Signed & pushed to 3D Explorer (due ${out.carePlan.retestDueDate})!`;
    setTimeout(() => { $('#cpStatusMsg').textContent = ''; }, 5000);
  });

  // Upload & Verify handlers — AUTO-PARSE immediately on file drop or select
  const dropzone = $('#pdfDropzone');
  const pdfInput = $('#pdfFileInput');
  const extractPdfTextInBrowser = async (file) => {
    const pdfjs = await import('/vendor/pdfjs/build/pdf.mjs');
    pdfjs.GlobalWorkerOptions.workerSrc = '/vendor/pdfjs/build/pdf.worker.mjs';
    const buf = await file.arrayBuffer();
    const loadingTask = pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false });
    const doc = await loadingTask.promise;
    const pages = [];
    try {
      for (let i = 1; i <= doc.numPages; i++) {
        $('#parseStatusMsg').textContent = `Reading PDF locally (page ${i}/${doc.numPages})...`;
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
    let scannedImages = [];
    if (totalChars < 80 && doc.numPages > 0) {
      // Render ALL pages (up to 40) to lightweight JPEG so cover pages never block lab tables on later pages
      const doc2 = await pdfjs.getDocument({ data: new Uint8Array(buf), isEvalSupported: false }).promise;
      try {
        const maxPages = Math.min(40, doc2.numPages);
        for (let i = 1; i <= maxPages; i++) {
          $('#parseStatusMsg').textContent = `Preparing scanned page ${i}/${maxPages} for OCRia-nano-1...`;
          const p = await doc2.getPage(i);
          const vp = p.getViewport({ scale: 1.25 });
          const canvas = document.createElement('canvas');
          canvas.width = vp.width;
          canvas.height = vp.height;
          await p.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
          scannedImages.push(canvas.toDataURL('image/jpeg', 0.75));
        }
      } finally {
        try { await doc2.destroy(); } catch {}
      }
    }
    return {
      rawText: fullText,
      pagesMeta: pages.map((p) => ({ pageNumber: p.pageNumber, lineCount: p.lines.length })),
      isLikelyScanned: totalChars < 80,
      scannedImages,
    };
  };

  const triggerLabParse = async (fileOverride = null) => {
    $('#parseStatusMsg').textContent = 'Reading PDF locally & normalizing LOINC/UCUM...';
    const diag = $('#parseDiagBox');
    diag.classList.add('hidden');
    try {
      const pdfFile = fileOverride || pdfInput.files[0];
      const payload = {
        reportDate: $('#labDateInput').value,
        rawText: $('#labPasteInput').value,
      };
      let scannedImages = [];
      if (pdfFile) {
        $('#labNameInput').value = pdfFile.name.replace(/\.pdf$/i, '') || 'Uploaded Lab Report';
        try {
          const extracted = await extractPdfTextInBrowser(pdfFile);
          payload.rawText = extracted.rawText;
          payload.pagesMeta = extracted.pagesMeta;
          payload.isLikelyScanned = extracted.isLikelyScanned;
          scannedImages = extracted.scannedImages || [];
        } catch (browserErr) {
          if (pdfFile.size > 15 * 1024 * 1024) {
            throw new Error(`Could not extract text from ${Math.round(pdfFile.size / 1048576)}MB PDF in browser: ${browserErr.message}`);
          }
          payload.pdfBase64 = await readFileAsBase64(pdfFile);
        }
      }
      let parsed = await api('/api/labs/parse', { method: 'POST', body: JSON.stringify(payload) });
      if (parsed.isLikelyScanned && scannedImages.length > 0) {
        const combinedOcrText = [];
        let ocrConfigured = false;
        const batchSize = 3;
        for (let start = 0; start < scannedImages.length; start += batchSize) {
          const batch = scannedImages.slice(start, start + batchSize);
          $('#parseStatusMsg').textContent = `Running OCRia-nano-1 on pages ${start + 1}–${start + batch.length} of ${scannedImages.length}...`;
          const ocrRes = await api('/api/v1/ingest/ocr-image', {
            method: 'POST',
            body: JSON.stringify({ images: batch, reportDate: payload.reportDate }),
          });
          if (!ocrRes.ocrConfigured) {
            ocrConfigured = false;
            break;
          }
          ocrConfigured = true;
          if (ocrRes.fullText) combinedOcrText.push(ocrRes.fullText);
        }
        if (ocrConfigured && combinedOcrText.length > 0) {
          const fullParsed = await api('/api/labs/parse', {
            method: 'POST',
            body: JSON.stringify({
              rawText: combinedOcrText.join('\n'),
              reportDate: payload.reportDate,
              pagesMeta: payload.pagesMeta,
              isLikelyScanned: false,
            }),
          });
          parsed = fullParsed;
        }
      }
      if (parsed.patientHeader?.labName) $('#labNameInput').value = parsed.patientHeader.labName;
      if (parsed.patientHeader?.reportDate) $('#labDateInput').value = parsed.patientHeader.reportDate;
      parsedCandidates = parsed.results || [];

      diag.classList.remove('hidden');
      diag.classList.toggle('warn', Boolean(parsed.isLikelyScanned) || parsed.count === 0);
      const pageCount = parsed.pagesMeta?.length || 1;
      const summaryHtml = parsed.isLikelyScanned
        ? `<b>Scanned / Image-Only PDF Detected (${parsed.totalChars || 0} readable characters across ${pageCount} page(s)).</b> Paste your lab values above OR click <b>+ Add Marker Row</b> below.`
        : `<b>Read ${pageCount} page(s) (${parsed.totalChars || 0} chars)</b> — found <b>${parsed.count}</b> recognized lab marker(s), <b>${parsed.needsReviewCount}</b> flagged for review.`;
      diag.innerHTML = `${summaryHtml}${parsed.rawPreview ? `<details><summary>Inspect Raw Extracted PDF Text</summary><pre>${escapeHtml(parsed.rawPreview)}</pre></details>` : ''}`;

      renderVerifyTable(parsedCandidates, parsed.patientHeader || {});
      $('#parseStatusMsg').textContent = parsed.count
        ? `Ready! Verify ${parsed.count} marker(s) below & click Confirm.`
        : (parsed.isLikelyScanned ? 'Image-only PDF — see notice below.' : '0 markers matched — inspect raw text or add rows manually.');
    } catch (err) {
      $('#parseStatusMsg').textContent = `Error: ${err.message}`;
    }
  };

  pdfInput.addEventListener('change', () => {
    if (pdfInput.files[0]) triggerLabParse(pdfInput.files[0]);
  });
  dropzone.addEventListener('dragover', (e) => { e.preventDefault(); dropzone.classList.add('dragover'); });
  dropzone.addEventListener('dragleave', () => dropzone.classList.remove('dragover'));
  dropzone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropzone.classList.remove('dragover');
    const file = e.dataTransfer?.files?.[0];
    if (file) triggerLabParse(file);
  });

  $('#loadSampleLabTextBtn').addEventListener('click', () => {
    $('#labNameInput').value = 'Metropolis Demo Checkup';
    $('#labPasteInput').value = [
      'Patient Name: Karthik Rao',
      'Age: 38 Yrs / Male',
      'SGPT (ALT)   Serum   76   U/L   0-45',
      'SGOT (AST)   Serum   58   U/L   0-40',
      'HbA1c (HPLC)   6.3   %   4.0-5.6',
      'Fasting Glucose   6.9   mmol/L   3.9-5.5',
      'Platelets   1.65   lakhs/uL   1.5-4.1',
      'Triglycerides   265   mg/dL   0-150',
      'HDL Cholesterol   34   mg/dL   40-100',
      'Serum Creatinine   1.12   mg/dL   0.7-1.3',
      'Potassium   4.8   mEq/L   3.5-5.1',
      'Urine ACR   46   mg/g   0-30',
      'TSH   6.1   mIU/L   0.4-4.5',
    ].join('\n');
    triggerLabParse();
  });

  $('#parseLabBtn').addEventListener('click', () => triggerLabParse());

  $('#saveBpBtn').addEventListener('click', async () => {
    try {
      const out = await api('/api/bp', {
        method: 'POST',
        body: JSON.stringify({
          sys: Number($('#bpSysInput').value),
          dia: Number($('#bpDiaInput').value),
          pulse: Number($('#bpPulseInput').value),
          posture: $('#bpPostureInput').value,
        }),
      });
      appState = out.state;
      renderAll();
      $('#bpStatusMsg').textContent = `Logged ${out.entry.sys}/${out.entry.dia} mmHg — 7d avg updated.`;
    } catch (err) {
      $('#bpStatusMsg').textContent = err.message;
    }
  });

  $('#loadSampleWatchBtn').addEventListener('click', () => {
    const today = new Date().toISOString().slice(0, 10);
    $('#watchCsvInput').value = [
      'com.samsung.health.daily_summary,v1',
      'date,resting_heart_rate,step_count,sleep_hours,spo2',
      `${today},77,4100,5.5,91`,
    ].join('\n');
  });

  $('#watchFileInput').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    $('#watchCsvInput').value = await file.text();
  });

  $('#importWatchBtn').addEventListener('click', async () => {
    try {
      const out = await api('/api/watch/import', {
        method: 'POST',
        body: JSON.stringify({ csvText: $('#watchCsvInput').value }),
      });
      appState = out.state;
      renderAll();
      $('#watchStatusMsg').textContent = `Imported ${out.added} day(s) — total ${out.totalDays} days tracked.`;
    } catch (err) {
      $('#watchStatusMsg').textContent = err.message;
    }
  });

  // Live counter updates on ROS accordions
  $$('#rosAccordion input[data-ros]').forEach((cb) => {
    cb.addEventListener('change', updateRosAccordionCounts);
  });

  $('#clearRosBtn').addEventListener('click', () => {
    $$('#rosAccordion input[data-ros]').forEach((cb) => { cb.checked = false; });
    updateRosAccordionCounts();
  });

  $('#saveCheckinBtn').addEventListener('click', async () => {
    const pastHistory = {};
    $$('#pmhChecks input[data-pmh]').forEach((i) => { pastHistory[i.dataset.pmh] = i.checked; });
    const ros = {};
    $$('#rosAccordion input[data-ros]').forEach((i) => { ros[i.dataset.ros] = i.checked; });

    const out = await api('/api/checkin', {
      method: 'POST',
      body: JSON.stringify({
        age: Number($('#profAge').value) || undefined,
        sex: $('#profSex').value,
        waistCm: $('#profWaist').value ? Number($('#profWaist').value) : null,
        weightKg: $('#profWeight').value ? Number($('#profWeight').value) : null,
        chiefComplaint: $('#profChiefComplaint').value.trim(),
        allergies: $('#profAllergies').value.trim(),
        pastHistory,
        ros,
      }),
    });
    appState = out.state;
    renderAll();
    const posCount = appState.cdss.clinicalSummary?.positiveRosCount || 0;
    $('#checkinStatusMsg').textContent = `Saved (${posCount} ROS symptom${posCount === 1 ? '' : 's'})! Priority: ${appState.cdss.triage.level}`;
    showToast(`Clinical intake saved — ${posCount} ROS symptom(s) evaluated across 14 systems · Priority ${appState.cdss.triage.level}`);
  });

  $('#resetDemoBtn').addEventListener('click', async () => {
    appState = await api('/api/reset', { method: 'POST' });
    renderAll();
    $('#parseStatusMsg').textContent = 'Demo patient reset cleanly.';
  });

  // Discreet EMR / Technical Export Strip inside Doctor OPD Portal
  $('#downloadFhirBtn').addEventListener('click', async () => {
    const bundle = await api('/api/fhir/bundle');
    $('#fhirCountChip').textContent = `${bundle.total} resources`;
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `BodyAtlas_FHIR_R4_${appState.patient.id}.json`;
    a.click();
  });
  $('#inspectFhirBtn').addEventListener('click', async () => {
    const bundle = await api('/api/fhir/bundle');
    $('#fhirCountChip').textContent = `${bundle.total} resources`;
    const pre = $('#emrJsonPre');
    pre.classList.remove('hidden');
    pre.textContent = JSON.stringify(bundle, null, 2);
  });
  $('#inspectHooksBtn').addEventListener('click', async () => {
    const hooks = await api('/cds-services');
    const pre = $('#emrJsonPre');
    pre.classList.remove('hidden');
    pre.textContent = JSON.stringify(hooks, null, 2);
  });

  // Live ICD-10 & PubMed Official Connectors
  $('#copyAllIcdBtn').addEventListener('click', async () => {
    const list = appState.suggestedIcd10 || [];
    if (!list.length) return showToast('No candidate ICD-10 codes to copy yet.');
    const text = list.map((i) => `${i.code} — ${i.name}`).join('\n');
    try {
      await navigator.clipboard.writeText(text);
      showToast(`Copied ${list.length} candidate ICD-10 code(s) to clipboard.`);
    } catch {
      showToast(text);
    }
  });

  const runIcd10Lookup = async () => {
    const q = $('#icd10SearchInput').value.trim();
    const box = $('#icd10SearchResults');
    if (!q) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="muted-note">Querying NLM Clinical Tables ICD-10-CM...</span>';
    try {
      const data = await api(`/api/connectors/icd10?q=${encodeURIComponent(q)}&max=8`);
      if (!data.results?.length) {
        box.innerHTML = `<span class="muted-note">No ICD-10 matches found for "${escapeHtml(q)}".</span>`;
        return;
      }
      box.innerHTML = `
        <div class="conn-source-tag">${escapeHtml(data.source)}${data.error ? ` · ${escapeHtml(data.error)}` : ''}</div>
        ${data.results.map((r) => `
          <div class="icd-result-row">
            <span><b>${escapeHtml(r.code)}</b>${escapeHtml(r.name)}</span>
            <button type="button" class="btn btn-outline-dark btn-xs" data-copy-icd="${escapeHtml(`${r.code} — ${r.name}`)}">Copy</button>
          </div>`).join('')}`;
      box.querySelectorAll('[data-copy-icd]').forEach((b) => {
        b.addEventListener('click', async () => {
          try { await navigator.clipboard.writeText(b.dataset.copyIcd); } catch { }
          showToast(`Copied: ${b.dataset.copyIcd}`);
        });
      });
    } catch (err) {
      box.innerHTML = `<span class="muted-note">Lookup failed: ${escapeHtml(err.message)}</span>`;
    }
  };
  $('#icd10SearchBtn').addEventListener('click', runIcd10Lookup);
  $('#icd10SearchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runIcd10Lookup(); });

  const runPubMedPanelSearch = async () => {
    const q = $('#pubmedSearchInput').value.trim();
    const box = $('#pubmedSearchResults');
    if (!q) { box.innerHTML = ''; return; }
    box.innerHTML = '<span class="muted-note">Searching 35M+ peer-reviewed PubMed papers...</span>';
    try {
      const data = await api(`/api/connectors/pubmed?q=${encodeURIComponent(q)}&max=4`);
      box.innerHTML = renderPubMedMarkup(data);
    } catch (err) {
      box.innerHTML = `<span class="muted-note">PubMed search failed: ${escapeHtml(err.message)}</span>`;
    }
  };
  $('#pubmedSearchBtn').addEventListener('click', runPubMedPanelSearch);
  $('#pubmedSearchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') runPubMedPanelSearch(); });
}

function updateRosAccordionCounts() {
  let total = 0;
  $$('#rosAccordion .ros-acc').forEach((acc) => {
    const checked = acc.querySelectorAll('input[data-ros]:checked').length;
    total += checked;
    const badge = acc.querySelector('.ros-cnt');
    if (badge) {
      badge.textContent = String(checked);
      badge.classList.toggle('has-items', checked > 0);
    }
  });
  $('#rosTotalCheckedChip').textContent = `${total} symptom${total === 1 ? '' : 's'} checked`;
}

function renderAll() {
  const { patient, cdss } = appState;
  const { triage, organStatus, calculators } = cdss;

  // Global Priority Pill
  const badge = $('#globalPriorityBadge');
  badge.className = `priority-pill ${triage.level.toLowerCase()}`;
  $('#globalPriorityText').textContent = `${triage.level} · ${triage.window}`;

  // Patient header in 3D view
  $('#patInitials').textContent = patient.initials;
  $('#patName').textContent = patient.name;
  $('#patDemo').textContent = `${patient.age}${patient.sex === 'female' ? 'F' : 'M'} · ${patient.abhaId.slice(0, 18)}`;

  const bpm = calculators.wearable?.recentRhr7d || calculators.bp?.avg7d?.pulse || 72;
  $('#liveBpmLabel').textContent = calculators.wearable?.recentRhr7d
    ? `Heart synced to Watch RHR: ${bpm} bpm`
    : `Heart rate baseline: ${bpm} bpm`;
  viewer3d.updateOrganStatuses(organStatus, bpm);
  viewer3d.syncPainPins(appState.painPins || []);

  renderSystemMenu();
  renderRightPanel();
  renderDoctorPortal();
  syncCheckinForm();
  renderPatientHome();
  const profSel = $('#familyProfileSelect');
  if (profSel && appState.familyProfiles?.activeProfileKey) {
    profSel.value = appState.familyProfiles.activeProfileKey;
    const activeOpt = profSel.options[profSel.selectedIndex];
    if (activeOpt && patient?.name) {
      const sexChar = patient.sex === 'female' ? 'F' : 'M';
      activeOpt.textContent = `${patient.name} (${patient.age || '--'}${sexChar})`;
    }
  }
}

function openPainModal(data) {
  pendingPin = data;
  $('#ppSite').value = data.structureName || 'Body Region';
  $('#ppSeverity').value = 5;
  $('#ppSevVal').textContent = '5 / 10';
  $('#ppNote').value = '';
  $('#painModal').classList.remove('hidden');
}

function renderPainPinsInto(container, pins, showFocus = true) {
  if (!container) return;
  if (!pins.length) {
    container.innerHTML = showFocus ? '' : '<p class="muted-note">No patient-pinpointed 3D pain markers logged yet.</p>';
    return;
  }
  container.innerHTML = pins.map((p) => `
    <div class="pain-pin-card">
      <div class="pain-pin-top"><span>&#128205; ${escapeHtml(p.structureName)}</span><span>${p.severity}/10</span></div>
      <div>${escapeHtml(p.painType)} &middot; ${escapeHtml(p.duration)} &middot; <i>${escapeHtml(p.layer)}</i>${p.note ? `<br/>&ldquo;${escapeHtml(p.note)}&rdquo;` : ''}</div>
      <div class="pain-pin-acts no-print">
        ${showFocus && p.position ? `<button type="button" data-focus-pin="${p.id}">Focus 3D</button>` : ''}
        <button type="button" data-del-pin="${p.id}">Remove</button>
      </div>
    </div>`).join('');

  container.querySelectorAll('[data-focus-pin]').forEach((b) => {
    b.addEventListener('click', () => {
      const pin = pins.find((x) => x.id === b.dataset.focusPin);
      if (pin?.position) viewer3d.focusPoint(pin.position);
    });
  });
  container.querySelectorAll('[data-del-pin]').forEach((b) => {
    b.addEventListener('click', async () => {
      const out = await api(`/api/pain-pins/${b.dataset.delPin}`, { method: 'DELETE' });
      appState = out.state;
      renderAll();
    });
  });
}

function renderSystemMenu() {
  const menu = $('#systemMenu');
  const { organStatus } = appState.cdss;
  menu.innerHTML = '';
  SYSTEM_ORDER.forEach((sysId) => {
    const sys = appState.bodySystems[sysId];
    if (!sys) return;
    const organKey = systemOrganKey(sysId);
    const st = sysId === 'overview' ? appState.cdss.triage.level : (organStatus[organKey] || 'ok');
    const btn = document.createElement('button');
    btn.className = `sys-item ${selectedSystem === sysId ? 'active' : ''}`;
    btn.innerHTML = `<span>${escapeHtml(sys.label)}</span><span class="sys-dot ${st}" title="${st}"></span>`;
    btn.addEventListener('click', () => selectSystem(sysId));
    menu.appendChild(btn);
  });
}

function selectSystem(sysId) {
  selectedSystem = sysId;
  viewer3d.focusSystem(sysId);
  syncLayerSlidersFromViewer();
  renderSystemMenu();
  renderRightPanel();
}

function renderRightPanel() {
  const idx = Math.max(0, SYSTEM_ORDER.indexOf(selectedSystem));
  const sys = appState.bodySystems[selectedSystem] || { label: selectedSystem };
  const totalTxt = String(SYSTEM_ORDER.length).padStart(2, '0');
  $('#tourCounter').textContent = `${String(idx + 1).padStart(2, '0')} / ${totalTxt}`;
  $('#panelKicker').textContent = `CLINICAL SYSTEM · ${String(idx + 1).padStart(2, '0')} / ${totalTxt}`;
  $('#panelTitle').textContent = sys.label;

  const organKey = systemOrganKey(selectedSystem);
  const status = selectedSystem === 'overview' ? appState.cdss.triage.level : (appState.cdss.organStatus[organKey] || 'ok');
  const pill = $('#panelStatusPill');
  pill.className = `status-chip ${status}`;
  pill.textContent = status === 'ok' ? 'On Track' : status;

  // CarePlan Banner (Bidirectional output from Doctor Portal)
  const cpBox = $('#carePlanBanner');
  if (appState.carePlan) {
    const cp = appState.carePlan;
    cpBox.classList.remove('hidden');
    cpBox.innerHTML = `<b>Signed CarePlan &middot; ${escapeHtml(cp.signedBy)}</b><br/>BP Target: <b>${escapeHtml(cp.bpTarget)}</b> &middot; HbA1c: <b>${escapeHtml(cp.hba1cTarget)}</b> &middot; Retest due: <b>${escapeHtml(cp.retestDueDate)}</b>${cp.approvedTests?.length ? `<br/>Follow-ups: ${cp.approvedTests.map(escapeHtml).join(', ')}` : ''}${cp.doctorNote ? `<br/><i>&ldquo;${escapeHtml(cp.doctorNote)}&rdquo;</i>` : ''}`;
  } else {
    cpBox.classList.add('hidden');
  }

  // Relevant CDS alert cards for this system
  const relevantCards = appState.cdss.cards.filter((c) => {
    if (selectedSystem === 'overview') return ['P0', 'P1', 'P2'].includes(c.extension.priority);
    const o = c.extension.organ;
    if (selectedSystem === 'metabolic') return o === 'metabolic' || o === 'pancreas';
    return o === selectedSystem;
  });

  $('#panelAlerts').innerHTML = relevantCards.length
    ? relevantCards.slice(0, 5).map((c) => `
      <div class="mini-alert ${c.extension.priority}">
        <b>[${c.extension.priority}] ${escapeHtml(c.summary)}</b>
        ${escapeHtml(c.extension.patientTranslation)}
      </div>`).join('')
    : `<div class="mini-alert">No active warning flags for <b>${escapeHtml(sys.label)}</b>. Log related symptoms in <b>Patient Intake &amp; Reports</b> if relevant.</div>`;

  // Positive ROS items mapped to this clinical system
  const rosBox = $('#panelRosBox');
  const posRos = (appState.cdss.clinicalSummary?.positiveRos || []).filter((item) => (
    selectedSystem === 'overview' || ROS_TO_SYSTEM[item.key] === selectedSystem
  ));
  if (posRos.length) {
    rosBox.classList.remove('hidden');
    rosBox.innerHTML = `<b>Reported Symptoms (${posRos.length})</b>${posRos.map((r) => `&#8226; ${escapeHtml(r.label)}`).join('<br/>')}`;
  } else {
    rosBox.classList.add('hidden');
  }

  renderPainPinsInto($('#panelPainPins'), appState.painPins || [], true);

  // Relevant markers for selected clinical system
  const explicitKeys = SYSTEM_MARKERS[selectedSystem];
  const entries = Object.values(appState.latest).filter((m) => {
    const meta = appState.markers[m.key];
    if (!meta) return false;
    if (explicitKeys) return explicitKeys.includes(m.key);
    return meta.system === selectedSystem;
  });

  $('#panelMarkers').innerHTML = entries.length
    ? entries.map((m) => {
      const meta = appState.markers[m.key];
      const prev = appState.previous[m.key];
      const refLow = Number.isFinite(Number(m.refLow)) ? Number(m.refLow) : meta.refLow;
      const refHigh = Number.isFinite(Number(m.refHigh)) ? Number(m.refHigh) : meta.refHigh;
      const isHigh = m.value > refHigh;
      const isLow = m.value < refLow;
      const span = Math.max(1e-3, refHigh - refLow);
      const plotMin = refLow - span * 0.4;
      const plotMax = refHigh + span * 0.6;
      const pct = (v) => Math.max(0, Math.min(100, ((v - plotMin) / (plotMax - plotMin)) * 100));
      const delta = prev ? `Prior: ${prev.value} → ${m.value}` : `Ref: ${refLow}–${refHigh} ${m.unit}`;
      return `
        <div class="marker-card">
          <div class="mk-top">
            <span class="mk-name">${escapeHtml(meta.name)}</span>
            <span class="mk-val ${isHigh ? 'high' : isLow ? 'low' : ''}">${m.value} ${escapeHtml(m.unit)}</span>
          </div>
          <div class="mk-bar">
            <span class="mk-range" style="left:${pct(refLow)}%;width:${pct(refHigh) - pct(refLow)}%"></span>
            <span class="mk-pin ${isHigh || isLow ? 'oos' : ''}" style="left:${pct(m.value)}%"></span>
          </div>
          <div class="mk-meta"><span>${delta}</span><span>${isHigh ? 'HIGH' : isLow ? 'LOW' : 'Normal'}</span></div>
          <div class="mk-desc">${escapeHtml(meta.plainExplain)}</div>
        </div>`;
    }).join('')
    : '<div class="marker-card"><div class="mk-desc">No blood markers on file directly tied to this specialty. Symptom intake &amp; physical examination are key here.</div></div>';

  $('#aiModeBadge').textContent = appState.medgemma?.connected
    ? (appState.medgemma.provider === 'colab-or-cloud' ? 'Live MedGemma (Colab T4)' : `Live Local ${appState.medgemma.model}`)
    : 'Deterministic Explainer';
}

async function askAssistant() {
  const q = $('#aiQuestion').value.trim();
  $('#aiAnswer').textContent = 'Analyzing deterministic context...';
  const out = await api('/api/ai/explain', {
    method: 'POST',
    body: JSON.stringify({ organ: selectedSystem, question: q }),
  });
  $('#aiModeBadge').textContent = out.badge;
  $('#aiAnswer').textContent = out.answer;
}

function renderLabReportTable() {
  const wrap = $('#docLabReportWrap');
  const sum = appState.cdss.clinicalSummary;
  if (!wrap || !sum) return;

  $('#labTableSubtitle').textContent = labFilterMode === 'abnormal'
    ? `Showing ${sum.abnormalCount} out-of-range marker(s) across ${sum.totalMarkers} verified lab results`
    : `Showing all ${sum.totalMarkers} verified markers grouped by department (${sum.labName || 'Lab'}${sum.reportDate ? ` · ${sum.reportDate}` : ''})`;

  const filteredDepts = sum.departments
    .map((d) => ({
      ...d,
      results: labFilterMode === 'abnormal' ? d.results.filter((r) => r.flag !== 'NORMAL') : d.results,
    }))
    .filter((d) => d.results.length > 0);

  if (!filteredDepts.length) {
    wrap.innerHTML = labFilterMode === 'abnormal'
      ? '<p class="muted-note" style="margin:0;">All verified lab markers are within reference range! Switch to <b>All Results</b> to inspect every number.</p>'
      : '<p class="muted-note" style="margin:0;">No lab markers uploaded yet.</p>';
    return;
  }

  wrap.innerHTML = filteredDepts.map((dept) => `
    <div class="lab-dept-block">
      <div class="lab-dept-head">
        <span>${escapeHtml(dept.name)}</span>
        <span class="chip-neutral">${dept.results.length} marker${dept.results.length === 1 ? '' : 's'}${dept.abnormalCount ? ` · ${dept.abnormalCount} flagged` : ''}</span>
      </div>
      <table class="lab-dept-table">
        <thead>
          <tr><th>Test / Marker</th><th>Result</th><th>Unit</th><th>Ref Range</th><th>Flag</th><th>Prior / Delta</th></tr>
        </thead>
        <tbody>
          ${dept.results.map((r) => {
    const rowCls = r.flag === 'HIGH' ? 'row-high' : r.flag === 'LOW' ? 'row-low' : '';
    const deltaTxt = r.priorValue !== null
      ? `${r.priorValue} → ${r.value} (${r.delta >= 0 ? '+' : ''}${r.delta})`
      : '—';
    return `
              <tr class="${rowCls}">
                <td><b>${escapeHtml(r.name)}</b></td>
                <td style="font-weight:800;">${r.value}</td>
                <td style="color:#64748B;">${escapeHtml(r.unit)}</td>
                <td style="color:#475569;">${r.refLow}–${r.refHigh}</td>
                <td><span class="flag-badge ${r.flag}">${r.flag}</span></td>
                <td style="color:#475569;font-size:11.2px;">${deltaTxt}</td>
              </tr>`;
  }).join('')}
        </tbody>
      </table>
    </div>`).join('');
}

function renderDoctorPortal() {
  const { patient, cdss, medications } = appState;
  const { calculators: c, triage, cards, clinicalSummary: sum } = cdss;

  $('#docPatientTitle').textContent = `${patient.name} (${patient.age}${patient.sex === 'female' ? 'F' : 'M'})`;
  $('#docPatientMeta').textContent = `${sum?.labName ? `${sum.labName} (${sum.reportDate || ''}) · ` : ''}${patient.abhaId}${patient.waistCm ? ` · Waist: ${patient.waistCm} cm` : ''}${patient.weightKg ? ` · ${patient.weightKg} kg` : ''}${patient.heightCm ? ` / ${patient.heightCm} cm` : ''}${patient.ultrasoundNote ? ` · USG: ${patient.ultrasoundNote}` : ''}`;
  $('#docTriageVal').textContent = `${triage.level} · ${triage.label}`;
  $('#docTriageVal').style.color = triage.level === 'P0' ? '#FCA5A5' : triage.level === 'P1' ? '#FDBA74' : '#FDE68A';
  $('#docTriageWin').textContent = triage.window;

  // Clinical Executive Summary Banner
  if (sum) {
    $('#execSummaryText').textContent = sum.overviewText;
    $('#execSummaryStats').innerHTML = `
      <div class="es-pill"><b>${sum.totalMarkers}</b><span>Markers</span></div>
      <div class="es-pill abn"><b>${sum.abnormalCount}</b><span>Abnormal</span></div>
      <div class="es-pill"><b>${sum.normalCount}</b><span>Normal</span></div>
      <div class="es-pill ros"><b>${sum.positiveRosCount}</b><span>ROS Flags</span></div>`;

    // Chief Complaint, PMH, Allergies & Positive ROS card
    const algPresent = Boolean(sum.allergies && sum.allergies.trim());
    $('#docIntakeSummaryBody').innerHTML = `
      <div class="isg-box">
        <b class="isg-lbl">Chief Complaint</b>
        <div>${sum.chiefComplaint ? escapeHtml(sum.chiefComplaint) : '<span style="color:#64748B;">Not entered yet</span>'}</div>
      </div>
      <div class="isg-box ${algPresent ? 'allergy-alert' : ''}">
        <b class="isg-lbl">Known Allergies</b>
        <div>${algPresent ? `<span class="tag-chip alg">${escapeHtml(sum.allergies)}</span>` : '<span style="color:#64748B;">None documented</span>'}</div>
      </div>
      <div class="isg-box">
        <b class="isg-lbl">Past Medical History</b>
        <div class="tag-chip-row">${sum.positivePmh.length ? sum.positivePmh.map((p) => `<span class="tag-chip pmh">${escapeHtml(p.label)}</span>`).join('') : '<span style="color:#64748B;">None checked</span>'}</div>
      </div>
      <div class="isg-box">
        <b class="isg-lbl">Positive Review of Systems (${sum.positiveRosCount})</b>
        <div class="tag-chip-row">${sum.positiveRos.length ? sum.positiveRos.map((r) => `<span class="tag-chip ros">${escapeHtml(r.label)}</span>`).join('') : '<span style="color:#64748B;">None reported</span>'}</div>
      </div>`;
  }

  // Calculators Strip
  const tiles = [
    { label: 'FIB-4 Liver', val: c.fib4?.value ?? '—', sub: c.fib4 ? `${c.fib4.tier} (cut ${c.fib4.lowCutoff})` : 'Missing AST/ALT/PLT', cls: c.fib4?.tier === 'high' ? 'high' : c.fib4?.tier === 'indeterminate' ? 'warn' : '' },
    { label: 'eGFR (CKD-EPI)', val: c.egfr ? `${c.egfr.value}` : '—', sub: c.egfr?.stage || 'mL/min/1.73m²', cls: c.egfr?.value < 45 ? 'high' : c.egfr?.value < 60 ? 'warn' : '' },
    { label: 'Home BP (7d Avg)', val: c.bp.avg7d ? `${c.bp.avg7d.sys}/${c.bp.avg7d.dia}` : '—', sub: c.bp.sampleCount7d ? `${c.bp.sampleCount7d} readings` : 'No BP logged', cls: c.bp.crisis ? 'high' : c.bp.avg7d?.sys >= 135 ? 'warn' : '' },
    { label: 'SA Metabolic', val: `${c.metabolic.count}/5`, sub: c.metabolic.metabolicSyndrome ? 'Syndrome cluster met' : 'Below cluster cutoff', cls: c.metabolic.metabolicSyndrome ? 'warn' : '' },
    { label: 'HOMA-IR', val: c.homaIr?.value ?? '—', sub: c.homaIr?.tier || 'Needs FBS + Insulin', cls: c.homaIr?.value >= 2.9 ? 'warn' : '' },
    { label: 'Non-HDL / TG:HDL', val: c.lipids.nonHdl ?? '—', sub: `TG/HDL ratio: ${c.lipids.tgHdlRatio ?? '—'}`, cls: c.lipids.tgHdlRatio >= 3.5 ? 'warn' : '' },
    { label: 'Watch RHR (7d)', val: c.wearable?.recentRhr7d ? `${c.wearable.recentRhr7d} bpm` : '—', sub: c.wearable && c.wearable.rhrDelta !== null ? `Δ ${c.wearable.rhrDelta >= 0 ? '+' : ''}${c.wearable.rhrDelta} vs 28d` : 'No watch data', cls: c.wearable?.rhrDriftAlert ? 'warn' : '' },
  ];
  $('#calcGrid').innerHTML = tiles.map((t) => `
    <div class="calc-card ${t.cls}">
      <div class="calc-label">${t.label}</div>
      <div class="calc-val">${t.val}</div>
      <div class="calc-sub">${escapeHtml(t.sub)}</div>
    </div>`).join('');

  // Complete Categorized Lab Table
  renderLabReportTable();

  $('#cardsCountChip').textContent = `${cards.length} active cards`;
  renderCdsCards($('#docCardsList'), cards);

  $('#docMedsList').innerHTML = medications.length
    ? medications.map((m) => `<span class="med-pill">${escapeHtml(m.name)} (${escapeHtml(m.dose)})</span>`).join('')
    : '<span class="muted-note" style="margin:0;">No active medications on file.</span>';
  $('#docPainCount').textContent = `${(appState.painPins || []).length} pins`;
  renderPainPinsInto($('#docPainPinsList'), appState.painPins || [], false);

  // Candidate ICD-10 Codes for current patient
  const icdWrap = $('#docIcd10Suggested');
  const suggested = appState.suggestedIcd10 || [];
  if (icdWrap) {
    icdWrap.innerHTML = suggested.length
      ? suggested.map((item) => `
          <button type="button" class="icd-chip" data-copy-icd="${escapeHtml(`${item.code} — ${item.name}`)}" title="Click to copy code">
            <b>${escapeHtml(item.code)}</b>
            <span>${escapeHtml(item.name)}</span>
            <em>(${escapeHtml(item.reason)})</em>
            ${item.snomedCt ? `<span class="abdm-code-badges"><span class="abdm-badge">WHO: ${escapeHtml(item.whoIcd10 || item.code)}</span><span class="abdm-badge">SNOMED: ${escapeHtml(item.snomedCt)}</span></span>` : ''}
          </button>`).join('')
      : '<span class="muted-note" style="margin:0;">No candidate ICD-10 codes triggered from current labs/ROS.</span>';
    icdWrap.querySelectorAll('[data-copy-icd]').forEach((b) => {
      b.addEventListener('click', async () => {
        try { await navigator.clipboard.writeText(b.dataset.copyIcd); } catch { }
        showToast(`Copied: ${b.dataset.copyIcd}`);
      });
    });
  }

  const bpPts = c.bp.readings || [];
  if (bpPts.length >= 2) {
    const w = 420;
    const h = 76;
    const pts = bpPts.map((r, i) => {
      const x = (i / (bpPts.length - 1)) * (w - 20) + 10;
      const y = h - 10 - ((Math.max(100, Math.min(185, r.sys)) - 100) / 85) * (h - 20);
      return `${x},${y}`;
    }).join(' ');
    const y135 = h - 10 - ((135 - 100) / 85) * (h - 20);
    $('#bpSparkWrap').innerHTML = `
      <div style="margin-bottom:3px;font-weight:700;color:#0F172A;">Recent Systolic Home BP Trend (dashed = 135 mmHg home cutoff)</div>
      <svg viewBox="0 0 ${w} ${h}" width="100%" height="${h}" style="background:#F8FAFC;border:1px solid #E2E8F0;border-radius:8px;">
        <line x1="0" y1="${y135}" x2="${w}" y2="${y135}" stroke="#D97706" stroke-dasharray="4 3" stroke-width="1"/>
        <polyline fill="none" stroke="#DC2626" stroke-width="2.2" points="${pts}"/>
      </svg>`;
  } else {
    $('#bpSparkWrap').innerHTML = '<div class="muted-note" style="margin:0;">Log at least 2 home BP readings to display trendline.</div>';
  }
}

function renderPubMedMarkup(data) {
  if (!data || !data.results?.length) {
    return `<div class="pubmed-inline-box"><span class="muted-note" style="margin:0;">${escapeHtml(data?.error || 'No PubMed articles matched this query.')}</span></div>`;
  }
  return `
    <div class="pubmed-inline-box">
      <div class="pm-box-head">
        <span>${escapeHtml(data.source || 'NCBI PubMed')}</span>
        <span>${Number(data.total || data.results.length).toLocaleString()} indexed</span>
      </div>
      ${data.results.map((p) => `
        <div class="pm-item">
          <a class="pm-title" href="${escapeHtml(p.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(p.title)} &#8599;</a>
          <div class="pm-meta">
            <span class="pmid-pill">PMID ${escapeHtml(p.pmid)}</span>
            <span>${escapeHtml(p.journal)}</span>
            ${p.pubDate ? `<span>&middot; ${escapeHtml(p.pubDate)}</span>` : ''}
            ${p.authors ? `<span>&middot; ${escapeHtml(p.authors)}</span>` : ''}
          </div>
        </div>`).join('')}
    </div>`;
}

function renderCdsCards(container, cards) {
  container.innerHTML = cards.map((c) => {
    const ext = c.extension || {};
    const pmQuery = ext.pubmedQuery || c.summary || '';
    return `
      <article class="cds-card ${ext.priority}">
        <div class="cds-card-top">
          <span class="cds-card-title">${escapeHtml(c.summary)}</span>
          <span class="cds-card-badge">${ext.priority} &middot; ${c.indicator.toUpperCase()}</span>
        </div>
        <p class="cds-card-detail">${escapeHtml(c.detail)}</p>
        <p class="cds-card-action">Suggested clinician action: ${escapeHtml(ext.doctorAction || '')}</p>
        <div class="cds-card-foot">
          <details>
            <summary>Clinical Source &amp; Audit Trace (${escapeHtml(c.source?.label || '')})</summary>
            <pre class="audit-pre">${escapeHtml(JSON.stringify({ ruleVersion: ext.ruleVersion, formula: ext.formula, inputs: ext.inputs }, null, 2))}</pre>
          </details>
          <button type="button" class="pubmed-btn no-print" data-pm-query="${escapeHtml(pmQuery)}">PubMed Evidence</button>
        </div>
        <div class="pm-slot hidden"></div>
      </article>`;
  }).join('');

  container.querySelectorAll('.pubmed-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const cardEl = btn.closest('.cds-card');
      const slot = cardEl?.querySelector('.pm-slot');
      if (!slot) return;
      if (!slot.classList.contains('hidden') && slot.dataset.loaded === '1') {
        slot.classList.add('hidden');
        btn.classList.remove('active');
        return;
      }
      slot.classList.remove('hidden');
      btn.classList.add('active');
      if (slot.dataset.loaded === '1') return;
      slot.innerHTML = '<div class="pubmed-inline-box"><span class="muted-note" style="margin:0;">Fetching peer-reviewed evidence from NCBI PubMed...</span></div>';
      try {
        const data = await api(`/api/connectors/pubmed?q=${encodeURIComponent(btn.dataset.pmQuery)}&max=3`);
        slot.innerHTML = renderPubMedMarkup(data);
        slot.dataset.loaded = '1';
      } catch (err) {
        slot.innerHTML = `<div class="pubmed-inline-box"><span class="muted-note" style="margin:0;">PubMed error: ${escapeHtml(err.message)}</span></div>`;
      }
    });
  });
}

function showToast(msg) {
  const existing = document.querySelector('.toast-banner');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.className = 'toast-banner';
  el.textContent = msg;
  document.body.appendChild(el);
  setTimeout(() => el.remove(), 4800);
}

function renderVerifyTable(rows, header = {}) {
  const wrap = $('#verifyTableWrap');
  wrap.classList.remove('hidden');

  const markerOptions = Object.values(appState.markers)
    .map((m) => `<option value="${m.key}">${escapeHtml(m.name)} (${m.unit})</option>`)
    .join('');

  const detectedBits = [];
  if (header.name) detectedBits.push(`<span><b>Name:</b> ${escapeHtml(header.name)}</span>`);
  if (header.age) detectedBits.push(`<span><b>Age:</b> ${header.age} yrs</span>`);
  if (header.sex) detectedBits.push(`<span><b>Sex:</b> ${header.sex}</span>`);
  if (header.labName) detectedBits.push(`<span><b>Lab:</b> ${escapeHtml(header.labName)}</span>`);
  if (header.reportDate) detectedBits.push(`<span><b>Sample Date:</b> ${header.reportDate}</span>`);
  if (header.weightKg) detectedBits.push(`<span><b>Weight:</b> ${header.weightKg} kg</span>`);
  if (header.heightCm) detectedBits.push(`<span><b>Height:</b> ${header.heightCm} cm</span>`);
  const autoDetectHtml = detectedBits.length
    ? `<div class="autodetect-card"><b>Auto-Detected From Report:</b> ${detectedBits.join('')}</div>`
    : '';

  wrap.innerHTML = `${autoDetectHtml}
    <div class="replace-demo-bar">
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <label style="font-weight:700;color:#0F172A;display:flex;align-items:center;gap:5px;cursor:pointer;">
          <input id="replaceDemoChk" type="checkbox" checked style="width:auto;" />
          Replace current patient with this report
        </label>
      </div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
        <input id="verPatName" type="text" placeholder="Patient Name" value="${escapeHtml(header.name || 'My Report')}" style="width:130px;padding:4px 7px;border:1px solid #99F6E4;border-radius:5px;" />
        <input id="verPatAge" type="number" placeholder="Age" value="${header.age || 38}" style="width:62px;padding:4px 7px;border:1px solid #99F6E4;border-radius:5px;" />
        <select id="verPatSex" style="padding:4px 7px;border:1px solid #99F6E4;border-radius:5px;">
          <option value="male" ${header.sex === 'female' ? '' : 'selected'}>Male</option>
          <option value="female" ${header.sex === 'female' ? 'selected' : ''}>Female</option>
        </select>
      </div>
    </div>
    <div style="font-size:12px;font-weight:700;color:#0F172A;">Mandatory Human Verification — Edit any row or add missing markers before committing:</div>
    <table class="verify-table">
      <thead><tr><th>Confirm</th><th>Canonical Marker</th><th>Value</th><th>Unit</th><th>Ref Range</th><th>Status</th></tr></thead>
      <tbody id="verifyTbody">
        ${rows.map((r, i) => `
          <tr class="${r.needsReview ? 'needs-review' : ''}" data-row-idx="${i}">
            <td><input type="checkbox" data-vchk="${i}" checked style="width:auto;" /></td>
            <td><b>${escapeHtml(r.name)}</b> <span style="color:#64748B;font-size:10.5px;">(${r.loinc})</span>${r.converted ? `<div style="font-size:10px;color:#B45309;">Converted from ${escapeHtml(r.originalUnit)}</div>` : ''}</td>
            <td><input type="number" step="0.01" data-vval="${i}" value="${r.value}" /></td>
            <td>${escapeHtml(r.unit)}</td>
            <td>${r.refLow}–${r.refHigh}</td>
            <td>${r.needsReview ? '<b style="color:#B45309;">Verify</b>' : '<span style="color:#0F766E;">High Conf</span>'}</td>
          </tr>`).join('')}
      </tbody>
    </table>
    <div class="row-actions" style="margin-top:8px;">
      <select id="addMarkerSelect" style="padding:5px 8px;border:1px solid #CBD5E1;border-radius:6px;font-size:12px;">${markerOptions}</select>
      <button id="addMarkerRowBtn" class="btn btn-outline-dark btn-xs" type="button">+ Add Marker Row</button>
      <button id="commitLabsBtn" class="btn btn-teal btn-sm" type="button">Confirm &amp; Open Doctor OPD Summary</button>
    </div>`;

  $('#addMarkerRowBtn').addEventListener('click', () => {
    const key = $('#addMarkerSelect').value;
    const m = appState.markers[key];
    if (!m) return;
    const idx = parsedCandidates.length;
    parsedCandidates.push({
      key: m.key, loinc: m.loinc, name: m.name, value: m.refHigh, unit: m.unit,
      refLow: m.refLow, refHigh: m.refHigh, needsReview: true, converted: false,
    });
    const tr = document.createElement('tr');
    tr.className = 'needs-review';
    tr.innerHTML = `
      <td><input type="checkbox" data-vchk="${idx}" checked style="width:auto;" /></td>
      <td><b>${escapeHtml(m.name)}</b> <span style="color:#64748B;font-size:10.5px;">(${m.loinc})</span></td>
      <td><input type="number" step="0.01" data-vval="${idx}" value="${m.refHigh}" /></td>
      <td>${escapeHtml(m.unit)}</td>
      <td>${m.refLow}–${m.refHigh}</td>
      <td><b style="color:#0369A1;">Manual</b></td>`;
    $('#verifyTbody').appendChild(tr);
  });

  $('#commitLabsBtn').addEventListener('click', async () => {
    const selected = parsedCandidates
      .map((r, i) => ({
        ...r,
        include: $(`[data-vchk="${i}"]`)?.checked,
        value: Number($(`[data-vval="${i}"]`)?.value),
      }))
      .filter((r) => r.include && Number.isFinite(r.value));
    if (!selected.length) {
      $('#parseStatusMsg').textContent = 'Select or add at least 1 valid numeric marker before committing.';
      return;
    }
    const replaceDemo = $('#replaceDemoChk').checked;
    const out = await api('/api/labs/commit', {
      method: 'POST',
      body: JSON.stringify({
        replaceDemo,
        patientName: $('#verPatName').value.trim(),
        age: Number($('#verPatAge').value),
        sex: $('#verPatSex').value,
        weightKg: header.weightKg || null,
        heightCm: header.heightCm || null,
        orderId: header.orderId || null,
        labName: $('#labNameInput').value.trim() || 'Uploaded Report',
        date: $('#labDateInput').value,
        results: selected,
      }),
    });
    appState = out.state;
    renderAll();
    wrap.classList.add('hidden');
    switchTab('doctor');
    showToast(`Loaded ${selected.length} verified markers for ${appState.patient.name} · Priority ${appState.cdss.triage.level}`);
  });
}

function syncCheckinForm() {
  const p = appState.patient;
  $('#profAge').value = p.age || '';
  $('#profSex').value = p.sex || 'male';
  $('#profWaist').value = p.waistCm ?? '';
  $('#profWeight').value = p.weightKg ?? '';
  $('#profChiefComplaint').value = p.chiefComplaint || '';
  $('#profAllergies').value = p.allergies || '';
  $$('#pmhChecks input[data-pmh]').forEach((i) => {
    i.checked = Boolean(p.pastHistory?.[i.dataset.pmh]);
  });
  $$('#rosAccordion input[data-ros]').forEach((i) => {
    i.checked = Boolean(p.ros?.[i.dataset.ros]);
  });
  updateRosAccordionCounts();
}

function readFileAsBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// ═══════════════════════════════════════════════════════════════════════════
// CLINIC PILOT FEATURES: Patient Home, Guided Zones + Voice, QR/PIN & Rx Push
// ═══════════════════════════════════════════════════════════════════════════
let activeShareSession = null;
let simpleModeLang = 'en';
let selectedSimpleZoneId = 'chest_heart';
let pendingRxPhotoDataUrl = null;

const DEFAULT_INDIAN_LANGUAGES = [
  { code: 'en', bcp47: 'en-IN', label: 'English (India)', nativeLabel: 'English (IN)' },
  { code: 'hi', bcp47: 'hi-IN', label: 'Hindi / Hinglish', nativeLabel: 'हिन्दी' },
  { code: 'bn', bcp47: 'bn-IN', label: 'Bengali', nativeLabel: 'বাংলা' },
  { code: 'te', bcp47: 'te-IN', label: 'Telugu', nativeLabel: 'తెలుగు' },
  { code: 'mr', bcp47: 'mr-IN', label: 'Marathi', nativeLabel: 'मराठी' },
  { code: 'ta', bcp47: 'ta-IN', label: 'Tamil', nativeLabel: 'தமிழ்' },
  { code: 'gu', bcp47: 'gu-IN', label: 'Gujarati', nativeLabel: 'ગુજરાતી' },
  { code: 'kn', bcp47: 'kn-IN', label: 'Kannada', nativeLabel: 'ಕನ್ನಡ' },
  { code: 'ml', bcp47: 'ml-IN', label: 'Malayalam', nativeLabel: 'മലയാളം' },
  { code: 'pa', bcp47: 'pa-IN', label: 'Punjabi', nativeLabel: 'ਪੰਜਾਬੀ' },
  { code: 'or', bcp47: 'or-IN', label: 'Odia', nativeLabel: 'ଓଡ଼ିଆ' },
  { code: 'as', bcp47: 'as-IN', label: 'Assamese', nativeLabel: 'অসমীয়া' },
  { code: 'ur', bcp47: 'ur-IN', label: 'Urdu', nativeLabel: 'اردو' },
];

function populateIndianLanguageSelects() {
  const langs = (appState?.indianLanguages && appState.indianLanguages.length)
    ? appState.indianLanguages
    : DEFAULT_INDIAN_LANGUAGES;
  const opts = langs.map((l) => `<option value="${l.code}">${escapeHtml(l.nativeLabel)} — ${escapeHtml(l.label)}</option>`).join('');
  for (const selId of ['#homeLangSelect', '#zoneLangSelect']) {
    const sel = $(selId);
    if (!sel) continue;
    if (!sel.options.length) sel.innerHTML = opts;
    sel.value = simpleModeLang;
  }
}

function speakTextInSelectedLang(text, englishFallback = '') {
  if (!text) return;
  const banner = $('#voiceReplyBanner');
  if (banner) {
    banner.classList.remove('hidden');
    banner.textContent = text;
  }
  const langs = (appState?.indianLanguages && appState.indianLanguages.length)
    ? appState.indianLanguages
    : DEFAULT_INDIAN_LANGUAGES;
  const meta = langs.find((l) => l.code === simpleModeLang) || { bcp47: 'en-IN' };
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const voices = window.speechSynthesis.getVoices();
    const match = voices.find((v) => v.lang.toLowerCase() === meta.bcp47.toLowerCase())
      || voices.find((v) => v.lang.toLowerCase().startsWith(`${simpleModeLang}-`));
    const utter = new SpeechSynthesisUtterance(match || simpleModeLang === 'en' ? text : (englishFallback || text));
    if (match) {
      utter.voice = match;
      utter.lang = meta.bcp47;
    } else {
      const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en-in')) || voices.find((v) => v.lang.toLowerCase().startsWith('en'));
      if (enVoice) utter.voice = enVoice;
      utter.lang = enVoice?.lang || 'en-IN';
    }
    window.speechSynthesis.speak(utter);
    showToast(`Reply: "${text.slice(0, 65)}${text.length > 65 ? '...' : ''}"`);
  } else {
    showToast(text);
  }
}

function generateDeterministicQrSvg(text = 'bodyatlas') {
  const size = 21;
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const cells = [];
  const isFinder = (r, c) =>
    (r < 7 && c < 7) || (r < 7 && c >= size - 7) || (r >= size - 7 && c < 7);
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      let dark = false;
      if (isFinder(r, c)) {
        const lr = r >= size - 7 ? r - (size - 7) : r;
        const lc = c >= size - 7 ? c - (size - 7) : c;
        dark = lr === 0 || lr === 6 || lc === 0 || lc === 6 || (lr >= 2 && lr <= 4 && lc >= 2 && lc <= 4);
      } else {
        const bit = ((hash >>> ((r * size + c) % 24)) ^ (r * 7 + c * 13)) & 1;
        dark = Boolean(bit);
      }
      if (dark) cells.push(`<rect x="${c}" y="${r}" width="1" height="1" fill="#0f172a"/>`);
    }
  }
  return `<svg viewBox="0 0 ${size} ${size}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges"><rect width="${size}" height="${size}" fill="#ffffff"/>${cells.join('')}</svg>`;
}

function renderPatientHome() {
  if (!appState) return;
  const { cdss, carePlan, latestPushback } = appState;
  const level = cdss.triage.level;
  const banner = $('#homeStatusBanner');
  if (!banner) return;

  banner.className = `home-status-banner ${level === 'P0' || level === 'P1' ? 'red' : level === 'P2' ? 'amber' : 'green'}`;
  $('#homeStatusKicker').textContent = `${level} · ${cdss.triage.window}`;
  if (level === 'P0' || level === 'P1') {
    $('#homeStatusTitle').textContent = 'Please visit a doctor soon';
    $('#homeStatusDesc').textContent = cdss.cards[0]?.extension?.patientTranslation || 'An urgent health flag was detected in your latest readings.';
  } else if (level === 'P2') {
    $('#homeStatusTitle').textContent = `${cdss.cards.length} markers need a routine doctor check in 30–60 days`;
    $('#homeStatusDesc').textContent = cdss.cards[0]?.extension?.patientTranslation || 'Keep logging home BP and show your 1-page brief at your next visit.';
  } else {
    $('#homeStatusTitle').textContent = 'Everything looks stable';
    $('#homeStatusDesc').textContent = 'All verified markers and home vitals are within stable ranges.';
  }

  const w = cdss.calculators.wearable;
  const bp = cdss.calculators.bp;
  $('#homeWatchSummary').textContent = `Watch RHR: ${w?.recentRhr7d ?? '--'} bpm · Steps: ${w?.avgSteps7d ?? '--'} · Latest BP: ${bp?.latest ? `${bp.latest.sys}/${bp.latest.dia}` : '--'}`;

  const cpBody = $('#homeCarePlanBody');
  const cpBadge = $('#homePushbackBadge');
  if (latestPushback || carePlan) {
    cpBadge.textContent = `Updated by ${carePlan?.signedBy || latestPushback?.signedBy || 'Doctor'}`;
    const meds = latestPushback?.extractedMedications || [];
    const tests = carePlan?.approvedTests || latestPushback?.orderedTests || [];
    const nudges = latestPushback?.lifestyleNudges || [];
    cpBody.innerHTML = `
      <div><strong>Next Follow-Up:</strong> ${escapeHtml(carePlan?.retestDueDate || `In ${latestPushback?.followupDays || 30} days`)}</div>
      ${carePlan?.doctorNote ? `<div style="margin-top:6px;"><strong>Doctor's Advice:</strong> ${escapeHtml(carePlan.doctorNote)}</div>` : ''}
      ${meds.length ? `<div style="margin-top:8px;"><strong>Prescribed Medicines &amp; Reminders:</strong><ul>${meds.map((m) => `<li><b>${escapeHtml(m.brand || m.raw)}</b> (${escapeHtml(m.generic)}) — ${escapeHtml(m.doseHint || 'As directed')}</li>`).join('')}</ul></div>` : ''}
      ${tests.length ? `<div style="margin-top:6px;"><strong>Ordered Follow-Up Tests:</strong> ${tests.map((t) => `<span class="rx-chip">${escapeHtml(t)}</span>`).join(' ')}</div>` : ''}
      ${nudges.length ? `<div style="margin-top:6px;"><strong>Daily Care Reminders:</strong> ${nudges.map((n) => `<span class="rx-chip">${escapeHtml(n)}</span>`).join(' ')}</div>` : ''}
      ${latestPushback?.rxImageDataUrl ? `<div><img src="${latestPushback.rxImageDataUrl}" alt="Doctor Handwritten Rx" class="rx-photo-preview" /></div>` : ''}
    `;
  } else {
    cpBadge.textContent = 'Awaiting Clinic Visit';
    cpBody.innerHTML = '<p class="muted-note">When Dr. Sidharth pushes your Rx or follow-up checklist from the OPD Portal, your medication &amp; re-test reminders appear here automatically.</p>';
  }

  renderAuditLogs();
  populateIndianLanguageSelects();
  renderSimpleZonesDrawer();
}

function renderAuditLogs() {
  const wrap = $('#homeAuditLogList');
  if (!wrap || !appState?.auditLogs) return;
  const logs = appState.auditLogs;
  wrap.innerHTML = logs.length
    ? logs.map((l) => `<div class="audit-log-item"><strong>${escapeHtml(l.action)}</strong> (${escapeHtml(l.actorType)}) &middot; ${escapeHtml(l.details)} <span class="muted-note">${new Date(l.timestamp).toLocaleTimeString()}</span></div>`).join('')
    : '<div class="muted-note">No clinic share events recorded yet.</div>';
}

function renderSimpleZonesDrawer() {
  const drawer = $('#simpleZonesDrawer');
  if (!drawer || !appState?.plainLanguageZones) return;
  const zones = appState.plainLanguageZones;
  const titlesMap = appState.zoneTitlesByLang || {};
  const zoneTitle = (z) => titlesMap[z.id]?.[simpleModeLang] || (simpleModeLang === 'hi' ? z.hi : z.en);
  const activeZone = zones.find((z) => z.id === selectedSimpleZoneId) || zones[0];
  const ros = appState.patient?.ros || {};

  drawer.innerHTML = `
    <div class="zone-chips-grid">
      ${zones.map((z) => `<button type="button" class="zone-chip-btn ${z.id === activeZone.id ? 'active' : ''}" data-zone-id="${z.id}">${escapeHtml(simpleModeLang === 'hi' ? z.hi : z.en)}</button>`).join('')}
      ${zones.map((z) => `<button type="button" class="zone-chip-btn ${z.id === activeZone.id ? 'active' : ''}" data-zone-id="${z.id}">${escapeHtml(zoneTitle(z))}</button>`).join('')}
    </div>
    <div class="zone-questions-box">
      <div style="font-size:12px;font-weight:700;color:#475569;margin-bottom:6px;">${escapeHtml(simpleModeLang === 'hi' ? activeZone.hi : activeZone.en)} — Tap Yes if you have this:</div>
      <div style="font-size:12px;font-weight:700;color:#475569;margin-bottom:6px;">${escapeHtml(zoneTitle(activeZone))} — Tap Yes if you have this:</div>
      ${activeZone.questions.map((q) => `
        <label class="zone-q-item">
          <input type="checkbox" data-simple-ros="${q.key}" ${ros[q.key] ? 'checked' : ''} />
          <span>${escapeHtml(simpleModeLang === 'hi' ? q.hi : q.en)}${q.redFlag ? '<span class="zone-q-rf">Urgent</span>' : ''}</span>
        </label>
      `).join('')}
    </div>
  `;

  drawer.querySelectorAll('[data-zone-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedSimpleZoneId = btn.dataset.zoneId;
      const z = zones.find((item) => item.id === selectedSimpleZoneId);
      if (z && typeof selectSystem === 'function') selectSystem(z.systemId);
      renderSimpleZonesDrawer();
    });
  });

  drawer.querySelectorAll('[data-simple-ros]').forEach((chk) => {
    chk.addEventListener('change', async () => {
      const out = await api('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({ ros: { [chk.dataset.simpleRos]: chk.checked } }),
      });
      appState = out.state;
      renderAll();
    });
  });
}

function initPilotFeatures() {
  populateIndianLanguageSelects();
  // Family / Caregiver Profile Switcher
  $('#familyProfileSelect')?.addEventListener('change', async (e) => {
    appState = await api('/api/v1/profiles/switch', {
      method: 'POST',
      body: JSON.stringify({ profileKey: e.target.value }),
    });
    renderAll();
    showToast(`Switched profile to ${appState.patient.name}`);
  });

  // Patient Home 3 Big Actions
  $('#homeGoUploadBtn')?.addEventListener('click', () => switchTab('upload'));
  $('#homeTapHurtsBtn')?.addEventListener('click', () => {
    switchTab('patient');
    $('#simpleZonesDrawer')?.classList.remove('hidden');
  });

  $('#homeWhatsappSimBtn')?.addEventListener('click', async () => {
    const sampleForward = 'Patient Name: Meera Nair\nPhone: +91 98765 43210\nFasting Glucose 114 mg/dL 70-100\nHbA1c 6.2 % 4.0-5.6\nTriglycerides 188 mg/dL 0-150';
    const res = await api('/api/v1/ingest/whatsapp-webhook', {
      method: 'POST',
      body: JSON.stringify({ rawText: sampleForward, docType: 'lab_report', autoCommit: true }),
    });
    if (res.state) appState = res.state;
    const box = $('#homeWhatsappResult');
    box.classList.remove('hidden');
    box.textContent = `WhatsApp Bot (PII Redacted): ${res.whatsappReply}`;
    renderAll();
  });

  $('#homeHealthSyncBtn')?.addEventListener('click', async () => {
    const today = new Date().toISOString().slice(0, 10);
    const res = await api('/api/v1/vitals/batch', {
      method: 'POST',
      body: JSON.stringify({
        readings: [
          { metricType: 'heart_rate', value: 73, recordedAt: `${today}T07:30:00+05:30`, source: 'health_connect' },
          { metricType: 'steps', value: 5400, recordedAt: `${today}T20:00:00+05:30`, source: 'health_connect' },
          { metricType: 'sleep_hours', value: 6.4, recordedAt: `${today}T07:00:00+05:30`, source: 'health_connect' },
        ],
      }),
    });
    appState = res.state;
    const box = $('#homeVitalsFeedback');
    box.classList.remove('hidden');
    box.textContent = `Synced ${res.wearableDaysUpdated} day(s) from Health Connect / HealthKit.`;
    renderAll();
  });

  $('#homeSnapBpBtn')?.addEventListener('click', async () => {
    const res = await api('/api/v1/ingest/document', {
      method: 'POST',
      body: JSON.stringify({ docType: 'device_snap', rawText: 'OMRON SYS 138 DIA 86 PULSE 74', autoCommit: true }),
    });
    appState = res.state;
    const box = $('#homeVitalsFeedback');
    box.classList.remove('hidden');
    box.textContent = `Omron BP OCR extracted: ${res.device.values.sys}/${res.device.values.dia} mmHg (Pulse ${res.device.values.pulse}) — saved!`;
    renderAll();
  });

  $('#homeQuickBpSaveBtn')?.addEventListener('click', async () => {
    const sys = Number($('#homeQuickSys').value);
    const dia = Number($('#homeQuickDia').value);
    if (!sys || !dia) return showToast('Enter both SYS and DIA values.');
    const out = await api('/api/bp', { method: 'POST', body: JSON.stringify({ sys, dia }) });
    appState = out.state;
    const box = $('#homeVitalsFeedback');
    box.classList.remove('hidden');
    box.textContent = `Saved home BP reading: ${sys}/${dia} mmHg.`;
    renderAll();
  });

  // Doctor Visit Mode: QR + 4-Digit PIN + Consent + Revoke
  const openDoctorVisitQr = async () => {
    const card = $('#doctorVisitCard');
    card.classList.remove('hidden');
    const out = await api('/api/v1/share/create', {
      method: 'POST',
      body: JSON.stringify({
        scopes: {
          shareLabs: $('#consentLabsChk')?.checked !== false,
          shareVitals: $('#consentVitalsChk')?.checked !== false,
          sharePainPins: $('#consentPinsChk')?.checked !== false,
          autoExpire: $('#consentExpireChk')?.checked !== false,
        },
        ttlMinutes: 120,
      }),
    });
    activeShareSession = out;
    $('#visitShortCode').textContent = out.shortCode;
    $('#visitPinCode').textContent = out.pin;
    $('#qrCodeSvgWrap').innerHTML = generateDeterministicQrSvg(`${out.shortCode}:${out.pin}`);
    appState.auditLogs = out.auditLogs;
    renderAuditLogs();
    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  };

  $('#homeGenQrBtn')?.addEventListener('click', openDoctorVisitQr);
  $('#homeShowDoctorBtn')?.addEventListener('click', openDoctorVisitQr);

  $('#revokeShareBtn')?.addEventListener('click', async () => {
    if (!activeShareSession) return;
    const out = await api('/api/v1/share/revoke', {
      method: 'POST',
      body: JSON.stringify({ sessionId: activeShareSession.sessionId }),
    });
    appState.auditLogs = out.auditLogs;
    activeShareSession = null;
    $('#visitShortCode').textContent = 'REVOKED';
    $('#visitPinCode').textContent = '----';
    renderAuditLogs();
    showToast('Visit ended. Doctor QR access revoked immediately.');
  });

  $('#openOpdWithPinBtn')?.addEventListener('click', () => {
    if (activeShareSession) {
      $('#opdCodeInput').value = activeShareSession.shortCode;
      $('#opdPinInput').value = activeShareSession.pin;
    }
    switchTab('doctor');
  });

  // Guided Plain-Language 8 Zones + Voice
  // Guided Plain-Language 8 Zones + Pan-India STT & TTS
  const onLangChange = (val) => {
    simpleModeLang = val || 'en';
    populateIndianLanguageSelects();
    renderSimpleZonesDrawer();
  };
  $('#homeLangSelect')?.addEventListener('change', (e) => onLangChange(e.target.value));
  $('#zoneLangSelect')?.addEventListener('change', (e) => onLangChange(e.target.value));

  $('#homeTtsBtn')?.addEventListener('click', async () => {
    const out = await api(`/api/v1/tts/summary?lang=${encodeURIComponent(simpleModeLang)}`);
    speakTextInSelectedLang(out.text);
  });

  const runSpeechToSpeechTurn = () => {
    const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRec) {
      $('#voiceInputRow')?.classList.remove('hidden');
      showToast('Browser mic STT unavailable — type your symptoms below and click Apply for spoken reply.');
      return;
    }
    const langs = appState?.indianLanguages || [];
    const meta = langs.find((l) => l.code === simpleModeLang) || { bcp47: 'en-IN', nativeLabel: 'English' };
    const rec = new SpeechRec();
    rec.lang = meta.bcp47;
    showToast(`Listening in ${meta.nativeLabel} (${meta.bcp47})... Speak now`);
    rec.onresult = async (ev) => {
      const transcript = ev.results[0][0].transcript;
      if ($('#voiceTranscriptInput')) $('#voiceTranscriptInput').value = transcript;
      const res = await api('/api/v1/intake/voice-symptoms', {
        method: 'POST',
        body: JSON.stringify({ transcript, applyToProfile: true, langCode: simpleModeLang }),
      });
      if (res.state) appState = res.state;
      if (res.primaryZone) selectedSimpleZoneId = res.primaryZone;
      renderAll();
      if (res.ttsReply) speakTextInSelectedLang(res.ttsReply, res.englishReply);
    };
    rec.onerror = () => showToast('Mic capture cancelled or unavailable.');
    rec.start();
  };

  $('#homeVoiceS2sBtn')?.addEventListener('click', runSpeechToSpeechTurn);

  $('#zoneTtsBtn')?.addEventListener('click', () => {
    const zones = appState?.plainLanguageZones || [];
    const activeZone = zones.find((z) => z.id === selectedSimpleZoneId) || zones[0];
    if (!activeZone) return;
    const title = appState?.zoneTitlesByLang?.[activeZone.id]?.[simpleModeLang] || activeZone.en;
    const qs = activeZone.questions.map((q) => (simpleModeLang === 'hi' ? q.hi : q.en)).join('. ');
    speakTextInSelectedLang(`${title}. ${qs}`);
  });

  $('#toggle3dStageBtn')?.addEventListener('click', () => {
    const stage = $('.twin-stage');
    if (!stage) return;
    const isMin = stage.classList.toggle('minimized');
    $('#toggle3dStageBtn').textContent = isMin ? 'Show 3D Body' : 'Hide 3D Body';
    if (!isMin && viewer3d?.handleResize) {
      setTimeout(() => viewer3d.handleResize(), 50);
    }
  });

  $('#toggleSimpleModeBtn')?.addEventListener('click', () => {
    $('#simpleZonesDrawer')?.classList.toggle('hidden');
  });
  $('#toggleLangBtn')?.addEventListener('click', () => {
    simpleModeLang = simpleModeLang === 'en' ? 'hi' : 'en';
    renderSimpleZonesDrawer();
  });
  $('#voiceSymptomBtn')?.addEventListener('click', () => {
    $('#voiceInputRow')?.classList.remove('hidden');
    runSpeechToSpeechTurn();
  });
  $('#voiceParseBtn')?.addEventListener('click', async () => {
    const transcript = $('#voiceTranscriptInput').value.trim();
    if (!transcript) return;
    const res = await api('/api/v1/intake/voice-symptoms', {
      method: 'POST',
      body: JSON.stringify({ transcript, applyToProfile: true, langCode: simpleModeLang }),
    });
    if (res.state) appState = res.state;
    if (res.primaryZone) selectedSimpleZoneId = res.primaryZone;
    $('#simpleZonesDrawer')?.classList.remove('hidden');
    renderAll();
    if (res.ttsReply) speakTextInSelectedLang(res.ttsReply);
  });

  // Doctor OPD Zero-Login Unlock
  $('#opdUnlockBtn')?.addEventListener('click', async () => {
    const shortCode = $('#opdCodeInput').value.trim();
    const pin = $('#opdPinInput').value.trim();
    const status = $('#opdUnlockStatus');
    try {
      const unlocked = await api('/api/v1/opd/unlock', {
        method: 'POST',
        body: JSON.stringify({ shortCode, pin }),
      });
      const brief = await api(`/api/v1/opd/brief?token=${encodeURIComponent(unlocked.opdToken)}`);
      status.classList.remove('hidden');
      status.textContent = `Unlocked 20-sec OPD Brief for ${brief.patient.name} (Session ${brief.session.shortCode}) — Audit logged.`;
      showToast('OPD Brief unlocked via Zero-Login QR/PIN');
    } catch (err) {
      status.classList.remove('hidden');
      status.textContent = `Unlock failed: ${err.message}`;
    }
  });

  // Doctor 10-Second Rx & CarePlan Pushback
  $('#rxPhotoInput')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => { pendingRxPhotoDataUrl = reader.result; };
    reader.readAsDataURL(file);
  });

  const submitRxPushback = async (forceApprove = false) => {
    const orderedTests = $$('#rxTestsChips input:checked').map((i) => i.value);
    const lifestyleNudges = $$('#rxLifestyleChips input:checked').map((i) => i.value);
    const res = await api('/api/v1/opd/pushback', {
      method: 'POST',
      body: JSON.stringify({
        sessionId: activeShareSession?.sessionId || null,
        rxImageDataUrl: pendingRxPhotoDataUrl,
        rxText: $('#rxTextInput').value,
        orderedTests,
        lifestyleNudges,
        followupDays: Number($('#rxFollowupDays').value || 30),
        signedBy: $('#cpSignedBy')?.value.trim() || 'Dr. Sidharth Pani',
        forceApprove,
      }),
    });

    const alertBox = $('#rxSafetyAlertBox');
    if (res.requiresClinicianAck) {
      alertBox.classList.remove('hidden');
      alertBox.innerHTML = `
        <strong>Clinician-Only Safety Note (Not shown to patient):</strong>
        <ul style="margin:6px 0 8px 18px;">${res.safetyWarnings.map((w) => `<li><b>${escapeHtml(w.brand)} (${escapeHtml(w.generic)})</b>: ${escapeHtml(w.summary)}</li>`).join('')}</ul>
        <button type="button" id="forcePushRxBtn" class="btn btn-danger btn-xs">Acknowledge &amp; Push Anyway</button>
      `;
      $('#forcePushRxBtn')?.addEventListener('click', () => submitRxPushback(true));
      return;
    }

    alertBox.classList.add('hidden');
    appState = res.state;
    pendingRxPhotoDataUrl = null;
    renderAll();
    showToast('Rx & CarePlan pushed to Patient Home!');
  };

  $('#pushRxBtn')?.addEventListener('click', () => submitRxPushback(false));

  // Auto-detect ?opd=CODE in URL for zero-login QR scan
  const opdParam = new URLSearchParams(window.location.search).get('opd');
  if (opdParam && $('#opdCodeInput')) {
    $('#opdCodeInput').value = opdParam;
    switchTab('doctor');
  }
}

initPilotFeatures();
init();
