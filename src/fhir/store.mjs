import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { MARKERS } from './loinc-ucum.mjs';
import { createSampleStore } from './sample-patient.mjs';
import { PMH_LABELS, ROS_LABELS, LEGACY_SYMPTOM_KEYS } from '../cdss/packs/pack6-ros-multispecialty.mjs';
import { parseRxTextToMeds } from '../cdss/indian-drug-db.mjs';

const DEFAULT_DATA_PATH = path.resolve(process.cwd(), 'data', 'fhir-store.json');

const DEFAULT_PMH = {
  diabetes: false,
  hypertension: false,
  heartDisease: false,
  asthmaCopd: false,
  thyroid: false,
  kidneyDisease: false,
  liverDisease: false,
  gerdUlcer: false,
  arthritis: false,
  cancer: false,
};

function ensureClinicalSchema(state) {
  if (!Array.isArray(state.painPins)) state.painPins = [];
  if (!Array.isArray(state.shareSessions)) state.shareSessions = [];
  if (!Array.isArray(state.consentAuditLogs)) state.consentAuditLogs = [];
  if (!Array.isArray(state.doctorPushbacks)) state.doctorPushbacks = [];
  if (!state.activeProfileKey) state.activeProfileKey = 'mom';
  if (!state.profilesMeta || typeof state.profilesMeta !== 'object') {
    state.profilesMeta = {
      mom: { key: 'mom', label: 'Meera Nair (Mom, 70F)', relationship: 'parent' },
      self: { key: 'self', label: 'Vikram Nair (Self, 42M)', relationship: 'self' },
    };
  }
  const p = state.patient || (state.patient = {});
  if (typeof p.chiefComplaint !== 'string') p.chiefComplaint = '';
  if (typeof p.allergies !== 'string') p.allergies = '';
  if (!p.pastHistory || typeof p.pastHistory !== 'object') {
    p.pastHistory = { ...DEFAULT_PMH };
  } else {
    p.pastHistory = { ...DEFAULT_PMH, ...p.pastHistory };
  }
  if (!p.symptoms || typeof p.symptoms !== 'object') p.symptoms = {};
  if (!p.ros || typeof p.ros !== 'object') p.ros = {};
  // Mirror any legacy checked symptoms into ros so UI & clinical summary stay unified
  for (const k of LEGACY_SYMPTOM_KEYS) {
    if (p.symptoms[k] && p.ros[k] === undefined) p.ros[k] = true;
  }
  return state;
}

export class FhirStore {
  constructor(filePath = DEFAULT_DATA_PATH) {
    this.filePath = filePath;
    this.state = null;
    this.load();
  }

  load() {
    if (fs.existsSync(this.filePath)) {
      try {
        this.state = ensureClinicalSchema(JSON.parse(fs.readFileSync(this.filePath, 'utf8')));
        return;
      } catch {
        // Corrupted file fallback
      }
    }
    this.state = ensureClinicalSchema(createSampleStore());
    this.save();
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, JSON.stringify(this.state, null, 2), 'utf8');
  }

  resetToSample() {
    this.state = ensureClinicalSchema(createSampleStore());
    this.save();
    return this.state;
  }

  /**
   * Returns latest & previous numeric value for each marker key across reports sorted by date.
   */
  getMarkerTimeline() {
    const sorted = [...this.state.reports].sort((a, b) => a.date.localeCompare(b.date));
    const history = {};
    for (const rep of sorted) {
      for (const r of rep.results) {
        if (!history[r.key]) history[r.key] = [];
        history[r.key].push({
          ...r,
          date: rep.date,
          labName: rep.labName,
          reportId: rep.id,
        });
      }
    }
    const latest = {};
    const previous = {};
    for (const [k, list] of Object.entries(history)) {
      latest[k] = list[list.length - 1];
      if (list.length >= 2) previous[k] = list[list.length - 2];
    }
    return { reports: sorted, history, latest, previous };
  }

  getPatientContext() {
    const { reports, history, latest, previous } = this.getMarkerTimeline();
    return {
      patient: this.state.patient,
      reports,
      history,
      latest,
      previous,
      bpReadings: this.state.bpReadings,
      wearableDaily: this.state.wearableDaily,
      medications: this.state.medications,
      painPins: this.state.painPins || [],
      carePlan: this.state.carePlan,
    };
  }

  addPainPin({ structureName, organId = null, layer = 'surface', position = null, severity = 5, painType = 'Dull ache', duration = '1–7 days', note = '' }) {
    if (!Array.isArray(this.state.painPins)) this.state.painPins = [];
    const pin = {
      id: `pin-${crypto.randomUUID().slice(0, 8)}`,
      structureName: String(structureName || 'Unspecified Region').trim().slice(0, 80),
      organId: organId || null,
      layer: String(layer || 'surface').slice(0, 24),
      position: position && Number.isFinite(Number(position.x))
        ? { x: round3(position.x), y: round3(position.y), z: round3(position.z) }
        : null,
      severity: Math.max(1, Math.min(10, Math.round(Number(severity) || 5))),
      painType: String(painType || 'Dull ache').slice(0, 40),
      duration: String(duration || '1–7 days').slice(0, 40),
      note: String(note || '').slice(0, 280),
      createdAt: new Date().toISOString(),
    };
    this.state.painPins.push(pin);
    this.save();
    return pin;
  }

  deletePainPin(id) {
    if (!Array.isArray(this.state.painPins)) this.state.painPins = [];
    const before = this.state.painPins.length;
    this.state.painPins = this.state.painPins.filter((p) => p.id !== id);
    this.save();
    return this.state.painPins.length < before;
  }

  addVerifiedLabObservations({ labName, date, notes, results }) {
    const cleanDate = date || new Date().toISOString().slice(0, 10);
    const repId = `rep-${Date.now()}`;
    const validResults = results
      .filter((r) => r && r.key && MARKERS[r.key] && Number.isFinite(Number(r.value)))
      .map((r) => ({
        key: r.key,
        value: Number(r.value),
        unit: r.unit || MARKERS[r.key].unit,
        refLow: Number.isFinite(Number(r.refLow)) ? Number(r.refLow) : MARKERS[r.key].refLow,
        refHigh: Number.isFinite(Number(r.refHigh)) ? Number(r.refHigh) : MARKERS[r.key].refHigh,
        page: r.page || 1,
        verified: true,
      }));

    if (validResults.length === 0) {
      throw new Error('No verified numeric lab results provided.');
    }

    const report = {
      id: repId,
      date: cleanDate,
      labName: labName || 'User Uploaded Lab Report',
      sourceType: 'pdf-verified',
      notes: notes || 'Verified by patient before FHIR commit',
      results: validResults,
    };

    this.state.reports.push(report);
    this.state.patient.lastRetestDate = cleanDate;
    this.save();
    return report;
  }

  /**
   * Cleanly replaces the hardcoded demo patient (Aarav Sharma) with the user's real verified report
   * so zero demo markers, BP readings, watch logs, or ultrasound notes remain mixed in.
   */
  replaceWithUserReport({ patientName, age, sex, weightKg, heightCm, orderId, labName, date, notes, results }) {
    const cleanDate = date || new Date().toISOString().slice(0, 10);
    const validResults = (results || [])
      .filter((r) => r && r.key && MARKERS[r.key] && Number.isFinite(Number(r.value)))
      .map((r) => ({
        key: r.key,
        value: Number(r.value),
        unit: r.unit || MARKERS[r.key].unit,
        refLow: Number.isFinite(Number(r.refLow)) ? Number(r.refLow) : MARKERS[r.key].refLow,
        refHigh: Number.isFinite(Number(r.refHigh)) ? Number(r.refHigh) : MARKERS[r.key].refHigh,
        page: r.page || 1,
        verified: true,
      }));

    if (validResults.length === 0) {
      throw new Error('No verified numeric lab results provided.');
    }

    const name = (patientName && String(patientName).trim()) ? String(patientName).trim().slice(0, 60) : 'My Health Profile';
    const initials = name.split(/\s+/).map((w) => w[0]?.toUpperCase() || '').join('').slice(0, 2) || 'ME';
    const cleanAge = Number.isFinite(Number(age)) && Number(age) > 0 ? Number(age) : 35;
    const cleanSex = sex === 'female' ? 'female' : 'male';

    const report = {
      id: `rep-${Date.now()}`,
      date: cleanDate,
      labName: labName || 'Uploaded Lab Report',
      sourceType: 'pdf-verified',
      notes: notes || 'Real patient report (demo data cleared)',
      results: validResults,
    };

    this.state = {
      patient: {
        id: `pat-${crypto.randomUUID().slice(0, 8)}`,
        name,
        initials,
        abhaId: orderId ? `Lab Order #${orderId}` : 'Local Private Vault (Offline)',
        age: cleanAge,
        sex: cleanSex,
        waistCm: null,
        weightKg: Number.isFinite(Number(weightKg)) && Number(weightKg) > 0 ? Number(weightKg) : null,
        heightCm: Number.isFinite(Number(heightCm)) && Number(heightCm) > 0 ? Number(heightCm) : null,
        ultrasoundNote: '',
        lastRetestDate: cleanDate,
        familyHistory: {
          earlyHeartDisease: false,
          diabetes: false,
          thyroid: false,
          cancerColonBreast: false,
        },
        symptoms: {
          chestPain: false,
          severeBreathlessness: false,
          unexplainedWeightLoss: false,
          giBleeding: false,
          persistentCough3Wks: false,
          neckLump: false,
          snoringFatigue: false,
        },
        smokingStatus: 'unknown',
        alcoholUnitsPerWeek: 0,
        chiefComplaint: '',
        allergies: '',
        pastHistory: { ...DEFAULT_PMH },
        ros: {},
      },
      reports: [report],
      bpReadings: [],
      wearableDaily: [],
      medications: [],
      painPins: [],
      carePlan: null,
    };

    this.save();
    return report;
  }

  addBpReading({ sys, dia, pulse, measuredAt, posture = 'seated-rest-5m', source = 'manual-or-ocr' }) {
    const s = Number(sys);
    const d = Number(dia);
    const p = pulse ? Number(pulse) : null;
    if (!Number.isFinite(s) || !Number.isFinite(d) || s < 50 || s > 300 || d < 30 || d > 200) {
      throw new Error('Invalid BP reading bounds (SYS 50–300, DIA 30–200).');
    }
    const entry = {
      id: `bp-${crypto.randomUUID().slice(0, 8)}`,
      measuredAt: measuredAt || new Date().toISOString(),
      sys: Math.round(s),
      dia: Math.round(d),
      pulse: Number.isFinite(p) ? Math.round(p) : null,
      posture,
      source,
    };
    this.state.bpReadings.push(entry);
    this.state.bpReadings.sort((a, b) => new Date(a.measuredAt).getTime() - new Date(b.measuredAt).getTime());
    this.save();
    return entry;
  }

  addWearableMetrics(rows = []) {
    const byDate = new Map(this.state.wearableDaily.map((d) => [d.date, d]));
    let added = 0;
    for (const row of rows) {
      if (!row?.date) continue;
      const prev = byDate.get(row.date) || { date: row.date, source: 'samsung-health-export' };
      byDate.set(row.date, {
        ...prev,
        ...(Number.isFinite(row.restingHr) ? { restingHr: Math.round(row.restingHr) } : {}),
        ...(Number.isFinite(row.steps) ? { steps: Math.round(row.steps) } : {}),
        ...(Number.isFinite(row.sleepHours) ? { sleepHours: Math.round(row.sleepHours * 10) / 10 } : {}),
        ...(Number.isFinite(row.spo2Min) ? { spo2Min: Math.round(row.spo2Min) } : {}),
        source: row.source || prev.source,
      });
      added++;
    }
    this.state.wearableDaily = [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
    this.save();
    return { added, totalDays: this.state.wearableDaily.length };
  }

  updateSymptomsAndProfile(patch = {}) {
    const p = this.state.patient;
    if (Number.isFinite(Number(patch.age)) && Number(patch.age) > 0) p.age = Number(patch.age);
    if (patch.sex === 'male' || patch.sex === 'female') p.sex = patch.sex;
    if (patch.waistCm === '' || patch.waistCm === null) p.waistCm = null;
    else if (Number.isFinite(Number(patch.waistCm)) && Number(patch.waistCm) > 0) p.waistCm = Number(patch.waistCm);
    if (patch.weightKg === '' || patch.weightKg === null) p.weightKg = null;
    else if (Number.isFinite(Number(patch.weightKg)) && Number(patch.weightKg) > 0) p.weightKg = Number(patch.weightKg);
    if (patch.heightCm === '' || patch.heightCm === null) p.heightCm = null;
    else if (Number.isFinite(Number(patch.heightCm)) && Number(patch.heightCm) > 0) p.heightCm = Number(patch.heightCm);
    if (patch.name && typeof patch.name === 'string') {
      p.name = patch.name.trim().slice(0, 60);
      p.initials = p.name.split(/\s+/).map((w) => w[0]?.toUpperCase() || '').join('').slice(0, 2) || 'PT';
    }
    if (typeof patch.ultrasoundNote === 'string') p.ultrasoundNote = patch.ultrasoundNote.slice(0, 240);
    if (typeof patch.chiefComplaint === 'string') p.chiefComplaint = patch.chiefComplaint.trim().slice(0, 400);
    if (typeof patch.allergies === 'string') p.allergies = patch.allergies.trim().slice(0, 300);
    if (patch.pastHistory && typeof patch.pastHistory === 'object') {
      p.pastHistory = { ...DEFAULT_PMH, ...p.pastHistory, ...patch.pastHistory };
    }
    if (patch.ros && typeof patch.ros === 'object') {
      p.ros = { ...(p.ros || {}), ...patch.ros };
      // Sync overlapping legacy symptom keys so Pack 4 + Pack 6 stay consistent
      if (!p.symptoms) p.symptoms = {};
      for (const k of LEGACY_SYMPTOM_KEYS) {
        if (k in patch.ros) p.symptoms[k] = Boolean(patch.ros[k]);
      }
      if ('melenaVomitingBlood' in patch.ros && patch.ros.melenaVomitingBlood) {
        // Handled exclusively by Pack 6 P0 rule to prevent duplicate alert cards
      }
    }
    if (patch.symptoms && typeof patch.symptoms === 'object') {
      p.symptoms = { ...p.symptoms, ...patch.symptoms };
      if (!p.ros) p.ros = {};
      for (const k of LEGACY_SYMPTOM_KEYS) {
        if (k in patch.symptoms && !(patch.ros && k in patch.ros)) {
          p.ros[k] = Boolean(patch.symptoms[k]);
        }
      }
    }
    if (patch.familyHistory && typeof patch.familyHistory === 'object') {
      p.familyHistory = { ...p.familyHistory, ...patch.familyHistory };
    }
    this.save();
    return p;
  }

  saveDoctorCarePlan(input = {}) {
    const retestDays = Number(input.retestDays) || 90;
    const due = new Date();
    due.setDate(due.getDate() + retestDays);

    this.state.carePlan = {
      id: `cp-${crypto.randomUUID().slice(0, 8)}`,
      status: 'active',
      intent: 'plan',
      signedBy: input.signedBy || 'Dr. Sidharth Pani',
      signedAt: new Date().toISOString(),
      bpTarget: input.bpTarget || '< 130/80 mmHg',
      hba1cTarget: input.hba1cTarget || '< 6.0%',
      stepTarget: Number(input.stepTarget) || 8000,
      retestDays,
      retestDueDate: due.toISOString().slice(0, 10),
      approvedTests: Array.isArray(input.approvedTests) ? input.approvedTests : [],
      doctorNote: String(input.doctorNote || '').slice(0, 500),
      cardOverrides: Array.isArray(input.cardOverrides) ? input.cardOverrides : [],
    };
    this.save();
    return this.state.carePlan;
  }

  addMedication({ name, generic, drugClass, dose }) {
    const med = {
      id: `med-${crypto.randomUUID().slice(0, 8)}`,
      name,
      generic: (generic || name).toLowerCase(),
      class: drugClass || 'other',
      dose: dose || 'As directed',
      status: 'active',
      startedAt: new Date().toISOString().slice(0, 10),
    };
    this.state.medications.push(med);
    this.save();
    return med;
  }

  /**
   * Builds a clean ABDM-aligned HL7 FHIR R4 Collection Bundle
   */
  getBundle() {
    const p = this.state.patient;
    const entries = [];

    // Patient resource (ABDM profile)
    entries.push({
      fullUrl: `urn:uuid:${p.id}`,
      resource: {
        resourceType: 'Patient',
        id: p.id,
        meta: { profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/Patient'] },
        identifier: [{ system: 'https://healthid.ndhm.gov.in', value: p.abhaId }],
        name: [{ text: p.name }],
        gender: p.sex,
        extension: [{ url: 'https://bodyatlas.in/fhir/age-years', valueInteger: p.age }],
      },
    });

    // DiagnosticReports + Observations
    for (const rep of this.state.reports) {
      const obsRefs = [];
      for (const r of rep.results) {
        const meta = MARKERS[r.key];
        if (!meta) continue;
        const obsId = `obs-${rep.id}-${r.key}`;
        obsRefs.push({ reference: `Observation/${obsId}` });
        entries.push({
          fullUrl: `urn:uuid:${obsId}`,
          resource: {
            resourceType: 'Observation',
            id: obsId,
            status: 'final',
            category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'laboratory' }] }],
            code: { coding: [{ system: 'http://loinc.org', code: meta.loinc, display: meta.name }], text: meta.name },
            subject: { reference: `Patient/${p.id}` },
            effectiveDateTime: rep.date,
            valueQuantity: { value: r.value, unit: r.unit, system: 'http://unitsofmeasure.org', code: meta.ucum },
            referenceRange: [{ low: { value: r.refLow, unit: r.unit }, high: { value: r.refHigh, unit: r.unit } }],
          },
        });
      }

      entries.push({
        fullUrl: `urn:uuid:${rep.id}`,
        resource: {
          resourceType: 'DiagnosticReport',
          id: rep.id,
          status: 'final',
          code: { text: rep.labName },
          subject: { reference: `Patient/${p.id}` },
          effectiveDateTime: rep.date,
          result: obsRefs,
        },
      });
    }

    // Recent Home BP panel Observations (last 7)
    for (const bp of this.state.bpReadings.slice(-7)) {
      entries.push({
        fullUrl: `urn:uuid:${bp.id}`,
        resource: {
          resourceType: 'Observation',
          id: bp.id,
          status: 'final',
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'vital-signs' }] }],
          code: { coding: [{ system: 'http://loinc.org', code: '85354-9', display: 'Blood pressure panel' }] },
          subject: { reference: `Patient/${p.id}` },
          effectiveDateTime: bp.measuredAt,
          component: [
            { code: { coding: [{ system: 'http://loinc.org', code: '8480-6', display: 'Systolic BP' }] }, valueQuantity: { value: bp.sys, unit: 'mmHg' } },
            { code: { coding: [{ system: 'http://loinc.org', code: '8462-4', display: 'Diastolic BP' }] }, valueQuantity: { value: bp.dia, unit: 'mmHg' } },
          ],
        },
      });
    }

    // MedicationRequests
    for (const m of this.state.medications) {
      entries.push({
        fullUrl: `urn:uuid:${m.id}`,
        resource: {
          resourceType: 'MedicationRequest',
          id: m.id,
          status: m.status,
          intent: 'order',
          medicationCodeableConcept: { text: m.name },
          subject: { reference: `Patient/${p.id}` },
          authoredOn: m.startedAt,
          dosageInstruction: [{ text: m.dose }],
        },
      });
    }

    // Allergies (AllergyIntolerance)
    if (p.allergies && p.allergies.trim()) {
      entries.push({
        fullUrl: `urn:uuid:alg-${p.id}`,
        resource: {
          resourceType: 'AllergyIntolerance',
          id: `alg-${p.id}`,
          clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/allergyintolerance-clinical', code: 'active' }] },
          code: { text: p.allergies.trim() },
          patient: { reference: `Patient/${p.id}` },
          recordedDate: new Date().toISOString().slice(0, 10),
        },
      });
    }

    // Past Medical History & Positive Review of Systems (Condition)
    for (const [k, val] of Object.entries(p.pastHistory || {})) {
      if (!val) continue;
      entries.push({
        fullUrl: `urn:uuid:cond-pmh-${k}`,
        resource: {
          resourceType: 'Condition',
          id: `cond-pmh-${k}`,
          clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'problem-list-item' }] }],
          code: { text: `PMH: ${PMH_LABELS[k] || k}` },
          subject: { reference: `Patient/${p.id}` },
        },
      });
    }
    for (const [k, val] of Object.entries(p.ros || {})) {
      if (!val) continue;
      entries.push({
        fullUrl: `urn:uuid:cond-ros-${k}`,
        resource: {
          resourceType: 'Condition',
          id: `cond-ros-${k}`,
          clinicalStatus: { coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-clinical', code: 'active' }] },
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/condition-category', code: 'encounter-diagnosis' }] }],
          code: { text: `ROS: ${ROS_LABELS[k] || k}` },
          subject: { reference: `Patient/${p.id}` },
        },
      });
    }

    // Patient-Pinpointed 3D Pain Observations (LOINC 72514-3)
    for (const pin of (this.state.painPins || [])) {
      entries.push({
        fullUrl: `urn:uuid:${pin.id}`,
        resource: {
          resourceType: 'Observation',
          id: pin.id,
          status: 'final',
          category: [{ coding: [{ system: 'http://terminology.hl7.org/CodeSystem/observation-category', code: 'survey' }] }],
          code: { coding: [{ system: 'http://loinc.org', code: '72514-3', display: 'Pain severity - 0-10 verbal numeric rating' }], text: `3D Pinpoint Issue: ${pin.painType}` },
          subject: { reference: `Patient/${p.id}` },
          effectiveDateTime: pin.createdAt,
          bodySite: { text: pin.structureName },
          valueInteger: pin.severity,
          note: [{ text: `${pin.painType} (${pin.duration})${pin.note ? ` — ${pin.note}` : ''}` }],
          extension: pin.position ? [{ url: 'https://bodyatlas.in/fhir/3d-point', valueString: JSON.stringify({ layer: pin.layer, ...pin.position }) }] : [],
        },
      });
    }

    // Doctor-Signed CarePlan (bidirectional encounter-discharge output)
    if (this.state.carePlan) {
      const cp = this.state.carePlan;
      entries.push({
        fullUrl: `urn:uuid:${cp.id}`,
        resource: {
          resourceType: 'CarePlan',
          id: cp.id,
          status: cp.status,
          intent: cp.intent,
          title: 'Physician-Approved Cardio-Metabolic & Follow-Up CarePlan',
          author: { display: cp.signedBy },
          subject: { reference: `Patient/${p.id}` },
          created: cp.signedAt,
          period: { end: cp.retestDueDate },
          description: cp.doctorNote || `Targets: BP ${cp.bpTarget}, HbA1c ${cp.hba1cTarget}, ${cp.stepTarget} steps/day.`,
          activity: cp.approvedTests.map((t) => ({ detail: { status: 'scheduled', description: t } })),
        },
      });
    }

    return {
      resourceType: 'Bundle',
      type: 'collection',
      timestamp: new Date().toISOString(),
      meta: { profile: ['https://nrces.in/ndhm/fhir/r4/StructureDefinition/DocumentBundle'] },
      total: entries.length,
      entry: entries,
    };
  }

  // ── DPDP Consent Audit Logs (Immutable Append-Only) ──
  logConsentEvent({ sessionId = null, actorType = 'patient', action, ipAddress = '127.0.0.1', details = '' }) {
    const entry = {
      logId: `log-${crypto.randomUUID().slice(0, 8)}`,
      profileId: this.state.patient?.id || 'unknown',
      sessionId,
      actorType,
      action,
      ipAddress,
      details,
      timestamp: new Date().toISOString(),
    };
    this.state.consentAuditLogs.push(entry);
    this.save();
    return entry;
  }

  getAuditLogs() {
    return [...(this.state.consentAuditLogs || [])].reverse();
  }

  // ── Zero-Login Doctor QR + 4-Digit PIN Sessions ──
  createShareSession({ scopes = {}, ttlMinutes = 120, ipAddress = '127.0.0.1' } = {}) {
    const shortCode = crypto.randomBytes(3).toString('hex').toUpperCase();
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const pinHash = crypto.createHash('sha256').update(pin).digest('hex');
    const opdToken = `opd_${crypto.randomBytes(16).toString('hex')}`;
    const ttl = Math.max(5, Math.min(480, Number(ttlMinutes) || 120));
    const expiresAt = new Date(Date.now() + ttl * 60 * 1000).toISOString();

    const session = {
      sessionId: `sess-${crypto.randomUUID().slice(0, 8)}`,
      profileId: this.state.patient?.id,
      shortCode,
      pinHash,
      opdToken,
      allowedScopes: {
        shareLabs: scopes.shareLabs !== false,
        shareVitals: scopes.shareVitals !== false,
        sharePainPins: scopes.sharePainPins !== false,
        autoExpire: scopes.autoExpire !== false,
      },
      createdAt: new Date().toISOString(),
      expiresAt,
      revokedAt: null,
      lastViewedAt: null,
    };
    this.state.shareSessions.push(session);
    this.logConsentEvent({
      sessionId: session.sessionId,
      actorType: 'patient',
      action: 'qr_created',
      ipAddress,
      details: `ShortCode ${shortCode}, TTL ${ttl}m`,
    });
    return {
      sessionId: session.sessionId,
      shortCode,
      pin,
      qrUrl: `/?opd=${shortCode}`,
      allowedScopes: session.allowedScopes,
      expiresAt,
    };
  }

  unlockShareSession({ shortCode, pin, ipAddress = '127.0.0.1' } = {}) {
    const code = String(shortCode || '').trim().toUpperCase();
    const pinHash = crypto.createHash('sha256').update(String(pin || '').trim()).digest('hex');
    const session = (this.state.shareSessions || []).find((s) => s.shortCode === code);
    if (!session) throw new Error('Invalid clinic share code.');
    if (session.revokedAt) throw new Error('Patient ended this visit session.');
    if (new Date(session.expiresAt).getTime() < Date.now()) throw new Error('Share QR/PIN has expired.');
    if (session.pinHash !== pinHash) throw new Error('Incorrect 4-digit PIN.');

    session.lastViewedAt = new Date().toISOString();
    this.logConsentEvent({
      sessionId: session.sessionId,
      actorType: 'doctor',
      action: 'brief_viewed',
      ipAddress,
      details: `Doctor unlocked OPD Brief via ${code}`,
    });
    return {
      opdToken: session.opdToken,
      sessionId: session.sessionId,
      allowedScopes: session.allowedScopes,
      expiresAt: session.expiresAt,
    };
  }

  validateOpdToken(opdToken) {
    if (!opdToken) return null;
    const session = (this.state.shareSessions || []).find((s) => s.opdToken === opdToken);
    if (!session || session.revokedAt) return null;
    if (new Date(session.expiresAt).getTime() < Date.now()) return null;
    return session;
  }

  revokeShareSession(sessionId, ipAddress = '127.0.0.1') {
    const session = (this.state.shareSessions || []).find((s) => s.sessionId === sessionId);
    if (!session) throw new Error('Session not found.');
    session.revokedAt = new Date().toISOString();
    this.logConsentEvent({
      sessionId: session.sessionId,
      actorType: 'patient',
      action: 'session_revoked',
      ipAddress,
      details: `Patient revoked ${session.shortCode}`,
    });
    return { revoked: true, sessionId: session.sessionId, revokedAt: session.revokedAt };
  }

  // ── Doctor 10-Second Rx & CarePlan Pushback ──
  saveDoctorPushback({
    sessionId = null,
    rxImageDataUrl = null,
    rxText = '',
    extractedMedications = [],
    orderedTests = [],
    lifestyleNudges = [],
    followupDays = 30,
    signedBy = 'Dr. Sidharth Pani',
    doctorNote = '',
    ipAddress = '127.0.0.1',
  } = {}) {
    const resolvedMeds = Array.isArray(extractedMedications) && extractedMedications.length > 0
      ? extractedMedications
      : parseRxTextToMeds(rxText);
    const pushback = {
      pushbackId: `pb-${crypto.randomUUID().slice(0, 8)}`,
      sessionId,
      profileId: this.state.patient?.id,
      rxImageDataUrl: rxImageDataUrl ? String(rxImageDataUrl).slice(0, 1_500_000) : null,
      rxText: String(rxText || '').trim(),
      extractedMedications: resolvedMeds,
      orderedTests: Array.isArray(orderedTests) ? orderedTests : [],
      lifestyleNudges: Array.isArray(lifestyleNudges) ? lifestyleNudges : [],
      followupDays: Number(followupDays) || 30,
      signedBy,
      doctorNote: String(doctorNote || '').trim(),
      createdAt: new Date().toISOString(),
    };
    this.state.doctorPushbacks.push(pushback);

    // Add newly prescribed meds to active MedicationRequest list (deduplicated by name)
    const existingNames = new Set(this.state.medications.map((m) => m.name.toLowerCase()));
    for (const m of pushback.extractedMedications) {
      const displayName = m.brand || m.raw || m.generic;
      if (!displayName || existingNames.has(displayName.toLowerCase())) continue;
      existingNames.add(displayName.toLowerCase());
      this.state.medications.push({
        id: `med-${crypto.randomUUID().slice(0, 8)}`,
        name: displayName,
        generic: m.generic || displayName.toLowerCase(),
        class: m.class || 'other',
        dose: m.doseHint || 'As directed on Rx',
        status: 'active',
        startedAt: new Date().toISOString().slice(0, 10),
      });
    }

    // Also update CarePlan so Patient Home & FHIR Bundle reflect the pushback immediately
    this.saveDoctorCarePlan({
      signedBy,
      retestDays: pushback.followupDays,
      approvedTests: pushback.orderedTests,
      doctorNote: pushback.doctorNote || (pushback.lifestyleNudges.length ? pushback.lifestyleNudges.join(' • ') : 'Follow prescription and re-test schedule.'),
    });

    this.logConsentEvent({
      sessionId,
      actorType: 'doctor',
      action: 'rx_pushed',
      ipAddress,
      details: `${pushback.extractedMedications.length} meds, ${pushback.orderedTests.length} tests, follow-up ${pushback.followupDays}d`,
    });
    return pushback;
  }

  getLatestPushback() {
    const list = this.state.doctorPushbacks || [];
    return list.length ? list[list.length - 1] : null;
  }

  // ── Native Health Connect / Apple HealthKit Batch Vitals Sync ──
  ingestVitalsBatch(readings = []) {
    let bpAdded = 0;
    let wearableDaysUpdated = 0;
    let duplicatesSkipped = 0;

    const existingBpSigs = new Set(
      this.state.bpReadings.map((b) => `${b.measuredAt.slice(0, 16)}|${b.sys}|${b.dia}`)
    );

    const wearableRowsByDate = new Map();
    const bpBatch = [];

    for (const r of readings) {
      const ts = r.recordedAt || new Date().toISOString();
      const dateStr = ts.slice(0, 10);
      if (r.metricType === 'bp' && Number.isFinite(Number(r.sys)) && Number.isFinite(Number(r.dia))) {
        const sig = `${ts.slice(0, 16)}|${Math.round(Number(r.sys))}|${Math.round(Number(r.dia))}`;
        if (existingBpSigs.has(sig)) {
          duplicatesSkipped++;
          continue;
        }
        existingBpSigs.add(sig);
        bpBatch.push({ sys: Number(r.sys), dia: Number(r.dia), pulse: r.pulse ? Number(r.pulse) : null, measuredAt: ts, source: r.source || 'health_connect' });
      } else {
        const row = wearableRowsByDate.get(dateStr) || { date: dateStr, source: r.source || 'health_connect' };
        if (r.metricType === 'heart_rate') row.restingHr = Number(r.value);
        if (r.metricType === 'steps') row.steps = Number(r.value);
        if (r.metricType === 'sleep_hours') row.sleepHours = Number(r.value);
        if (r.metricType === 'spo2') row.spo2Min = Number(r.value);
        wearableRowsByDate.set(dateStr, row);
      }
    }

    for (const bp of bpBatch) {
      this.addBpReading(bp);
      bpAdded++;
    }
    if (wearableRowsByDate.size > 0) {
      const res = this.addWearableMetrics([...wearableRowsByDate.values()]);
      wearableDaysUpdated = res.added;
    }

    return { bpAdded, wearableDaysUpdated, duplicatesSkipped };
  }

  // ── Family / Caregiver Profile Switcher ──
  getFamilyProfiles() {
    return {
      activeProfileKey: this.state.activeProfileKey || 'mom',
      profiles: Object.values(this.state.profilesMeta || {}),
    };
  }

  switchFamilyProfile(profileKey) {
    if (!this.state.profilesStore) this.state.profilesStore = {};
    const currentKey = this.state.activeProfileKey || 'mom';
    if (profileKey === currentKey) return this.getFamilyProfiles();

    // Save snapshot of current profile's clinical data
    this.state.profilesStore[currentKey] = {
      patient: this.state.patient,
      reports: this.state.reports,
      bpReadings: this.state.bpReadings,
      wearableDaily: this.state.wearableDaily,
      medications: this.state.medications,
      painPins: this.state.painPins,
      carePlan: this.state.carePlan,
      doctorPushbacks: this.state.doctorPushbacks,
    };

    if (this.state.profilesStore[profileKey]) {
      Object.assign(this.state, this.state.profilesStore[profileKey]);
    } else if (profileKey === 'self') {
      // Seed clean adult-child caregiver profile ("Vikram Nair, 42M")
      const fresh = createSampleStore();
      fresh.patient = {
        ...fresh.patient,
        id: 'pat-vikram-nair-42m',
        name: 'Vikram Nair',
        initials: 'VN',
        age: 42,
        sex: 'male',
        waistCm: 88,
        weightKg: 74,
        heightCm: 174,
        chiefComplaint: 'Routine annual preventive checkup',
        allergies: '',
        pastHistory: { ...DEFAULT_PMH },
        ros: {},
        symptoms: {},
      };
      fresh.reports = [
        {
          id: 'rep-vikram-1',
          labName: 'Thyrocare Aarogyam',
          date: new Date().toISOString().slice(0, 10),
          results: [
            { key: 'hba1c', value: 5.4, unit: '%', refLow: 4.0, refHigh: 5.6 },
            { key: 'triglycerides', value: 132, unit: 'mg/dL', refLow: 0, refHigh: 150 },
            { key: 'hdl', value: 46, unit: 'mg/dL', refLow: 40, refHigh: 80 },
            { key: 'creatinine', value: 0.9, unit: 'mg/dL', refLow: 0.7, refHigh: 1.3 },
            { key: 'hemoglobin', value: 14.6, unit: 'g/dL', refLow: 13.0, refHigh: 17.0 },
          ],
        },
      ];
      fresh.bpReadings = [{ id: 'bp-vikram-1', measuredAt: new Date().toISOString(), sys: 122, dia: 78, pulse: 68, posture: 'seated-rest-5m', source: 'health_connect' }];
      fresh.wearableDaily = Array.from({ length: 14 }, (_, i) => ({
        date: new Date(Date.now() - (13 - i) * 86400000).toISOString().slice(0, 10),
        restingHr: 64,
        steps: 7800,
        sleepHours: 7.4,
        spo2Min: 98,
        source: 'health_connect',
      }));
      fresh.medications = [];
      fresh.painPins = [];
      fresh.carePlan = null;
      fresh.doctorPushbacks = [];
      Object.assign(this.state, fresh);
    }
    this.state.activeProfileKey = profileKey;
    ensureClinicalSchema(this.state);
    this.save();
    return this.getFamilyProfiles();
  }

  getSavedAiConfig() {
    return this.state.aiConfig || null;
  }

  saveAiConfig(cfg = {}) {
    this.state.aiConfig = { endpointUrl: String(cfg.endpointUrl || '').trim() };
    this.save();
    return this.state.aiConfig;
  }
}

function round3(n) {
  return Math.round(Number(n) * 1000) / 1000;
}
