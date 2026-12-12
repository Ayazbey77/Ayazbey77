import { buildLedger } from '../core/ledger.js';
import { esc, fmt, toast, modal, download, slug } from '../ui/dom.js';
import { computeZoning, selectedAlternative, rulesFor, floorRooms, unitKey } from '../engine.js';
import { drawFloor, drawSite, TYPE_COLOR } from '../ui/draw.js';
import { PRESETS, CLADDING, RAILING, ROOF, resolveFacade, facadeOpenings } from '../core/facade.js';
import { View3D } from '../ui/view3d.js';
import { movableWalls, wallForArea } from '../core/rooms.js';
import { waContactUrl, waShareUrl, waCompany } from '../services/whatsapp.js';
import * as Villa from './villa.js';
import { computeVillas } from '../engine.js';
import { sectionHead, kv, notesHtml } from './common.js';
import { floorTable } from './design.js';
import { STRATEGY_LABEL } from '../core/floorplan.js';
import { val } from '../core/fields.js';

export const bottomBar = true;
const ARR_LABEL_V = { mustakil: 'Müstakil', ikiz: 'İkiz', sira: 'Sıra' };
const TABS = [['cephe', 'Cephe görünümü'], ['vaziyet', 'Vaziyet'], ['kat', 'Komple kat planı'], ['daire', 'Daire planı'], ['oda', 'Oda detayı'], ['ozet', 'Özet ve liste'], ['emsal', 'Emsal ve yasal alanlar']];

function villaAltR(V, z) {
  const H = V.heights.reduce((a, b) => a + b, 0);
  const alt = { id: 'villa', floors: V.floors, core: V.core };
  const r = { ...z.results, footprint: { width: V.site.Wv, depth: V.site.Dv, world: V.site.villas[0].world, frameAngle: V.angle }, buildingHeight: H, groundHeight: V.heights[0], typicalHeight: V.heights[1] || V.heights[0] };
  return { alt, r };
}

export function render(ctx) {
  const p = ctx.p;
  if (p.buildingType === 'villa') {
    const out = Villa.renderResults(ctx, TABS);
    if (typeof out === 'string') return out;
    const tab = ctx.route.params.tab || 'kat';
    let body = out.body;
    if (body === '__CEPHE__') { const { alt, r } = villaAltR(out.V, computeZoning(p)); body = facadePanel(ctx, alt, r); }
    return `${sectionHead('Sonuç – villa projesi', `${out.V.site.villas.length} villa · ${ARR_LABEL_V[out.V.site.arrangement] || ''}`)}
    <div class="tabs">${TABS.filter(([k]) => ['cephe', 'vaziyet', 'kat', 'ozet'].includes(k)).map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${k === 'kat' ? 'Villa kat planları' : l}</button>`).join('')}</div>${body}`;
  }
  const z = computeZoning(p);
  const alt = selectedAlternative(p);
  const tab = ctx.route.params.tab || 'kat';
  if (!z.ok) return `${sectionHead('Sonuç')}<div class="empty">İmar hesabı tamamlanmadan sonuç üretilemez. <a href="#/imar">İmar ekranına dönün</a>.</div>${notesHtml(z.notes.filter((n) => n.level === 'error'))}`;
  const r = z.results;
  const kat = Math.min(Number(ctx.route.params.kat ?? (r.floors > 1 ? 1 : 0)), (alt ? alt.floors.length : 1) - 1);
  const floor = alt ? alt.floors[kat] : null;
  const unitNo = ctx.route.params.daire || (floor && floor.units[0] ? floor.units[0].no : null);
  let body = '';
  if (tab === 'cephe') body = facadePanel(ctx, alt, r);
  if (tab === 'vaziyet') body = kv([['Parsel alanı', fmt(r.parcelArea) + ' m²'], ['Yaklaşma sınırı içi', fmt(r.buildableArea) + ' m²'], ['Bina oturumu', r.footprint ? `${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m = ${fmt(r.footprintArea)} m²` : '—'], ['Gerçekleşen TAKS', r.footprintArea ? fmt(r.footprintArea / r.parcelArea, 3) : '—'], ['Gerçekleşen emsal', r.plannedTotalArea ? fmt(r.plannedTotalArea / r.parcelArea, 3) : '—']]);
  if (tab === 'kat') body = alt ? `${floorTabs(alt, kat, 'kat')}${floorTable(floor)}${floor.commercial ? '' : floorRoomLists(p, alt, kat, floor)}` : noPlan();
  if (tab === 'daire' || tab === 'oda') {
    if (!alt) body = noPlan();
    else {
      const rooms = floorRooms(p, alt, kat);
      const u = floor.units.find((x) => x.no === unitNo) || floor.units[0];
      const res = rooms[u.no];
      const roomId = ctx.route.params.oda || (res && res.ok ? (res.rooms.find((r) => r.kind === 'salon') || res.rooms[0]).id : null);
      body = `${floorTabs(alt, kat, tab)}
      <div class="tabs sub">${floor.units.map((x) => `<button class="tab ${x.no === u.no ? 'active' : ''}" data-unitsel="${esc(x.no)}">${x.commercial ? 'Dükkan ' : /^Ofis/.test(x.type) ? 'Ofis ' : 'Daire '}${esc(x.no)}</button>`).join('')}</div>
      ${tab === 'daire' ? unitPanel(ctx, alt, kat, u, res) : roomPanel(ctx, alt, kat, u, res, roomId)}`;
    }
  }
  if (tab === 'ozet') body = summary(p, z, alt);
  if (tab === 'emsal') body = alt ? ledgerPanel(p, z.results, alt) : noPlan();
  return `
  ${sectionHead('Sonuç', alt ? `Seçili alternatif: <b>${esc(alt.label)}</b> · puan ${fmt(alt.score, 0)}/100 · <a href="#/kurgu">değiştir</a>` : '')}
  <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-tab="${k}">${l}</button>`).join('')}</div>
  ${body}`;
}


const KIND_HAB = new Set(['salon', 'mutfak', 'yatak', 'yatak2']);
function selItemOf(ctx, res) {
  const id = ctx.ui.selItem;
  if (!id || !res || !res.ok) return null;
  for (const r of res.rooms) for (const it of r.furniture || []) if (it.id === id) return { room: r, item: it };
  return null;
}

function unitPanel(ctx, alt, kat, u, res) {
  if (u.commercial) return unitInfo(u) + '<div class="muted">Dükkan iç bölümlemesi ticari yapı modülü (Aşama 3) kapsamındadır.</div>';
  if (!res || !res.ok) return unitInfo(u) + notesHtml((res ? res.issues : ['Oda planı üretilemedi.']).map((t) => ({ level: 'error', text: t })));
  const sel = selItemOf(ctx, res);
  const conflicts = res.rooms.flatMap((r) => (r.conflicts || []).map((c) => ({ ...c, room: r.label })));
  const missing = res.rooms.flatMap((r) => (r.missing || []).map((m) => `${r.label}: ${m}`));
  return `${unitInfo(u)}
  ${sel ? furnEditor(sel) : '<div class="info-band"><b>Planı düzenleme:</b> sarı kesikli <b>duvar tutamaçlarını</b> sürükleyerek oda ölçülerini değiştirin (alan, kapı, pencere ve tefrişat yeniden hesaplanır). Mobilyaya tıklayıp sürükleyerek taşıyın; seçili mobilyayı döndürün, ölçüsünü değiştirin veya silin. Tüm adımlar geri alınabilir (Ctrl+Z). Çakışmalar kırmızı gösterilir.</div>'}
  <h3 class="h3">Odalar</h3>
  <p class="hint">Net m² kutusuna istediğiniz alanı yazıp Enter'a basın: ilgili duvar otomatik kayar, komşu oda buna göre küçülür/büyür.</p>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Oda</th><th>Ölçü (m)</th><th>Net (m²)</th><th>Asgari</th><th>Durum</th><th>Mobilya</th></tr></thead><tbody>
  ${res.rooms.map((r) => `<tr class="${r.checks && !r.checks.ok ? 'conflict' : ''}"><td><button class="link" data-roomsel="${esc(r.id)}">${esc(r.label)}</button>${r.outside ? ' <span class="chip chip-verify">çıkma</span>' : ''}${r.edited ? ' <span class="chip chip-user">düzenlendi</span>' : ''}</td><td>${fmt(r.w)} × ${fmt(r.d)}</td><td>${r.outside ? fmt(r.net) : `<input class="inp area-inp" type="number" step="0.1" min="1" data-room-area="${esc(r.id)}" data-unit="${esc(u.no)}" value="${(Math.round(r.net * 10) / 10).toFixed(1)}" aria-label="${esc(r.label)} net alan">`}</td><td>${r.checks && r.checks.minArea ? fmt(r.checks.minArea, 1) + ' m² / ' + fmt(r.checks.minWidth) + ' m' : '—'}</td><td>${r.checks && r.checks.ok ? '<span class="ok-t">Uygun</span>' : `<span class="bad-t" title="${esc((r.checks?.issues || []).join(' '))}">${(r.checks?.issues || []).length} sorun</span>`}</td><td>${(r.furniture || []).filter((i) => !i.deco).length}${r.missing && r.missing.length ? ` <span class="warn-t">(${r.missing.length} sığmadı)</span>` : ''}</td></tr>`).join('')}
  </tbody></table></div>
  ${notesHtml([...res.issues.map((t) => ({ level: 'warn', text: t })), ...conflicts.map((c) => ({ level: 'error', text: `${c.room}: ${c.text}` })), ...missing.map((t) => ({ level: 'info', text: `Sığmayan mobilya – ${t}` }))])}
  ${res.balcony ? `<div class="hint">Balkon ${fmt(res.balcony.area)} m² açık çıkma olarak ${res.balcony.side === 'S' ? 'ön' : res.balcony.side === 'N' ? 'arka' : 'yan'} cepheye ${fmt(res.balcony.depth)} m taşar; çıkmaların bahçe mesafesine taşma koşulları PAİY ve plan notlarına göre teyit edilmelidir. Balkon alanı daire brüt alanına dahil edilmemiştir.</div>` : ''}
  <div class="row-between"><button class="btn btn-sm" data-act="copy-floors">Bu dairenin düzenlemesini aynı konumdaki diğer katlara uygula</button><button class="btn btn-sm" data-act="reset-unit">Bu dairedeki tüm düzenlemeleri sıfırla</button><button class="btn btn-sm" data-tabgo="oda">Oda detayına geç →</button></div>`;
}

function furnEditor(sel) {
  const b = sel.item.body;
  return `<div class="box furn-ed"><div class="box-head"><h3>${esc(sel.item.label)} <span class="muted">– ${esc(sel.room.label)}</span></h3><button class="btn btn-xs btn-ghost" data-act="desel">Seçimi kaldır</button></div>
    <div class="grid3">
      <label class="lbl">x-yönü ölçü (m)<input class="inp" type="number" step="0.05" min="0.2" max="6" data-fdim="w" value="${fmt(b[2] - b[0]).replace(',', '.')}"></label>
      <label class="lbl">y-yönü ölçü (m)<input class="inp" type="number" step="0.05" min="0.2" max="6" data-fdim="d" value="${fmt(b[3] - b[1]).replace(',', '.')}"></label>
      <div class="lbl">Yön<div class="muted">${sel.item.rot}°</div></div>
    </div>
    <div class="row-between"><div><button class="btn btn-sm" data-act="rot">↻ 90° döndür</button> <button class="btn btn-sm" data-act="nudge" data-dx="-0.05" data-dy="0">←</button><button class="btn btn-sm" data-act="nudge" data-dx="0.05" data-dy="0">→</button><button class="btn btn-sm" data-act="nudge" data-dx="0" data-dy="0.05">↑</button><button class="btn btn-sm" data-act="nudge" data-dx="0" data-dy="-0.05">↓</button></div>
    <div><button class="btn btn-sm" data-act="reset-item">Sıfırla</button> <button class="btn btn-sm btn-danger-ghost" data-act="del-item">Sil</button></div></div>
    ${sel.room.conflicts && sel.room.conflicts.some((c) => c.item === sel.item.id || c.other === sel.item.id) ? `<div class="bad-t">${sel.room.conflicts.filter((c) => c.item === sel.item.id || c.other === sel.item.id).map((c) => esc(c.text)).join(' ')}</div>` : '<div class="ok-t">Çakışma yok.</div>'}
  </div>`;
}

function roomPanel(ctx, alt, kat, u, res, roomId) {
  if (u.commercial || !res || !res.ok) return unitPanel(ctx, alt, kat, u, res);
  const r = res.rooms.find((x) => x.id === roomId) || res.rooms[0];
  const variant = ((ctx.p.design.roomVariants || {})[unitKey(alt, kat, u)] || {})[r.id] || 0;
  const sel = selItemOf(ctx, res);
  return `<div class="tabs sub">${res.rooms.map((x) => `<button class="tab ${x.id === r.id ? 'active' : ''}" data-roomsel="${esc(x.id)}">${esc(x.label)}</button>`).join('')}</div>
  ${kv([
    ['Oda', `${esc(r.label)}${r.outside ? ' (açık çıkma)' : ''}`],
    ['İç ölçüler (yaklaşık)', `${fmt(r.w - 0.1)} × ${fmt(r.d - 0.1)} m`],
    ['Net alan', `${fmt(r.net)} m²`],
    r.checks && r.checks.minArea ? ['Asgari koşul', `${fmt(r.checks.minArea, 1)} m², dar kenar ${fmt(r.checks.minWidth)} m <span class="muted">(${esc((ctx.p && rulesFor(ctx.p).room(r.kind) || {}).source || '')})</span>`] : null,
    ['Pencere', r.windows && r.windows.length ? r.windows.map((w) => `${fmt(Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]))} m`).join(', ') : (KIND_HAB.has(r.kind) ? '<span class="bad-t">Yok</span>' : 'Yok (mekanik havalandırma/şaft)')],
    ['Kapı', (r.doors || []).length + (r.entrance ? ' + daire giriş kapısı' : '')],
    ['Durum', r.checks && r.checks.ok ? '<span class="ok-t">Asgari koşulları sağlıyor</span>' : `<span class="bad-t">${(r.checks?.issues || []).map(esc).join(' ')}</span>`],
  ])}
  ${sel ? furnEditor(sel) : ''}
  <h3 class="h3">Mobilyalar</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Mobilya</th><th>Ölçü (m)</th><th>Kullanım boşluğu</th><th></th></tr></thead><tbody>
  ${(r.furniture || []).filter((i) => !i.deco).map((it) => `<tr class="${(r.conflicts || []).some((c) => c.item === it.id || c.other === it.id) ? 'conflict' : ''}"><td>${esc(it.label)}${it.overridden ? ' <span class="chip chip-user">düzenlendi</span>' : ''}</td><td>${fmt(it.body[2] - it.body[0])} × ${fmt(it.body[3] - it.body[1])}</td><td>${it.clear ? fmt(it.clear) + ' m' : '—'}</td><td><button class="btn btn-xs" data-furnsel="${esc(it.id)}">Seç</button></td></tr>`).join('') || '<tr><td colspan="4" class="muted">Bu mekâna mobilya yerleştirilmez.</td></tr>'}
  </tbody></table></div>
  ${notesHtml([...(r.conflicts || []).map((c) => ({ level: 'error', text: c.text })), ...(r.missing || []).map((m) => ({ level: 'warn', text: `Sığmadı: ${m}` }))])}
  <div class="row-between"><button class="btn btn-sm" data-act="variant" data-room="${esc(r.id)}">Alternatif yerleşim dene (${variant + 1})</button><button class="btn btn-sm" data-act="reset-room" data-room="${esc(r.id)}">Bu odayı sıfırla</button></div>`;
}

/** Kattaki her dairenin oda alanları (m² yazarak düzenlenebilir) */
function floorRoomLists(p, alt, kat, floor) {
  const rooms = floorRooms(p, alt, kat);
  return `<h3 class="h3">Oda alanları – ${esc(floor.name)}</h3>
  <p class="hint">Çizimdeki sarı tutamaçları sürükleyin veya m² yazıp Enter'a basın. Her daire ayrı düzenlenir; aynı düzeni diğer katlara uygulamak için Daire planı sekmesini kullanın.</p>
  ${floor.units.map((u) => { const res = rooms[u.no]; if (!res || !res.ok) return ''; return `<details class="box" ${floor.units.length <= 4 ? "open" : ""}><summary>${/^Ofis/.test(u.type) ? 'Ofis' : 'Daire'} ${esc(u.no)} – ${esc(u.type)} · ${fmt(res.rooms.filter((r) => !r.outside).reduce((t, r) => t + r.net, 0), 1)} m² net</summary>
    <table class="tbl compact"><tbody>${res.rooms.map((r) => `<tr class="${r.checks && !r.checks.ok ? 'conflict' : ''}"><td>${esc(r.label)}${r.edited ? ' <span class="chip chip-user">düzenlendi</span>' : ''}</td><td>${fmt(r.w)} × ${fmt(r.d)} m</td><td>${r.outside ? fmt(r.net) + ' m²' : `<input class="inp area-inp" type="number" step="0.1" min="1" data-room-area="${esc(r.id)}" data-unit="${esc(u.no)}" value="${(Math.round(r.net * 10) / 10).toFixed(1)}" aria-label="${esc(r.label)} net alan"> m²`}</td><td>${r.checks && r.checks.ok ? '<span class="ok-t">Uygun</span>' : `<span class="bad-t" title="${esc((r.checks?.issues || []).join(' '))}">${(r.checks?.issues || []).length} sorun</span>`}</td></tr>`).join('')}</tbody></table>
    <div class="row-end"><a class="btn btn-xs" href="#/sonuc?tab=daire&kat=${kat}&daire=${encodeURIComponent(u.no)}">Daire planında aç (mobilya düzenleme)</a></div></details>`; }).join('')}`;
}

const noPlan = () => '<div class="empty">Kat planı alternatifi bulunamadı. <a href="#/kurgu">Yapı kurgusunu</a> gözden geçirin.</div>';
function floorTabs(alt, kat, tab) { return `<div class="tabs sub">${alt.floors.map((f, i) => `<button class="tab ${i === kat ? 'active' : ''}" data-kat="${i}" data-for="${tab}">${esc(f.name)}</button>`).join('')}</div>`; }

function unitInfo(u) {
  if (!u) return '';
  return kv([
    ['Bağımsız bölüm', u.commercial ? `Dükkan ${esc(u.no)}` : `${/^Ofis/.test(u.type) ? 'Ofis' : 'Daire'} ${esc(u.no)} (${esc(u.type)})`],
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
  <div class="info-band">Yaklaşık metraj, maliyet ve kat karşılığı analizi: <a href="#/metraj">Metraj ve maliyet</a> ekranı.</div>
  <div class="disclaimer">${esc('Bu çıktı ön etüt ve karar destek amaçlıdır; ruhsat veya uygulama projesi yerine geçmez. Mevzuat parametreleri varsayılan değerlerdir ve ilgili idare ile teyit edilmelidir.')}</div>`;
}

function curUnit(ctx) {
  const p = ctx.p;
  const alt = selectedAlternative(p);
  if (!alt) return null;
  const z = computeZoning(p).results;
  const kat = Math.min(Number(ctx.route.params.kat ?? (z.floors > 1 ? 1 : 0)), alt.floors.length - 1);
  const floor = alt.floors[kat];
  const u = floor.units.find((x) => x.no === ctx.route.params.daire) || floor.units[0];
  return { alt, kat, floor, u, key: unitKey(alt, kat, u), rooms: floorRooms(p, alt, kat) };
}

/** Mobilya düzenlemesini kaydeder: o = { body, rot } | { removed: true } | null (sıfırla) */
function setOverride(ctx, key, itemId, o, record = true) {
  ctx.store.update((d) => {
    d.design.furniture = d.design.furniture || {};
    const m = { ...(d.design.furniture[key] || {}) };
    if (o === null) delete m[itemId]; else m[itemId] = o;
    if (Object.keys(m).length) d.design.furniture[key] = m; else delete d.design.furniture[key];
  }, { label: 'mobilya', record });
}

function findItem(cu, id) {
  const res = cu.rooms[cu.u.no];
  if (!res || !res.ok) return null;
  for (const r of res.rooms) for (const it of r.furniture || []) if (it.id === id) return { room: r, item: it };
  return null;
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    const params = { ...ctx.route.params };
    if (t.dataset.tab) { params.tab = t.dataset.tab; ctx.go('sonuc', params); return; }
    if (t.dataset.tabgo) { params.tab = t.dataset.tabgo; ctx.go('sonuc', params); return; }
    if (t.dataset.kat !== undefined) { params.kat = t.dataset.kat; params.tab = t.dataset.for; delete params.daire; delete params.oda; ctx.ui.selItem = null; ctx.go('sonuc', params); return; }
    if (t.dataset.unitsel) { params.daire = t.dataset.unitsel; delete params.oda; ctx.ui.selItem = null; ctx.go('sonuc', params); return; }
    if (t.dataset.roomsel) { params.oda = t.dataset.roomsel; params.tab = params.tab === 'daire' ? 'oda' : params.tab; ctx.ui.selItem = null; ctx.go('sonuc', params); return; }
    if (t.dataset.furnsel) { ctx.ui.selItem = t.dataset.furnsel; ctx.rerender(); return; }
    if (t.dataset.cv) { params.cv = t.dataset.cv; ctx.go('sonuc', params); return; }
    if (t.dataset.cam) { if (v3) v3.setView(t.dataset.cam); return; }
    if (t.dataset.act3) { render3dAction(ctx, t.dataset.act3); return; }
    if (t.dataset.style) { ctx.store.update((d) => { d.design.facade = { style: t.dataset.style, balcony: d.design.facade ? d.design.facade.balcony : true }; }, { label: 'cephe stili' }); return; }
    if (t.dataset.act === 'fac-reset') { ctx.store.update((d) => { d.design.facade = { style: (d.design.facade && d.design.facade.style) || 'modern', balcony: d.design.facade ? d.design.facade.balcony : true }; }); return; }
    if (t.dataset.act === 'shot') { if (v3) v3.snapshot().then((b) => download(`${slug(ctx.p.name)}-3d.png`, b, 'image/png')); return; }
    const act = t.dataset.act;
    if (!act) return;
    const cu = curUnit(ctx);
    if (!cu) return;
    if (act === 'desel') { ctx.ui.selItem = null; ctx.rerender(); return; }
    if (act === 'copy-floors') {
      const sig = JSON.stringify(cu.u.pieces);
      let n = 0;
      ctx.store.update((d) => {
        for (const k of ['walls', 'furniture', 'roomVariants']) d.design[k] = d.design[k] || {};
        cu.alt.floors.forEach((f, i) => {
          if (i === cu.kat || f.commercial) return;
          const tu = f.units.find((x) => JSON.stringify(x.pieces) === sig);
          if (!tu) return;
          const tk = unitKey(cu.alt, i, tu);
          for (const k of ['walls', 'roomVariants']) { if (d.design[k][cu.key]) d.design[k][tk] = JSON.parse(JSON.stringify(d.design[k][cu.key])); else delete d.design[k][tk]; }
          // mobilya kimlikleri oda kimliğine bağlıdır; aynı geometride aynıdır
          if (d.design.furniture[cu.key]) d.design.furniture[tk] = JSON.parse(JSON.stringify(d.design.furniture[cu.key])); else delete d.design.furniture[tk];
          n++;
        });
      }, { label: 'katlara kopyala' });
      toast(n ? `Düzenleme ${n} kattaki aynı konumlu daireye uygulandı.` : 'Aynı geometride başka kat dairesi yok (zemin kat farklı olabilir).', n ? 'ok' : 'warn');
      return;
    }
    if (act === 'reset-unit') { ctx.store.update((d) => { if (d.design.furniture) delete d.design.furniture[cu.key]; if (d.design.roomVariants) delete d.design.roomVariants[cu.key]; if (d.design.walls) delete d.design.walls[cu.key]; }, { label: 'daire sıfırla' }); ctx.ui.selItem = null; return; }
    if (act === 'variant' || act === 'reset-room') {
      const rid = t.dataset.room;
      ctx.store.update((d) => {
        d.design.roomVariants = d.design.roomVariants || {};
        const m = { ...(d.design.roomVariants[cu.key] || {}) };
        if (act === 'variant') m[rid] = ((m[rid] || 0) + 1) % 4; else delete m[rid];
        d.design.roomVariants[cu.key] = m;
        // Oda yerleşimi değişince o odanın elle düzenlemeleri geçersizdir
        const f = { ...((d.design.furniture || {})[cu.key] || {}) };
        for (const k of Object.keys(f)) if (k.startsWith(rid + ':')) delete f[k];
        d.design.furniture = d.design.furniture || {};
        d.design.furniture[cu.key] = f;
      }, { label: 'oda yerleşimi' });
      ctx.ui.selItem = null;
      return;
    }
    const sel = ctx.ui.selItem && findItem(cu, ctx.ui.selItem);
    if (!sel) return;
    const b = sel.item.body;
    if (act === 'rot') {
      const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = b[2] - b[0], d = b[3] - b[1];
      setOverride(ctx, cu.key, sel.item.id, { body: [cx - d / 2, cy - w / 2, cx + d / 2, cy + w / 2].map(r3), rot: (sel.item.rot + 90) % 360 });
    }
    if (act === 'nudge') { const dx = +t.dataset.dx, dy = +t.dataset.dy; setOverride(ctx, cu.key, sel.item.id, { body: [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy].map(r3), rot: sel.item.rot }); }
    if (act === 'reset-item') setOverride(ctx, cu.key, sel.item.id, null);
    if (act === 'del-item') { setOverride(ctx, cu.key, sel.item.id, { removed: true }); ctx.ui.selItem = null; }
  });
  el.addEventListener('change', (e) => {
    if (e.target.dataset.roomArea) {
      const uc = unitCtx(ctx, e.target.dataset.unit);
      const target = Number(String(e.target.value).replace(',', '.'));
      if (!uc || !uc.res || !(target > 0)) return;
      const sol = wallForArea(uc.res, e.target.dataset.roomArea, target, rulesFor(ctx.p));
      if (!sol) { toast('Bu odanın duvarları taşınamıyor (çevresi dış cephe, çekirdek veya başka dairedir).', 'warn', 5000); ctx.rerender(); return; }
      upsertWall(ctx, uc.key, sol.wall, sol.pos, true);
      if (!sol.exact) toast('Komşu odaların asgari ölçüsü nedeniyle hedef alana tam ulaşılamadı; mümkün olan en yakın değer uygulandı.', 'warn', 5000);
      return;
    }
    if (e.target.dataset.act3 === 'real') { if (v3) v3.setRealistic(e.target.checked); return; }
    const fk = e.target.dataset.fac;
    if (fk) { const val = e.target.type === 'checkbox' ? e.target.checked : e.target.value; ctx.store.update((d) => { d.design.facade = { ...(d.design.facade || {}), [fk]: val }; }, { label: 'cephe' }); return; }
    if (e.target.dataset.cut !== undefined) { const params = { ...ctx.route.params, cut: e.target.value }; if (e.target.value === '') delete params.cut; ctx.go('sonuc', params); return; }
    const k = e.target.dataset.fdim;
    if (!k) return;
    const cu = curUnit(ctx);
    const sel = cu && ctx.ui.selItem && findItem(cu, ctx.ui.selItem);
    if (!sel) return;
    const v = Math.max(0.2, Math.min(6, Number(e.target.value) || 0));
    const b = sel.item.body;
    const body = k === 'w' ? [b[0], b[1], b[0] + v, b[3]] : [b[0], b[1], b[2], b[1] + v];
    setOverride(ctx, cu.key, sel.item.id, { body: body.map(r3), rot: sel.item.rot });
  });
}
const r3 = (v) => Math.round(v * 1000) / 1000;

/* ---- çizim alanında mobilya seçme / sürükleme ---- */
let drag = null;
/** Taşınabilir iç duvarlara sarı tutamaç çizer (birden fazla daire için) */
function drawWallHandles(v, roomsByUnit, rules) {
  const LW = v.layer('duvar-tut', 'Duvar tutamaçları');
  for (const [no, res] of Object.entries(roomsByUnit)) {
    if (!res || !res.ok) continue;
    for (const w of movableWalls(res, rules)) {
      const a = w.axis === 'x' ? [w.pos, w.span[0]] : [w.span[0], w.pos], b = w.axis === 'x' ? [w.pos, w.span[1]] : [w.span[1], w.pos];
      const g = v.el(LW, 'g', { 'data-wall': `${no}|${w.axis}|${w.pos}|${w.span[0]}|${w.span[1]}`, class: 'hit-wall hit-wall-' + w.axis, 'data-ui': '1' });
      v.line(g, a, b, { stroke: 'rgba(200,162,90,0.001)', 'stroke-width': 14 });
      v.line(g, a, b, { stroke: '#c8a25a', 'stroke-width': 2.2, 'stroke-dasharray': '6 4', opacity: 0.85 });
      v.circle(g, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], 0.14, { fill: '#c8a25a', stroke: '#fff', 'stroke-width': 0.04 });
    }
  }
}

/** Duvar düzenlemesi: aynı çizgiye ait önceki düzenleme güncellenir (ilk konum 'from' korunur) */
function upsertWall(ctx, key, wall, pos, record) {
  ctx.store.update((d) => {
    d.design.walls = d.design.walls || {};
    const list = (d.design.walls[key] || []).filter((x) => x.from !== undefined);
    const prev = list.find((x) => x.axis === wall.axis && Math.abs(x.pos - wall.pos) < 0.011 && Math.min(x.span[1], wall.span[1]) - Math.max(x.span[0], wall.span[0]) > 0.1);
    if (prev) prev.pos = Math.round(pos * 1000) / 1000;
    else list.push({ axis: wall.axis, from: wall.pos, span: wall.span.slice(), pos: Math.round(pos * 1000) / 1000 });
    d.design.walls[key] = list;
    // Duvarı değişen odaların elle mobilya düzenlemeleri geçersiz
    const f = (d.design.furniture || {})[key];
    if (f) for (const k of Object.keys(f)) if (wall.rooms.some((id) => k.startsWith(id + ':'))) delete f[k];
  }, { label: 'duvar', record });
}
function unitCtx(ctx, unitNo) {
  const p = ctx.p;
  const alt = selectedAlternative(p);
  const z = computeZoning(p).results;
  const kat = Math.min(Number(ctx.route.params.kat ?? (z.floors > 1 ? 1 : 0)), alt.floors.length - 1);
  const floor = alt.floors[kat];
  const u = floor.units.find((x) => x.no === unitNo);
  if (!u) return null;
  return { alt, kat, floor, u, key: unitKey(alt, kat, u), res: floorRooms(p, alt, kat)[u.no] };
}
let wallDrag = null;
function setWallUnused(ctx, key, edit, record) {
  ctx.store.update((d) => {
    d.design.walls = d.design.walls || {};
    const list = (d.design.walls[key] || []).filter((x) => !(x.a === edit.a && x.b === edit.b && x.axis === edit.axis));
    list.push(edit);
    d.design.walls[key] = list;
  }, { label: 'duvar', record });
}
export function onPointerDown(ctx, e, v) {
  const tab = ctx.route.params.tab || 'kat';
  const wg = e.target.closest && e.target.closest('[data-wall]');
  if (wg && ['kat', 'daire', 'oda'].includes(tab)) {
    const [no, axis, pos, s0, s1] = wg.dataset.wall.split('|');
    const uc = unitCtx(ctx, no);
    if (!uc) return false;
    const w = movableWalls(uc.res, rulesFor(ctx.p)).find((x) => x.axis === axis && Math.abs(x.pos - Number(pos)) < 1e-6 && Math.abs(x.span[0] - Number(s0)) < 1e-6);
    if (!w) return false;
    wallDrag = { key: uc.key, wall: w, start: v.toWorld(e.clientX, e.clientY), before: JSON.stringify(ctx.p), moved: false };
    return true;
  }
  if (tab !== 'daire' && tab !== 'oda') return false;
  const g = e.target.closest && e.target.closest('[data-furn]');
  if (!g || !g.classList.contains('hit-furn')) return false;
  const cu = curUnit(ctx);
  const sel = cu && findItem(cu, g.dataset.furn);
  if (!sel) return false;
  ctx.ui.selItem = sel.item.id;
  drag = { cu, id: sel.item.id, start: v.toWorld(e.clientX, e.clientY), body: sel.item.body.slice(), rot: sel.item.rot, before: JSON.stringify(ctx.p), moved: false };
  ctx.rerender();
  return true;
}
export function onPointerMove(ctx, e, v) {
  if (wallDrag) {
    const w = v.toWorld(e.clientX, e.clientY);
    const W0 = wallDrag.wall;
    const d = W0.axis === 'x' ? w[0] - wallDrag.start[0] : w[1] - wallDrag.start[1];
    if (Math.abs(d) < 0.02 && !wallDrag.moved) return;
    const pos = Math.max(W0.min, Math.min(W0.max, Math.round((W0.pos + d) / 0.05) * 0.05));
    // Önceki adımda bu çizgi taşındıysa güncel konumu ara: upsert 'pos'a göre eşleştirir
    upsertWall(ctx, wallDrag.key, { ...W0, pos: wallDrag.cur ?? W0.pos }, pos, false);
    wallDrag.cur = pos;
    wallDrag.moved = true;
    return;
  }
  if (!drag) return;
  const w = v.toWorld(e.clientX, e.clientY);
  const dx = Math.round((w[0] - drag.start[0]) / 0.05) * 0.05, dy = Math.round((w[1] - drag.start[1]) / 0.05) * 0.05;
  if (!dx && !dy && !drag.moved) return;
  drag.moved = true;
  const b = drag.body;
  setOverride(ctx, drag.cu.key, drag.id, { body: [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy].map(r3), rot: drag.rot }, false);
}
export function onPointerUp(ctx) {
  if (wallDrag) {
    if (wallDrag.moved) { ctx.store.past.push(wallDrag.before); ctx.store.future = []; }
    wallDrag = null;
    return;
  }
  if (drag && drag.moved) { ctx.store.past.push(drag.before); ctx.store.future = []; }
  drag = null;
}
export function onClick(ctx, e) {
  const tab = ctx.route.params.tab || 'kat';
  const room = e.target.closest && e.target.closest('[data-room]');
  if ((tab === 'daire' || tab === 'oda') && room) {
    const params = { ...ctx.route.params, daire: room.dataset.unit, oda: room.dataset.room };
    ctx.ui.selItem = null;
    ctx.go('sonuc', params);
    return;
  }
  if (tab === 'daire' || tab === 'oda') { if (ctx.ui.selItem) { ctx.ui.selItem = null; ctx.rerender(); } return; }
  const u = e.target.closest && e.target.closest('[data-unit]');
  ctx.ui.selectedUnit = u ? u.dataset.unit : null;
  ctx.redraw();
}

function ledgerPanel(p, r, alt) {
  const rules = rulesFor(p);
  const L = buildLedger(r, alt, rules, (i) => floorRooms(p, alt, i));
  const grp = (g, title) => { const xs = L.items.filter((x) => x.group === g); return xs.length ? `<tr class="sum"><td colspan="3">${title}</td></tr>${xs.map((x) => `<tr><td>${esc(x.label)}</td><td>${fmt(x.area)} m²</td><td class="muted xs">${esc(x.note || '')}</td></tr>`).join('')}` : ''; };
  return `<div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kalem</th><th>Alan</th><th>Açıklama</th></tr></thead><tbody>
    ${grp('dahil', 'Emsale dahil')}${grp('harici', 'Emsal harici (%30 sınırına dahil)')}${grp('bodrum', 'Bodrumda zorunlu alanlar (%30 sınırı dışında, asgari ölçüde)')}
    <tr class="sum"><td>Emsal harici toplam / sınır</td><td>${fmt(L.cappedSum)} / ${fmt(L.cap)} m²</td><td>%${fmt(L.capRatio * 100, 1)} ${L.cappedSum > L.cap ? '<span class="bad-t">sınır aşıldı</span>' : '<span class="ok-t">uygun</span>'}</td></tr>
    <tr><td>Bodrum alanı / ihtiyaç</td><td>${fmt(L.basement)} / ${fmt(L.basementNeed)} m²</td><td class="muted xs">otopark ${L.parking.cars} araç${L.shelter.required ? ` · sığınak ${fmt(L.shelter.net)} m² net` : ' · sığınak gerekmiyor (< ' + rules.get('shelter.minUnits') + ' daire)'}</td></tr>
  </tbody></table></div>${notesHtml(L.warnings.map((t) => ({ level: 'warn', text: t })))}
  <p class="hint">PAİY (RG 01.07.2026), Otopark Yönetmeliği ve Sığınak Yönetmeliği parametreleriyle hesaplanmıştır; oranlar Mevzuat parametreleri ekranından belediyenize göre değiştirilebilir. Ön etüt niteliğindedir.</p>`;
}

export function draw(ctx, v) {
  const p = ctx.p;
  ctxP = p;
  if (p.buildingType === 'villa') {
    const tab = ctx.route.params.tab || 'kat';
    const V = computeVillas(p);
    if (tab === 'cephe' && V && V.site.ok) {
      const { alt, r } = villaAltR(V, computeZoning(p));
      const F = resolveFacade({ roof: 'hip', ...(p.design.facade || {}) });
      const cv = ctx.route.params.cv || 'S';
      if (cv === '3d') return show3D(ctx, v, alt, r, V.rooms, F, V);
      return drawElevation(v, alt, r, cv, V.rooms, F);
    }
    return Villa.drawResults(ctx, v);
  }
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
  if (tab === 'cephe') {
    const cv = ctx.route.params.cv || 'S';
    const roomsAll = alt.floors.map((f, i) => (f.commercial ? {} : floorRooms(p, alt, i)));
    const F = resolveFacade(p.design.facade);
    if (cv === '3d') return show3D(ctx, v, alt, r, roomsAll, F);
    return drawElevation(v, alt, r, cv, roomsAll, F);
  }
  const rooms = floorRooms(p, alt, kat);
  if (tab === 'daire' || tab === 'oda') {
    const u = floor.units.find((x) => x.no === ctx.route.params.daire) || floor.units[0];
    const res = rooms[u.no];
    const roomId = ctx.route.params.oda || (res && res.ok ? (res.rooms.find((x) => x.kind === 'salon') || res.rooms[0]).id : null);
    drawFloor(v, floor, alt.core, { selectedUnit: u.no, rooms, selectedRoom: tab === 'oda' ? roomId : null, selectedItem: ctx.ui.selItem, editable: true });
    v.root.querySelectorAll('[data-unit]').forEach((n) => { if (n.dataset.unit !== u.no) n.setAttribute('opacity', '0.35'); });
    drawWallHandles(v, { [u.no]: res }, rulesFor(p));
    let rects = u.pieces;
    if (res && res.ok) rects = [...u.pieces, ...res.rooms.filter((x) => x.outside).flatMap((x) => x.pieces)];
    if (tab === 'oda' && res && res.ok) {
      const room = res.rooms.find((x) => x.id === roomId) || res.rooms[0];
      rects = room.pieces;
      const R = room.rect;
      const LD = v.layer('olcu');
      v.dim(LD, [R[0], R[1]], [R[2], R[1]], -0.7, `${fmt(R[2] - R[0])} m`, 0.22);
      v.dim(LD, [R[2], R[1]], [R[2], R[3]], -0.7, `${fmt(R[3] - R[1])} m`, 0.22);
      // kullanım boşlukları
      const LC = v.layer('bosluk', 'Kullanım boşlukları');
      for (const it of room.furniture || []) if (it.front && !it.deco) v.rect(LC, it.front, { fill: 'rgba(47,109,176,0.07)', stroke: '#2f6db0', 'stroke-width': 0.6, 'stroke-dasharray': '3 2' });
    }
    const xs = rects.flatMap((q) => [q[0], q[2]]), ys = rects.flatMap((q) => [q[1], q[3]]);
    const pad = tab === 'oda' ? 1.4 : 2.5;
    return { bounds: { minX: Math.min(...xs) - pad, minY: Math.min(...ys) - pad, maxX: Math.max(...xs) + pad, maxY: Math.max(...ys) + pad }, title: tab === 'oda' ? `${floor.name} – Daire ${u.no} – oda detayı` : `${floor.name} – ${u.commercial ? 'Dükkan' : 'Daire'} ${u.no}`, fitKey: `${tab}:${kat}:${u.no}:${tab === 'oda' ? roomId : ''}` };
  }
  const res = drawFloor(v, floor, alt.core, { selectedUnit: ctx.ui.selectedUnit, rooms });
  if (!floor.commercial) drawWallHandles(v, rooms, rulesFor(p));
  return { bounds: res.bounds, title: `${floor.name} – ${STRATEGY_LABEL[alt.id]} (duvar tutamaçlarını sürükleyerek düzenleyebilirsiniz)`, fitKey: `floor:${floor.W}x${floor.D}` };
}

const SIDE_LABEL = { S: 'Ön cephe', N: 'Arka cephe', W: 'Sol yan cephe', E: 'Sağ yan cephe' };

function facadePanel(ctx, alt, r) {
  if (!alt) return noPlan();
  const f = ctx.p.design.facade || {};
  const F = resolveFacade(f);
  const cv = ctx.route.params.cv || 'S';
  const cut = ctx.route.params.cut ?? '';
  const sel = (k, opts) => `<select class="inp" data-fac="${k}">${Object.entries(opts).map(([v, l]) => `<option value="${v}" ${F[k] === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  return `<div class="tabs sub">${['S', 'N', 'W', 'E'].map((k) => `<button class="tab ${cv === k ? 'active' : ''}" data-cv="${k}">${SIDE_LABEL[k]}</button>`).join('')}<button class="tab ${cv === '3d' ? 'active' : ''}" data-cv="3d">3D görünüm</button></div>
  ${cv === '3d' ? `<div class="row-between"><label class="lbl inline">Kesit (iç mekân) <select class="inp" data-cut><option value="">Kapalı – tüm bina</option>${alt.floors.map((fl, i) => `<option value="${i}" ${String(cut) === String(i) ? 'selected' : ''}>${esc(fl.name)}</option>`).join('')}</select></label>
    <div>${['iso', 'S', 'N', 'W', 'E', 'top'].map((k) => `<button class="btn btn-xs" data-cam="${k}">${{ iso: 'İzometrik', S: 'Ön', N: 'Arka', W: 'Sol', E: 'Sağ', top: 'Üst' }[k]}</button>`).join(' ')}</div></div>
    <div class="box render-box"><div class="box-head"><h3>Fotogerçekçi görsel</h3><label class="chk"><input type="checkbox" data-act3="real" ${v3 && v3.real ? 'checked' : ''}> Gerçekçi malzeme ve ışık</label></div>
      <p class="hint">Yol izleme (path tracing) ile gerçek ışık, yansıma ve yumuşak gölge hesaplanır. Tamamen tarayıcınızda çalışır; API anahtarı veya ücret gerekmez. Görsel, plandaki geometrinin birebir karşılığıdır. Örnek sayısı arttıkça görüntü netleşir.</p>
      <div class="row-between"><div><button class="btn btn-sm btn-primary" data-act3="pt">Fotogerçekçi render başlat</button> <button class="btn btn-sm" data-act3="ptstop">Durdur</button></div><span id="ptStatus" class="muted">${v3 && v3.rendering ? 'Render sürüyor…' : 'Hazır'}</span></div>
      <h4 class="h4">Yapay zekâ ile sunum görseli (isteğe bağlı)</h4>
      <p class="hint">Görsel indirilir, ayrıntılı komut panoya kopyalanır ve seçtiğiniz servis kendi hesabınızda açılır; görseli yükleyip komutu yapıştırmanız yeterlidir. Uygulama bu servislere veri göndermez ve anahtar kullanmaz. Yapay zekâ çıktısı temsilidir; ölçü ve oranlar için yukarıdaki render esastır.</p>
      <div class="row-between"><button class="btn btn-sm" data-act3="ai-gemini">Gemini'de aç</button><button class="btn btn-sm" data-act3="ai-chatgpt">ChatGPT'de aç</button><button class="btn btn-sm" data-act3="ai-copy">Yalnızca komutu kopyala</button></div>
    </div>` : ''}
  <h3 class="h3">Cephe stili</h3>
  <div class="style-grid">${Object.entries(PRESETS).map(([k, pr]) => `<button class="style-b ${F.style === k ? 'active' : ''}" data-style="${k}"><span class="sw" style="background:${pr.wall}"></span><span class="sw" style="background:${pr.accent}"></span><span class="sw" style="background:${pr.frame}"></span><b>${esc(pr.label)}</b></button>`).join('')}</div>
  <div class="grid3">
    <label class="lbl">Duvar rengi<input type="color" class="inp color" data-fac="wall" value="${esc(F.wall)}"></label>
    <label class="lbl">Vurgu / kaplama rengi<input type="color" class="inp color" data-fac="accent" value="${esc(F.accent)}"></label>
    <label class="lbl">Doğrama rengi<input type="color" class="inp color" data-fac="frame" value="${esc(F.frame)}"></label>
    <label class="lbl">Cephe kaplaması${sel('cladding', CLADDING)}</label>
    <label class="lbl">Korkuluk${sel('railing', RAILING)}</label>
    <label class="lbl">Çatı${sel('roof', ROOF)}</label>
  </div>
  <label class="chk"><input type="checkbox" data-fac="balcony" ${F.balcony ? 'checked' : ''}> Salonlara balkon (açık çıkma)</label>
  <div class="row-between"><button class="btn btn-sm" data-act="fac-reset">Stil varsayılanlarına dön</button>${cv === '3d' ? '<button class="btn btn-sm" data-act="shot">3D görüntüyü PNG indir</button>' : ''}</div>
  ${kv([['Bina genişliği × derinliği', `${fmt(r.footprint.width)} × ${fmt(r.footprint.depth)} m`], ['Bina yüksekliği', `${fmt(r.buildingHeight)} m (zemin ${fmt(r.groundHeight)}, normal kat ${fmt(r.typicalHeight)} m)`], ['Çatı / kaplama', `${ROOF[F.roof]} / ${CLADDING[F.cladding]}`]])}
  <p class="hint">Cephe ve 3D görünüm, kat planındaki gerçek pencere, balkon ve giriş konumlarından üretilir; stil seçimi yalnızca malzeme ve detayı değiştirir. Çatı ve balkon seçimi metraja yansır. Görsel fotogerçekçi değildir.</p>`;
}

/** Cephe görünüşü: kat yükseklikleri ve plandaki açıklıklardan türetilir */
function drawElevation(v, alt, r, side, roomsAll, F) {
  v.clear();
  const W = r.footprint.width, D = r.footprint.depth;
  const { len, openings } = facadeOpenings(alt.floors, roomsAll, side, W, D);
  const L = v.layer('cephe', 'Cephe');
  const LO = v.layer('acik', 'Açıklıklar');
  const LD = v.layer('olcu', 'Ölçüler');
  const heights = alt.floors.map((f, i) => (i === 0 ? r.groundHeight : r.typicalHeight));
  const H = heights.reduce((s, h) => s + h, 0);
  const fs = Math.max(0.35, Math.max(len, H) / 45);
  v.rect(L, [-4, -0.6, len + 4, 0], { fill: '#d9d4c7', stroke: 'none' });
  let y = 0;
  alt.floors.forEach((f, i) => {
    const h = heights[i];
    const base = i === 0 && F.base;
    v.rect(L, [0, y, len, y + h], { fill: base ? F.accent : F.wall, stroke: '#13233f', 'stroke-width': 1.2 });
    if (F.bands) v.rect(L, [0, y + h - 0.3, len, y + h], { fill: F.accent, stroke: 'none' });
    if (F.cornice) v.rect(L, [-0.2, y + h - 0.12, len + 0.2, y + h + 0.08], { fill: F.accent, stroke: '#13233f', 'stroke-width': 0.6 });
    const ops = openings.filter((o) => o.floor === i).sort((a, b) => a.a - b.a);
    // kaplamalı ayaklar (açıklıklar arası)
    if (F.cladding !== 'siva' && !base) { let cur = 0; for (const o of ops.filter((x) => x.kind !== 'balcony')) { if (o.a - cur > 0.3) v.rect(L, [cur + 0.05, y + 0.3, o.a - 0.05, y + h - 0.3], { fill: F.accent, stroke: 'none', opacity: 0.85 }); cur = Math.max(cur, o.b); } if (len - cur > 0.3) v.rect(L, [cur + 0.05, y + 0.3, len - 0.05, y + h - 0.3], { fill: F.accent, stroke: 'none', opacity: 0.85 }); }
    for (const o of ops) {
      if (o.kind === 'balcony') {
        v.rect(LO, [o.a, y - 0.1, o.b, y + 0.12], { fill: '#bfbab0', stroke: '#13233f', 'stroke-width': 0.8 });
        if (F.railing === 'cam') v.rect(LO, [o.a, y + 0.12, o.b, y + 1.12], { fill: 'rgba(143,181,211,.45)', stroke: F.frame, 'stroke-width': 0.8 });
        else if (F.railing === 'beton') v.rect(LO, [o.a, y + 0.12, o.b, y + 1.12], { fill: F.wall, stroke: '#13233f', 'stroke-width': 0.8 });
        else { v.line(LO, [o.a, y + 1.1], [o.b, y + 1.1], { stroke: F.frame, 'stroke-width': 2 }); for (let x = o.a; x <= o.b + 1e-6; x += 0.12) v.line(LO, [x, y + 0.12], [x, y + 1.1], { stroke: F.frame, 'stroke-width': 0.5 }); }
        continue;
      }
      const [v0, v1] = o.kind === 'shop' ? [0.1, h - 0.9] : o.kind === 'wet' ? [1.6, 2.2] : o.kind === 'door' ? [0, 2.2] : o.kind === 'entrance' ? [0, 2.4] : [0.9, 2.4];
      v.rect(LO, [o.a, y + v0, o.b, y + v1], { fill: o.kind === 'entrance' ? '#6b4f2a' : '#9fb8d3', stroke: F.frame, 'stroke-width': 1.6 });
      if (o.kind === 'window' && o.b - o.a > 1.2) v.line(LO, [(o.a + o.b) / 2, y + v0], [(o.a + o.b) / 2, y + v1], { stroke: F.frame, 'stroke-width': 1 });
    }
    v.text(LD, [-fs * 3.2, y + h / 2], f.name, { 'font-size': fs * 0.55, fill: '#5b6b85', 'text-anchor': 'end' });
    v.dim(LD, [len, y], [len, y + h], -fs * 2, fmt(h), fs * 0.55);
    y += h;
  });
  // çatı
  const roofC = F.style === 'akdeniz' || F.style === 'klasik' ? '#b4583a' : '#4a4f57';
  if (F.roof === 'flat') v.rect(L, [0, y, len, y + 1.0], { fill: F.wall, stroke: '#13233f', 'stroke-width': 1 });
  else {
    const slope = rulesFor(ctxP).get('qty.roofSlope');
    const other = side === 'S' || side === 'N' ? D : W;
    const ridgeAlongView = (W >= D) === (side === 'S' || side === 'N');
    const rise = (Math.min(W, D) / 2 + 0.5) * slope;
    if (F.roof === 'gable' && !ridgeAlongView) v.poly(L, [[-0.5, y], [len + 0.5, y], [len / 2, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 });
    else if (F.roof === 'gable') v.poly(L, [[-0.5, y], [len + 0.5, y], [len + 0.5, y + rise], [-0.5, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 });
    else { const inset = ridgeAlongView ? Math.min(len / 2, other / 2 + 0.5) : len / 2; v.poly(L, [[-0.5, y], [len + 0.5, y], [len + 0.5 - inset, y + rise], [-0.5 + inset, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 }); }
  }
  v.dim(LD, [0, 0], [len, 0], -fs * 2.5, fmt(len) + ' m', fs * 0.7);
  v.dim(LD, [len, 0], [len, H], -fs * 5.2, fmt(H) + ' m', fs * 0.7);
  v.text(LD, [len / 2, -fs * 4.6], `${SIDE_LABEL[side].toLocaleUpperCase('tr-TR')} – ${PRESETS[F.style].label}`, { 'font-size': fs * 0.65, fill: '#8a6a2a', 'font-weight': 700 });
  return { bounds: { minX: -fs * 7, minY: -fs * 5.8, maxX: len + fs * 7, maxY: H + Math.max(W, D) * 0.25 + fs }, title: `${SIDE_LABEL[side]} görünüşü`, fitKey: 'elev' + side };
}
let ctxP = null;

let v3 = null;
let lastFacade = null, lastStats = null;

/** Yapay zekâ servisi için ayrıntılı komut (geometriyi korumaya yönelik) */
export function aiPrompt(F, st) {
  return [
    'Ekteki görsel, bir binanın ölçülü 3D modelinden alınmış render görüntüsüdür. Bu görüntüyü fotogerçekçi bir mimari görselleştirmeye dönüştür.',
    'KESİN KURALLAR: Binanın kütlesini, kat sayısını, pencere/kapı/balkon konum ve sayılarını, çatı biçimini ve kamera açısını DEĞİŞTİRME; yeni kat, pencere veya balkon ekleme.',
    `Bina: ${st.type}, ${st.floors} kat, yaklaşık ${st.w} m cephe × ${st.d} m derinlik, ${st.h} m yükseklik.`,
    `Cephe stili: ${PRESETS[F.style].label}. Duvar rengi ${F.wall}, vurgu/kaplama ${CLADDING[F.cladding]} (${F.accent}), doğrama rengi ${F.frame}, korkuluk: ${RAILING[F.railing]}, çatı: ${ROOF[F.roof]}.`,
    'Ortam: gündüz, açık hava, yumuşak gün ışığı, peyzajlı bahçe, önde kaldırım ve yol; gerçekçi cam yansımaları, malzeme dokuları ve gölgeler. Türkiye\'de konut/ticari yapı bağlamı.',
    'Stil: profesyonel mimari sunum, 35 mm lens, doğal renkler, aşırı doygunluk ve fantastik öğeler yok. Metin, logo veya filigran ekleme.',
  ].join('\n');
}

async function render3dAction(ctx, act) {
  if (!v3) return;
  const st = document.getElementById('ptStatus');
  if (act === 'pt') {
    if (st) st.textContent = 'Sahne hazırlanıyor (ilk seferde biraz sürebilir)…';
    try {
      await v3.startRender((n, compiling, done) => { const el = document.getElementById('ptStatus'); if (el) el.textContent = compiling ? 'Gölgelendiriciler derleniyor…' : done ? `Tamamlandı – ${n} örnek. PNG indirebilirsiniz.` : `Render sürüyor – ${n} / ${v3.maxSamples} örnek`; }, 400);
    } catch (e) { console.warn('render', e); if (st) st.textContent = 'Fotogerçekçi render başlatılamadı (WebGL2 destekli güncel bir tarayıcı gerekir): ' + e.message; }
    return;
  }
  if (act === 'ptstop') { v3.stopRender(); if (st) st.textContent = 'Durduruldu.'; return; }
  const prompt = aiPrompt(lastFacade, lastStats);
  // Panoya yazma ve yeni sekme, tarayıcı engellememesi için tıklama anında başlatılır
  const clip = navigator.clipboard ? navigator.clipboard.writeText(prompt).catch(() => {}) : Promise.resolve();
  if (act !== 'ai-copy') window.open(act === 'ai-gemini' ? 'https://gemini.google.com/app' : 'https://chatgpt.com/', '_blank', 'noopener');
  await clip;
  if (act === 'ai-copy') { modal({ title: 'Yapay zekâ komutu', body: `<p class="hint">Komut panoya kopyalandı (kopyalanamadıysa aşağıdan seçebilirsiniz).</p><pre class="doc-text">${esc(prompt)}</pre>`, wide: true }); return; }
  const blob = await v3.snapshot();
  download(`${slug(ctx.p.name)}-3d-referans.png`, blob, 'image/png');
  toast('Görsel indirildi ve komut panoya kopyalandı. Açılan sayfada görseli yükleyip komutu yapıştırın.', 'ok', 9000);
}
function show3D(ctx, v, alt, r, roomsAll, F, V = null) {
  const host = document.getElementById('canvas');
  let h3 = document.getElementById('view3d');
  if (!h3) { h3 = document.createElement('div'); h3.id = 'view3d'; h3.className = 'view3d'; host.appendChild(h3); }
  h3.hidden = false;
  v.svg.style.display = 'none';
  if (!v3) v3 = new View3D(h3);
  ctx.v3 = v3; // tanılama/test erişimi
  const cut = ctx.route.params.cut;
  const model = {
    parcel: ctx.p.parcel.points, buildable: r.buildablePolygons, origin: r.footprint.world[0], angle: r.footprint.frameAngle,
    W: r.footprint.width, D: r.footprint.depth,
    floors: alt.floors.map((f, i) => ({ f, h: i === 0 ? r.groundHeight : r.typicalHeight })),
    rooms: roomsAll, facade: F, cut: cut === undefined || cut === '' ? null : Number(cut), roofSlope: rulesFor(ctx.p).get('qty.roofSlope'),
  };
  // Kesit katında taşınabilir duvarlar (apartman/ticari)
  if (!V && model.cut !== null && roomsAll[model.cut]) {
    const rl = rulesFor(ctx.p);
    model.wallHandles = Object.entries(roomsAll[model.cut]).flatMap(([no, res]) => movableWalls(res, rl).map((wall) => ({ no, wall, key: unitKey(alt, model.cut, alt.floors[model.cut].units.find((x) => x.no === no)) })));
  }
  if (V) {
    model.buildings = V.site.villas.map((vi) => ({ ...model, origin: vi.world[0], angle: V.angle }));
    const xs = V.site.villas.flatMap((vi) => vi.local.map((q) => q[0])), ys = V.site.villas.flatMap((vi) => vi.local.map((q) => q[1]));
    model.viewOrigin = V.frame.toWorld([[Math.min(...xs), Math.min(...ys)]])[0];
    model.viewW = Math.max(...xs) - Math.min(...xs); model.viewD = Math.max(...ys) - Math.min(...ys);
  }
  const key = JSON.stringify([model.W, model.D, F, model.cut, alt.id, ctx.p.design.furniture, ctx.p.updatedAt]);
  if (v3.key !== key) { const first = !v3.key; v3.key = key; v3.build(model).then(() => { if (first || v3.camKey !== alt.id) { v3.setView('iso'); v3.camKey = alt.id; } }); }
  lastFacade = F;
  lastStats = { type: V ? `${V.site.villas.length} adet villa` : ctx.p.buildingType === 'ticari' ? 'ticari bina (ofis)' : 'apartman', floors: model.floors.length, w: fmt(model.W, 1), d: fmt(model.D, 1), h: fmt(model.floors.reduce((a, f) => a + f.h, 0), 1) };
  ctx.cleanupStage = () => { h3.hidden = true; v.svg.style.display = ''; if (v3) v3.stopRender(); };
  ctx.stagePng = () => v3.snapshot();
  v3.onWallLive = (h, pos) => { const st = document.getElementById('stageTitle'); if (st) st.textContent = `Duvar: ${fmt(pos)} m (bırakınca uygulanır)`; };
  v3.onWallCommit = (h, pos) => upsertWall(ctx, h.key, h.wall, pos, true);
  return { bounds: { minX: 0, minY: 0, maxX: 10, maxY: 10 }, title: `3D görünüm – ${PRESETS[F.style].label}${model.cut !== null ? ' – kesit: ' + alt.floors[model.cut].name : ''}`, fitKey: 'v3d' };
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
    actions: [{ label: 'Kapat', value: null }, { label: 'Özeti kopyala', value: 'copy' }, { label: 'WhatsApp ile paylaş', value: 'wa' }, ...(waContactUrl() ? [{ label: `${waCompany()}'a WhatsApp ile danış`, value: 'wa-co' }] : []), { label: 'Proje dosyasını indir', value: 'file', primary: true }],
  });
  if (act === 'copy') { try { await navigator.clipboard.writeText(lines); toast('Özet panoya kopyalandı.', 'ok'); } catch { toast('Panoya erişilemedi.', 'error'); } }
  if (act === 'wa') window.open(waShareUrl(lines), '_blank', 'noopener');
  if (act === 'wa-co') window.open(waContactUrl(`Merhaba, AYAZ STUDIO'da hazırladığım ön etüt hakkında görüşmek istiyorum.\n\n${lines}`), '_blank', 'noopener');
  if (act === 'file') download(`${slug(p.name)}.ayazstudio.json`, JSON.stringify(p, null, 2), 'application/json');
}
void TYPE_COLOR;
