import { esc, fmt, toast, modal, download, slug } from '../ui/dom.js';
import { computeZoning, selectedAlternative, rulesFor, floorRooms, unitKey } from '../engine.js';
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
  if (tab === 'daire' || tab === 'oda') {
    if (!alt) body = noPlan();
    else {
      const rooms = floorRooms(p, alt, kat);
      const u = floor.units.find((x) => x.no === unitNo) || floor.units[0];
      const res = rooms[u.no];
      const roomId = ctx.route.params.oda || (res && res.ok ? (res.rooms.find((r) => r.kind === 'salon') || res.rooms[0]).id : null);
      body = `${floorTabs(alt, kat, tab)}
      <div class="tabs sub">${floor.units.map((x) => `<button class="tab ${x.no === u.no ? 'active' : ''}" data-unitsel="${esc(x.no)}">${x.commercial ? 'Dükkan ' : 'Daire '}${esc(x.no)}</button>`).join('')}</div>
      ${tab === 'daire' ? unitPanel(ctx, alt, kat, u, res) : roomPanel(ctx, alt, kat, u, res, roomId)}`;
    }
  }
  if (tab === 'ozet') body = summary(p, z, alt);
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
  ${sel ? furnEditor(sel) : '<div class="info-band">Çizimde bir mobilyaya tıklayarak seçin; sürükleyerek taşıyın (5 cm adım). Seçili mobilyayı döndürebilir, ölçülerini değiştirebilir veya silebilirsiniz. Çakışmalar kırmızı gösterilir.</div>'}
  <h3 class="h3">Odalar</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Oda</th><th>Ölçü (m)</th><th>Net (m²)</th><th>Asgari</th><th>Durum</th><th>Mobilya</th></tr></thead><tbody>
  ${res.rooms.map((r) => `<tr class="${r.checks && !r.checks.ok ? 'conflict' : ''}"><td><button class="link" data-roomsel="${esc(r.id)}">${esc(r.label)}</button>${r.outside ? ' <span class="chip chip-verify">çıkma</span>' : ''}</td><td>${fmt(r.w)} × ${fmt(r.d)}</td><td>${fmt(r.net)}</td><td>${r.checks && r.checks.minArea ? fmt(r.checks.minArea, 1) + ' m² / ' + fmt(r.checks.minWidth) + ' m' : '—'}</td><td>${r.checks && r.checks.ok ? '<span class="ok-t">Uygun</span>' : `<span class="bad-t" title="${esc((r.checks?.issues || []).join(' '))}">${(r.checks?.issues || []).length} sorun</span>`}</td><td>${(r.furniture || []).filter((i) => !i.deco).length}${r.missing && r.missing.length ? ` <span class="warn-t">(${r.missing.length} sığmadı)</span>` : ''}</td></tr>`).join('')}
  </tbody></table></div>
  ${notesHtml([...res.issues.map((t) => ({ level: 'warn', text: t })), ...conflicts.map((c) => ({ level: 'error', text: `${c.room}: ${c.text}` })), ...missing.map((t) => ({ level: 'info', text: `Sığmayan mobilya – ${t}` }))])}
  ${res.balcony ? `<div class="hint">Balkon ${fmt(res.balcony.area)} m² açık çıkma olarak ${res.balcony.side === 'S' ? 'ön' : res.balcony.side === 'N' ? 'arka' : 'yan'} cepheye ${fmt(res.balcony.depth)} m taşar; çıkmaların bahçe mesafesine taşma koşulları PAİY ve plan notlarına göre teyit edilmelidir. Balkon alanı daire brüt alanına dahil edilmemiştir.</div>` : ''}
  <div class="row-between"><button class="btn btn-sm" data-act="reset-unit">Bu dairedeki tüm mobilya düzenlemelerini sıfırla</button><button class="btn btn-sm" data-tabgo="oda">Oda detayına geç →</button></div>`;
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
    const act = t.dataset.act;
    if (!act) return;
    const cu = curUnit(ctx);
    if (!cu) return;
    if (act === 'desel') { ctx.ui.selItem = null; ctx.rerender(); return; }
    if (act === 'reset-unit') { ctx.store.update((d) => { if (d.design.furniture) delete d.design.furniture[cu.key]; if (d.design.roomVariants) delete d.design.roomVariants[cu.key]; }, { label: 'mobilya sıfırla' }); ctx.ui.selItem = null; return; }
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
export function onPointerDown(ctx, e, v) {
  const tab = ctx.route.params.tab || 'kat';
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
  if (!drag) return;
  const w = v.toWorld(e.clientX, e.clientY);
  const dx = Math.round((w[0] - drag.start[0]) / 0.05) * 0.05, dy = Math.round((w[1] - drag.start[1]) / 0.05) * 0.05;
  if (!dx && !dy && !drag.moved) return;
  drag.moved = true;
  const b = drag.body;
  setOverride(ctx, drag.cu.key, drag.id, { body: [b[0] + dx, b[1] + dy, b[2] + dx, b[3] + dy].map(r3), rot: drag.rot }, false);
}
export function onPointerUp(ctx) {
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
  const rooms = floorRooms(p, alt, kat);
  if (tab === 'daire' || tab === 'oda') {
    const u = floor.units.find((x) => x.no === ctx.route.params.daire) || floor.units[0];
    const res = rooms[u.no];
    const roomId = ctx.route.params.oda || (res && res.ok ? (res.rooms.find((x) => x.kind === 'salon') || res.rooms[0]).id : null);
    drawFloor(v, floor, alt.core, { selectedUnit: u.no, rooms, selectedRoom: tab === 'oda' ? roomId : null, selectedItem: ctx.ui.selItem, editable: true });
    v.root.querySelectorAll('[data-unit]').forEach((n) => { if (n.dataset.unit !== u.no) n.setAttribute('opacity', '0.35'); });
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
