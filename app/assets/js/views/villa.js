import { esc, fmt } from '../ui/dom.js';
import { computeZoning, computeVillas, rulesFor } from '../engine.js';
import { drawSite, drawFloor } from '../ui/draw.js';
import { sectionHead, notesHtml, kv } from './common.js';
import { ARR_LABEL } from '../core/villa.js';
import * as G from '../core/geometry.js';

/* ---------------- Yapı kurgusu (villa) ---------------- */
export function render(ctx, switchHtml) {
  const p = ctx.p;
  const z = computeZoning(p);
  if (!z.ok) return `${sectionHead('Yapı kurgusu – villa')}${switchHtml}<div class="empty">Önce <a href="#/imar">imar hesabını</a> tamamlayın.</div>`;
  const rules = rulesFor(p);
  const v = p.design.villa || {};
  const V = computeVillas(p);
  const s = V && V.site;
  return `${sectionHead('Yapı kurgusu – villa', 'Parsel içinde yapı yaklaşma sınırına sığan villa yerleşimini hesaplar. Villa sayısı geometri, TAKS ve emsal ile ayrı ayrı sınırlanır; belirleyici kısıt gösterilir.')}
  ${switchHtml}
  <div class="grid2">
    <label class="lbl">Yerleşim düzeni<select class="inp" data-v="arrangement">${Object.entries(ARR_LABEL).map(([k, l]) => `<option value="${k}" ${(v.arrangement || 'mustakil') === k ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
    <label class="lbl">Villa sayısı (0 = azami)<input class="inp" type="number" min="0" step="1" data-v="count" value="${esc(v.count ?? 0)}"></label>
    <label class="lbl">Villa oturumu genişliği (m)<input class="inp" type="number" min="6" step="0.1" data-v="width" value="${esc(v.width || rules.get('villa.width'))}"></label>
    <label class="lbl">Villa oturumu derinliği (m)<input class="inp" type="number" min="6" step="0.1" data-v="depth" value="${esc(v.depth || rules.get('villa.depth'))}"></label>
  </div>
  <p class="hint">Villalar arası mesafe ${fmt(rules.get('villa.gap'))} m, sıralar arası ${fmt(rules.get('villa.rowGap'))} m (iç yol + bahçe) – <a href="#/mevzuat">parametreler</a>.</p>
  ${s ? `<div class="stats">
    <div class="stat"><span>Villa sayısı</span><b>${s.villas.length}</b><small>Azami ${s.capacity.max}</small></div>
    <div class="stat"><span>Villa başına</span><b>${fmt(s.Wv * s.Dv * s.floors, 0)} m²</b><small>${s.floors} kat × ${fmt(s.Wv * s.Dv, 0)} m²</small></div>
    <div class="stat"><span>Toplam taban</span><b>${fmt(s.totalFootprint, 0)} m²</b><small>TAKS sınırı ${fmt(z.results.taksArea, 0)} m²</small></div>
    <div class="stat"><span>Toplam inşaat</span><b>${fmt(s.totalArea, 0)} m²</b><small>Emsal sınırı ${fmt(z.results.kaksArea ?? z.results.totalEmsalArea, 0)} m²</small></div>
  </div>
  <table class="tbl compact"><thead><tr><th>Kısıt</th><th>İzin verilen villa</th></tr></thead><tbody>
    <tr class="${s.governing.startsWith('yerleşim') ? 'gov' : ''}"><td>Yerleşim geometrisi</td><td>${s.capacity.geom}</td></tr>
    <tr class="${s.governing.startsWith('TAKS') ? 'gov' : ''}"><td>TAKS</td><td>${s.capacity.taks === Infinity ? '—' : s.capacity.taks}</td></tr>
    <tr class="${s.governing.startsWith('KAKS') ? 'gov' : ''}"><td>KAKS / emsal</td><td>${s.capacity.kaks === Infinity ? '—' : s.capacity.kaks}</td></tr>
  </tbody></table>
  ${notesHtml(s.notes)}
  ${roomsSummary(V)}
  <div class="row-end"><a class="btn btn-primary" href="#/sonuc">Sonuç ekranına geç →</a></div>` : '<div class="empty">Villa yerleşimi hesaplanamadı.</div>'}`;
}

function roomsSummary(V) {
  if (!V.site.ok) return '';
  return `<h3 class="h3">Villa programı (her villa)</h3><div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kat</th><th>Odalar</th><th>Durum</th></tr></thead><tbody>
  ${V.floors.map((f, i) => { const r = V.rooms[i].V; return `<tr><td>${esc(f.name)}</td><td>${r && r.ok ? r.rooms.map((x) => `${esc(x.label)} ${fmt(x.net, 1)} m²`).join(', ') : '—'}</td><td>${r && r.ok ? (r.rooms.every((x) => !x.checks || x.checks.ok) ? '<span class="ok-t">Uygun</span>' : '<span class="warn-t">Kontrol</span>') : '<span class="bad-t">Üretilemedi</span>'}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}

export function mount(ctx, el) {
  el.addEventListener('change', (e) => {
    const k = e.target.dataset.v;
    if (!k) return;
    const val = e.target.type === 'number' ? (e.target.value === '' ? 0 : Number(e.target.value)) : e.target.value;
    ctx.store.update((d) => { d.design.villa = { ...(d.design.villa || {}), [k]: val }; }, { label: 'villa' });
  });
}

export function draw(ctx, v) {
  const p = ctx.p;
  const z = computeZoning(p);
  const V = computeVillas(p);
  if (!z.ok) return drawSite(v, { points: p.parcel.points });
  const r = z.results;
  const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons });
  if (V) {
    const L = v.layer('oturum', 'Villalar');
    const fs = Math.max(0.5, Math.max(b.maxX - b.minX, b.maxY - b.minY) / 70);
    for (const vi of V.site.villas) {
      v.poly(L, vi.world, { fill: 'rgba(19,35,63,0.82)', stroke: '#13233f', 'stroke-width': 1.5 });
      v.text(L, G.centroid(vi.world), vi.no, { 'font-size': fs, fill: '#fff', 'font-weight': 700 });
    }
  }
  return { bounds: b, title: `Villa vaziyet planı – ${V ? V.site.villas.length : 0} villa`, fitKey: 'villa-site' };
}

/* ---------------- Sonuç (villa) ---------------- */
export function renderResults(ctx, TABS) {
  const p = ctx.p;
  const V = computeVillas(p);
  if (!V || !V.site.ok) return `${sectionHead('Sonuç – villa')}<div class="empty">Villa yerleşimi yok. <a href="#/kurgu">Yapı kurgusunu</a> kontrol edin.</div>`;
  const tab = ctx.route.params.tab || 'kat';
  const kat = Math.min(Number(ctx.route.params.kat || 0), V.floors.length - 1);
  const res = V.rooms[kat].V;
  let body = '';
  if (tab === 'vaziyet' || tab === 'ozet') body = kv([['Villa sayısı', V.site.villas.length], ['Düzen', ARR_LABEL[V.site.arrangement]], ['Villa oturumu', `${fmt(V.site.Wv)} × ${fmt(V.site.Dv)} m`], ['Kat adedi', V.site.floors], ['Villa başına brüt', `${fmt(V.site.Wv * V.site.Dv * V.site.floors, 0)} m²`], ['Toplam brüt', `${fmt(V.site.totalArea, 0)} m²`], ['Belirleyici kısıt', esc(V.site.governing)]]) + `<div class="info-band">Metraj, maliyet ve paylaşım: <a href="#/metraj">Metraj ve maliyet</a>.</div>`;
  else if (tab === 'cephe') body = '__CEPHE__';
  else body = `<div class="tabs sub">${V.floors.map((f, i) => `<button class="tab ${i === kat ? 'active' : ''}" data-kat="${i}" data-for="${tab}">${esc(f.name)}</button>`).join('')}</div>
    ${res && res.ok ? `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Oda</th><th>Ölçü (m)</th><th>Net (m²)</th><th>Durum</th><th>Mobilya</th></tr></thead><tbody>
    ${res.rooms.map((r) => `<tr><td>${esc(r.label)}</td><td>${fmt(r.w)} × ${fmt(r.d)}</td><td>${fmt(r.net)}</td><td>${!r.checks || r.checks.ok ? '<span class="ok-t">Uygun</span>' : `<span class="bad-t">${esc(r.checks.issues.join(' '))}</span>`}</td><td>${(r.furniture || []).filter((x) => !x.deco).length}${r.missing && r.missing.length ? ` <span class="warn-t">(${r.missing.length} sığmadı)</span>` : ''}</td></tr>`).join('')}
    </tbody></table></div>${notesHtml(res.issues.map((t) => ({ level: 'warn', text: t })))}` : notesHtml((res ? res.issues : []).map((t) => ({ level: 'error', text: t })))}
    <p class="hint">Tüm villalar aynı tip projedir. Mobilya düzenlemesi apartman daire planındaki gibi yapılır.</p>`;
  return { tabs: TABS, body, V };
}

export function drawResults(ctx, v) {
  const p = ctx.p;
  const V = computeVillas(p);
  const tab = ctx.route.params.tab || 'kat';
  if (!V || !V.site.ok || tab === 'vaziyet' || tab === 'ozet') return draw(ctx, v);
  const kat = Math.min(Number(ctx.route.params.kat || 0), V.floors.length - 1);
  const f = V.floors[kat];
  const res = drawFloor(v, f, V.core, { rooms: V.rooms[kat], selectedUnit: 'V', editable: false });
  return { bounds: res.bounds, title: `Villa – ${f.name}`, fitKey: `villa:${kat}` };
}
