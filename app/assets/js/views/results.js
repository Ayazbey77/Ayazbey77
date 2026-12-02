import { esc, fmt, toast, modal, download, slug } from '../ui/dom.js';
import { computeZoning, selectedAlternative, rulesFor } from '../engine.js';
import { drawFloor, drawSite, TYPE_COLOR } from '../ui/draw.js';
import { sectionHead, kv, notesHtml } from './common.js';
import { floorTable } from './design.js';
import { STRATEGY_LABEL } from '../core/floorplan.js';
import { val } from '../core/fields.js';

export const bottomBar = true;
const TABS = [['cephe', 'Cephe görünümü'], ['vaziyet', 'Vaziyet'], ['kat', 'Komple kat planı'], ['daire', 'Daire planı'], ['oda', 'Oda detayı'], ['ozet', 'Özet ve liste']];

export function render(ctx) {
  const p = ctx.p;
  const z = computeZoning(p);
  const alt = selectedAlternative(p);
  const tab = ctx.route.params.tab || 'kat';
  if (!z.ok) return `${sectionHead('Sonuç')}<div class="empty">İmar hesabı tamamlanmadan sonuç üretilemez. <a href="#/imar">İmar ekranına dönün</a>.</div>${notesHtml(z.notes.filter((n) => n.level === 'error'))}`;
  const r = z.results;
  const kat = Math.min(Number(ctx.route.params.kat ?? (r.floors > 1 ? 1 : 0)), (alt ? alt.floors.length : 1) - 1);
  const floor = alt ? alt.floors[kat] : null;
  const unitNo = ctx.route.params.daire || (floor && floor.units[0] ? floor.units[0].no : null);
  let body = '';
  if (tab === 'cephe') body = `<div class="alert alert-info">Bu görünüm, hesaplanan kütleden (bina genişliği, kat sayısı ve kat yükseklikleri, ön cephedeki pencere konumları) türetilen <b>şematik ön cephedir</b>. Malzeme, renk, balkon ve stil seçenekli cephe tasarım modülü ile 3D görünüm <b>Aşama 3</b>'te geliştirilecektir.</div>
    ${kv([['Bina genişliği (ön cephe)', fmt(r.footprint?.width) + ' m'], ['Bina yüksekliği', fmt(r.buildingHeight) + ' m'], ['Zemin kat yüksekliği', fmt(r.groundHeight) + ' m'], ['Normal kat yüksekliği', fmt(r.typicalHeight) + ' m']])}`;
  if (tab === 'vaziyet') body = kv([['Parsel alanı', fmt(r.parcelArea) + ' m²'], ['Yaklaşma sınırı içi', fmt(r.buildableArea) + ' m²'], ['Bina oturumu', r.footprint ? `${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m = ${fmt(r.footprintArea)} m²` : '—'], ['Gerçekleşen TAKS', r.footprintArea ? fmt(r.footprintArea / r.parcelArea, 3) : '—'], ['Gerçekleşen emsal', r.plannedTotalArea ? fmt(r.plannedTotalArea / r.parcelArea, 3) : '—']]);
  if (tab === 'kat') body = alt ? `${floorTabs(alt, kat, 'kat')}${floorTable(floor)}` : noPlan();
  if (tab === 'daire') body = alt ? `${floorTabs(alt, kat, 'daire')}
    <div class="tabs sub">${floor.units.map((u) => `<button class="tab ${u.no === unitNo ? 'active' : ''}" data-unitsel="${esc(u.no)}">${u.commercial ? 'Dükkan ' : 'Daire '}${esc(u.no)}</button>`).join('')}</div>
    ${unitInfo(floor.units.find((u) => u.no === unitNo))}
    <div class="alert alert-info">Oda bölümlemesi (salon, mutfak, yatak odaları, ıslak hacimler) ve tefrişat motoru <b>Aşama 2</b>'de geliştirilecektir. Şu an daire sınırı, alanları, giriş kapısı ve cephe pencereleri hesaplanmaktadır.</div>` : noPlan();
  if (tab === 'oda') body = `<div class="alert alert-info">Oda detayı (ölçülü oda planı, kapı/pencere yerleşimi, mobilya ve kullanım boşlukları) <b>Aşama 2</b> kapsamındadır ve henüz geliştirilmemiştir. Oda asgari alan/genişlik parametreleri <a href="#/mevzuat">mevzuat parametrelerinde</a> tanımlıdır.</div>`;
  if (tab === 'ozet') body = summary(p, z, alt);
  return `
  ${sectionHead('Sonuç', alt ? `Seçili alternatif: <b>${esc(alt.label)}</b> · puan ${fmt(alt.score, 0)}/100 · <a href="#/kurgu">değiştir</a>` : '')}
  <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  ${body}`;
}

const noPlan = () => '<div class="empty">Kat planı alternatifi bulunamadı. <a href="#/kurgu">Yapı kurgusunu</a> gözden geçirin.</div>';
function floorTabs(alt, kat, tab) { return `<div class="tabs sub">${alt.floors.map((f, i) => `<button class="tab ${i === kat ? 'active' : ''}" data-kat="${i}" data-for="${tab}">${esc(f.name)}</button>`).join('')}</div>`; }

function unitInfo(u) {
  if (!u) return '';
  return kv([
    ['Bağımsız bölüm', u.commercial ? `Dükkan ${esc(u.no)}` : `Daire ${esc(u.no)} (${esc(u.type)})`],
    ['Brüt alan (duvarlar dahil)', fmt(u.gross) + ' m²'],
    ['Ortak alan payı', fmt(u.commonShare) + ' m²'],
    ['Ortak alanlı brüt', fmt(u.grossWithCommon) + ' m²'],
    ['Net alan (yaklaşık)', fmt(u.net) + ' m² <span class="muted">– duvar kalınlığı parametreleri ve iç bölme payı ile</span>'],
    ['Dış cephe uzunluğu', `${fmt(u.facade.total)} m (ön ${fmt(u.facade.front)}, arka ${fmt(u.facade.rear)}, yanlar ${fmt(u.facade.left + u.facade.right)})`],
    !u.commercial ? ['Tip hedef alanı', fmt(u.target) + ' m²'] : null,
  ]);
}

function summary(p, z, alt) {
  const r = z.results;
  const L = p.location;
  const units = alt ? alt.floors.flatMap((f) => f.units.map((u) => ({ ...u, floor: f.name }))) : [];
  const t = alt ? alt.totals : null;
  return `
  <h3 class="h3">Parsel ve imar</h3>
  ${kv([
    ['Konum', esc([val(L.il), val(L.ilce), val(L.mahalle)].filter(Boolean).join(' / ') || '—')],
    ['Ada / parsel', `${esc(val(L.ada) ?? '—')} / ${esc(val(L.parsel) ?? '—')}`],
    ['Parsel alanı (geometrik)', fmt(r.parcelArea) + ' m²'],
    ['Parsel biçimi', esc(r.shape.label)],
    ['TAKS / KAKS', `${fmt(val(p.zoning.taks), 2)} / ${fmt(val(p.zoning.kaks), 2)}`],
    ['Kat / yençok', `${r.floors} kat / ${fmt(val(p.zoning.hmax))} m`],
    ['Çekmeler (ön/yan/arka)', `${fmt(val(p.zoning.front))} / ${fmt(val(p.zoning.side))} / ${fmt(val(p.zoning.rear))} m`],
    ['Azami taban alanı', `${fmt(r.maxFootprint)} m² (${esc(r.footprintGovernedBy.label)})`],
    ['Emsale dahil toplam', `${fmt(r.totalEmsalArea)} m² (${esc(r.emsalGovernedBy.label)})`],
    ['Planlanan emsal alanı', `${fmt(r.plannedTotalArea)} m²`],
    ['Tahmini brüt inşaat alanı', `${fmt(r.grossConstructionEstimate)} m²`],
  ])}
  ${alt ? `<h3 class="h3">Bağımsız bölüm listesi</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>No</th><th>Kat</th><th>Tip</th><th>Brüt</th><th>Ortak alanlı brüt</th><th>Net ≈</th></tr></thead><tbody>
  ${units.map((u) => `<tr><td>${esc(u.no)}</td><td>${esc(u.floor)}</td><td>${esc(u.commercial ? 'Dükkan' : u.type)}</td><td>${fmt(u.gross)}</td><td>${fmt(u.grossWithCommon)}</td><td>${fmt(u.net)}</td></tr>`).join('')}
  <tr class="sum"><td colspan="3">Toplam (${t.units} daire${t.shops ? ', ' + t.shops + ' dükkan' : ''})</td><td>${fmt(t.unitGross)}</td><td>${fmt(t.unitGross + t.common)}</td><td>${fmt(t.unitNet)}</td></tr>
  </tbody></table></div>
  <div class="muted">Daire tipleri: ${Object.entries(t.byType).map(([k, n]) => `${n} × ${esc(k)}`).join(', ')} · Otopark ihtiyacı (parametre): ${Math.ceil(t.units * rulesFor(p).get('parking.perUnit'))} araç${t.shopArea ? ' + ticari ' + Math.ceil(t.shopArea / rulesFor(p).get('parking.perCommercialArea')) + ' araç' : ''} – belediye otopark yönetmeliği ile teyit ediniz.</div>` : ''}
  <div class="alert alert-info"><b>Metraj ve yaklaşık maliyet</b> (beton, demir, kalıp, duvar, sıva, cephe vb.) <b>Aşama 4</b>'te geliştirilecektir. Bu sürümde metraj gösterilmez; hesaplanmamış değer sunulmaz.</div>
  <div class="disclaimer">${esc('Bu çıktı ön etüt ve karar destek amaçlıdır; ruhsat veya uygulama projesi yerine geçmez. Mevzuat parametreleri varsayılan değerlerdir ve ilgili idare ile teyit edilmelidir.')}</div>`;
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const params = { ...ctx.route.params };
    if (t.dataset.tab) { params.tab = t.dataset.tab; ctx.go('sonuc', params); }
    if (t.dataset.kat !== undefined) { params.kat = t.dataset.kat; params.tab = t.dataset.for; delete params.daire; ctx.go('sonuc', params); }
    if (t.dataset.unitsel) { params.daire = t.dataset.unitsel; ctx.go('sonuc', params); }
  });
}

export function draw(ctx, v) {
  const p = ctx.p;
  const z = computeZoning(p);
  if (!z.ok) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 } }; }
  const r = z.results;
  const alt = selectedAlternative(p);
  const tab = ctx.route.params.tab || 'kat';
  if (tab === 'vaziyet' || tab === 'ozet' || !alt) {
    const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons, footprint: r.footprint ? r.footprint.world : null });
    return { bounds: b, title: 'Vaziyet planı', fitKey: 'site' };
  }
  const kat = Math.min(Number(ctx.route.params.kat ?? (r.floors > 1 ? 1 : 0)), alt.floors.length - 1);
  const floor = alt.floors[kat];
  if (tab === 'cephe') return drawElevation(v, alt, r);
  if (tab === 'daire' || tab === 'oda') {
    const unitNo = ctx.route.params.daire || floor.units[0].no;
    const res = drawFloor(v, floor, alt.core, { selectedUnit: unitNo });
    const u = floor.units.find((x) => x.no === unitNo);
    // Daireye odaklan
    const xs = u.pieces.flatMap((q) => [q[0], q[2]]), ys = u.pieces.flatMap((q) => [q[1], q[3]]);
    const pad = 2.5;
    // Diğer daireleri soluklaştır
    v.root.querySelectorAll('[data-unit]').forEach((n) => { if (n.dataset.unit !== unitNo) n.setAttribute('opacity', '0.35'); });
    return { bounds: { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }, title: `${floor.name} – ${u.commercial ? 'Dükkan' : 'Daire'} ${u.no}`, fitKey: `unit:${kat}:${unitNo}` };
  }
  const res = drawFloor(v, floor, alt.core, { selectedUnit: ctx.ui.selectedUnit });
  return { bounds: res.bounds, title: `${floor.name} – ${STRATEGY_LABEL[alt.id]}`, fitKey: `floor:${floor.W}x${floor.D}` };
}

/** Şematik ön cephe: hesaplanan kat yükseklikleri ve ön cephe pencere/kapı konumları */
function drawElevation(v, alt, r) {
  v.clear();
  const W = r.footprint.width;
  const L = v.layer('cephe', 'Cephe');
  const LD = v.layer('olcu', 'Ölçüler');
  const heights = alt.floors.map((f, i) => (i === 0 ? r.groundHeight : r.typicalHeight));
  let y = 0;
  const fs = Math.max(0.35, W / 40);
  v.rect(L, [-3, -0.6, W + 3, 0], { fill: '#d9d4c7', stroke: 'none' });
  alt.floors.forEach((f, i) => {
    const h = heights[i];
    v.rect(L, [0, y, W, y + h], { fill: i === 0 && f.commercial ? '#efe6d6' : '#f4f2ee', stroke: '#13233f', 'stroke-width': 1.2 });
    v.rect(L, [0, y + h - 0.3, W, y + h], { fill: '#c9cfd9', stroke: 'none' });
    // Ön cephe açıklıkları: dairelerin ön cepheye bakan parçaları
    for (const u of f.units) for (const q of u.pieces) {
      if (Math.abs(q[1]) > 1e-6) continue;
      const len = q[2] - q[0];
      if (u.commercial) {
        v.rect(L, [q[0] + 0.4, y + 0.3, q[2] - 0.4, y + h - 0.8], { fill: '#9fb8d3', stroke: '#13233f', 'stroke-width': 0.8 });
        continue;
      }
      if (len < 1.6) continue;
      const n = Math.max(1, Math.floor(len / 3.6));
      const w = Math.min(1.6, len / n - 0.6);
      for (let k = 0; k < n; k++) {
        const cx = q[0] + (len / n) * (k + 0.5);
        v.rect(L, [cx - w / 2, y + 0.9, cx + w / 2, y + 0.9 + 1.5], { fill: '#9fb8d3', stroke: '#13233f', 'stroke-width': 0.8 });
      }
    }
    for (const c of f.circulation) if (c.kind === 'entrance' && Math.abs(c.rect[1]) < 1e-6) v.rect(L, [(c.rect[0] + c.rect[2]) / 2 - 0.7, y, (c.rect[0] + c.rect[2]) / 2 + 0.7, y + 2.4], { fill: '#6b4f2a', stroke: '#13233f', 'stroke-width': 0.8 });
    v.text(LD, [-fs * 3.2, y + h / 2], f.name, { 'font-size': fs * 0.55, fill: '#5b6b85', 'text-anchor': 'end' });
    v.dim(LD, [W, y], [W, y + h], -fs * 2, fmt(h), fs * 0.55);
    y += h;
  });
  v.dim(LD, [0, 0], [W, 0], -fs * 2.5, fmt(W) + ' m', fs * 0.7);
  v.dim(LD, [W, 0], [W, y], -fs * 5.2, fmt(y) + ' m', fs * 0.7);
  v.text(LD, [W / 2, y + fs * 2], 'ŞEMATİK ÖN CEPHE (kütleden türetilmiştir)', { 'font-size': fs * 0.6, fill: '#8a6a2a', 'font-weight': 700 });
  return { bounds: { minX: -fs * 7, minY: -fs * 5, maxX: W + fs * 7, maxY: y + fs * 3.5 }, title: 'Şematik ön cephe', fitKey: 'elev' };
}

/** Paylaş: proje dosyası ve metin özeti */
export async function share(ctx) {
  const p = ctx.p;
  const z = computeZoning(p);
  const alt = selectedAlternative(p);
  const r = z.results;
  const lines = [
    `AYAZ STUDIO – ${p.name}`,
    `Parsel: ${fmt(r.parcelArea)} m² · ${r.shape ? r.shape.label : ''}`,
    z.ok ? `Azami taban: ${fmt(r.maxFootprint)} m² · Emsal: ${fmt(r.totalEmsalArea)} m² · ${r.floors} kat` : 'İmar hesabı tamamlanmadı',
    alt ? `Plan: ${alt.label} · ${alt.unitCount} daire${alt.shopCount ? ', ' + alt.shopCount + ' dükkan' : ''} · daire brüt toplamı ${fmt(alt.totals.unitGross, 0)} m²` : '',
    'Ön etüt amaçlıdır; ruhsat projesi yerine geçmez.',
  ].filter(Boolean).join('\n');
  const act = await modal({
    title: 'Paylaş',
    body: `<p>Projeyi başka bir kullanıcıyla paylaşmak için proje dosyasını gönderebilir veya özet metnini kopyalayabilirsiniz. Bağlantı ile paylaşım (sunucu tarafı) ileri aşamada eklenecektir.</p><pre class="doc-text">${esc(lines)}</pre>`,
    actions: [{ label: 'Kapat', value: null }, { label: 'Özeti kopyala', value: 'copy' }, { label: 'Proje dosyasını indir', value: 'file', primary: true }],
  });
  if (act === 'copy') { try { await navigator.clipboard.writeText(lines); toast('Özet panoya kopyalandı.', 'ok'); } catch { toast('Panoya erişilemedi.', 'error'); } }
  if (act === 'file') download(`${slug(p.name)}.ayazstudio.json`, JSON.stringify(p, null, 2), 'application/json');
}
void TYPE_COLOR;
