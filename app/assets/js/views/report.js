import { esc, fmt } from '../ui/dom.js';
import { computeZoning, selectedAlternative, rulesFor, projectCost } from '../engine.js';
import { SvgView } from '../ui/svgview.js';
import { drawSite, drawFloor } from '../ui/draw.js';
import { kv, notesHtml } from './common.js';
import { val } from '../core/fields.js';
import { STRATEGY_LABEL } from '../core/floorplan.js';

/** Yazdırılabilir proje raporu – tarayıcının “PDF olarak kaydet” özelliği ile PDF alınır */
export function render(ctx) {
  const p = ctx.p;
  const z = computeZoning(p);
  const r = z.results;
  const alt = z.ok ? selectedAlternative(p) : null;
  const L = p.location;
  const today = new Date().toLocaleDateString('tr-TR', { dateStyle: 'long' });
  // Farklı kat planlarını tekilleştir (aynı plan tekrar eden normal katlar)
  const uniqueFloors = [];
  if (alt) for (const f of alt.floors) {
    const key = JSON.stringify(f.units.map((u) => [u.type, u.pieces]));
    const ex = uniqueFloors.find((x) => x.key === key);
    if (ex) ex.names.push(f.name); else uniqueFloors.push({ key, floor: f, names: [f.name] });
  }
  return `
  <div class="report-bar no-print"><a class="btn" href="#/sonuc">← Sonuca dön</a><button class="btn btn-primary" id="btnPrint">Yazdır / PDF olarak kaydet</button><span class="muted">PDF için yazdırma penceresinde “PDF olarak kaydet” hedefini seçin (A4 dikey).</span></div>
  <article class="report">
    <header class="rp-head"><div><div class="rp-brand">AYAZ STUDIO</div><div class="muted">Mimari ön etüt raporu</div></div><div class="r"><b>${esc(p.name)}</b><div class="muted">${esc(today)}</div></div></header>
    <div class="disclaimer">Bu rapor ön etüt ve karar destek amaçlıdır; ruhsat veya uygulama projesi yerine geçmez. Mevzuat parametreleri varsayılan değerlerdir ve ilgili idare ile teyit edilmelidir. Belgeden aktarılan ve teyit edilmemiş değerler raporda işaretlenmiştir.</div>
    <h2>1. Parsel bilgileri</h2>
    ${kv([
      ['İl / ilçe / mahalle', esc([val(L.il), val(L.ilce), val(L.mahalle)].filter(Boolean).join(' / ') || '—')],
      ['Ada / parsel / pafta', `${esc(val(L.ada) ?? '—')} / ${esc(val(L.parsel) ?? '—')} / ${esc(val(L.pafta) ?? '—')}`],
      ['Parsel alanı (geometrik)', r.parcelArea ? fmt(r.parcelArea) + ' m²' : '—'],
      ['Belgedeki alan', val(p.parcel.docArea) ? fmt(val(p.parcel.docArea)) + ' m²' + (p.parcel.docArea.st !== 'verified' && p.parcel.docArea.src === 'doc' ? ' (teyitsiz)' : '') : '—'],
      ['Parsel biçimi / köşe', r.shape ? `${esc(r.shape.label)} / ${p.parcel.points.length}` : '—'],
      ['Geometri kaynağı', esc(p.parcel.source || '—')],
    ])}
    <div class="rp-fig" id="rpSite"></div>
    <h2>2. İmar parametreleri ve hesap</h2>
    ${kv([
      ['TAKS / KAKS', `${fmtF(p.zoning.taks)} / ${fmtF(p.zoning.kaks)}`],
      ['Kat adedi / yençok', `${fmtF(p.zoning.maxFloors, 0)} / ${fmtF(p.zoning.hmax)} m`],
      ['Yapı nizamı', esc(val(p.zoning.nizam) || '—')],
      ['Çekmeler (ön / yan / arka)', `${fmtF(p.zoning.front)} / ${fmtF(p.zoning.side)} / ${fmtF(p.zoning.rear)} m`],
      ['Yaklaşma sınırı içi alan', fmt(r.buildableArea) + ' m²'],
      ['Azami taban alanı', r.footprintGovernedBy ? `${fmt(r.maxFootprint)} m² – ${esc(r.footprintGovernedBy.label)}` : '—'],
      ['Emsale dahil toplam alan', r.emsalGovernedBy ? `${fmt(r.totalEmsalArea)} m² – ${esc(r.emsalGovernedBy.label)}` : '—'],
      ['Kat sayısı / bina yüksekliği', r.floors ? `${r.floors} kat / ${fmt(r.buildingHeight)} m` : '—'],
      ['Bina oturumu', r.footprint ? `${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m = ${fmt(r.footprintArea)} m²` : '—'],
      ['Planlanan emsal alanı', fmt(r.plannedTotalArea) + ' m²'],
      ['Tahmini brüt inşaat alanı', fmt(r.grossConstructionEstimate) + ' m²'],
    ])}
    ${notesHtml(z.notes)}
    ${alt ? `<h2>3. Kat planları – ${esc(STRATEGY_LABEL[alt.id])} (puan ${fmt(alt.score, 0)}/100)</h2>
    ${uniqueFloors.map((u, i) => `<section class="rp-floor"><h3>${esc(u.names.join(', '))}</h3><div class="rp-fig tall" id="rpFloor${i}"></div>
      <table class="tbl compact"><thead><tr><th>No</th><th>Tip</th><th>Brüt</th><th>Ortak alanlı brüt</th><th>Net ≈</th></tr></thead><tbody>${u.floor.units.map((x) => `<tr><td>${esc(x.no)}</td><td>${esc(x.commercial ? 'Dükkan' : x.type)}</td><td>${fmt(x.gross)}</td><td>${fmt(x.grossWithCommon)}</td><td>${fmt(x.net)}</td></tr>`).join('')}</tbody></table></section>`).join('')}
    <h2>4. Alan özeti</h2>
    ${kv([
      ['Toplam kat alanı (oturum × kat)', fmt(alt.totals.floorArea) + ' m²'],
      ['Daire/dükkan brüt toplamı', fmt(alt.totals.unitGross) + ' m²'],
      ['Ortak alanlar toplamı', fmt(alt.totals.common) + ' m²'],
      ['Net alan toplamı (yaklaşık)', fmt(alt.totals.unitNet) + ' m²'],
      ['Bina verimliliği', '%' + fmt(alt.totals.efficiency * 100, 1)],
      ['Bağımsız bölüm', `${alt.unitCount} daire${alt.shopCount ? ', ' + alt.shopCount + ' dükkan' : ''}`],
      ['Çekirdek', `${fmt(alt.core.width)} × ${fmt(alt.core.depth)} m · ${alt.core.risers} basamak × ${fmt(alt.core.riserHeight * 100, 1)} cm · ${alt.core.elevator ? 'asansörlü' : 'asansörsüz'}`],
    ])}
    ${alt.warnings.length ? notesHtml(alt.warnings.map((t) => ({ level: 'warn', text: t }))) : ''}` : '<p>Kat planı alternatifi oluşturulmadı.</p>'}
    ${metrajHtml(p)}
    <h2>Kullanılan parametreler</h2>
    <p class="muted">Kural seti: ${esc(rulesFor(p).id)} sürüm ${esc(rulesFor(p).version)}${Object.keys(p.ruleOverrides || {}).length ? ' · projeye özel değişiklikler: ' + Object.entries(p.ruleOverrides).map(([k, v]) => `${esc(k)} = ${esc(v)}`).join(', ') : ''}</p>
  </article>`;
}

function fmtF(f, d = 2) {
  const v = val(f);
  if (v === null || v === undefined) return '—';
  const s = typeof v === 'number' ? fmt(v, d) : esc(v);
  return f && f.src === 'doc' && f.st !== 'verified' ? `${s}*` : s;
}

export function mount(ctx, el) {
  el.querySelector('#btnPrint').addEventListener('click', () => window.print());
  const p = ctx.p;
  const z = computeZoning(p);
  const r = z.results;
  requestAnimationFrame(() => {
    const site = el.querySelector('#rpSite');
    if (site && p.parcel.points.length >= 3) {
      const v = new SvgView(site, { hiddenLayers: ['grid'] });
      const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons, footprint: r.footprint ? r.footprint.world : null, showGrid: false });
      v.fit(b, 0.02);
    }
    const alt = z.ok ? selectedAlternative(p) : null;
    if (!alt) return;
    const seen = [];
    let i = 0;
    for (const f of alt.floors) {
      const key = JSON.stringify(f.units.map((u) => [u.type, u.pieces]));
      if (seen.includes(key)) continue;
      seen.push(key);
      const host = el.querySelector('#rpFloor' + i++);
      if (!host) continue;
      const v = new SvgView(host, { hiddenLayers: ['grid'] });
      const res = drawFloor(v, f, alt.core);
      v.setLayerVisible('grid', false);
      v.fit(res.bounds, 0.02);
    }
  });
}

function metrajHtml(p) {
  const pc = projectCost(p);
  if (!pc) return '';
  const { q, cost } = pc;
  return `<h2>Yaklaşık metraj</h2>
  <table class="tbl compact"><thead><tr><th>Kalem</th><th>Miktar</th><th>Birim</th></tr></thead><tbody>${q.items.map((i) => `<tr><td>${esc(i.label)}</td><td>${fmt(i.qty, i.unit === 'adet' ? 0 : 1)}</td><td>${esc(i.unit)}</td></tr>`).join('')}</tbody></table>
  <p class="muted">${q.assumptions.map(esc).join(' ')}</p>
  <h2>Yaklaşık maliyet</h2>
  ${cost.lines.some((l) => l.priced) ? kv([
    ['Malzeme', fmt(cost.mat, 0) + ' ₺'], ['İşçilik', fmt(cost.lab, 0) + ' ₺'], ['Genel gider', fmt(cost.overhead, 0) + ' ₺'],
    ['Tahmini toplam', '<b>' + fmt(cost.total, 0) + ' ₺</b>' + (cost.complete ? '' : ' (eksik fiyatlı kalemler hariç)')], ['m² maliyeti', cost.perM2 ? fmt(cost.perM2, 0) + ' ₺/m²' : '—'],
  ]) : '<p>Birim fiyat girilmediği için maliyet hesaplanmadı.</p>'}`;
}
