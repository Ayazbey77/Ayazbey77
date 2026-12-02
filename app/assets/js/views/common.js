import { esc, fmt } from '../ui/dom.js';
import { SRC_LABEL, ST_LABEL } from '../core/fields.js';

export function getPath(obj, path) { return path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj); }
export function setPath(obj, path, value) {
  const ks = path.split('.');
  let o = obj;
  for (let i = 0; i < ks.length - 1; i++) { if (o[ks[i]] == null) o[ks[i]] = {}; o = o[ks[i]]; }
  o[ks[ks.length - 1]] = value;
}

export function chip(f) {
  if (!f || typeof f !== 'object') return '';
  const st = f.st || 'missing';
  const src = f.src || 'user';
  if (st === 'missing') return `<span class="chip chip-missing" title="Değer yok">Eksik</span>`;
  return `<span class="chip chip-${src} chip-st-${st}" title="${esc(SRC_LABEL[src])} · ${esc(ST_LABEL[st])}">${esc(SRC_LABEL[src])}${src === 'doc' ? ' · ' + esc(ST_LABEL[st]) : ''}</span>`;
}

/**
 * Kaynak/teyit bilgili alan girişi
 * opts: { label, type: 'number'|'text'|'select', step, unit, options: [[v,l]], hint, min, max }
 */
export function fieldInput(path, f, o = {}) {
  const v = f && typeof f === 'object' ? f.v : f;
  const id = 'f_' + path.replace(/\./g, '_');
  let input;
  if (o.type === 'select') {
    input = `<select id="${id}" data-path="${path}" data-kind="field">${(o.options || []).map(([val, lbl]) => `<option value="${esc(val)}" ${String(val) === String(v ?? '') ? 'selected' : ''}>${esc(lbl)}</option>`).join('')}</select>`;
  } else {
    input = `<input id="${id}" data-path="${path}" data-kind="field" type="${o.type === 'text' ? 'text' : 'number'}" inputmode="${o.type === 'text' ? 'text' : 'decimal'}" ${o.step ? `step="${o.step}"` : 'step="any"'} ${o.min !== undefined ? `min="${o.min}"` : ''} ${o.max !== undefined ? `max="${o.max}"` : ''} value="${v === null || v === undefined ? '' : esc(v)}" placeholder="${esc(o.placeholder || '')}" autocomplete="off">`;
  }
  const needsConfirm = f && f.src === 'doc' && f.st !== 'verified' && f.v !== null;
  const alts = f && f.alternatives && f.alternatives.length ? `<div class="alts">Belgede farklı değerler bulundu: ${f.alternatives.map((a) => `<button class="link" data-alt="${esc(a.value)}" data-path="${path}" title="${esc(a.snippet || '')}">${esc(typeof a.value === 'number' ? fmt(a.value, String(a.value).includes('.') ? 2 : 0) : a.value)}</button>`).join(' · ')}</div>` : '';
  return `<div class="field ${f && f.st === 'conflict' ? 'is-conflict' : ''} ${needsConfirm ? 'is-pending' : ''}">
    <label for="${id}">${esc(o.label)}${o.unit ? ` <span class="unit">(${esc(o.unit)})</span>` : ''}</label>
    <div class="field-row">${input}${chip(f)}${needsConfirm ? `<button class="btn btn-xs btn-confirm" data-confirm="${path}" title="Belgedeki değeri doğru kabul et">Teyit et</button>` : ''}</div>
    ${f && f.snippet ? `<div class="snippet" title="Belgedeki kaynak satır">“${esc(f.snippet)}”</div>` : ''}
    ${f && f.src === 'user' && f.prevDoc !== undefined && f.prevDoc !== null ? `<div class="snippet">Belgedeki değer: ${esc(f.prevDoc)} (elle değiştirildi)</div>` : ''}
    ${alts}
    ${o.hint ? `<div class="hint">${o.hint}</div>` : ''}
  </div>`;
}

export function notesHtml(notes) {
  if (!notes || !notes.length) return '';
  const icon = { error: '⛔', warn: '⚠', info: 'ℹ' };
  return `<ul class="notes">${notes.map((n) => `<li class="note note-${n.level}"><span class="note-ic" aria-hidden="true">${icon[n.level] || '•'}</span><span>${esc(n.text)}</span></li>`).join('')}</ul>`;
}

export function kv(rows) {
  return `<table class="kv">${rows.filter(Boolean).map(([k, v, cls]) => `<tr class="${cls || ''}"><th>${esc(k)}</th><td>${v}</td></tr>`).join('')}</table>`;
}

export function sectionHead(title, sub) {
  return `<div class="sec-head"><h2>${esc(title)}</h2>${sub ? `<p>${sub}</p>` : ''}</div>`;
}

export const NIZAM_OPTIONS = [['ayrik', 'Ayrık'], ['bitisik', 'Bitişik'], ['ikiz', 'İkiz'], ['blok', 'Blok'], ['serbest', 'Serbest']];
