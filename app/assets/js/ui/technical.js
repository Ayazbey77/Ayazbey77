/**
 * Teknik çizimler: görünüş (kotlu), kesit, çatı planı, aks sistemi. Hepsi aynı modelden beslenir.
 */
import { fmt } from './dom.js';
import { PRESETS, facadeOpenings } from '../core/facade.js';
import { kot } from '../core/schedule.js';
import { stairProfile } from '../core/section.js';
import { wallGraph } from '../core/walls.js';

const NAVY = '#13233f', CUT = '#2b3345', RED = '#c0392b', MUTE = '#5b6b85';
export const SIDE_LABEL = { S: 'Ön cephe', N: 'Arka cephe', W: 'Sol yan cephe', E: 'Sağ yan cephe' };

/** Kot işaretleri: üçgen + değer. Birbirine çok yakın kotlar kaydırılarak yazılır */
export function levelMarks(v, layer, list, x, fs, lineTo = null) {
  let last = -Infinity;
  for (const l of list.slice().sort((a, b) => a.z - b.z)) {
    const ty = Math.max(l.z, last + fs * 1.15); last = ty;
    if (lineTo !== null) v.line(layer, [lineTo, l.z], [x - fs * 0.6, l.z], { stroke: MUTE, 'stroke-width': 0.4, 'stroke-dasharray': '6 3', opacity: 0.55 });
    v.poly(layer, [[x - fs * 0.35, l.z + fs * 0.45], [x + fs * 0.35, l.z + fs * 0.45], [x, l.z]], { fill: 'none', stroke: NAVY, 'stroke-width': 0.9 });
    v.text(layer, [x + fs * 0.7, ty + fs * 0.25], `${kot(l.z)}  ${l.name}`, { 'font-size': fs * 0.72, fill: NAVY, 'font-weight': 600, 'text-anchor': 'start' });
  }
}

/** Aks balonları: list [{v,name}], horizontal=true → x aksları (balon altta/üstte) */
export function axisBalloons(v, layer, list, horizontal, from, to, fs) {
  for (const a of list) {
    const p = horizontal ? [a.v, from] : [from, a.v], q = horizontal ? [a.v, to] : [to, a.v];
    v.line(layer, p, q, { stroke: RED, 'stroke-width': 0.5, 'stroke-dasharray': '12 3 2 3', opacity: 0.75 });
    v.circle(layer, p, fs * 0.75, { fill: '#fff', stroke: RED, 'stroke-width': 1, 'vector-effect': 'non-scaling-stroke' });
    v.text(layer, p, a.name, { 'font-size': fs * 0.8, fill: RED, 'font-weight': 700 });
  }
}

/** Cephe görünüşü: kat yükseklikleri ve plandaki açıklıklardan türetilir */
export function drawElevation(v, alt, r, side, roomsAll, F, o = {}) {
  v.clear();
  const W = r.footprint.width, D = r.footprint.depth;
  const { len, openings } = facadeOpenings(alt.floors, roomsAll, side, W, D);
  const L = v.layer('cephe', 'Cephe');
  const LO = v.layer('acik', 'Açıklıklar');
  const LD = v.layer('olcu', 'Ölçüler');
  const heights = alt.floors.map((f, i) => (i === 0 ? r.groundHeight : r.typicalHeight));
  const H = heights.reduce((s, h) => s + h, 0);
  const fs = Math.max(0.35, Math.max(len, H) / 36);
  v.rect(L, [-4, -0.6, len + 4, 0], { fill: '#d9d4c7', stroke: 'none' });
  const sub = o.levels ? o.levels.list.find((x) => x.floor === 0).z : 0;
  if (sub > 0.01) v.rect(L, [0, 0, len, sub], { fill: '#b9b4a8', stroke: '#13233f', 'stroke-width': 1.2 });
  let y = sub;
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
  if (F.roof === 'flat') v.rect(L, [0, y, len, y + (o.parapet || 1.1)], { fill: F.wall, stroke: '#13233f', 'stroke-width': 1 });
  else {
    const slope = o.slope || 0.33;
    const other = side === 'S' || side === 'N' ? D : W;
    const ridgeAlongView = (W >= D) === (side === 'S' || side === 'N');
    const rise = (Math.min(W, D) / 2 + 0.5) * slope;
    if (F.roof === 'gable' && !ridgeAlongView) v.poly(L, [[-0.5, y], [len + 0.5, y], [len / 2, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 });
    else if (F.roof === 'gable') v.poly(L, [[-0.5, y], [len + 0.5, y], [len + 0.5, y + rise], [-0.5, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 });
    else { const inset = ridgeAlongView ? Math.min(len / 2, other / 2 + 0.5) : len / 2; v.poly(L, [[-0.5, y], [len + 0.5, y], [len + 0.5 - inset, y + rise], [-0.5 + inset, y + rise]], { fill: roofC, stroke: '#13233f', 'stroke-width': 1 }); }
  }
  v.dim(LD, [0, 0], [len, 0], -fs * 2.5, fmt(len) + ' m', fs * 0.7);
  v.dim(LD, [len, 0], [len, sub + H], -fs * 5.2, fmt(sub + H) + ' m', fs * 0.7);
  if (o.levels) levelMarks(v, LD, o.levels.list.filter((x) => x.z >= -0.01 && x.key !== 'temel'), len + fs * 7.5, fs * 0.8, 0);
  v.text(LD, [len / 2, -fs * 4.6], `${SIDE_LABEL[side].toLocaleUpperCase('tr-TR')} – ${PRESETS[F.style].label}`, { 'font-size': fs * 0.65, fill: '#8a6a2a', 'font-weight': 700 });
  return { bounds: { minX: -fs * 7, minY: -fs * 5.8, maxX: len + fs * (o.levels ? 14 : 7), maxY: H + Math.max(W, D) * 0.25 + fs }, title: `${SIDE_LABEL[side]} görünüşü`, fitKey: 'elev' + side };
}

/** Kesit çizimi. o: { title, axes, numbers: {"kat|daire|oda": no} } */
export function drawSection(v, s, levels, core, o = {}) {
  v.clear();
  const L = s.L, H = s.ridge - s.raft.z0;
  const fs = Math.max(0.34, Math.max(L + 14, H) / 44);
  const LZ = v.layer('zemin', 'Zemin'), LS = v.layer('mahal', 'Mahaller'), LK = v.layer('kesit', 'Kesilen yapı'), LG = v.layer('gorunen', 'Görünen'), LA = v.layer('aks', 'Akslar'), LT = v.layer('etiket', 'Etiketler'), LD = v.layer('olcu', 'Kot ve ölçüler');
  // Tabii zemin (±0.00 kabulüyle düz) ve toprak
  const G0 = Math.min(-6, (s.baseA ?? 0) - 3), G1 = Math.max(L + 6, (s.baseB ?? L) + 3);
  v.rect(LZ, [G0, s.raft.z0 - 0.5, G1, 0], { fill: '#e9e3d6', stroke: 'none' });
  v.line(LZ, [G0, 0], [G1, 0], { stroke: '#7a6a4a', 'stroke-width': 1.6 });
  for (let x = G0; x < G1; x += 0.8) if (x < -0.4 || x > L) v.line(LZ, [x, 0], [x - 0.3, -0.3], { stroke: '#7a6a4a', 'stroke-width': 0.6 });
  v.rect(LZ, [0, s.raft.z1, L, s.top], { fill: '#ffffff', stroke: 'none' });
  for (const q of s.voids || []) v.rect(LZ, [q.a, q.z0, q.b, q.z1], { fill: '#ffffff', stroke: 'none' });
  if (s.fill) v.rect(LZ, [s.fill.a, s.fill.z0, s.fill.b, s.fill.z1], { fill: '#e3d9c4', stroke: 'none' });
  // Mahaller
  for (const p of s.spaces) {
    const w = p.b - p.a; if (w < 0.6) continue;
    const no = o.numbers && p.unit !== undefined ? o.numbers[`${p.floor}|${p.unit}|${p.id ?? '*'}`] : null;
    const f = Math.min(fs * 0.62, w / (p.label.length * 0.56));
    if (f > fs * 0.2) v.text(LT, [(p.a + p.b) / 2, p.z + p.h * 0.52], p.label, { 'font-size': f, fill: NAVY });
    if (no && w > 1) v.text(LT, [(p.a + p.b) / 2, p.z + p.h * 0.52 - fs * 0.85], no, { 'font-size': Math.min(fs * 0.6, w / (no.length * 0.72)), fill: '#8a6a2a', 'font-weight': 700 });
  }
  // Asansör / şaft boşlukları
  for (const p of s.shafts) { v.rect(LS, [p.a, p.z0, p.b, p.z1], { fill: '#eef1f6', stroke: 'none' }); }
  const lifts = s.shafts.filter((p) => p.kind === 'elevator').sort((a, b) => a.z0 - b.z0);
  if (lifts.length) { const a = lifts[0]; v.line(LG, [a.a, lifts[0].z0], [a.b, lifts[lifts.length - 1].z1], { stroke: MUTE, 'stroke-width': 0.5 }); v.line(LG, [a.b, lifts[0].z0], [a.a, lifts[lifts.length - 1].z1], { stroke: MUTE, 'stroke-width': 0.5 }); v.text(LT, [(a.a + a.b) / 2, lifts[0].z0 + 1.2], 'ASANSÖR', { 'font-size': fs * 0.5, fill: NAVY }); }
  // Merdiven
  const nF = s.stairs.length ? Math.max(...s.stairs.map((x) => x.floor)) : 0;
  for (const st of s.stairs) {
    const pr = o.stairAlong === false ? null : stairProfile(st, core, st.floor === nF);
    if (!pr) { if (o.stairAlong === false) v.text(LT, [(st.a + st.b) / 2, st.z + st.h / 2], 'Merdiven', { 'font-size': fs * 0.55, fill: NAVY }); continue; }
    v.polyline(LG, pr.beyond, { stroke: MUTE, 'stroke-width': 0.8 });
    const p = pr.cut, e = p[p.length - 1], b = p[0];
    v.poly(LK, [...p, [e[0], e[1] - 0.32], [b[0], b[1] - 0.02]], { fill: CUT, stroke: CUT, 'stroke-width': 0.8 });
    v.rect(LK, [pr.landing.a, pr.landing.z - 0.15, pr.landing.b, pr.landing.z], { fill: CUT, stroke: CUT, 'stroke-width': 0.6 });
    v.line(LG, [b[0], b[1] + 1], [e[0], e[1] + 1], { stroke: MUTE, 'stroke-width': 0.7 });
  }
  // Döşeme, duvar, temel
  v.rect(LK, [s.raft.a, s.raft.z0, s.raft.b, s.raft.z1], { fill: CUT, stroke: NAVY, 'stroke-width': 1.2 });
  for (const q of s.slabs) v.rect(LK, [q.a, q.z0, q.b, q.z1], { fill: CUT, stroke: CUT, 'stroke-width': 0.6 });
  for (const w of s.walls) {
    let z = w.z0;
    const ops = s.openings.filter((x) => Math.abs(x.a - w.a) < 0.01 && x.z0 >= w.z0 - 0.01 && x.z1 <= w.z1 + 0.35).sort((a, b) => a.z0 - b.z0).filter((x, i, a) => i === 0 || x.z0 > a[i - 1].z0 + 0.01);
    for (const x of ops) { if (x.z0 - z > 0.01) v.rect(LK, [w.a, z, w.b, x.z0], { fill: w.ext ? CUT : '#7b8496', stroke: NAVY, 'stroke-width': 0.6 }); z = Math.max(z, x.z1); }
    if (w.z1 - z > 0.01) v.rect(LK, [w.a, z, w.b, w.z1], { fill: w.ext ? CUT : '#7b8496', stroke: NAVY, 'stroke-width': 0.6 });
  }
  for (const x of s.openings) { v.rect(LG, [x.a, x.z0, x.b, x.z1], { fill: x.kind === 'window' ? '#dce9f5' : '#fbf6ea', stroke: x.kind === 'window' ? '#3b6ea8' : '#8a6a2a', 'stroke-width': 0.7 }); if (x.kind === 'window') v.line(LG, [(x.a + x.b) / 2, x.z0], [(x.a + x.b) / 2, x.z1], { stroke: '#3b6ea8', 'stroke-width': 0.9 }); }
  for (const r of s.ramps || []) { const [a, b] = r.pts; v.poly(LK, [a, b, [b[0], b[1] - 0.2], [a[0], a[1] - 0.2]], { fill: CUT, stroke: CUT, 'stroke-width': 0.6 }); v.text(LT, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + fs], r.label, { 'font-size': fs * 0.6, fill: NAVY }); }
  for (const x of s.beyond) v.rect(LG, [x.a, x.z0, x.b, x.z1], { fill: '#fff', stroke: NAVY, 'stroke-width': 0.7 });
  // Çatı
  if (s.roofPoly) { v.poly(LK, s.roofPoly, { fill: '#f4ece2', stroke: NAVY, 'stroke-width': 1.6 }); }
  for (const q of s.parapets || []) v.rect(LK, [q.a, q.z0, q.b, q.z1], { fill: CUT, stroke: NAVY, 'stroke-width': 0.6 });
  if (o.axes) axisBalloons(v, LA, o.axes, true, s.raft.z0 - fs * 2.4, s.ridge + fs, fs);
  const X0 = Math.min(0, s.baseA ?? 0), X1 = Math.max(L, s.baseB ?? L);
  levelMarks(v, LD, levels.list, X1 + fs * 6, fs, L);
  const fl = levels.list.filter((x) => x.floor !== null);
  for (const l of fl) v.dim(LD, [X0, l.z + l.h], [X0, l.z], -fs * 2.6, fmt(l.h), fs * 0.62);
  v.dim(LD, [X0, levels.top], [X0, 0], -fs * 5, `${fmt(levels.top)} m (±0.00 – saçak)`, fs * 0.62);
  v.dim(LD, [0, s.raft.z0], [L, s.raft.z0], -fs * 4.2, `${fmt(L)} m`, fs * 0.7);
  v.text(LD, [L / 2, s.ridge + fs * 2.4], o.title || 'KESİT', { 'font-size': fs, fill: '#8a6a2a', 'font-weight': 700 });
  return { bounds: { minX: X0 - fs * 7.5, minY: s.raft.z0 - fs * 6, maxX: X1 + fs * 18, maxY: s.ridge + fs * 3.6 }, title: o.title || 'Kesit' };
}

/** Çatı planı: saçak, mahya, eğim okları, merdiven evi ışıklığı, asansör kulesi */
export function drawRoofPlan(v, m) {
  v.clear();
  const { W, D, roof, core } = m, ov = roof.type === 'flat' ? 0 : 0.5, fs = Math.max(0.4, Math.max(W, D) / 32);
  const L = v.layer('cati', 'Çatı'), LC = v.layer('cekirdek', 'Çekirdek'), LT = v.layer('etiket', 'Etiketler'), LD = v.layer('olcu', 'Ölçüler'), LA = v.layer('aks', 'Akslar');
  v.rect(L, [-ov, -ov, W + ov, D + ov], { fill: roof.type === 'flat' ? '#eef0f3' : '#f4e6dc', stroke: NAVY, 'stroke-width': 2.4 });
  v.rect(L, [0, 0, W, D], { fill: 'none', stroke: MUTE, 'stroke-width': 0.8, 'stroke-dasharray': '6 4' });
  const st = { stroke: NAVY, 'stroke-width': 1.6 }, pct = `%${fmt(roof.slope * 100, 0)}`;
  const arrow = (a, b) => { v.line(LD, a, b, { stroke: RED, 'stroke-width': 1 }); const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d), n = [d[0] / l, d[1] / l], k = fs * 0.6; v.poly(LD, [b, [b[0] - n[0] * k - n[1] * k * 0.4, b[1] - n[1] * k + n[0] * k * 0.4], [b[0] - n[0] * k + n[1] * k * 0.4, b[1] - n[1] * k - n[0] * k * 0.4]], { fill: RED, stroke: 'none' }); };
  const alongX = W >= D, h = Math.min(W, D) / 2;
  if (roof.type === 'flat') {
    v.rect(L, [0.25, 0.25, W - 0.25, D - 0.25], { fill: 'none', stroke: NAVY, 'stroke-width': 1 });
    for (const [a, b] of [[[W * 0.25, D * 0.5], [W * 0.25, D * 0.15]], [[W * 0.75, D * 0.5], [W * 0.75, D * 0.85]]]) { arrow(a, b); v.text(LT, [a[0] + fs * 1.4, (a[1] + b[1]) / 2], '%2', { 'font-size': fs * 0.7, fill: RED }); }
  } else {
    const hip = roof.type === 'hip', e = hip ? h : -ov;
    const r0 = alongX ? [e, D / 2] : [W / 2, e], r1 = alongX ? [W - e, D / 2] : [W / 2, D - e];
    v.line(L, r0, r1, st);
    if (hip) for (const [c, r] of [[[-ov, -ov], r0], [alongX ? [-ov, D + ov] : [W + ov, -ov], r0], [alongX ? [W + ov, -ov] : [-ov, D + ov], r1], [[W + ov, D + ov], r1]]) v.line(L, c, r, st);
    for (const [a, b] of alongX ? [[[W / 2, D * 0.42], [W / 2, D * 0.12]], [[W / 2, D * 0.58], [W / 2, D * 0.88]]] : [[[W * 0.42, D / 2], [W * 0.12, D / 2]], [[W * 0.58, D / 2], [W * 0.88, D / 2]]]) { arrow(a, b); v.text(LT, [(a[0] + b[0]) / 2 + (alongX ? fs * 1.4 : 0), (a[1] + b[1]) / 2 + (alongX ? 0 : fs)], pct, { 'font-size': fs * 0.7, fill: RED }); }
    v.text(LT, [(r0[0] + r1[0]) / 2 + (alongX ? h * 0.8 : fs * 1.6), (r0[1] + r1[1]) / 2 + (alongX ? fs * 0.7 : h * 0.8)], `Mahya ${kot(m.levels.list.find((x) => x.key === 'mahya').z)}`, { 'font-size': fs * 0.62, fill: NAVY, rotate: alongX ? 0 : 90 });
  }
  const top = m.floors[m.floors.length - 1];
  for (const p of top.coreParts) {
    if (p.kind === 'stair') { v.rect(LC, p.rect, { fill: '#dfe9f3', stroke: NAVY, 'stroke-width': 1.2 }); v.text(LT, [(p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2], 'Merdiven evi çatı ışıklığı', { 'font-size': Math.min(fs * 0.55, (p.rect[2] - p.rect[0]) / 13), fill: NAVY }); }
    if (p.kind === 'elevator') { v.rect(LC, p.rect, { fill: '#cdd5e1', stroke: NAVY, 'stroke-width': 1.2 }); v.text(LT, [(p.rect[0] + p.rect[2]) / 2, (p.rect[1] + p.rect[3]) / 2], 'Asansör kulesi', { 'font-size': Math.min(fs * 0.5, (p.rect[2] - p.rect[0]) / 8), fill: NAVY }); }
    if (p.kind === 'shaft') v.rect(LC, p.rect, { fill: '#9aa6ba', stroke: NAVY, 'stroke-width': 1 });
  }
  void core;
  v.dim(LD, [0, 0], [W, 0], -fs * 3, `${fmt(W)} m`, fs * 0.8); v.dim(LD, [W, 0], [W, D], -fs * 3, `${fmt(D)} m`, fs * 0.8);
  axisBalloons(v, LA, m.axes.x, true, D + fs * 3, -ov, fs); axisBalloons(v, LA, m.axes.y, false, -fs * 3, W + ov, fs);
  return { bounds: { minX: -fs * 4.5, minY: -fs * 5, maxX: W + fs * 5, maxY: D + fs * 4.5 }, title: 'Çatı planı' };
}

/** Duvarlar gerçek kalınlığında dolu çizilir; kapı ve pencere yerleri açılır (pafta görünümü) */
export function thickWalls(v, m, i) {
  const L = v.layer('duvar', 'Duvarlar'), K = v.layer('kapi', 'Kapı ve pencereler');
  for (const w of wallGraph(m.floors[i], m.roomsOf(i), m.rules)) {
    const c0 = w.out === 1 ? w.pos - w.t : w.out === -1 ? w.pos : w.pos - w.t / 2, R = (a, b, k = 0) => (w.axis === 'x' ? [c0 + k, a, c0 + w.t - k, b] : [a, c0 + k, b, c0 + w.t - k]);
    const ends = w.kind === 'bolme' ? 0 : w.out ? 0 : w.t / 2;
    let s = w.lo - ends;
    const solid = (a, b) => { if (b - a > 0.02) v.rect(L, R(a, b), { fill: w.kind === 'bolme' ? '#6b7690' : '#1c2940', stroke: 'none' }); };
    for (const o of w.openings.slice().sort((a, b) => a.lo - b.lo)) {
      solid(s, o.lo); s = o.hi;
      v.rect(K, R(o.lo, o.hi), { fill: '#ffffff', stroke: NAVY, 'stroke-width': 0.5 });
      if (o.kind === 'window') { const mid = w.t / 2; v.rect(K, R(o.lo, o.hi, mid - 0.025), { fill: '#dce9f5', stroke: '#3b6ea8', 'stroke-width': 0.6 }); }
    }
    solid(s, w.hi + ends);
  }
}

/** Kat planı üstüne aks, kolon önerisi, kesit çizgileri ve mahal numaraları */
export function overlayPlan(v, m, i, fs, o = {}) {
  const LA = v.layer('aks', 'Akslar ve kolon önerisi'), LS = v.layer('kesit-cizgi', 'Kesit çizgileri'), LN = v.layer('mahal-no', 'Mahal numaraları');
  const { W, D } = m;
  if (o.axes !== false) {
    axisBalloons(v, LA, m.axes.x, true, D + fs * 3.6, 0, fs); axisBalloons(v, LA, m.axes.y, false, W + fs * 5.6, 0, fs);
    if (m.columns) for (const c of m.columns) v.rect(LA, c.rect, { fill: 'rgba(192,57,43,.35)', stroke: RED, 'stroke-width': 0.6 });
    else for (const x of m.axes.x) for (const y of m.axes.y) { const px = Math.max(0.15, Math.min(W - 0.15, x.v)), py = Math.max(0.3, Math.min(D - 0.3, y.v)); v.rect(LA, [px - 0.15, py - 0.3, px + 0.15, py + 0.3], { fill: 'rgba(192,57,43,.35)', stroke: RED, 'stroke-width': 0.6 }); }
  }
  for (const [k, c] of Object.entries(m.cuts)) {
    const e = fs * 1.6, a = c.axis === 'y' ? [c.pos, -e] : [-e, c.pos], b = c.axis === 'y' ? [c.pos, D + e] : [W + e, c.pos];
    v.line(LS, a, b, { stroke: '#8a2be2', 'stroke-width': 1.4, 'stroke-dasharray': '14 4 3 4' });
    for (const p of [a, b]) v.text(LS, c.axis === 'y' ? [p[0] + fs * 0.7, p[1]] : [p[0], p[1] + fs * 0.7], k.toUpperCase(), { 'font-size': fs * 1.1, fill: '#8a2be2', 'font-weight': 800 });
  }
  if (o.numbers) {
    const rooms = m.roomsOf(i);
    for (const [no, res] of Object.entries(rooms)) if (res && res.ok) for (const r of res.rooms) {
      const n = o.numbers[`${i}|${no}|${r.id}`]; if (!n) continue;
      const q = r.pieces.slice().sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]))[0], w = q[2] - q[0], h = q[3] - q[1], f = Math.min(fs * 0.55, Math.min(w, h) / 4.6, w / (n.length * 0.72));
      v.text(LN, [(q[0] + q[2]) / 2, (q[1] + q[3]) / 2 - f * 2.1], n, { 'font-size': f, fill: '#8a6a2a', 'font-weight': 800, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': f * 0.3 });
    }
  }
}
