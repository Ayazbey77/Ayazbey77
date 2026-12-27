/** Bodrum kat planı çizimi (ekran, PDF ve DXF aynı çizimi kullanır) */
import { fmt } from './dom.js';
import * as G from '../core/geometry.js';
import { drawCoreParts } from './draw.js';
import { axisBalloons } from './technical.js';
import { basementRooms } from '../core/basement.js';
import { kot } from '../core/schedule.js';

const NAVY = '#13233f', RED = '#c0392b', MUTE = '#5b6b85', CUT = '#2b3345';
const KIND = { binek: '#ffffff', elektrikli: '#dff1e4', engelli: '#dbe7f7' };
const mid = (r) => [(r[0] + r[2]) / 2, (r[1] + r[3]) / 2];

function car(v, L, r) {
  const hor = r[2] - r[0] > r[3] - r[1], w = 1.75, l = 4.2, c = mid(r), q = hor ? [c[0] - l / 2, c[1] - w / 2, c[0] + l / 2, c[1] + w / 2] : [c[0] - w / 2, c[1] - l / 2, c[0] + w / 2, c[1] + l / 2];
  const st = { fill: 'none', stroke: '#9aa6ba', 'stroke-width': 0.7 };
  v.rect(L, q, { ...st, rx: 0.35 });
  v.rect(L, hor ? [q[0] + 1.1, q[1] + 0.18, q[2] - 0.8, q[3] - 0.18] : [q[0] + 0.18, q[1] + 1.1, q[2] - 0.18, q[3] - 0.8], { ...st, rx: 0.2 });
}
function doorLeaf(v, L, d, r) {
  const hor = Math.abs(d.a[1] - d.b[1]) < 0.01, w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), c = mid(r), s = hor ? Math.sign(c[1] - d.a[1]) || 1 : Math.sign(c[0] - d.a[0]) || 1;
  v.line(L, d.a, d.b, { stroke: '#fff', 'stroke-width': 6 });
  const e = hor ? [d.a[0], d.a[1] + s * w] : [d.a[0] + s * w, d.a[1]], pts = [];
  for (let k = 0; k <= 10; k++) { const t = (Math.PI / 2) * (k / 10); pts.push(hor ? [d.a[0] + Math.cos(t) * w, d.a[1] + s * Math.sin(t) * w] : [d.a[0] + s * Math.sin(t) * w, d.a[1] + Math.cos(t) * w]); }
  v.line(L, d.a, e, { stroke: NAVY, 'stroke-width': 1.4 }); v.polyline(L, pts, { stroke: NAVY, 'stroke-width': 0.6 });
}
const ringBand = (v, L, r, t, fill = CUT) => { for (const q of [[r[0], r[1], r[2], r[1] + t], [r[0], r[3] - t, r[2], r[3]], [r[0], r[1], r[0] + t, r[3]], [r[2] - t, r[1], r[2], r[3]]]) v.rect(L, q, { fill, stroke: 'none' }); };

/** Dış perde: her kenar için içeri doğru bir dikdörtgen (PDF ve DXF de aynı şekli alır); içbükey köşede duvar kalınlığı kadar uzar */
export function wallBands(poly, t) {
  const p = G.ensureCCW(poly), n = p.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = p[i], b = p[(i + 1) % n], o = p[(i + n - 1) % n], z = p[(i + 2) % n], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < 1e-6) continue;
    const d = [(b[0] - a[0]) / L, (b[1] - a[1]) / L], reflex = (u, v, w) => (v[0] - u[0]) * (w[1] - v[1]) - (v[1] - u[1]) * (w[0] - v[0]) < -1e-9;
    const e0 = reflex(o, a, b) ? t : 0, e1 = reflex(a, b, z) ? t : 0, xs = [a[0] - d[0] * e0, b[0] + d[0] * e1], ys = [a[1] - d[1] * e0, b[1] + d[1] * e1];
    xs.push(xs[0] - d[1] * t); ys.push(ys[0] + d[0] * t);
    out.push([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]);
  }
  return out;
}
/** Doğru parçasını pencereye kırpar (parsel çizgisi paftadan taşmasın) */
function clipSeg(a, b, w) {
  let t0 = 0, t1 = 1; const d = [b[0] - a[0], b[1] - a[1]];
  for (const [p, q] of [[-d[0], a[0] - w[0]], [d[0], w[2] - a[0]], [-d[1], a[1] - w[1]], [d[1], w[3] - a[1]]]) { if (Math.abs(p) < 1e-9) { if (q < 0) return null; continue; } const r = q / p; if (p < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r); }
  return t0 < t1 ? [[a[0] + d[0] * t0, a[1] + d[1] * t0], [a[0] + d[0] * t1, a[1] + d[1] * t1]] : null;
}

/** m: technicalModel, k: bodrum sırası (0 = 1. bodrum), o: { numbers, parcel (yerel) } */
export function drawBasement(v, m, k, o = {}) {
  v.clear();
  const P = m.basement, l = P.levels[k], { W, D, rules } = m, slope = P.ramp.slope;
  const xs = l.poly.map((p) => p[0]), ys = l.poly.map((p) => p[1]);
  const B = [Math.min(0, ...xs), Math.min(0, ...ys, l.ramp ? l.ramp.y0 : 0), Math.max(W, ...xs), Math.max(D, ...ys)], fs = Math.max(0.42, Math.max(B[2] - B[0], B[3] - B[1]) / 34);
  const LP = v.layer('parsel', 'Parsel sınırı'), LO = v.layer('otopark', 'Otopark'), LR = v.layer('rampa', 'Rampa'), LC = v.layer('cekirdek', 'Çekirdek'), LW = v.layer('duvar', 'Duvarlar'), LF = v.layer('oturum', 'Üst kat bina izi'), LK = v.layer('kapi', 'Kapılar'), LA = v.layer('aks', 'Akslar ve kolon önerisi'), LT = v.layer('etiket', 'Etiketler'), LN = v.layer('mahal-no', 'Mahal numaraları'), LD = v.layer('olcu', 'Ölçüler');
  P.parcel.forEach((a, i) => { const q = clipSeg(a, P.parcel[(i + 1) % P.parcel.length], [B[0] - fs * 2, B[1] - fs, B[2] + fs * 4, B[3] + fs * 2]); if (q) v.line(LP, q[0], q[1], { stroke: '#8a6a2a', 'stroke-width': 1.4, 'stroke-dasharray': '14 5 3 5' }); });
  // Zemin, yol, park yerleri
  v.poly(LO, l.poly, { fill: '#f3f4f7', stroke: 'none' });
  for (const a of l.aisles) v.rect(LO, a.rect, { fill: '#e4e7ee', stroke: 'none' });
  for (const a of l.walk) { v.rect(LO, a.rect, { fill: '#f7efd9', stroke: '#c9a227', 'stroke-width': 0.6, 'stroke-dasharray': '4 3' }); }
  for (const s of l.stalls) {
    v.rect(LO, s.rect, { fill: KIND[s.kind], stroke: NAVY, 'stroke-width': 1 });
    if (s.kind !== 'engelli') car(v, LO, s.rect);
    const c = mid(s.rect);
    v.text(LT, c, String(s.no), { 'font-size': 0.62, fill: NAVY, 'font-weight': 700, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': 0.18 });
    if (s.kind !== 'binek') v.text(LT, [c[0], c[1] - 0.8], s.kind === 'elektrikli' ? 'EV şarj' : 'ENGELLİ', { 'font-size': 0.42, fill: s.kind === 'elektrikli' ? '#1f7a3d' : '#22518f', 'font-weight': 700 });
  }
  // Hacimler
  for (const r of l.rooms) {
    v.rect(LW, r.rect, { fill: r.kind === 'siginak' ? '#efe6e0' : '#e3edf5', stroke: 'none' });
    for (const q of r.parts || []) { v.rect(LW, q.rect, { fill: q.label === 'Giriş' ? '#f7f1ea' : '#dcecf5', stroke: CUT, 'stroke-width': 2 }); const w = q.rect[2] - q.rect[0], c = mid(q.rect); v.text(LT, c, q.label, { 'font-size': Math.min(0.42, w / 3.6), fill: MUTE }); }
    ringBand(v, LW, r.rect, r.kind === 'siginak' ? 0.3 : 0.1);
    if (r.inner) v.line(LK, r.inner.a, r.inner.b, { stroke: '#fff', 'stroke-width': 5 });
    for (const d of [r.door, r.door2]) if (d) doorLeaf(v, LK, d, r.rect);
    const main = r.kind === 'siginak' ? (r.side === 'S' ? [r.rect[0], r.rect[1] + 3.2, r.rect[2], r.rect[3]] : r.side === 'N' ? [r.rect[0], r.rect[1], r.rect[2], r.rect[3] - 3.2] : r.side === 'W' ? [r.rect[0] + 3.2, r.rect[1], r.rect[2], r.rect[3]] : [r.rect[0], r.rect[1], r.rect[2] - 3.2, r.rect[3]]) : r.rect;
    const c = mid(main), w = main[2] - main[0], h = main[3] - main[1], rot = h > w * 1.5 && w < 4, len = rot ? h : w, lines = r.kind === 'siginak' ? ['SIĞINAK', `${fmt(r.net)} m² net`, `${P.shelter.persons} kişi`] : r.kind === 'su' ? ['SU DEPOSU', 'HİDROFOR', `${fmt(P.tank, 1)} m³`] : ['ELEKTRİK', 'TEKNİK ODA', `${fmt(r.net)} m²`];
    const f = Math.min(fs * 0.7, len / 7, (rot ? w : h) / 5.6);
    lines.forEach((t, i) => { const dd = (1.5 - i) * f * 1.25; v.text(LT, rot ? [c[0] - dd, c[1]] : [c[0], c[1] + dd], t, { 'font-size': f, fill: NAVY, 'font-weight': i ? 500 : 700, rotate: rot ? 90 : 0 }); });
    const no = o.numbers && o.numbers[`${-l.index}|ortak|${r.kind}`]; if (no) { const dd = -1.5 * f * 1.25, g = Math.min(f, len / (no.length * 0.75)); v.text(LN, rot ? [c[0] - dd, c[1]] : [c[0], c[1] + dd], no, { 'font-size': g, fill: '#8a6a2a', 'font-weight': 800, rotate: rot ? 90 : 0 }); }
  }
  // Kat holü ve çekirdek
  v.rect(LC, P.lobby, { fill: '#eef1f6', stroke: 'none' }); ringBand(v, LW, P.lobby, 0.1);
  drawCoreParts(v, LC, LT, P.coreParts, m.core, fs);
  v.rect(LW, P.coreRect, { fill: 'none', stroke: CUT, 'stroke-width': 2.6 });
  { const c = mid(P.lobby), w = P.lobby[2] - P.lobby[0], h = P.lobby[3] - P.lobby[1], rot = h > w * 1.4; v.text(LT, c, 'Hol', { 'font-size': Math.min(fs * 0.6, Math.min(w, h) / 2.4), fill: MUTE, rotate: rot ? 90 : 0 }); }
  if (l.lobbyDoor) doorLeaf(v, LK, l.lobbyDoor, P.lobby);
  // Dış perde: dış hat ile iç hat arası
  for (const q of wallBands(l.poly, rules.get('qty.basementWall'))) v.rect(LW, q, { fill: CUT, stroke: 'none' });
  // Rampalar
  const ramp = (r, from, dir, label, side) => {
    const lane = side === 'left' ? [r[0] + 0.25, r[1], r[2], r[3]] : [r[0], r[1], r[2] - 0.25, r[3]];
    v.rect(LR, lane, { fill: '#e9ecf1', stroke: 'none' });
    v.rect(LR, side === 'left' ? [r[0], r[1], r[0] + 0.25, r[3]] : [r[2] - 0.25, r[1], r[2], r[3]], { fill: CUT, stroke: 'none' });
    const x = side === 'left' ? lane[2] : lane[0]; v.line(LR, [x, r[1]], [x, r[3]], { stroke: CUT, 'stroke-width': 2.4 });
    for (let y = r[1] + 1; y < r[3]; y += 1) v.line(LR, [lane[0], y], [lane[2], y], { stroke: '#c3cad6', 'stroke-width': 0.5 });
    const cx = (lane[0] + lane[2]) / 2, a = dir > 0 ? r[1] + 0.6 : r[3] - 0.6, b = dir > 0 ? r[3] - 0.6 : r[1] + 0.6;
    v.line(LR, [cx, a], [cx, b], { stroke: RED, 'stroke-width': 1.3 }); v.poly(LR, [[cx, b], [cx - 0.3, b - dir * 0.8], [cx + 0.3, b - dir * 0.8]], { fill: RED, stroke: 'none' });
    v.text(LT, [cx - 0.6, (r[1] + r[3]) / 2], label, { 'font-size': Math.min(0.62, (r[3] - r[1]) / 22), fill: NAVY, 'font-weight': 700, rotate: 90 });
    v.text(LT, [cx, dir > 0 ? r[1] + 0.25 : r[3] - 0.25], from[0], { 'font-size': 0.45, fill: RED }); v.text(LT, [cx, dir > 0 ? r[3] - 0.25 : r[1] + 0.25], from[1], { 'font-size': 0.45, fill: RED });
  };
  { const q = l.inRamp; ramp(q.rect, [kot(q.z0), kot(q.z1)], q.dir, `RAMPA %${fmt(slope * 100, 0)} · ${fmt(q.rect[3] - q.rect[1])} m · net ${fmt(rules.get('parking.rampWidth'))} m`, q.side); }
  if (l.down) { const n = P.levels[k + 1]; ramp(l.down.rect, [kot(l.z), kot(n.z)], l.down.dir, `ALT KATA RAMPA %${fmt(slope * 100, 0)}`, l.down.side); }
  // Bina izi, kolonlar, akslar
  v.rect(LF, [0, 0, W, D], { fill: 'none', stroke: '#8a2be2', 'stroke-width': 1.2, 'stroke-dasharray': '9 4' });
  const top = B[3] + fs * 3.2, rt = B[2] + fs * 5.4;
  axisBalloons(v, LA, P.axes.x, true, top, B[1] < 0 ? Math.min(0, l.outline[1]) : 0, fs); axisBalloons(v, LA, P.axes.y, false, rt, Math.min(0, l.outline[0]), fs);
  for (const c of l.columns) v.rect(LA, c.rect, { fill: 'rgba(192,57,43,.55)', stroke: RED, 'stroke-width': 0.8 });
  // Yol yazısı ve ölçüler
  const H = l.aisles[0].rect; v.text(LT, [(H[0] + H[2]) / 2, H[1] + 0.55], `OTOPARK YOLU ${fmt(l.aw)} m`, { 'font-size': Math.min(0.6, (H[2] - H[0]) / 16), fill: MUTE, 'font-weight': 600 });
  v.text(LT, [Math.max(0, l.outline[0]) + 0.4, l.outline[3] + fs * 1.4], `±0.00 = zemin · bu katın kotu ${kot(l.z)}`, { 'font-size': fs * 0.62, fill: '#8a6a2a', 'text-anchor': 'start' });
  v.dim(LD, [H[2] - 0.9, H[1]], [H[2] - 0.9, H[3]], 0, `${fmt(l.aw)}`, 0.5);
  const s0 = l.stalls.find((s) => s.kind === 'binek'); if (s0) { v.dim(LD, [s0.rect[0], s0.rect[1]], [s0.rect[2], s0.rect[1]], 0.3, fmt(s0.rect[2] - s0.rect[0]), 0.42); v.dim(LD, [s0.rect[2], s0.rect[1]], [s0.rect[2], s0.rect[3]], 0.3, fmt(s0.rect[3] - s0.rect[1]), 0.42); }
  const O = l.outline; v.dim(LD, [O[0], O[1]], [O[2], O[1]], -fs * (O[1] - B[1] > 1 ? 0 : 1) - (O[1] - B[1]) - fs * 1.6, `${fmt(O[2] - O[0])} m`, fs * 0.75); v.dim(LD, [O[2], O[1]], [O[2], O[3]], -fs * 2 - (B[2] - O[2]), `${fmt(O[3] - O[1])} m`, fs * 0.75);
  if (o.numbers) for (const r of basementRooms(l, P)) {
    const n = o.numbers[`${-l.index}|ortak|${r.id}`]; if (!n || r.kind === 'siginak-ic' || r.kind === 'elevator' || l.rooms.some((x) => x.kind === r.id)) continue;
    const q = r.kind === 'otopark' ? H : r.rects[0], c = mid(q), f = Math.min(fs * 0.55, (q[2] - q[0]) / (n.length * 0.72));
    v.text(LN, r.kind === 'otopark' ? [c[0], H[3] - 0.7] : r.kind === 'rampa' ? [c[0], q[1] + 1.7] : [c[0], q[1] + Math.max(0.35, f)], n, { 'font-size': f, fill: '#8a6a2a', 'font-weight': 800, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': f * 0.3 });
  }
  return { bounds: { minX: B[0] - fs * 2.5, minY: B[1] - fs * 4.5, maxX: rt + fs * 1.5, maxY: top + fs * 1.5 }, title: `${l.name} planı (${kot(l.z)})`, fitKey: 'bodrum' + k };
}
