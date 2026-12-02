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
  return out;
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
