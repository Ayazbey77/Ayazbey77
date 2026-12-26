import { esc, toast } from '../ui/dom.js';
import { compliance, computeZoning } from '../engine.js';
import { LEVELS, countLevels } from '../core/compliance.js';
import { drawSite } from '../ui/draw.js';
import { sectionHead } from './common.js';
import { field, SRC, ST } from '../core/fields.js';

export const stageTitle = 'Vaziyet';
let filter = null; // null: hepsi (uygun satırlar kapalı grup)
const IC = { ihlal: '⛔', eksik: '?', uyari: '⚠', uygun: '✓', bilgi: 'i' };

export function levelBadges(c) {
  return LEVELS.filter(([k]) => c[k]).map(([k, l]) => `<span class="cbadge c-${k}">${c[k]} ${l.toLocaleLowerCase('tr-TR')}</span>`).join(' ');
}

export function render(ctx) {
  const items = compliance(ctx.p), c = countLevels(items);
  const groups = [...new Set(items.map((x) => x.group))];
  const show = filter ? items.filter((x) => x.level === filter) : items;
  const row = (x) => `<li class="den c-${x.level}" data-den="${esc(x.id)}"><span class="den-ic" title="${esc(LEVELS.find(([k]) => k === x.level)[1])}">${IC[x.level]}</span>
    <div class="den-b"><b>${esc(x.title)}</b><span>${esc(x.detail)}</span><small>${esc(x.ref)}</small></div>
    <div class="den-a">${x.fix ? `<button class="btn btn-xs btn-primary" data-fix="${esc(x.fix.id)}">${esc(x.fix.label)}</button>` : ''}${x.go ? `<button class="btn btn-xs" data-goto="${esc(x.id)}">Göster</button>` : ''}</div></li>`;
  return `${sectionHead('Denetim', 'Modeliniz yönetmelik maddeleriyle satır satır karşılaştırılır; siz çizimi veya değerleri değiştirdikçe güncellenir. Bilinmeyen bilgi varsayılmaz, “Eksik” olarak gösterilir.')}
  <div class="den-sum">${LEVELS.map(([k, l]) => `<button class="den-f c-${k} ${filter === k ? 'active' : ''}" data-filter="${k}"><b>${c[k]}</b><span>${l}</span></button>`).join('')}</div>
  ${c.ihlal === 0 && c.eksik === 0 ? '<div class="info-band">İhlal ve eksik bilgi yok. Uyarı satırlarını belediyenizle teyit edin.</div>' : ''}
  ${groups.map((g) => {
    const xs = show.filter((x) => x.group === g); if (!xs.length) return '';
    const open = filter ? xs : xs.filter((x) => x.level !== 'uygun'), ok = filter ? [] : xs.filter((x) => x.level === 'uygun');
    const order = LEVELS.map(([k]) => k); open.sort((a, b) => order.indexOf(a.level) - order.indexOf(b.level));
    return `<h3 class="h3">${esc(g)}</h3>${open.length ? `<ul class="den-list">${open.map(row).join('')}</ul>` : ''}${ok.length ? `<details class="den-ok"><summary>✓ ${ok.length} madde uygun</summary><ul class="den-list">${ok.map(row).join('')}</ul></details>` : ''}`;
  }).join('')}
  <p class="hint">Dayanak: Planlı Alanlar İmar Yönetmeliği (RG 01.07.2026-33297 değişikliği dahil) ve Binaların Yangından Korunması Hakkında Yönetmelik. 27.11.2026 tarihli yeni Bina Yangın Yönetmeliği henüz işlenmedi. Denetim ön etüt içindir; belediye yönetmeliği, plan notları ve idarenin görüşü esastır.</p>
  <div class="row-end"><a class="btn btn-primary" href="#/kesit">Kesit ve görünüşe geç →</a></div>`;
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.filter) { filter = filter === t.dataset.filter ? null : t.dataset.filter; ctx.rerender(); return; }
    if (t.dataset.goto) { const x = compliance(ctx.p).find((i) => i.id === t.dataset.goto); if (x) ctx.go(x.go.view, x.go.params); return; }
    if (t.dataset.fix) {
      const [k, side, v] = t.dataset.fix.split(':');
      if (k !== 'setback' || !['front', 'side', 'rear'].includes(side)) return;
      const val = v !== undefined ? Number(v) : { front: 5, side: 3, rear: 3 }[side];
      ctx.store.update((d) => { d.zoning[side] = field(val, SRC.USER, { st: ST.VERIFIED }); }, { label: 'çekme' });
      toast('Bahçe mesafesi güncellendi; hesap ve plan yeniden kuruldu.', 'ok');
    }
  });
}

export function draw(ctx, v) {
  const p = ctx.p, r = computeZoning(p).results || {};
  if (p.parcel.points.length < 3) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, title: 'Vaziyet' }; }
  const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons, footprint: r.footprint ? r.footprint.world : null });
  return { bounds: b, title: 'Vaziyet – denetlenen parsel ve kütle', fitKey: 'site' };
}
