import { esc, fmt } from '../ui/dom.js';
import { technicalModel, computeZoning, rulesFor } from '../engine.js';
import { resolveFacade } from '../core/facade.js';
import { kot } from '../core/schedule.js';
import { drawSection, drawElevation, drawRoofPlan, overlayPlan, SIDE_LABEL } from '../ui/technical.js';
import { drawFloor } from '../ui/draw.js';
import { sectionHead } from './common.js';

const TABS = [['a', 'A-A kesiti'], ['b', 'B-B kesiti'], ['S', 'Ön görünüş'], ['N', 'Arka görünüş'], ['W', 'Sol yan'], ['E', 'Sağ yan'], ['cati', 'Çatı planı'], ['aks', 'Aks planı']];
export function render(ctx) {
  const m = technicalModel(ctx.p), tab = ctx.route.params.t || 'a';
  const head = sectionHead('Kesit, görünüş ve kotlar', 'Kesit ve görünüş ayrıca çizilmez; kat planından üretilir. Duvarı, pencereyi veya kat yüksekliğini değiştirince burası da değişir.');
  if (!m) return `${head}<div class="empty">${ctx.p.buildingType === 'villa' ? 'Bu ekran şimdilik apartman ve ticari yapılar içindir. Villa görünüşleri Sonuç ekranındadır.' : `Önce <a href="#/kurgu">yapı kurgusunu</a> tamamlayın.${computeZoning(ctx.p).ok ? '' : ' İmar hesabında eksik bilgi var.'}`}</div>`;
  const cut = m.cuts[tab];
  const len = cut ? (cut.axis === 'y' ? m.W : m.D) : 0;
  return `${head}
  <div class="tabs">${TABS.map(([k, l]) => `<button class="tab ${tab === k ? 'active' : ''}" data-t="${k}">${l}</button>`).join('')}</div>
  ${cut ? `<div class="box"><label class="lbl"><span>${tab.toUpperCase()}-${tab.toUpperCase()} kesit çizgisinin yeri: <b id="cutLbl">${fmt(cut.pos)} m</b> (${cut.axis === 'y' ? 'sol cepheden' : 'ön cepheden'})</span>
    <input type="range" min="0.02" max="0.98" step="0.005" value="${cut.pos / len}" data-cutpos="${tab}"></label>
    <div class="row-between"><span class="hint">${tab === 'a' ? 'Varsayılan konum merdiven kolundan geçer; ruhsat projesinde kesitlerden biri ortak merdivenden geçmelidir (PAİY m.57/2).' : 'İkinci kesit, birinciye dik doğrultudadır.'}</span>${cut.moved ? `<button class="btn btn-xs" data-cutreset="${tab}">Varsayılan yer</button>` : ''}</div></div>` : ''}
  ${tab === 'aks' ? `<p class="hint">${m.columns ? 'Akslar bodrumdaki park düzeninden gelir: kolonlar bütün katlarda aynı yerdedir, park yerine ve otopark yoluna girmez. ' : 'Akslar dış cephe ve çekirdeğe göre, açıklık 5 m\'yi (parametre) aşmayacak şekilde önerilir. '}Kolonlar 30 × 60 cm öneridir; taşıyıcı sistem kararı statik projeye aittir.</p>` : ''}
  <h3 class="h3">Kot zinciri</h3>
  <div class="grid2"><label class="lbl">Subasman (zemin kat döşeme üstü, ±0.00'dan)<input class="inp" type="number" step="0.05" min="0" max="1.2" data-subasman value="${esc(ctx.p.design.subasman || 0)}"></label><p class="hint">0,00 – 1,20 m arasında olmalıdır (PAİY m.4/1-yyy). Bina yüksekliğine eklenir.</p></div>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kot</th><th>Yer</th><th>Kat yüksekliği</th></tr></thead><tbody>${m.levels.list.slice().reverse().map((l) => `<tr><td class="mono"><b>${kot(l.z)}</b></td><td>${esc(l.name)}</td><td>${l.floor !== null ? fmt(l.h) + ' m' : ''}</td></tr>`).join('')}</tbody></table></div>
  <p class="hint">±0.00, binanın kot aldığı noktadır (PAİY m.10–12). Arazi düz kabul edilir; eğimli arazide kademelendirme bu sürümde çizilmez.</p>
  <div class="row-end"><a class="btn btn-primary" href="#/pafta">Pafta setine geç →</a></div>`;
}
export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.t) ctx.go('kesit', { t: t.dataset.t });
    if (t.dataset.cutreset) ctx.store.update((d) => { d.design.section = { ...(d.design.section || {}), [t.dataset.cutreset]: null }; }, { label: 'kesit' });
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.cutpos) ctx.store.update((d) => { d.design.section = { ...(d.design.section || {}), [t.dataset.cutpos]: Number(t.value) }; }, { label: 'kesit' });
    if (t.dataset.subasman !== undefined) ctx.store.update((d) => { d.design.subasman = Math.max(-5, Math.min(5, Number(String(t.value).replace(',', '.')) || 0)); }, { label: 'subasman' });
  });
}
export function draw(ctx, v) {
  const m = technicalModel(ctx.p), tab = ctx.route.params.t || 'a';
  if (!m) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, title: 'Kesit' }; }
  return { ...drawTechnical(v, m, tab, ctx.p), fitKey: 'tek' + tab };
}
/** Pafta seti de aynı fonksiyonu kullanır: ekrandaki ile paftadaki çizim aynıdır */
export function drawTechnical(v, m, tab, p) {
  if (m.cuts[tab]) { const c = m.cuts[tab], st = m.floors[0].coreParts.find((x) => x.kind === 'stair').rect; const along = (st[2] - st[0] > st[3] - st[1] + 0.2 && m.core.stairD > m.core.stairW + 0.2) ? c.axis === 'x' : c.axis === 'y'; return drawSection(v, m.section(tab), m.levels, m.core, { title: `${tab.toUpperCase()}-${tab.toUpperCase()} KESİTİ`, axes: c.axis === 'y' ? m.axes.y : m.axes.x, numbers: m.rooms().map, stairAlong: along }); }
  if (SIDE_LABEL[tab]) return drawElevation(v, m.alt, m.r, tab, m.floors.map((f, i) => m.roomsOf(i)), resolveFacade(p.design.facade), { slope: rulesFor(p).get('qty.roofSlope'), levels: m.levels });
  if (tab === 'cati') return drawRoofPlan(v, m);
  const i = Math.min(1, m.floors.length - 1), f = m.floors[i];
  const res = drawFloor(v, f, m.core, { rooms: m.roomsOf(i), showFurniture: false });
  const fs = Math.max(0.42, Math.max(m.W, m.D) / 30);
  overlayPlan(v, m, i, fs, {});
  return { bounds: { ...res.bounds, maxX: m.W + fs * 7, maxY: m.D + fs * 5 }, title: `${f.name} – aks ve kolon önerisi` };
}
