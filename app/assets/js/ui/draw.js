/**
 * Teknik çizim üreticileri: parsel / vaziyet planı ve kat planı.
 * Tüm ölçüler metre; çizimler hesaplanan geometrinin birebir karşılığıdır.
 */
import * as G from '../core/geometry.js';
import { ROLE_LABEL } from '../core/zoning.js';
import { fmt } from './dom.js';

export const TYPE_COLOR = {
  '1+0': '#e7edf8', '1+1': '#dce9f7', '2+1': '#d9efe5', '3+1': '#f5ecd6', '4+1': '#f4dfe2', '5+1': '#e7e0f4', 'dükkan': '#fbe6cf',
};
const NAVY = '#13233f', ACCENT = '#c8a25a', RED = '#c0392b';

export function boundsOf(pts) { const b = G.bbox(pts); return { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY }; }

function grid(v, b, step) {
  const L = v.layer('grid', 'Izgara');
  const x0 = Math.floor((b.minX - 20) / step) * step, x1 = Math.ceil((b.maxX + 20) / step) * step;
  const y0 = Math.floor((b.minY - 20) / step) * step, y1 = Math.ceil((b.maxY + 20) / step) * step;
  for (let x = x0; x <= x1; x += step) v.line(L, [x, y0], [x, y1], { stroke: '#e3e8f0', 'stroke-width': x % (step * 5) === 0 ? 0.9 : 0.5 });
  for (let y = y0; y <= y1; y += step) v.line(L, [x0, y], [x1, y], { stroke: '#e3e8f0', 'stroke-width': y % (step * 5) === 0 ? 0.9 : 0.5 });
}

function northArrow(v, b, northDeg = 0) {
  const L = v.layer('kuzey', 'Kuzey oku');
  const s = Math.max(1.5, Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.05);
  const c = [b.maxX + s * 1.6, b.maxY - s];
  const an = (-northDeg * Math.PI) / 180, R = (x, y) => [c[0] + x * Math.cos(an) - y * Math.sin(an), c[1] + x * Math.sin(an) + y * Math.cos(an)];
  v.poly(L, [R(0, s), R(s * 0.4, -s * 0.6), R(0, -s * 0.3), R(-s * 0.4, -s * 0.6)], { fill: NAVY, stroke: 'none' });
  v.text(L, R(0, s * 1.45), 'K', { 'font-size': s * 0.6, fill: NAVY, 'font-weight': 700 });
}

/**
 * Parsel / vaziyet planı
 * opts: { points, roles, edgeSetbacks, buildablePolygons, footprint (world pts), frontEdges, highlightEdge, interactive, showGrid, angles }
 */
export function drawSite(v, o) {
  v.clear();
  const pts = o.points || [];
  if (pts.length < 3) {
    if (o.draft && o.draft.length) {
      const b = boundsOf(o.draft.length > 1 ? o.draft : [[o.draft[0][0] - 10, o.draft[0][1] - 10], [o.draft[0][0] + 10, o.draft[0][1] + 10]]);
      grid(v, { minX: -30, minY: -30, maxX: 60, maxY: 60 }, 1);
      drawDraft(v, o.draft);
      return { minX: Math.min(b.minX, -5), minY: Math.min(b.minY, -5), maxX: Math.max(b.maxX, 40), maxY: Math.max(b.maxY, 40) };
    }
    grid(v, { minX: -30, minY: -30, maxX: 60, maxY: 60 }, 1);
    return { minX: -5, minY: -5, maxX: 40, maxY: 40 };
  }
  const b = boundsOf(pts);
  const size = Math.max(b.maxX - b.minX, b.maxY - b.minY);
  const fs = Math.max(0.35, size / 45);
  if (o.showGrid !== false) grid(v, b, size > 200 ? 10 : 1);
  const ccw = G.isCCW(pts);
  const E = G.edges(pts);

  // Parsel
  const LP = v.layer('parsel', 'Parsel sınırı');
  v.poly(LP, pts, { fill: '#f6f3ea', stroke: NAVY, 'stroke-width': 2.2, 'stroke-linejoin': 'round' });
  // Kenarlar (tıklanabilir) + rol etiketi
  E.forEach((e, i) => {
    const role = o.roles ? o.roles[i] : null;
    const isFront = role === 'front';
    v.line(LP, e.a, e.b, { stroke: isFront ? ACCENT : NAVY, 'stroke-width': isFront ? 5 : 2.2, 'stroke-linecap': 'round', 'data-edge': i, class: o.interactive ? 'hit-edge' : '' });
    if (o.interactive) v.line(LP, e.a, e.b, { stroke: 'transparent', 'stroke-width': 18, 'data-edge': i, class: 'hit-edge', 'data-ui': '1' });
  });
  // Çekme / yapı yaklaşma sınırı
  if (o.buildablePolygons && o.buildablePolygons.length) {
    const LC = v.layer('cekme', 'Yapı yaklaşma sınırı');
    for (const bp of o.buildablePolygons) v.poly(LC, bp, { fill: 'rgba(192,57,43,0.05)', stroke: RED, 'stroke-width': 1.4, 'stroke-dasharray': '6 4' });
  }
  // Bina oturumu
  if (o.footprint) {
    const LO = v.layer('oturum', 'Bina oturumu');
    v.poly(LO, o.footprint, { fill: 'rgba(19,35,63,0.82)', stroke: NAVY, 'stroke-width': 2 });
    const c = G.centroid(o.footprint);
    const fe = G.edges(o.footprint);
    v.text(LO, c, 'BİNA OTURUMU', { 'font-size': fs * 0.9, fill: '#fff', 'font-weight': 700, 'letter-spacing': fs * 0.05 });
    v.text(LO, [c[0], c[1] - fs * 1.3], `${fmt(fe[0].length)} × ${fmt(fe[1].length)} m`, { 'font-size': fs * 0.8, fill: '#e9d9b4' });
    v.text(LO, [c[0], c[1] - fs * 2.4], `${fmt(G.area(o.footprint))} m²`, { 'font-size': fs * 0.8, fill: '#e9d9b4' });
  }
  // Ölçüler
  const LD = v.layer('olcu', 'Ölçüler');
  E.forEach((e, i) => {
    const off = (ccw ? -1 : 1) * fs * 2.2;
    v.dim(LD, e.a, e.b, off, `${fmt(e.length)} m`, fs * 0.85);
  });
  if (o.buildablePolygons && o.edgeSetbacks && o.roles) {
    // Çekme mesafesi okları: her kenarın ortasından içeri
    E.forEach((e, i) => {
      const d = o.edgeSetbacks[i];
      if (!(d > 0)) return;
      const n = ccw ? G.leftNormal(e.dir) : G.mul(G.leftNormal(e.dir), -1);
      const a = e.mid, bb = G.add(e.mid, G.mul(n, d));
      v.line(LD, a, bb, { stroke: RED, 'stroke-width': 1, 'marker-end': '' });
      const mid = G.add(e.mid, G.mul(n, d / 2));
      v.text(LD, G.add(mid, G.mul(e.dir, fs * 0.9)), `${fmt(d, 2)}`, { 'font-size': fs * 0.75, fill: RED, 'font-weight': 600 });
    });
  }
  // Köşe numaraları ve rol etiketleri
  const LE = v.layer('etiket', 'Etiketler');
  const angs = G.interiorAngles(pts);
  const cen = G.centroid(pts);
  pts.forEach((p, i) => {
    v.circle(LE, p, fs * 0.42, { fill: '#fff', stroke: NAVY, 'stroke-width': 0.08 * fs, 'data-vertex': i, class: o.interactive ? 'hit-vertex' : '' });
    const dir = G.norm(G.sub(p, cen));
    v.text(LE, G.add(p, G.mul(dir, fs * 1.4)), `K${i + 1}`, { 'font-size': fs * 0.85, fill: NAVY, 'font-weight': 700 });
    if (o.showAngles !== false) v.text(LE, G.add(p, G.mul(dir, -fs * 1.5)), `${fmt(angs[i], 1)}°`, { 'font-size': fs * 0.65, fill: '#6b7a93' });
  });
  if (o.roles) E.forEach((e, i) => {
    const n = ccw ? G.leftNormal(e.dir) : G.mul(G.leftNormal(e.dir), -1);
    const pos = G.add(e.mid, G.mul(n, fs * 1.2 + (o.edgeSetbacks ? 0 : 0)));
    const ang = (Math.atan2(e.dir[1], e.dir[0]) * 180) / Math.PI;
    const a2 = ang > 90 || ang < -90 ? ang + 180 : ang;
    v.text(LE, G.add(pos, G.mul(e.dir, -Math.min(e.length * 0.3, fs * 4))), `${i + 1} · ${ROLE_LABEL[o.roles[i]] || ''}`, { 'font-size': fs * 0.7, fill: o.roles[i] === 'front' ? '#8a6a2a' : '#5b6b85', rotate: a2, 'font-weight': 600 });
  });
  northArrow(v, b, o.north || 0);
  const pad = fs * 4;
  return { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad * 1.8, maxY: b.maxY + pad };
}

function drawDraft(v, pts) {
  const L = v.layer('parsel', 'Parsel sınırı');
  if (pts.length > 1) v.polyline(L, pts, { stroke: NAVY, 'stroke-width': 2, 'stroke-dasharray': '5 3' });
  pts.forEach((p, i) => { v.circle(L, p, 0.35, { fill: i === 0 ? ACCENT : '#fff', stroke: NAVY, 'stroke-width': 0.08, 'data-vertex': i, class: 'hit-vertex' }); v.text(L, [p[0] + 0.9, p[1] + 0.9], `K${i + 1}`, { 'font-size': 0.6, fill: NAVY, 'font-weight': 700 }); });
}

/* ------------------------------------------------------------------ */
/*  Kat planı                                                           */
/* ------------------------------------------------------------------ */
function sharedSegments(A, B) {
  const segs = [];
  for (const a of A) for (const b of B) {
    if (Math.abs(a[2] - b[0]) < 1e-6) { const y0 = Math.max(a[1], b[1]), y1 = Math.min(a[3], b[3]); if (y1 - y0 > 1e-6) segs.push({ a: [a[2], y0], b: [a[2], y1], into: [-1, 0] }); }
    if (Math.abs(a[0] - b[2]) < 1e-6) { const y0 = Math.max(a[1], b[1]), y1 = Math.min(a[3], b[3]); if (y1 - y0 > 1e-6) segs.push({ a: [a[0], y0], b: [a[0], y1], into: [1, 0] }); }
    if (Math.abs(a[3] - b[1]) < 1e-6) { const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[2], b[2]); if (x1 - x0 > 1e-6) segs.push({ a: [x0, a[3]], b: [x1, a[3]], into: [0, -1] }); }
    if (Math.abs(a[1] - b[3]) < 1e-6) { const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[2], b[2]); if (x1 - x0 > 1e-6) segs.push({ a: [x0, a[1]], b: [x1, a[1]], into: [0, 1] }); }
  }
  return segs;
}

function door(v, L, seg, width = 0.9) {
  const len = G.dist(seg.a, seg.b);
  if (len < width + 0.1) width = Math.max(0.7, len - 0.1);
  const dir = G.norm(G.sub(seg.b, seg.a));
  const mid = G.mul(G.add(seg.a, seg.b), 0.5);
  const h0 = G.add(mid, G.mul(dir, -width / 2)), h1 = G.add(mid, G.mul(dir, width / 2));
  // Duvar açıklığı (beyaz) + kanat + açılım yayı
  v.line(L, h0, h1, { stroke: '#fff', 'stroke-width': 5 });
  const leaf = G.add(h0, G.mul(seg.into, width));
  v.line(L, h0, leaf, { stroke: NAVY, 'stroke-width': 1.2 });
  const P = (p) => `${p[0]},${-p[1]}`;
  const sweep = G.cross(dir, seg.into) > 0 ? 0 : 1;
  v.path(L, `M ${P(leaf)} A ${width} ${width} 0 0 ${sweep} ${P(h1)}`, { fill: 'none', stroke: NAVY, 'stroke-width': 0.7, 'stroke-dasharray': '3 2' });
}

function fmtN(v) { return (Math.round(v * 10) / 10).toString().replace('.', ','); }

function windowsOnFacade(v, L, pieces, W, D, blind = {}) {
  const segs = [];
  for (const r of pieces) {
    if (Math.abs(r[1] - (blind.frontY || 0)) < 1e-6) segs.push([[r[0], r[1]], [r[2], r[1]]]);
    if (Math.abs(r[3] - D) < 1e-6) segs.push([[r[0], D], [r[2], D]]);
    if (!blind.left && Math.abs(r[0]) < 1e-6) segs.push([[0, r[1]], [0, r[3]]]);
    if (!blind.right && Math.abs(r[2] - W) < 1e-6) segs.push([[W, r[1]], [W, r[3]]]);
  }
  let count = 0;
  for (const [a, b] of segs) {
    const len = G.dist(a, b);
    if (len < 1.6) continue;
    const n = Math.max(1, Math.floor(len / 3.6));
    const w = Math.min(1.6, len / n - 0.6);
    const dir = G.norm(G.sub(b, a));
    for (let k = 0; k < n; k++) {
      const c = G.add(a, G.mul(dir, (len / n) * (k + 0.5)));
      const p0 = G.add(c, G.mul(dir, -w / 2)), p1 = G.add(c, G.mul(dir, w / 2));
      v.line(L, p0, p1, { stroke: '#fff', 'stroke-width': 4.5 });
      v.line(L, p0, p1, { stroke: '#3b6ea8', 'stroke-width': 1.4 });
      count++;
    }
  }
  return count;
}

function stairSymbol(v, L, r0, core) {
  v.rect(L, r0, { fill: '#dfe4ec', stroke: NAVY, 'stroke-width': 1.4 });
  // Döndürülmüş (derinlemesine) çekirdekte merdiven x yönünde: yerel çizim x↔y aynalanır
  const rot = core.stairD > core.stairW + 0.2 && (r0[2] - r0[0]) > (r0[3] - r0[1]) + 0.2;
  const M = rot ? (p) => [p[1], p[0]] : (p) => p;
  const r = rot ? [r0[1], r0[0], r0[3], r0[2]] : r0;
  const line = (a, b, st) => v.line(L, M(a), M(b), st);
  const t = 0.25;
  const inner = [r[0] + t, r[1] + t, r[2] - t, r[3] - t];
  const fw = core.flightWidth, half = (inner[2] - inner[0]) / 2;
  const runStart = inner[1] + (core.floorLanding !== undefined ? core.floorLanding : fw) + (core.floorLanding === 0 ? 0.05 : 0), runEnd = inner[3] - fw;
  const n = core.perFlight - 1;
  for (let k = 0; k <= n; k++) {
    const y = runStart + ((runEnd - runStart) * k) / Math.max(1, n);
    line([inner[0], y], [inner[0] + fw, y], { stroke: '#7d8aa0', 'stroke-width': 0.6 });
    line([inner[2] - fw, y], [inner[2], y], { stroke: '#7d8aa0', 'stroke-width': 0.6 });
  }
  line([inner[0] + half, runStart], [inner[0] + half, runEnd], { stroke: NAVY, 'stroke-width': 1 });
  line([inner[0] + fw * 0.5, runStart + 0.2], [inner[0] + fw * 0.5, runEnd - 0.2], { stroke: RED, 'stroke-width': 0.8 });
  line([inner[0] + fw * 0.5, runEnd - 0.2], [inner[0] + fw * 0.5 - 0.15, runEnd - 0.45], { stroke: RED, 'stroke-width': 0.8 });
  line([inner[0] + fw * 0.5, runEnd - 0.2], [inner[0] + fw * 0.5 + 0.15, runEnd - 0.45], { stroke: RED, 'stroke-width': 0.8 });
}

/**
 * Kat planını yerel çerçevede çizer (y=0 ön cephe, aşağıda).
 * opts: { selectedUnit, showFacadeLabels }
 */
export function drawCoreParts(v, LC, LT, parts, core, fs) {
  for (const p of parts) {
    if (p.kind === 'stair') { stairSymbol(v, LC, p.rect, core); v.text(LT, [(p.rect[0] + p.rect[2]) / 2, p.rect[3] - 0.55], p.label, { 'font-size': Math.min(fs * 0.55, (p.rect[2] - p.rect[0]) / (p.label.length * 0.62)), fill: NAVY, 'font-weight': 600 }); }
    else if (p.kind === 'elevator') {
      v.rect(LC, p.rect, { fill: '#cdd5e1', stroke: NAVY, 'stroke-width': 1.4 });
      v.line(LC, [p.rect[0] + 0.25, p.rect[1] + 0.25], [p.rect[2] - 0.25, p.rect[3] - 0.25], { stroke: NAVY, 'stroke-width': 0.7 });
      v.line(LC, [p.rect[0] + 0.25, p.rect[3] - 0.25], [p.rect[2] - 0.25, p.rect[1] + 0.25], { stroke: NAVY, 'stroke-width': 0.7 });
      v.text(LT, [(p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2], 'ASANSÖR', { 'font-size': fs * 0.5, fill: NAVY, 'font-weight': 700, 'paint-order': 'stroke', stroke: '#cdd5e1', 'stroke-width': fs * 0.2 });
    } else if (p.kind === 'shaft') {
      v.rect(LC, p.rect, { fill: '#9aa6ba', stroke: NAVY, 'stroke-width': 1 });
      v.text(LT, [(p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2], 'ŞAFT', { 'font-size': fs * 0.42, fill: '#fff', rotate: 90 });
    } else {
      v.rect(LC, p.rect, { fill: '#e6e9ef', stroke: '#9aa6ba', 'stroke-width': 0.8 });
    }
  }
}

export function drawFloor(v, floor, core, o = {}) {
  v.clear();
  const W = floor.W, D = floor.D;
  const fs = Math.max(0.42, Math.max(W, D) / 30);
  grid(v, { minX: 0, minY: 0, maxX: W, maxY: D }, 1);
  const LU = v.layer('daire', 'Daireler / dükkanlar');
  if (o.rooms) v.layer('oda', 'Oda bölmeleri');
  const LC = v.layer('cekirdek', 'Çekirdek');
  const LH = v.layer('dolasim', 'Dolaşım');
  if (o.rooms) v.layer('mobilya', 'Mobilya');
  const LW = v.layer('duvar', 'Duvarlar');
  const LK = v.layer('kapi', 'Kapı ve pencereler');
  const LT = v.layer('etiket', 'Alan etiketleri');
  if (o.rooms) v.layer('oda-etiket', 'Oda etiketleri');
  const LD = v.layer('olcu', 'Ölçüler');

  for (const u of floor.units) {
    const fill = TYPE_COLOR[u.type] || '#eee';
    const sel = o.selectedUnit === u.no;
    if (u.polygon) v.poly(LU, u.polygon, { fill, stroke: sel ? ACCENT : 'none', 'stroke-width': sel ? 4 : 0, 'data-unit': u.no, class: 'hit-unit' });
    else for (const r of u.pieces) v.rect(LU, r, { fill, 'data-unit': u.no, class: 'hit-unit' });
  }
  // Dolaşım
  for (const c of floor.circulation) {
    v.rect(LH, c.rect, { fill: '#eef1f6', stroke: '#9aa6ba', 'stroke-width': 0.8 });
    const cx = (c.rect[0] + c.rect[2]) / 2, cy = (c.rect[1] + c.rect[3]) / 2;
    const vert = c.rect[3] - c.rect[1] > (c.rect[2] - c.rect[0]) * 1.5;
    v.text(LT, [cx, cy], c.label, { 'font-size': fs * 0.62, fill: '#5b6b85', rotate: vert ? 90 : 0 });
  }
  // Çekirdek
  drawCoreParts(v, LC, LT, floor.coreParts, core, fs);
  // Duvarlar: daire sınırları + dış kabuk
  for (const u of floor.units) if (u.polygon) v.poly(LW, u.polygon, { fill: 'none', stroke: NAVY, 'stroke-width': 2 });
  v.rect(LW, floor.coreRect, { fill: 'none', stroke: NAVY, 'stroke-width': 2.4 });
  v.rect(LW, [0, 0, W, D], { fill: 'none', stroke: NAVY, 'stroke-width': 4 });
  // Kapılar ve pencereler
  let doors = 0, windows = 0;
  for (const u of floor.units) {
    if (u.commercial) {
      // Dükkan vitrin kapısı ön cephede
      const front = u.pieces.filter((r) => Math.abs(r[1]) < 1e-6).sort((a, b) => (b[2] - b[0]) - (a[2] - a[0]))[0];
      if (front) { door(v, LK, { a: [front[0], 0], b: [front[2], 0], into: [0, 1] }, 1.2); doors++; }
      windows += windowsOnFacade(v, LK, u.pieces.filter((r) => Math.abs(r[1]) > 1e-6), W, D, floor.blind || {});
      continue;
    }
    const segs = sharedSegments(u.pieces, floor.circulation.filter((c) => c.kind !== 'entrance').map((c) => c.rect));
    const best = segs.sort((a, b) => G.dist(b.a, b.b) - G.dist(a.a, a.b))[0];
    if (best) {
      // Kapı yönü: dolaşımdan daireye. sharedSegments 'into' a→b (daire→dolaşım) tersidir
      door(v, LK, { a: best.a, b: best.b, into: G.mul(best.into, 1) }, 0.9); doors++;
    }
    if (!(o.rooms && o.rooms[u.no] && o.rooms[u.no].ok)) windows += windowsOnFacade(v, LK, u.pieces, W, D, floor.blind || {});
    else windows += o.rooms[u.no].rooms.reduce((s, r) => s + (r.windows || []).length, 0);
  }
  if (o.rooms) drawRooms(v, o.rooms, { fs: fs * 0.55, selectedUnit: o.selectedUnit, selectedRoom: o.selectedRoom, selectedItem: o.selectedItem, editable: o.editable, showFurniture: o.showFurniture });
  // Bina giriş kapısı
  const ent = floor.circulation.find((c) => c.kind === 'entrance');
  if (ent) {
    const r = ent.rect;
    if (Math.abs(r[1]) < 1e-6) { door(v, LK, { a: [r[0], 0], b: [r[2], 0], into: [0, 1] }, 1.2); doors++; }
    else if (Math.abs(r[0]) < 1e-6) { door(v, LK, { a: [0, r[1]], b: [0, r[3]], into: [1, 0] }, 1.2); doors++; }
  }
  // Asansör kapısı
  const el = floor.coreParts.find((p) => p.kind === 'elevator');
  if (el) { const r = el.rect; v.line(LK, [r[0] + 0.5, r[1]], [r[2] - 0.5, r[1]], { stroke: '#fff', 'stroke-width': 4 }); v.line(LK, [r[0] + 0.5, r[1]], [r[2] - 0.5, r[1]], { stroke: NAVY, 'stroke-width': 1, 'stroke-dasharray': '2 2' }); }

  // Etiketler
  for (const u of floor.units) {
    const poly = u.polygon || G.rectangle(u.pieces[0][2] - u.pieces[0][0], u.pieces[0][3] - u.pieces[0][1], u.pieces[0][0], u.pieces[0][1]);
    const biggest = u.pieces.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
    const c = [(biggest[0] + biggest[2]) / 2, (biggest[1] + biggest[3]) / 2];
    const office = /^Ofis/.test(u.type);
    const title = u.commercial ? `DÜKKAN ${u.no}` : office ? `OFİS ${u.no}` : `DAİRE ${u.no}`;
    if (o.rooms && o.rooms[u.no] && o.rooms[u.no].ok) {
      // Odalı görünümde daire etiketi küçük rozet olarak giriş kapısı yakınında
      const ent = o.rooms[u.no].rooms.find((r) => r.entrance);
      const p0 = ent ? [(ent.entrance.a[0] + ent.entrance.b[0]) / 2, (ent.entrance.a[1] + ent.entrance.b[1]) / 2] : c;
      v.text(LT, [p0[0], p0[1] + fs * 0.9], `${title} · ${u.type}`, { 'font-size': fs * 0.5, fill: '#8a6a2a', 'font-weight': 800, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': fs * 0.2, 'pointer-events': 'none' });
      continue;
    }
    v.text(LT, [c[0], c[1] + fs * 1.1], title, { 'font-size': fs * 0.85, fill: NAVY, 'font-weight': 800, 'letter-spacing': fs * 0.04 });
    if (!u.commercial) v.text(LT, [c[0], c[1] + fs * 0.05], u.type, { 'font-size': fs * 1.05, fill: '#8a6a2a', 'font-weight': 700 });
    v.text(LT, [c[0], c[1] - fs * 1.0], `Brüt ${fmt(u.gross, 1)} m²`, { 'font-size': fs * 0.62, fill: '#33415c' });
    v.text(LT, [c[0], c[1] - fs * 1.8], `Net ≈ ${fmt(u.net, 1)} m²`, { 'font-size': fs * 0.62, fill: '#5b6b85' });
    void poly;
  }
  // Ölçüler: genel + ön cephe daire genişlikleri
  v.dim(LD, [0, 0], [W, 0], -fs * 4.2, `${fmt(W)} m`, fs * 0.8);
  v.dim(LD, [W, 0], [W, D], -fs * 2.6, `${fmt(D)} m`, fs * 0.8);
  const frontBreaks = new Set([0, W]);
  for (const u of floor.units) for (const r of u.pieces) if (Math.abs(r[1]) < 1e-6) { frontBreaks.add(+r[0].toFixed(3)); frontBreaks.add(+r[2].toFixed(3)); }
  for (const c of floor.circulation) if (Math.abs(c.rect[1]) < 1e-6) { frontBreaks.add(+c.rect[0].toFixed(3)); frontBreaks.add(+c.rect[2].toFixed(3)); }
  const xs = [...frontBreaks].sort((a, b) => a - b);
  for (let i = 0; i + 1 < xs.length; i++) if (xs[i + 1] - xs[i] > 0.3) v.dim(LD, [xs[i], 0], [xs[i + 1], 0], -Math.max(fs * 2, 1.75), fmt(xs[i + 1] - xs[i]), fs * 0.62);
  const sideBreaks = new Set([0, D]);
  for (const u of floor.units) for (const r of u.pieces) if (Math.abs(r[0]) < 1e-6) { sideBreaks.add(+r[1].toFixed(3)); sideBreaks.add(+r[3].toFixed(3)); }
  const ys = [...sideBreaks].sort((a, b) => a - b);
  for (let i = 0; i + 1 < ys.length; i++) if (ys[i + 1] - ys[i] > 0.3) v.dim(LD, [0, ys[i + 1]], [0, ys[i]], -fs * 2, fmt(ys[i + 1] - ys[i]), fs * 0.62);
  v.text(LD, [W / 2, -fs * 6.3], 'ÖN CEPHE (YOL)', { 'font-size': fs * 0.7, fill: '#8a6a2a', 'font-weight': 700, 'letter-spacing': fs * 0.08 });
  v.text(LD, [W / 2, D + fs * 1.4], 'ARKA CEPHE', { 'font-size': fs * 0.6, fill: '#5b6b85', 'letter-spacing': fs * 0.08 });
  if (floor.terrace) {
    v.rect(LU, floor.terrace, { fill: '#eef3e6', stroke: '#8aa36a', 'stroke-dasharray': '4 3' });
    v.text(LT, [(floor.terrace[0] + floor.terrace[2]) / 2, (floor.terrace[1] + floor.terrace[3]) / 2], `TERAS ${fmtN(G.dist([floor.terrace[0], 0], [floor.terrace[2], 0]) * (floor.terrace[3] - floor.terrace[1]))} m²`, { 'font-size': fs * 0.6, fill: '#55703a', 'font-weight': 700 });
  }
  // Bitişik nizam: komşuya bitişik sağır yan duvarlar
  const bl = floor.blind || {};
  for (const [on, x] of [[bl.left, 0], [bl.right, W]]) {
    if (!on) continue;
    v.line(LW, [x, 0], [x, D], { stroke: '#5a4632', 'stroke-width': 6, 'stroke-dasharray': '2 2' });
    v.text(LD, [x + (x === 0 ? -fs * 1.2 : fs * 1.2), D / 2], 'KOMŞU (BİTİŞİK)', { 'font-size': fs * 0.5, fill: '#5a4632', rotate: 90 });
  }
  const pad = fs * 7;
  return { bounds: { minX: -pad, minY: -pad, maxX: W + pad * 0.7, maxY: D + pad * 0.5 }, doors, windows };
}

/* ------------------------------------------------------------------ */
/*  Odalar ve tefrişat                                                  */
/* ------------------------------------------------------------------ */
const ROOM_FILL = { salon: '#fbf8f1', mutfak: '#f3f6f1', yatak: '#f6f4fb', yatak2: '#f6f4fb', banyo: '#eaf3f8', wc: '#eaf3f8', antre: '#f4f1ea', hol: '#f4f1ea', depo: '#efedea', balkon: '#f1f6ee' };

/** Daire odalarını, iç kapıları, balkonu ve mobilyaları çizer */
export function drawRooms(v, unitRooms, o = {}) {
  const LR = v.layer('oda', 'Oda bölmeleri');
  const LF = v.layer('mobilya', 'Mobilya');
  const LT = v.layer('oda-etiket', 'Oda etiketleri');
  const LK = v.layer('kapi', 'Kapı ve pencereler');
  const fs = o.fs || 0.4;
  for (const [no, res] of Object.entries(unitRooms)) {
    if (!res || !res.ok) continue;
    for (const r of res.rooms) {
      const sel = o.selectedRoom && o.selectedRoom === r.id && o.selectedUnit === no;
      for (const p of r.pieces) v.rect(LR, p, { fill: ROOM_FILL[r.kind] || '#fff', stroke: r.outside ? '#5b6b85' : NAVY, 'stroke-width': r.outside ? 1 : 1.3, 'stroke-dasharray': r.outside ? '4 3' : null, 'data-room': r.id, 'data-unit': no, class: 'hit-room' });
      if (sel) for (const p of r.pieces) v.rect(LR, p, { fill: 'none', stroke: ACCENT, 'stroke-width': 3.5 });
      if (!r.checks || !r.checks.ok) for (const p of r.pieces) v.rect(LR, p, { fill: 'rgba(192,57,43,0.06)', stroke: 'none' });
    }
  }
  for (const [no, res] of Object.entries(unitRooms)) {
    if (!res || !res.ok) continue;
    for (const r of res.rooms) {
      for (const d of r.doors || []) door(v, LK, { a: d.a, b: d.b, into: d.into }, d.width);
      for (const w of r.windows || []) {
        v.line(LK, w.a, w.b, { stroke: '#fff', 'stroke-width': 4.5 });
        v.line(LK, w.a, w.b, { stroke: '#3b6ea8', 'stroke-width': 1.4 });
      }
      if (o.showFurniture !== false) for (const it of r.furniture || []) furnitureGlyph(v, LF, it, { selected: o.selectedItem === it.id, conflict: (r.conflicts || []).some((c) => c.item === it.id || c.other === it.id), editable: !!o.editable });
      const big = r.pieces.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0];
      const c = [(big[0] + big[2]) / 2, (big[1] + big[3]) / 2];
      const small = Math.min(big[2] - big[0], big[3] - big[1]);
      const f = Math.min(fs, small / 4.2, (big[2] - big[0]) / (r.label.length * 0.62));
      if (r.kind === 'hol' && small < 1.5) continue;
      v.text(LT, [c[0], c[1] + f * 0.55], r.label, { 'font-size': f, fill: NAVY, 'font-weight': 700, 'paint-order': 'stroke', stroke: 'rgba(255,255,255,.85)', 'stroke-width': f * 0.35, 'pointer-events': 'none' });
      v.text(LT, [c[0], c[1] - f * 0.75], `${fmt(r.net, 1)} m²`, { 'font-size': f * 0.95, fill: r.checks && !r.checks.ok ? '#c0392b' : '#13233f', 'font-weight': 700, 'paint-order': 'stroke', stroke: 'rgba(255,255,255,.85)', 'stroke-width': f * 0.3, 'pointer-events': 'none' });
    }
  }
}

function furnitureGlyph(v, L, it, { selected, conflict, editable }) {
  const b = it.body;
  const stroke = conflict ? RED : selected ? ACCENT : '#2b3a55';
  const FILL = { bed2: '#f3efe6', bed1: '#f3efe6', sofa: '#dfe6f0', armchair: '#dfe6f0', wardrobe: '#efe7da', wardrobeS: '#efe7da', coat: '#efe7da', dresser: '#efe7da', night: '#efe7da', shoe: '#efe7da', tv: '#e9ebef', counter: '#e8ebef', sink: '#e8ebef', hob: '#e8ebef', dishw: '#e8ebef', fridge: '#f7f8fa', desk: '#efe7da', ctable: '#efe7da', dining6: '#efe7da', dining4: '#efe7da', chair: '#d9cbb3', bchair: '#d9cbb3', btable: '#efe7da', shower: '#eef5f9', wc: '#ffffff', basin: '#ffffff', basinS: '#ffffff', washer: '#ffffff' };
  const g = v.el(L, 'g', { 'data-furn': it.id, class: editable && !it.deco ? 'hit-furn' : '' });
  v.rect(g, b, { fill: conflict ? 'rgba(192,57,43,.15)' : FILL[it.key] || '#ffffff', stroke, 'stroke-width': selected ? 2.6 : 1.15, rx: 0.03 });
  const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2, w = b[2] - b[0], d = b[3] - b[1];
  const r = ((it.rot % 360) + 360) % 360;
  // "arka" (duvar) tarafı: rot 0 → y0, 180 → y1, 270 → x0, 90 → x1
  const back = (k) => (r === 0 ? [b[0], b[1], b[2], b[1] + k] : r === 180 ? [b[0], b[3] - k, b[2], b[3]] : r === 270 ? [b[0], b[1], b[0] + k, b[3]] : [b[2] - k, b[1], b[2], b[3]]);
  const st = { fill: 'none', stroke, 'stroke-width': 0.85 };
  switch (it.key) {
    case 'bed2': case 'bed1': {
      const p = back(0.32);
      const n = it.key === 'bed2' ? 2 : 1;
      if (r === 0 || r === 180) for (let i = 0; i < n; i++) { const pw = w / n; v.rect(g, [p[0] + i * pw + 0.06, p[1] + 0.05, p[0] + (i + 1) * pw - 0.06, p[3] - 0.05], { ...st, rx: 0.05 }); }
      else for (let i = 0; i < n; i++) { const ph = d / n; v.rect(g, [p[0] + 0.05, p[1] + i * ph + 0.06, p[2] - 0.05, p[1] + (i + 1) * ph - 0.06], { ...st, rx: 0.05 }); }
      const fold = r === 0 ? [[b[0], b[1] + d * 0.55], [b[2], b[1] + d * 0.55]] : r === 180 ? [[b[0], b[3] - d * 0.55], [b[2], b[3] - d * 0.55]] : r === 270 ? [[b[0] + w * 0.55, b[1]], [b[0] + w * 0.55, b[3]]] : [[b[2] - w * 0.55, b[1]], [b[2] - w * 0.55, b[3]]];
      v.line(g, fold[0], fold[1], st);
      v.rect(g, back(0.06), { ...st, fill: '#8f7a5c', 'stroke-width': 1.1 }); // başlık
      break;
    }
    case 'sofa': case 'armchair': {
      v.rect(g, back(0.22), { ...st, fill: '#c9d3e1' });
      const arm = 0.18;
      if (r === 0 || r === 180) { v.rect(g, [b[0], b[1], b[0] + arm, b[3]], { ...st, fill: '#c9d3e1' }); v.rect(g, [b[2] - arm, b[1], b[2], b[3]], { ...st, fill: '#c9d3e1' }); }
      else { v.rect(g, [b[0], b[1], b[2], b[1] + arm], { ...st, fill: '#c9d3e1' }); v.rect(g, [b[0], b[3] - arm, b[2], b[3]], { ...st, fill: '#c9d3e1' }); }
      break;
    }
    case 'counter': v.line(g, ...(r === 0 ? [[b[0], b[3] - 0.04], [b[2], b[3] - 0.04]] : r === 180 ? [[b[0], b[1] + 0.04], [b[2], b[1] + 0.04]] : r === 270 ? [[b[2] - 0.04, b[1]], [b[2] - 0.04, b[3]]] : [[b[0] + 0.04, b[1]], [b[0] + 0.04, b[3]]]), st); break;
    case 'desk': case 'ctable': case 'btable': v.rect(g, [b[0] + 0.05, b[1] + 0.05, b[2] - 0.05, b[3] - 0.05], { ...st, 'stroke-dasharray': '2 2' }); break;
    case 'chair': case 'bchair': v.rect(g, back(0.08), { ...st, fill: '#b9a685' }); break;
    case 'sink': v.el(g, 'ellipse', { cx: cx, cy: -cy, rx: Math.min(w, d) * 0.3, ry: Math.min(w, d) * 0.24, ...st, 'vector-effect': 'non-scaling-stroke' }); break;
    case 'hob': for (const [dx, dy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) v.circle(g, [cx + dx * w * 0.22, cy + dy * d * 0.22], Math.min(w, d) * 0.12, { ...st, 'vector-effect': 'non-scaling-stroke' }); break;
    case 'wc': v.el(g, 'ellipse', { cx: cx, cy: -cy, rx: w * 0.42, ry: d * 0.34, ...st, 'vector-effect': 'non-scaling-stroke' }); v.rect(g, back(0.16), st); break;
    case 'basin': case 'basinS': v.el(g, 'ellipse', { cx: cx, cy: -cy, rx: w * 0.36, ry: d * 0.3, ...st, 'vector-effect': 'non-scaling-stroke' }); break;
    case 'shower': v.line(g, [b[0], b[1]], [b[2], b[3]], st); v.line(g, [b[0], b[3]], [b[2], b[1]], st); break;
    case 'washer': case 'dishw': v.circle(g, [cx, cy], Math.min(w, d) * 0.3, { ...st, 'vector-effect': 'non-scaling-stroke' }); break;
    case 'fridge': v.line(g, [b[0], b[1]], [b[2], b[3]], st); break;
    case 'wardrobe': case 'wardrobeS': case 'coat': { const p = r === 0 || r === 180 ? [[b[0], cy], [b[2], cy]] : [[cx, b[1]], [cx, b[3]]]; v.line(g, p[0], p[1], { ...st, 'stroke-dasharray': '3 2' }); break; }
    case 'tv': v.rect(g, back(0.06), { ...st, fill: '#6b7a93' }); break;
    case 'dining6': case 'dining4': break;
    default: break;
  }
  if (it.deco) g.setAttribute('pointer-events', 'none');
  return g;
}
