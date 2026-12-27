/**
 * AYAZ STUDIO – uygulama kabuğu, yönlendirme ve ekranlar arası ortak olaylar.
 */
import { Store, newProject, listLocal, loadLocal } from './state/store.js';
import { loadRules, computeZoning, computePlan, pendingVerifications, compliance } from './engine.js';
import { SvgView } from './ui/svgview.js';
import { countLevels } from './core/compliance.js';
import { $, $$, on, esc, toast, download, slug } from './ui/dom.js';
import { userEdit, confirm as confirmField } from './core/fields.js';
import { getPath, setPath } from './views/common.js';
import { api } from './services/api.js';
import { initFab } from './services/whatsapp.js';

import * as Projects from './views/projects.js';
import * as Documents from './views/documents.js';
import * as Parcel from './views/parcel.js';
import * as Zoning from './views/zoning.js';
import * as Design from './views/design.js';
import * as Results from './views/results.js';
import * as Rules from './views/rules.js';
import * as Account from './views/account.js';
import * as Report from './views/report.js';
import * as Cost from './views/cost.js';
import * as Denetim from './views/denetim.js';
import * as Kesit from './views/kesit.js';
import * as Pafta from './views/pafta.js';
import * as Gunes from './views/gunes.js';
import * as Bodrum from './views/bodrum.js';

const VIEWS = { projeler: Projects, belge: Documents, parsel: Parcel, imar: Zoning, kurgu: Design, sonuc: Results, mevzuat: Rules, hesap: Account, rapor: Report, metraj: Cost, denetim: Denetim, kesit: Kesit, pafta: Pafta, gunes: Gunes, bodrum: Bodrum };
const STEPS = [
  { id: 'belge', n: 1, label: 'Belge aktarımı', sub: 'İmar durumu, çap, koordinat' },
  { id: 'parsel', n: 2, label: 'Parsel geometrisi', sub: 'Köşeler, kenarlar, ön cephe' },
  { id: 'imar', n: 3, label: 'İmar hesabı', sub: 'TAKS, KAKS, çekmeler' },
  { id: 'kurgu', n: 4, label: 'Yapı kurgusu', sub: 'Kat ve daire dağılımı' },
  { id: 'sonuc', n: 5, label: 'Sonuç', sub: 'Planlar, özet, çıktı' },
  { id: 'bodrum', n: 6, label: 'Bodrum kat', sub: 'Otopark, rampa, sığınak' },
  { id: 'denetim', n: 7, label: 'Denetim', sub: 'Yönetmelik maddeleriyle' },
  { id: 'kesit', n: 8, label: 'Kesit ve görünüş', sub: 'Kotlar, akslar, çatı' },
  { id: 'gunes', n: 9, label: 'Güneş ve gölge', sub: 'Cephe güneşlenmesi' },
  { id: 'pafta', n: 10, label: 'Pafta seti', sub: 'PDF, DXF, IFC, Excel' },
  { id: 'metraj', n: 11, label: 'Metraj ve maliyet', sub: 'Miktarlar, maliyet, yatırım' },
];

export const store = new Store();
const ctx = {
  store,
  get p() { return store.project; },
  route: { view: 'projeler', params: {} },
  user: null,
  server: { available: false, configured: false },
  ui: { hiddenLayers: new Set(['grid']) },
  go,
  rerender: () => render(),
  redraw: () => drawStage(),
  view: null,
};
window.__ayaz = ctx; // tanılama için

/* ------------------------------------------------------------------ */
function parseHash() {
  const h = location.hash.replace(/^#\/?/, '');
  const [view, q] = h.split('?');
  const params = Object.fromEntries(new URLSearchParams(q || ''));
  return { view: VIEWS[view] ? view : (store.project ? 'parsel' : 'projeler'), params };
}
function go(view, params = {}) {
  const q = new URLSearchParams(params).toString();
  const target = `#/${view}${q ? '?' + q : ''}`;
  if (location.hash === target) { ctx.route = parseHash(); render(); }
  else location.hash = target;
}

function stepStatus(id) {
  const p = store.project;
  if (!p) return 'todo';
  if (id === 'belge') return p.documents.length ? (pendingVerifications(p).length ? 'warn' : 'done') : 'todo';
  if (id === 'parsel') return p.parcel.points.length >= 3 ? 'done' : 'todo';
  const z = p.parcel.points.length >= 3 ? computeZoning(p) : null;
  if (id === 'imar') return !z ? 'todo' : z.ok ? (z.notes.some((n) => n.level === 'warn') ? 'warn' : 'done') : 'error';
  if (id === 'kurgu') { if (!z || !z.ok) return 'todo'; const pl = computePlan(p); return pl.ok ? (pl.warnings.length ? 'warn' : 'done') : 'error'; }
  if (id === 'denetim') { if (p.parcel.points.length < 3) return 'todo'; const c = countLevels(compliance(p)); return c.ihlal ? 'error' : c.eksik || c.uyari ? 'warn' : 'done'; }
  if (['sonuc', 'metraj', 'kesit', 'gunes', 'pafta', 'bodrum'].includes(id)) return z && z.ok ? 'ready' : 'todo';
  return 'todo';
}

/** Menüde canlı denetim özeti */
function denSub() {
  if (store.project.parcel.points.length < 3) return 'Yönetmelik maddeleriyle';
  const c = countLevels(compliance(store.project));
  return c.ihlal || c.eksik || c.uyari ? [c.ihlal && `${c.ihlal} ihlal`, c.eksik && `${c.eksik} eksik`, c.uyari && `${c.uyari} uyarı`].filter(Boolean).join(', ') : 'İhlal yok';
}

function renderNav() {
  const nav = $('#nav');
  const cur = ctx.route.view;
  const hasP = !!store.project;
  nav.innerHTML = `
    <a href="#/projeler" class="nav-item ${cur === 'projeler' ? 'active' : ''}"><span class="nav-ic">▦</span><span class="nav-txt"><b>Projeler</b><small>Kayıtlı çalışmalar</small></span></a>
    <div class="nav-sep">Ön etüt akışı</div>
    ${STEPS.map((s) => `<a href="${hasP ? '#/' + s.id : '#/projeler'}" class="nav-item step ${cur === s.id ? 'active' : ''} ${hasP ? '' : 'disabled'}" data-status="${hasP ? stepStatus(s.id) : 'todo'}">
      <span class="nav-n">${s.n}</span><span class="nav-txt"><b>${s.label}</b><small>${s.id === 'denetim' && hasP ? denSub() : s.sub}</small></span></a>`).join('')}
    <div class="nav-sep">Ayarlar</div>
    <a href="${hasP ? '#/mevzuat' : '#/projeler'}" class="nav-item ${cur === 'mevzuat' ? 'active' : ''} ${hasP ? '' : 'disabled'}"><span class="nav-ic">§</span><span class="nav-txt"><b>Mevzuat parametreleri</b><small>Kural seti ve proje ayarları</small></span></a>
    <a href="#/hesap" class="nav-item ${cur === 'hesap' ? 'active' : ''}"><span class="nav-ic">◉</span><span class="nav-txt"><b>${ctx.user ? esc(ctx.user.name || ctx.user.email) : 'Hesap'}</b><small>${ctx.user ? 'Oturum açık' : ctx.server.available ? 'Giriş / kayıt' : 'Yerel mod'}</small></span></a>`;
}

function renderTopbar() {
  const p = store.project;
  $('#projectName').value = p ? p.name : '';
  $('#projectName').disabled = !p;
  $('#btnUndo').disabled = !store.canUndo();
  $('#btnRedo').disabled = !store.canRedo();
  $('#btnSave').disabled = !p;
  const inFirm = !!(ctx.user && ctx.user.firm_id && p);
  $('#shareWrap').hidden = !inFirm;
  if (inFirm) $('#shareFirm').checked = !!p.shareWithFirm;
  $('#saveState').textContent = !p ? '' : store.dirty ? 'Kaydediliyor…' : p.serverId ? 'Sunucuda ve yerelde kayıtlı' : 'Tarayıcıda kayıtlı';
}

let lastView = null;
function render() {
  const route = ctx.route;
  const V = VIEWS[route.view];
  if (V.requiresProject !== false && !store.project) { go('projeler'); return; }
  document.body.dataset.view = route.view;
  renderNav();
  renderTopbar();
  const panel = $('#panel');
  // Odak koruma
  const active = document.activeElement;
  const focusPath = active && active.dataset && active.dataset.path;
  const focusId = active && active.id;
  const scroll = panel.scrollTop;
  // Her çizimde yeni kök: eski olay dinleyicileri eski kökle birlikte atılır (birikme olmaz)
  const root = document.createElement('div');
  root.className = 'view-root';
  root.innerHTML = V.render(ctx);
  panel.replaceChildren(root);
  if (V.mount) V.mount(ctx, root);
  if (lastView === route.view) panel.scrollTop = scroll;
  if (focusId) { const el = document.getElementById(focusId); if (el && el !== active) { el.focus(); } }
  else if (focusPath) { const el = panel.querySelector(`[data-path="${focusPath}"]`); if (el) el.focus(); }
  const stage = $('#stage');
  const hasStage = !!V.draw && (!V.hasStage || V.hasStage(ctx));
  document.body.classList.toggle('no-stage', !hasStage);
  stage.hidden = !hasStage;
  if (hasStage) drawStage(lastView !== route.view);
  renderBottom(V);
  lastView = route.view;
}

function renderBottom(V) {
  const bar = $('#bottombar');
  if (!V.bottomBar || !store.project) { bar.hidden = true; document.body.classList.remove('has-bottom'); return; }
  bar.hidden = false; document.body.classList.add('has-bottom');
  const t = ctx.route.params.tab || 'kat';
  bar.innerHTML = `
    <button class="bb ${ctx.route.view === 'metraj' ? 'active' : ''}" data-bb="ozet"><span>Σ</span>Özet ve metraj</button>
    <button class="bb" data-bb="kriter"><span>⚙</span>Kriterleri değiştir</button>
    <button class="bb" data-bb="paylas"><span>⇪</span>Paylaş</button>
    <button class="bb" data-bb="cikti"><span>⎙</span>Çıktı al</button>`;
}

/* ------------------------------------------------------------------ */
/*  Çizim alanı                                                          */
/* ------------------------------------------------------------------ */
function ensureView() {
  if (ctx.view) return ctx.view;
  const host = $('#canvas');
  ctx.view = new SvgView(host, {
    hiddenLayers: [...ctx.ui.hiddenLayers],
    onPointerDown: (e, v) => { const V = VIEWS[ctx.route.view]; return V.onPointerDown ? V.onPointerDown(ctx, e, v) : false; },
    onPointerMove: (e, v) => { const V = VIEWS[ctx.route.view]; if (V.onPointerMove) V.onPointerMove(ctx, e, v); },
    onPointerUp: (e, v) => { const V = VIEWS[ctx.route.view]; if (V.onPointerUp) V.onPointerUp(ctx, e, v); },
    onClick: (e, v) => { const V = VIEWS[ctx.route.view]; if (V.onClick) V.onClick(ctx, e, v); },
    onHover: (e, v) => { const w = v.toWorld(e.clientX, e.clientY); $('#coords').textContent = `x ${w[0].toFixed(2)}  y ${w[1].toFixed(2)} m`; },
    onView: (vb) => { const z = $('#zoomInfo'); if (z) z.textContent = `${Math.round(vb.w)} m genişlik`; },
  });
  return ctx.view;
}

function drawStage(refit = false) {
  const V = VIEWS[ctx.route.view];
  if (!V.draw || !store.project) return;
  const view = ensureView();
  if (ctx.cleanupStage) { ctx.cleanupStage(); ctx.cleanupStage = null; ctx.stagePng = null; }
  const res = V.draw(ctx, view);
  ctx.stageBounds = res && res.bounds ? res.bounds : res;
  $('#stageTitle').textContent = (res && res.title) || V.stageTitle || 'Çizim';
  renderLayerMenu();
  if (refit || !ctx.fittedFor || ctx.fittedFor !== (res && res.fitKey)) { view.fit(ctx.stageBounds); ctx.fittedFor = res && res.fitKey; }
}

function renderLayerMenu() {
  const m = $('#layerMenu');
  if (!ctx.view) return;
  m.innerHTML = ctx.view.layerList().map((l) => `<label class="layer-item"><input type="checkbox" data-layer="${l.name}" ${l.visible ? 'checked' : ''}> ${esc(l.label)}</label>`).join('') || '<div class="muted">Katman yok</div>';
}

/* ------------------------------------------------------------------ */
/*  Ortak olaylar                                                        */
/* ------------------------------------------------------------------ */
function parseValue(el) {
  if (el.type === 'number') { const s = el.value.trim().replace(',', '.'); if (s === '') return null; const n = Number(s); return Number.isFinite(n) ? n : null; }
  return el.value.trim() === '' ? null : el.value;
}

function bindGlobal() {
  const panel = $('#panel');
  // Kaynaklı alan düzenleme
  on(panel, 'change', '[data-kind="field"]', (e, el) => {
    const path = el.dataset.path;
    const v = parseValue(el);
    store.update((d) => setPath(d, path, userEdit(getPath(d, path), v)), { label: 'alan: ' + path });
  });
  on(panel, 'click', '[data-confirm]', (e, el) => {
    const path = el.dataset.confirm;
    store.update((d) => setPath(d, path, confirmField(getPath(d, path))), { label: 'teyit' });
    toast('Değer teyit edildi.', 'ok', 1800);
  });
  on(panel, 'click', '[data-alt]', (e, el) => {
    const path = el.dataset.path;
    const raw = el.dataset.alt;
    const v = isNaN(Number(raw)) ? raw : Number(raw);
    store.update((d) => { const f = getPath(d, path); setPath(d, path, { ...f, v, st: 'verified', src: 'doc', alternatives: undefined, chosenFromConflict: true }); });
  });
  // Üst çubuk
  $('#projectName').addEventListener('change', (e) => store.update((d) => { d.name = e.target.value.trim() || 'Adsız proje'; }));
  $('#btnUndo').addEventListener('click', () => store.undo());
  $('#btnRedo').addEventListener('click', () => store.redo());
  $('#btnSave').addEventListener('click', () => saveToServer());
  $('#shareFirm').addEventListener('change', (e) => { store.update((d) => { d.shareWithFirm = e.target.checked; }, { label: 'paylaşım' }); saveToServer(); });
  $('#exportDxf').addEventListener('click', async () => {
    if (!ctx.view || ctx.stagePng) { toast('DXF yalnızca 2D çizimler için alınabilir.', 'warn'); return; }
    const [{ svgToDxf }, { layerFor }] = await Promise.all([import('./ui/dxf.js'), import('./core/dijital.js')]);
    download(`${slug(store.project.name)}-${ctx.route.view}.dxf`, svgToDxf(ctx.view.svg, { layer: layerFor }), 'application/dxf');
  });
  document.addEventListener('keydown', (e) => {
    const mod = e.ctrlKey || e.metaKey;
    if (!mod) return;
    const tag = (e.target.tagName || '').toLowerCase();
    if (e.key.toLowerCase() === 'z' && !e.shiftKey && tag !== 'input' && tag !== 'textarea') { e.preventDefault(); store.undo(); }
    if ((e.key.toLowerCase() === 'y' || (e.key.toLowerCase() === 'z' && e.shiftKey)) && tag !== 'input' && tag !== 'textarea') { e.preventDefault(); store.redo(); }
    if (e.key.toLowerCase() === 's') { e.preventDefault(); saveToServer(); }
  });
  $('#menuToggle').addEventListener('click', () => document.body.classList.toggle('nav-open'));
  $('#nav').addEventListener('click', (e) => { if (e.target.closest('.nav-item')) document.body.classList.remove('nav-open'); });
  // Çizim araç çubuğu
  $('#zoomIn').addEventListener('click', () => ensureView().zoomCenter(1 / 1.3));
  $('#zoomOut').addEventListener('click', () => ensureView().zoomCenter(1.3));
  $('#zoomFit').addEventListener('click', () => ensureView().fit(ctx.stageBounds));
  $('#fullBtn').addEventListener('click', () => {
    document.body.classList.toggle('stage-full');
    setTimeout(() => { if (ctx.view) ctx.view.fit(ctx.stageBounds); if (ctx.v3) ctx.v3.resize(); }, 60);
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && document.body.classList.contains('stage-full')) $('#fullBtn').click(); });
  $('#layersBtn').addEventListener('click', (e) => { e.stopPropagation(); $('#layerMenu').classList.toggle('open'); });
  document.addEventListener('click', (e) => { if (!e.target.closest('#layerMenu') && !e.target.closest('#layersBtn')) $('#layerMenu').classList.remove('open'); });
  $('#layerMenu').addEventListener('change', (e) => {
    const n = e.target.dataset.layer;
    if (!n) return;
    if (e.target.checked) ctx.ui.hiddenLayers.delete(n); else ctx.ui.hiddenLayers.add(n);
    ensureView().setLayerVisible(n, e.target.checked);
  });
  $('#exportSvg').addEventListener('click', () => {
    if (!ctx.view) return;
    download(`${slug(store.project.name)}-${ctx.route.view}.svg`, ctx.view.exportSVG(ctx.stageBounds), 'image/svg+xml');
  });
  $('#exportPng').addEventListener('click', async () => {
    if (!ctx.view) return;
    const blob = ctx.stagePng ? await ctx.stagePng() : await ctx.view.exportPNG(ctx.stageBounds, 40);
    download(`${slug(store.project.name)}-${ctx.route.view}.png`, blob, 'image/png');
  });
  // Alt menü
  $('#bottombar').addEventListener('click', (e) => {
    const b = e.target.closest('[data-bb]');
    if (!b) return;
    const k = b.dataset.bb;
    if (k === 'ozet') go('metraj');
    if (k === 'kriter') go('kurgu');
    if (k === 'paylas') Results.share(ctx);
    if (k === 'cikti') go('rapor');
  });
}

export async function saveToServer() {
  const p = store.project;
  if (!p) return;
  store.saveLocal();
  if (!ctx.user) { toast('Proje tarayıcıda kaydedildi. Sunucuya kaydetmek için giriş yapınız.', 'info'); return; }
  try {
    const res = await api.saveProject(p);
    if (res.id && res.id !== p.serverId) store.update((d) => { d.serverId = res.id; }, { record: false });
    toast('Proje sunucuya kaydedildi.', 'ok');
  } catch (e) { toast('Sunucuya kaydedilemedi: ' + e.message, 'error'); }
}

export function openProject(project) {
  store.load(project);
  store.saveLocal();
  ctx.fittedFor = null;
  go(project.parcel.points.length >= 3 ? 'imar' : 'belge');
}
export function createProject(name) { openProject(newProject(name)); }
ctx.openProject = openProject;
ctx.createProject = createProject;
ctx.saveToServer = saveToServer;

/* ------------------------------------------------------------------ */
async function boot() {
  const base = document.querySelector('meta[name="app-base"]').content;
  try { await loadRules(base + 'rules/rules-tr.json'); }
  catch (e) { $('#panel').innerHTML = `<div class="fatal">Mevzuat parametreleri yüklenemedi: ${esc(e.message)}</div>`; return; }
  bindGlobal();
  initFab();
  store.subscribe((p, reason) => {
    if (reason === 'saved-local') { renderTopbar(); return; }
    render();
  });
  // Sunucu durumu (isteğe bağlı)
  try {
    const hres = await api.health();
    ctx.server = { available: true, configured: !!hres.db };
    if (hres.db) { try { const me = await api.me(); ctx.user = me.user; } catch { /* oturum yok */ } }
  } catch { ctx.server = { available: false, configured: false }; }
  // Son açık proje
  const lastId = localStorage.getItem('ayazstudio.last');
  if (lastId) { const lp = loadLocal(lastId); if (lp) store.load(lp); }
  store.subscribe((p) => { if (p) localStorage.setItem('ayazstudio.last', p.id); });
  window.addEventListener('hashchange', () => { ctx.route = parseHash(); render(); });
  ctx.route = parseHash();
  if (!location.hash) { go(store.project ? 'imar' : 'projeler'); return; }
  render();
  if (!listLocal().length && !store.project) { /* ilk kullanım */ }
}

boot();

// PWA: çevrimdışı çalışma ve ana ekrana ekleme (yalnızca HTTPS veya localhost)
if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  const base = document.querySelector('meta[name="app-base"]').content;
  navigator.serviceWorker.register(base + 'sw.js', { scope: base }).catch(() => {});
}
