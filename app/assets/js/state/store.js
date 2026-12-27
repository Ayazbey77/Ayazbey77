/**
 * Proje durumu, geri al / ileri al ve yerel kalıcılık.
 */
import { field, SRC } from '../core/fields.js';

export const SCHEMA_VERSION = 1;
const LS_INDEX = 'ayazstudio.projects';
const LS_PREFIX = 'ayazstudio.project.';

export function uid(p = 'p') { return p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8); }

export function newProject(name = 'Yeni proje') {
  const now = new Date().toISOString();
  return {
    schema: SCHEMA_VERSION,
    id: uid('prj'),
    serverId: null,
    name,
    createdAt: now,
    updatedAt: now,
    buildingType: 'apartman',
    location: { il: field(null), ilce: field(null), mahalle: field(null), pafta: field(null), ada: field(null), parsel: field(null) },
    documents: [],
    extraction: null,
    parcel: {
      method: 'rect',
      points: [],
      input: { rect: { w: 20, d: 30 }, traverse: { lengths: [20, 30, 20, 30], angles: [90, 90, 90, 90] }, coordText: '', coordOrder: 'YX', tri: { a: 20, b: 25, c: 30 }, quad: { a: 20, b: 30, c: 20, d: 30, diag: 36.06 } },
      source: null,
      docArea: field(null),
      frontEdges: [0],
      edgeOverrides: {},
      edgeTypes: {},
    },
    zoning: {
      taks: field(null), kaks: field(null), maxFloors: field(null), hmax: field(null),
      nizam: field('ayrik'), use: field(null),
      front: field(null), side: field(null), rear: field(null),
      basementCount: field(0, SRC.USER),
      planNotes: [],
    },
    design: {
      groundUse: 'konut',
      shopCount: 2,
      typicalMix: ['2+1', '2+1'],
      groundMix: null,
      selectedAlt: null,
    },
    ruleOverrides: {},
  };
}

/** Eski şema sürümlerini güncel şemaya taşır */
export function migrate(p) {
  const base = newProject(p.name);
  const out = { ...base, ...p };
  out.location = { ...base.location, ...(p.location || {}) };
  out.parcel = { ...base.parcel, ...(p.parcel || {}), input: { ...base.parcel.input, ...((p.parcel || {}).input || {}) } };
  out.zoning = { ...base.zoning, ...(p.zoning || {}) };
  out.design = { ...base.design, ...(p.design || {}) };
  out.schema = SCHEMA_VERSION;
  return sanitizeProject(out);
}

/**
 * Güvenlik: içe aktarılan, sunucudan açılan veya firma üyesinin paylaştığı proje dosyası güvenilmez kabul edilir.
 * Arayüzde HTML'e giren tanımlayıcı/enum alanları beyaz listeyle sınırlanır (ikinci savunma katmanı; CSP birincisidir).
 */
const ID_RE = /^[\w.:|+-]{1,80}$/;
const TYPE_RE = /^[0-9A-Za-z+-]{1,12}$/;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const THUMB_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
export function sanitizeProject(p) {
  const str = (v, max = 160) => (typeof v === 'string' ? v.slice(0, max) : v == null ? null : String(v).slice(0, max));
  p.name = str(p.name) || 'Adsız proje';
  p.id = ID_RE.test(String(p.id)) ? p.id : uid('prj');
  if (!['apartman', 'villa', 'ticari'].includes(p.buildingType)) p.buildingType = 'apartman';
  p.documents = (Array.isArray(p.documents) ? p.documents : []).slice(0, 50).map((d) => ({
    ...d,
    id: ID_RE.test(String(d.id)) ? d.id : uid('doc'),
    name: str(d.name, 200) || 'belge',
    method: ['pdf-text', 'pdf+ocr', 'ocr', 'manual-text', 'geojson', 'kml', 'coords'].includes(d.method) ? d.method : 'manual-text',
    thumb: typeof d.thumb === 'string' && THUMB_RE.test(d.thumb) && d.thumb.length < 400000 ? d.thumb : null,
    size: Number(d.size) || 0,
    text: str(d.text, 60000),
    warnings: Array.isArray(d.warnings) ? d.warnings.map((w) => str(w, 500)) : [],
  }));
  const mix = (m) => (Array.isArray(m) ? m.filter((t) => typeof t === 'string' && TYPE_RE.test(t)).slice(0, 8) : null);
  p.design.typicalMix = mix(p.design.typicalMix) || [];
  p.design.groundMix = mix(p.design.groundMix);
  const nums = (o, lo, hi) => (o && typeof o === 'object' && !Array.isArray(o) ? Object.fromEntries(Object.entries(o).filter(([k, v]) => TYPE_RE.test(k) && Number.isFinite(Number(v)) && Number(v) >= lo && Number(v) <= hi).slice(0, 12).map(([k, v]) => [k, Number(v)])) : null);
  if (p.design.floorMixes) p.design.floorMixes = typeof p.design.floorMixes === 'object' ? Object.fromEntries(Object.entries(p.design.floorMixes).filter(([k, m]) => /^\d{1,2}$/.test(k) && (mix(m) || []).length).map(([k, m]) => [k, mix(m)])) : null;
  if (p.design.unitTargets) p.design.unitTargets = nums(p.design.unitTargets, 20, 1000);
  if (p.design.targetMix) p.design.targetMix = { perc: nums(p.design.targetMix.perc, 0, 100) || {}, perFloor: Math.max(1, Math.min(8, Math.round(Number(p.design.targetMix.perFloor)) || 2)) };
  if (p.design.altSort && !['score', 'units', 'sellable', 'eff'].includes(p.design.altSort)) delete p.design.altSort;
  if (p.design.party) p.design.party = { asked: !!p.design.party.asked, left: !!p.design.party.left, right: !!p.design.party.right };
  p.design.penthouse = !!p.design.penthouse;
  const lim = (v, lo, hi, def) => (Number.isFinite(Number(v)) && v !== null && v !== '' ? Math.max(lo, Math.min(hi, Number(v))) : def);
  p.design.subasman = lim(p.design.subasman, -5, 5, 0);
  { const b = p.design.basement || {}; p.design.basement = { scope: ['auto', 'bina', 'bahce', 'on'].includes(b.scope) ? b.scope : 'auto', ramp: ['auto', 'left', 'right'].includes(b.ramp) ? b.ramp : 'auto' }; }
  p.design.section = { a: lim((p.design.section || {}).a, 0, 1, null), b: lim((p.design.section || {}).b, 0, 1, null) };
  if (p.design.sun) p.design.sun = { lat: lim(p.design.sun.lat, -66, 66, 41), lon: lim(p.design.sun.lon, -180, 180, 29), north: lim(p.design.sun.north, -360, 360, 0), day: Math.round(lim(p.design.sun.day, 1, 366, 172)), hour: lim(p.design.sun.hour, 0, 24, 12) };
  p.kunye = p.kunye && typeof p.kunye === 'object' ? Object.fromEntries(Object.entries(p.kunye).filter(([k]) => /^[a-zA-Z]{1,20}$/.test(k)).slice(0, 20).map(([k, v]) => [k, str(v, 160)])) : {};
  p.parcel.edgeTypes = p.parcel.edgeTypes && typeof p.parcel.edgeTypes === 'object' ? Object.fromEntries(Object.entries(p.parcel.edgeTypes).filter(([k, v]) => /^\d{1,3}$/.test(k) && v === 'kamusal')) : {};
  if (p.design.selectedAlt && !ID_RE.test(String(p.design.selectedAlt))) p.design.selectedAlt = null;
  if (!['konut', 'ticari'].includes(p.design.groundUse)) p.design.groundUse = 'konut';
  if (p.design.walls && typeof p.design.walls === 'object') {
    for (const k of Object.keys(p.design.walls)) {
      const list = Array.isArray(p.design.walls[k]) ? p.design.walls[k] : [];
      p.design.walls[k] = list.filter((e) => e && (e.axis === 'x' || e.axis === 'y') && [e.from, e.pos].every((v) => Number.isFinite(Number(v))) && Array.isArray(e.span) && e.span.length === 2 && e.span.every((v) => Number.isFinite(Number(v)))).map((e) => ({ axis: e.axis, from: Number(e.from), span: e.span.map(Number), pos: Number(e.pos) })).slice(0, 80);
    }
  }
  if (p.design.facade && typeof p.design.facade === 'object') {
    const f = p.design.facade;
    for (const k of ['wall', 'accent', 'frame']) if (f[k] !== undefined && !COLOR_RE.test(f[k])) delete f[k];
    for (const [k, allowed] of [['style', ['modern', 'minimalist', 'klasik', 'luks', 'cagdas', 'akdeniz']], ['cladding', ['siva', 'tas', 'kompozit', 'ahsap', 'tugla']], ['railing', ['cam', 'metal', 'beton']], ['roof', ['flat', 'hip', 'gable']]]) if (f[k] !== undefined && !allowed.includes(f[k])) delete f[k];
  }
  if (p.extraction && typeof p.extraction === 'object' && p.extraction.fields) {
    for (const f of Object.values(p.extraction.fields)) if (f && !['missing', 'conflict', 'unverified', 'verified'].includes(f.status)) f.status = 'unverified';
  }
  return p;
}

export class Store {
  constructor() {
    this.project = null;
    this.past = [];
    this.future = [];
    this.listeners = new Set();
    this.saveTimer = null;
    this.dirty = false;
  }
  subscribe(fn) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  emit(reason) { for (const fn of this.listeners) fn(this.project, reason); }

  load(project) {
    this.project = migrate(project);
    this.past = []; this.future = [];
    this.emit('load');
  }

  /** mutator(draft) – proje kopyası üzerinde değişiklik yapar */
  update(mutator, { label = 'değişiklik', record = true } = {}) {
    if (!this.project) return;
    const before = JSON.stringify(this.project);
    const draft = JSON.parse(before);
    mutator(draft);
    const after = JSON.stringify(draft);
    if (after === before) return;
    if (record) {
      this.past.push(before);
      if (this.past.length > 100) this.past.shift();
      this.future = [];
    }
    draft.updatedAt = new Date().toISOString();
    this.project = draft;
    this.dirty = true;
    this.scheduleSave();
    this.emit(label);
  }
  canUndo() { return this.past.length > 0; }
  canRedo() { return this.future.length > 0; }
  undo() {
    if (!this.past.length) return;
    this.future.push(JSON.stringify(this.project));
    this.project = JSON.parse(this.past.pop());
    this.dirty = true; this.scheduleSave(); this.emit('undo');
  }
  redo() {
    if (!this.future.length) return;
    this.past.push(JSON.stringify(this.project));
    this.project = JSON.parse(this.future.pop());
    this.dirty = true; this.scheduleSave(); this.emit('redo');
  }
  scheduleSave() {
    clearTimeout(this.saveTimer);
    this.saveTimer = setTimeout(() => this.saveLocal(), 400);
  }
  saveLocal() {
    if (!this.project) return;
    try {
      localStorage.setItem(LS_PREFIX + this.project.id, JSON.stringify(this.project));
      const idx = listLocal().filter((x) => x.id !== this.project.id);
      idx.unshift({ id: this.project.id, name: this.project.name, updatedAt: this.project.updatedAt, buildingType: this.project.buildingType, serverId: this.project.serverId });
      localStorage.setItem(LS_INDEX, JSON.stringify(idx.slice(0, 200)));
      this.dirty = false;
      this.emit('saved-local');
    } catch (e) {
      console.warn('Yerel kayıt başarısız', e);
    }
  }
}

export function listLocal() {
  try { return JSON.parse(localStorage.getItem(LS_INDEX) || '[]'); } catch { return []; }
}
export function loadLocal(id) {
  try { const s = localStorage.getItem(LS_PREFIX + id); return s ? JSON.parse(s) : null; } catch { return null; }
}
export function deleteLocal(id) {
  localStorage.removeItem(LS_PREFIX + id);
  localStorage.setItem(LS_INDEX, JSON.stringify(listLocal().filter((x) => x.id !== id)));
}
