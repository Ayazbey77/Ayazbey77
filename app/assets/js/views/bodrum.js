import { esc, fmt } from '../ui/dom.js';
import { technicalModel, computeZoning, compliance } from '../engine.js';
import { field, num, SRC } from '../core/fields.js';
import { SCOPE_LABEL, basementRooms } from '../core/basement.js';
import { LEVELS } from '../core/compliance.js';
import { kot } from '../core/schedule.js';
import { drawBasement } from '../ui/basement.js';
import { sectionHead, notesHtml } from './common.js';

const cur = (ctx, P) => Math.max(0, Math.min(P.levels.length - 1, Number(ctx.route.params.b || 1) - 1));
const LV = Object.fromEntries(LEVELS);

export function render(ctx) {
  const p = ctx.p, m = technicalModel(p);
  const head = sectionHead('Bodrum kat planı', 'Otopark yolu, park yerleri, rampa, sığınak ve teknik hacimler zorunlu miktara göre yerleştirilir. Kesit, pafta, IFC ve metraj aynı planı kullanır.');
  if (!m) return `${head}<div class="empty">${p.buildingType === 'villa' ? 'Bodrum planı şimdilik apartman ve ticari yapılar içindir.' : `Önce <a href="#/kurgu">yapı kurgusunu</a> tamamlayın.${computeZoning(p).ok ? '' : ' İmar hesabında eksik bilgi var.'}`}</div>`;
  const P = m.basement, n = num(p.zoning.basementCount) || 0, o = p.design.basement || {};
  const need = `<div class="stats"><div class="stat"><span>Zorunlu otopark</span><b>${P.need.cars}</b><small>araç</small></div><div class="stat"><span>Yerleşen</span><b class="${P.ok && P.placed >= P.need.cars ? 'ok-t' : 'bad-t'}">${P.ok ? P.placed : 0}</b><small>${P.ev ? P.ev + ' elektrikli araç yeri' : 'araç'}</small></div><div class="stat"><span>Sığınak</span><b>${P.shelter.required ? fmt(P.shelter.net, 0) : '—'}</b><small>${P.shelter.required ? `m² net, ${P.shelter.persons} kişi` : 'gerekmiyor'}</small></div><div class="stat"><span>Su deposu</span><b>${fmt(P.tank, 1)}</b><small>m³</small></div></div>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kullanım (Otopark Yön. Ek-1)</th><th>Birim</th><th>Araç</th></tr></thead><tbody>${P.need.rows.map((r) => `<tr><td>${esc(r.label)}</td><td>${r.units}</td><td>${fmt(r.cars)}</td></tr>`).join('')}<tr class="sum"><td>Toplam (yukarı yuvarlanır)</td><td></td><td>${P.need.cars}</td></tr></tbody></table></div>`;
  const ctl = `<div class="grid2"><label class="lbl">Bodrum kat sayısı<select class="inp" data-bcount>${[0, 1, 2, 3, 4].map((k) => `<option ${k === n ? 'selected' : ''}>${k}</option>`).join('')}</select></label>
    ${n ? `<label class="lbl">Bodrumun yayılacağı alan<select class="inp" data-bopt="scope"><option value="auto">Otomatik (yeten en küçük alan)</option>${Object.entries(SCOPE_LABEL).map(([k, l]) => `<option value="${k}" ${o.scope === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label><label class="lbl">Rampanın yeri<select class="inp" data-bopt="ramp">${[['auto', 'Otomatik'], ['left', 'Sol yan (yoldan bakınca)'], ['right', 'Sağ yan']].map(([k, l]) => `<option value="${k}" ${o.ramp === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>` : ''}</div>`;
  if (!n) return `${head}${need}${ctl}<div class="box note-warn"><b>Bu projede bodrum kat yok.</b> ${P.need.cars} araçlık otopark${P.shelter.required ? ' ve sığınak' : ''} için bodrum ekleyin.<div class="row-end"><button class="btn btn-primary" data-badd>1 bodrum kat ekle</button></div></div>`;
  if (!P.ok) return `${head}${need}${ctl}${notesHtml(P.warnings.map((t) => ({ level: 'error', text: t })))}<p class="hint">Farklı bir rampa yeri veya bodrum alanı seçerek yeniden deneyin.</p>`;
  const k = cur(ctx, P), l = P.levels[k], items = compliance(p).filter((x) => x.group === 'Bodrum');
  return `${head}${need}${ctl}
  ${P.levels.length > 1 ? `<div class="tabs">${P.levels.map((x, i) => `<button class="tab ${i === k ? 'active' : ''}" data-b="${i + 1}">${x.name}</button>`).join('')}</div>` : ''}
  <p class="hint">${SCOPE_LABEL[P.scope]} · ${esc(l.name)}: <b>${l.stalls.length} park yeri</b>, kot ${kot(l.z)}, ${fmt(l.area)} m².</p>
  ${notesHtml(P.warnings.map((t) => ({ level: 'warn', text: t })))}
  <h3 class="h3">Hacimler</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Hacim</th><th>Net alan</th></tr></thead><tbody>${basementRooms(l, P).filter((r) => r.kind !== 'siginak-ic').map((r) => `<tr><td>${esc(r.label)}</td><td>${fmt(r.net)} m²</td></tr>`).join('')}</tbody></table></div>
  <h3 class="h3">Yönetmelik kontrolü</h3>
  <div class="tbl-wrap"><table class="tbl compact"><tbody>${items.map((x) => `<tr><td><span class="${x.level === 'uygun' ? 'ok-t' : x.level === 'ihlal' ? 'bad-t' : 'muted'}"><b>${LV[x.level]}</b></span></td><td><b>${esc(x.title)}</b><br><small class="muted">${esc(x.detail)}<br>${esc(x.ref)}</small></td></tr>`).join('')}</tbody></table></div>
  <p class="hint">Kolonlar park yerlerinin arasına ve yol kenarlarına önerilir; taşıyıcı sistem statik projeye aittir. Arazi düz kabul edilir. Havalandırma ve yangın söndürme tesisatı mekanik projede çözülür.</p>
  <div class="row-end"><a class="btn btn-primary" href="#/denetim">Denetime geç →</a></div>`;
}
export function mount(ctx, el) {
  const count = (k) => ctx.store.update((d) => { d.zoning.basementCount = field(k, SRC.USER); }, { label: 'bodrum' });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.bcount !== undefined) count(Number(t.value));
    if (t.dataset.bopt) ctx.store.update((d) => { d.design.basement = { ...(d.design.basement || {}), [t.dataset.bopt]: t.value }; }, { label: 'bodrum' });
  });
  el.addEventListener('click', (e) => { const t = e.target.closest('button'); if (!t) return; if (t.dataset.b) ctx.go('bodrum', { b: t.dataset.b }); if (t.dataset.badd !== undefined) count(1); });
}
export function draw(ctx, v) {
  const m = technicalModel(ctx.p);
  if (!m || !m.basement.ok) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, title: 'Bodrum kat planı' }; }
  return drawBasement(v, m, cur(ctx, m.basement), { numbers: m.rooms().map });
}
