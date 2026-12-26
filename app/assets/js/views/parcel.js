import * as G from '../core/geometry.js';
import { parseCoordinateText } from '../core/geoimport.js';
import { deriveEdgeRoles, ROLE_LABEL } from '../core/zoning.js';
import { esc, fmt, toast } from '../ui/dom.js';
import { drawSite } from '../ui/draw.js';
import { sectionHead, fieldInput, chip } from './common.js';
import { rulesFor } from '../engine.js';

export const stageTitle = 'Parsel planı';
const METHODS = [
  ['rect', 'Dikdörtgen'], ['traverse', 'Kenar + açı'], ['tri', 'Üçgen (3 kenar)'], ['quad', 'Dörtgen + köşegen'], ['coords', 'Koordinat listesi'], ['draw', 'Çizerek işaretle'],
];
let draft = []; // çizim modunda henüz kapanmamış noktalar
let dragging = null;
let snap = true;

/** Yönteme göre girdilerden poligon üretir */
export function buildFromInput(p) {
  const i = p.parcel.input;
  switch (p.parcel.method) {
    case 'rect': {
      const w = Number(i.rect.w), d = Number(i.rect.d);
      if (!(w > 0 && d > 0)) return { points: null, issues: ['Cephe ve derinlik pozitif olmalıdır.'] };
      return { points: G.rectangle(w, d), issues: [] };
    }
    case 'traverse': {
      const r = G.polygonFromTraverse(i.traverse.lengths.map(Number), i.traverse.angles.map((a) => (a === '' || a === null ? null : Number(a))), { adjust: !!i.traverse.adjust });
      const tol = rulesFor(p).get('traverse.closureTolerance');
      const issues = [...r.issues];
      if (r.points && r.closureError > tol && !r.adjusted) issues.push(`Kapanma hatası ${fmt(r.closureError, 3)} m (tolerans ${fmt(tol, 2)} m): girilen kenar ve açılar poligonu kapatmıyor. Ölçüleri kontrol edin veya “kapanma hatasını dağıt” seçeneğini kullanın.`);
      if (r.angularMisclosure !== null && Math.abs(r.angularMisclosure) > 0.01) issues.push(`Açı toplamı ${fmt(r.angularMisclosure, 3)}° hatalı (beklenen ${(i.traverse.lengths.length - 2) * 180}°).`);
      return { ...r, issues };
    }
    case 'tri': return G.triangleFromSides(Number(i.tri.a), Number(i.tri.b), Number(i.tri.c));
    case 'quad': return G.quadFromSidesAndDiagonal(Number(i.quad.a), Number(i.quad.b), Number(i.quad.c), Number(i.quad.d), Number(i.quad.diag));
    case 'coords': {
      const r = parseCoordinateText(i.coordText, i.coordOrder === 'XY' ? 'XY' : 'YX');
      return { points: r.points, issues: r.errors };
    }
    case 'draw': return { points: p.parcel.points.length >= 3 ? p.parcel.points : null, issues: [] };
    default: return { points: null, issues: [] };
  }
}

export function render(ctx) {
  const p = ctx.p;
  const m = p.parcel.method;
  const pts = p.parcel.points;
  const valid = pts.length >= 3 ? G.validatePolygon(pts) : { valid: false, issues: [] };
  const built = m === 'draw' ? { issues: [] } : buildFromInput(p);
  const shape = pts.length >= 3 ? G.classifyShape(pts) : null;
  const A = pts.length >= 3 ? G.area(pts) : null;
  const roles = pts.length >= 3 ? deriveEdgeRoles(pts, p.parcel.frontEdges) : [];
  const E = pts.length >= 3 ? G.edges(pts) : [];
  const angs = pts.length >= 3 ? G.interiorAngles(pts) : [];
  const docA = p.parcel.docArea && p.parcel.docArea.v;
  const diff = A && docA ? A - docA : null;
  const i = p.parcel.input;
  return `
  ${sectionHead('Parsel geometrisi', 'Parsel biçimi baştan dikdörtgen kabul edilmez. Belgeden okunan koordinatları kullanın veya ölçülerinizi girin. Tüm koordinatlar metre tabanlı yerel sistemde saklanır.')}
  ${p.parcel.source ? `<div class="info-band">Geometri kaynağı: <b>${esc(p.parcel.source)}</b></div>` : ''}
  <div class="tabs" role="tablist">${METHODS.map(([k, l]) => `<button role="tab" class="tab ${m === k ? 'active' : ''}" data-method="${k}">${l}</button>`).join('')}</div>
  <div class="method">
    ${m === 'rect' ? `<div class="grid2">
      <label class="lbl">Cephe genişliği (m)<input class="inp" type="number" step="0.01" data-in="rect.w" value="${esc(i.rect.w)}"></label>
      <label class="lbl">Derinlik (m)<input class="inp" type="number" step="0.01" data-in="rect.d" value="${esc(i.rect.d)}"></label></div>
      <p class="hint">Yalnızca dik açılı parseller için. Açılar 90° değilse “Kenar + açı” veya “Koordinat listesi” kullanın.</p>` : ''}
    ${m === 'traverse' ? `<p class="hint">Kenarları sırasıyla (saat yönü tersine) girin. K(i) iç açısı, kenar i−1 ile kenar i arasındaki açıdır. K1 açısı boş bırakılabilir (kapanmadan hesaplanır). <b>Yalnızca kenar uzunluklarıyla geometri kesin olarak oluşturulamaz.</b></p>
      <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kenar</th><th>Uzunluk (m)</th><th>Başlangıç köşesi iç açısı (°)</th><th></th></tr></thead><tbody>
      ${i.traverse.lengths.map((L, k) => `<tr><td>${k + 1} (K${k + 1}→K${((k + 1) % i.traverse.lengths.length) + 1})</td><td><input class="inp" type="number" step="0.01" data-tr="len" data-k="${k}" value="${esc(L)}"></td><td><input class="inp" type="number" step="0.0001" data-tr="ang" data-k="${k}" value="${i.traverse.angles[k] === null || i.traverse.angles[k] === undefined ? '' : esc(i.traverse.angles[k])}" placeholder="${k === 0 ? 'boş bırakılabilir' : ''}"></td><td>${i.traverse.lengths.length > 3 ? `<button class="icon-btn" data-trdel="${k}" title="Kenarı sil">✕</button>` : ''}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="row-between"><button class="btn btn-sm" data-tradd>+ Kenar ekle</button><label class="chk"><input type="checkbox" data-in="traverse.adjust" ${i.traverse.adjust ? 'checked' : ''}> Kapanma hatasını pusula yöntemiyle dağıt</label></div>` : ''}
    ${m === 'tri' ? `<div class="grid3">
      <label class="lbl">Kenar 1: K1–K2 (m)<input class="inp" type="number" step="0.01" data-in="tri.a" value="${esc(i.tri.a)}"></label>
      <label class="lbl">Kenar 2: K2–K3 (m)<input class="inp" type="number" step="0.01" data-in="tri.b" value="${esc(i.tri.b)}"></label>
      <label class="lbl">Kenar 3: K3–K1 (m)<input class="inp" type="number" step="0.01" data-in="tri.c" value="${esc(i.tri.c)}"></label></div>` : ''}
    ${m === 'quad' ? `<div class="grid3">
      <label class="lbl">K1–K2 (m)<input class="inp" type="number" step="0.01" data-in="quad.a" value="${esc(i.quad.a)}"></label>
      <label class="lbl">K2–K3 (m)<input class="inp" type="number" step="0.01" data-in="quad.b" value="${esc(i.quad.b)}"></label>
      <label class="lbl">K3–K4 (m)<input class="inp" type="number" step="0.01" data-in="quad.c" value="${esc(i.quad.c)}"></label>
      <label class="lbl">K4–K1 (m)<input class="inp" type="number" step="0.01" data-in="quad.d" value="${esc(i.quad.d)}"></label>
      <label class="lbl">Köşegen K1–K3 (m)<input class="inp" type="number" step="0.01" data-in="quad.diag" value="${esc(i.quad.diag)}"></label></div>
      <p class="hint">Dört kenar tek başına dörtgeni belirlemez; bir köşegen ölçüsü gereklidir.</p>` : ''}
    ${m === 'coords' ? `<label class="lbl"><span>Köşe koordinatları (her satıra bir nokta: <code>no Y X</code>)</span>
      <textarea class="inp mono" rows="7" data-in="coordText" placeholder="1 412000.00 4520000.00&#10;2 412025.00 4520000.00&#10;…">${esc(i.coordText)}</textarea></label>
      <div class="row-between"><label class="lbl inline">Sütun sırası <select class="inp" data-in="coordOrder">
        <option value="YX" ${i.coordOrder !== 'XY' ? 'selected' : ''}>Y (doğu) X (kuzey) – kadastro</option>
        <option value="XY" ${i.coordOrder === 'XY' ? 'selected' : ''}>X (kuzey) Y (doğu)</option></select></label></div>
      <p class="hint">ITRF96 / ED50 düzlem koordinatları veya yerel metre koordinatları kabul edilir. Coğrafi (enlem/boylam) veri için GeoJSON/KML dosyasını <a href="#/belge">belge aktarımı</a> ekranından yükleyin.</p>` : ''}
    ${m === 'draw' ? `<p class="hint">Çizim alanında boş bir noktaya tıklayarak köşeleri sırayla ekleyin; ilk noktaya tıklayarak kapatın. Köşeleri sürükleyerek taşıyabilirsiniz. Izgara: 1 m.</p>
      <div class="row-between"><label class="chk"><input type="checkbox" id="snapChk" ${snap ? 'checked' : ''}> 10 cm'e yapıştır</label>
      <div><button class="btn btn-sm" id="btnDraftUndo" ${draft.length ? '' : 'disabled'}>Son noktayı sil</button> <button class="btn btn-sm" id="btnDraftClose" ${draft.length >= 3 ? '' : 'disabled'}>Poligonu kapat</button> <button class="btn btn-sm btn-danger-ghost" id="btnDraftReset">Temizle</button></div></div>
      ${draft.length ? `<div class="muted">${draft.length} nokta işaretlendi.</div>` : ''}` : ''}
    ${built.issues && built.issues.length ? `<ul class="notes">${built.issues.map((t) => `<li class="note note-warn"><span class="note-ic">⚠</span><span>${esc(t)}</span></li>`).join('')}</ul>` : ''}
    ${built.closureError !== undefined && built.points ? `<div class="muted">Kapanma hatası: ${fmt(built.closureError, 3)} m (1/${built.closureRatio > 0 ? fmt(1 / built.closureRatio, 0) : '∞'})${built.adjusted ? ' – dağıtıldı' : ''}</div>` : ''}
  </div>

  ${pts.length >= 3 ? `
  <div class="stats">
    <div class="stat"><span>Parsel alanı</span><b>${fmt(A)} m²</b><small>Hesaplandı</small></div>
    <div class="stat"><span>Çevre</span><b>${fmt(G.perimeter(pts))} m</b></div>
    <div class="stat"><span>Biçim</span><b class="sm">${esc(shape.label)}</b></div>
    <div class="stat"><span>Köşe</span><b>${pts.length}</b></div>
  </div>
  ${valid.valid ? '' : `<ul class="notes">${valid.issues.map((t) => `<li class="note note-error"><span class="note-ic">⛔</span><span>${esc(t)}</span></li>`).join('')}</ul>`}
  ${fieldInput('parcel.docArea', p.parcel.docArea, { label: 'Belgedeki (tapu/çap) parsel alanı', unit: 'm²', step: '0.01', hint: diff !== null ? `Geometrik alan ile fark: <b class="${Math.abs(diff) / docA > rulesFor(p).get('parcel.areaToleranceRatio') ? 'bad-t' : 'ok-t'}">${fmt(diff)} m² (%${fmt((Math.abs(diff) / docA) * 100, 2)})</b>. Hesaplarda geometrik alan kullanılır.` : 'Karşılaştırma için belgedeki alanı girin (isteğe bağlı).' })}

  <h3 class="h3">Kenarlar ve cephe yönü</h3>
  <p class="hint">Yola bakan kenar(lar)ı <b>“Ön”</b> olarak işaretleyin; köşe parsellerde birden fazla ön kenar seçilebilir. Diğer kenarların yan/arka rolü otomatik belirlenir. Çizimde bir kenara tıklayarak da seçebilirsiniz.</p>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Kenar</th><th>Uzunluk</th><th>Ön (yol)</th><th>Rol</th><th>Komşuluk</th></tr></thead><tbody>
  ${E.map((e, k) => `<tr class="${roles[k] === 'front' ? 'hl' : ''}"><td>${k + 1}: K${k + 1}–K${((k + 1) % pts.length) + 1}</td><td>${fmt(e.length)} m</td><td><input type="checkbox" data-front="${k}" ${p.parcel.frontEdges.includes(k) ? 'checked' : ''} aria-label="Kenar ${k + 1} ön cephe"></td><td>${ROLE_LABEL[roles[k]]}</td><td>${roles[k] === 'front' ? 'Yol' : `<select data-etype="${k}" aria-label="Kenar ${k + 1} komşuluk türü"><option value="">Komşu parsel</option><option value="kamusal" ${(p.parcel.edgeTypes || {})[k] === 'kamusal' ? 'selected' : ''}>Kamusal alan (park, yeşil)</option></select>`}</td></tr>`).join('')}
  </tbody></table></div>
  <p class="hint">Kamusal alana komşu kenarda ön bahçe mesafesi uygulanır (PAİY m.23/1-a).</p>
  <details class="box"><summary>Köşe koordinatları ve iç açılar</summary>
    <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Köşe</th><th>x (m)</th><th>y (m)</th><th>İç açı</th></tr></thead><tbody>
    ${pts.map((q, k) => `<tr><td>K${k + 1}</td><td>${fmt(q[0], 3)}</td><td>${fmt(q[1], 3)}</td><td>${fmt(angs[k], 2)}°</td></tr>`).join('')}</tbody></table></div>
  </details>
  <div class="row-end"><a class="btn btn-primary" href="#/imar">İmar hesabına geç →</a></div>` : `<div class="empty">Henüz geçerli bir parsel geometrisi yok.</div>`}`;
}

function applyBuilt(ctx) {
  const r = buildFromInput(ctx.p);
  ctx.store.update((d) => {
    if (r.points && r.points.length >= 3) {
      const changedCount = d.parcel.points.length !== r.points.length;
      d.parcel.points = r.points.map((q) => [Math.round(q[0] * 1e4) / 1e4, Math.round(q[1] * 1e4) / 1e4]);
      if (changedCount) { d.parcel.frontEdges = [0]; d.parcel.edgeOverrides = {}; d.parcel.edgeTypes = {}; }
      if (d.parcel.method !== 'coords') d.parcel.source = 'Elle girilen ölçüler';
      else if (!d.parcel.source) d.parcel.source = 'Koordinat listesi (elle)';
    } else if (d.parcel.method !== 'draw') {
      d.parcel.points = [];
    }
  }, { label: 'parsel' });
}

export function mount(ctx, el) {
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.dataset.method) {
      const m = t.dataset.method;
      draft = [];
      ctx.store.update((d) => { d.parcel.method = m; }, { label: 'yöntem' });
      if (m !== 'draw') applyBuilt(ctx);
    }
    if (t.dataset.tradd !== undefined) { ctx.store.update((d) => { d.parcel.input.traverse.lengths.push(10); d.parcel.input.traverse.angles.push(null); }); applyBuilt(ctx); }
    if (t.dataset.trdel !== undefined) { const k = +t.dataset.trdel; ctx.store.update((d) => { d.parcel.input.traverse.lengths.splice(k, 1); d.parcel.input.traverse.angles.splice(k, 1); }); applyBuilt(ctx); }
    if (t.id === 'btnDraftUndo') { draft.pop(); ctx.rerender(); }
    if (t.id === 'btnDraftReset') { draft = []; ctx.store.update((d) => { d.parcel.points = []; }); ctx.rerender(); }
    if (t.id === 'btnDraftClose') closeDraft(ctx);
  });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.in) {
      const path = t.dataset.in.split('.');
      const v = t.type === 'checkbox' ? t.checked : t.type === 'number' ? (t.value === '' ? '' : Number(t.value)) : t.value;
      ctx.store.update((d) => { let o = d.parcel.input; for (let k = 0; k < path.length - 1; k++) o = o[path[k]]; o[path[path.length - 1]] = v; }, { label: 'ölçü' });
      applyBuilt(ctx);
    }
    if (t.dataset.tr) {
      const k = +t.dataset.k;
      const v = t.value === '' ? null : Number(t.value);
      ctx.store.update((d) => { (t.dataset.tr === 'len' ? d.parcel.input.traverse.lengths : d.parcel.input.traverse.angles)[k] = v; }, { label: 'ölçü' });
      applyBuilt(ctx);
    }
    if (t.dataset.front !== undefined) toggleFront(ctx, +t.dataset.front, t.checked);
    if (t.dataset.etype !== undefined) ctx.store.update((d) => { const m = { ...(d.parcel.edgeTypes || {}) }; if (t.value === 'kamusal') m[t.dataset.etype] = 'kamusal'; else delete m[t.dataset.etype]; d.parcel.edgeTypes = m; }, { label: 'komşuluk' });
    if (t.id === 'snapChk') snap = t.checked;
  });
}

function toggleFront(ctx, k, on) {
  ctx.store.update((d) => {
    const s = new Set(d.parcel.frontEdges);
    if (on) s.add(k); else s.delete(k);
    if (!s.size) { toast('En az bir ön (yol) kenarı seçili olmalıdır.', 'warn'); return; }
    d.parcel.frontEdges = [...s].sort((a, b) => a - b);
  }, { label: 'ön kenar' });
}

function closeDraft(ctx) {
  if (draft.length < 3) return;
  const v = G.validatePolygon(draft);
  if (!v.valid) { toast(v.issues[0], 'error'); return; }
  const pts = draft.map((q) => [q[0], q[1]]);
  draft = [];
  ctx.store.update((d) => { d.parcel.points = pts; d.parcel.method = 'draw'; d.parcel.source = 'Çizim ekranında işaretlendi'; d.parcel.frontEdges = [0]; d.parcel.edgeOverrides = {}; d.parcel.edgeTypes = {}; }, { label: 'çizim' });
}

export function draw(ctx, v) {
  const p = ctx.p;
  const pts = p.parcel.points;
  const roles = pts.length >= 3 ? deriveEdgeRoles(pts, p.parcel.frontEdges) : null;
  const b = drawSite(v, { points: pts, roles, interactive: true, draft: p.parcel.method === 'draw' && pts.length < 3 ? draft : null });
  return { bounds: b, title: 'Parsel planı – kenara tıklayarak ön cepheyi seçin', fitKey: 'parsel:' + pts.length + ':' + p.parcel.method };
}

const sn = (q) => (snap ? [Math.round(q[0] * 10) / 10, Math.round(q[1] * 10) / 10] : q);

export function onPointerDown(ctx, e, v) {
  const vx = e.target.closest && e.target.closest('[data-vertex]');
  const p = ctx.p;
  if (vx) {
    const k = +vx.dataset.vertex;
    if (p.parcel.method === 'draw' && p.parcel.points.length < 3) {
      if (k === 0 && draft.length >= 3) { closeDraft(ctx); return true; }
      dragging = { draft: true, k };
      return true;
    }
    dragging = { k, start: JSON.stringify(p.parcel.points) };
    return true;
  }
  return false;
}
export function onPointerMove(ctx, e, v) {
  if (!dragging) return;
  const w = sn(v.toWorld(e.clientX, e.clientY));
  if (dragging.draft) { draft[dragging.k] = w; ctx.redraw(); return; }
  // Sürükleme sırasında geçmişe kaydetmeden canlı güncelle
  ctx.store.update((d) => { d.parcel.points[dragging.k] = w; }, { record: false, label: 'sürükle' });
}
export function onPointerUp(ctx) {
  if (!dragging) return;
  if (!dragging.draft && dragging.start) {
    const before = dragging.start;
    const pts = ctx.p.parcel.points;
    const valid = G.validatePolygon(pts);
    // Geri alma kaydı: sürükleme öncesi durum
    ctx.store.past.push(JSON.stringify({ ...ctx.p, parcel: { ...ctx.p.parcel, points: JSON.parse(before) } }));
    ctx.store.future = [];
    ctx.store.update((d) => { d.parcel.method = 'draw'; d.parcel.source = 'Çizim ekranında düzenlendi'; d.parcel.input.coordText = pts.map((q, i) => `${i + 1} ${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join('\n'); }, { record: false });
    if (!valid.valid) toast(valid.issues[0], 'warn');
  }
  dragging = null;
}
export function onClick(ctx, e, v) {
  const edge = e.target.closest && e.target.closest('[data-edge]');
  const p = ctx.p;
  if (edge && p.parcel.points.length >= 3) {
    const k = +edge.dataset.edge;
    const isFront = p.parcel.frontEdges.includes(k);
    if (e.shiftKey || e.ctrlKey || e.metaKey) toggleFront(ctx, k, !isFront);
    else ctx.store.update((d) => { d.parcel.frontEdges = [k]; }, { label: 'ön kenar' });
    return;
  }
  if (p.parcel.method === 'draw' && p.parcel.points.length < 3) {
    draft.push(sn(v.toWorld(e.clientX, e.clientY)));
    ctx.rerender();
  }
}
void chip;
