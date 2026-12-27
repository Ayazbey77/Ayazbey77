/**
 * Kesit üretici: kat planı modelini düşey bir düzlemle keser. Çizim ayrı bir dosya değildir;
 * plandaki duvar, kapı, pencere, merdiven ve kot değişince kesit de değişir.
 * axis 'y' → düzlem x = pos (ön–arka doğrultusu görünür), axis 'x' → düzlem y = pos.
 */
import { stairFor } from './floorplan.js';

const EPS = 1e-6;
const LIVE_OPEN = (o, pos, c) => pos >= Math.min(o.a[c], o.b[c]) - 0.02 && pos <= Math.max(o.a[c], o.b[c]) + 0.02;

export function defaultCuts(floor, core) {
  const st = floor.coreParts.find((p) => p.kind === 'stair');
  if (!st) return { a: { axis: 'y', pos: floor.W / 2 }, b: { axis: 'x', pos: floor.D / 2 } };
  const q = st.rect, rot = isRot(q, core);
  // A-A merdiven kolundan geçer (PAİY m.57/2-a-6: kesitlerden biri ortak merdivenden geçer)
  const t = 0.25 + core.flightWidth / 2;
  return rot ? { a: { axis: 'x', pos: q[1] + t }, b: { axis: 'y', pos: floor.W * 0.5 } } : { a: { axis: 'y', pos: q[0] + t }, b: { axis: 'x', pos: floor.D * 0.28 } };
}
const isRot = (q, core) => core.stairD > core.stairW + 0.2 && q[2] - q[0] > q[3] - q[1] + 0.2;

/** Bir katın kesit çizgisi üzerindeki mahal dizisi */
export function cutFloor(f, rooms, axis, pos) {
  const c = axis === 'y' ? 0 : 1, a = 1 - c; // c: kesen koordinat, a: kesit boyunca koordinat
  const L = axis === 'y' ? f.D : f.W;
  const spans = [];
  const push = (r, o) => { if (r[c] < pos - EPS && r[c + 2] > pos + EPS && r[a + 2] - r[a] > 0.02) spans.push({ a: r[a], b: r[a + 2], ...o }); };
  for (const u of f.units) {
    const res = rooms && rooms[u.no];
    if (res && res.ok) for (const r of res.rooms) { if (r.outside) { push(r.rect, { kind: 'balkon', label: r.label, unit: u.no, id: r.id, room: r, own: 'u' + u.no }); continue; } for (const p of r.pieces) push(p, { kind: r.kind, label: r.label, unit: u.no, id: r.id, room: r, own: 'u' + u.no }); }
    else for (const p of u.pieces) push(p, { kind: u.commercial ? 'dukkan' : 'unit', label: u.commercial ? 'Dükkan' : `Daire ${u.no}`, unit: u.no, own: 'u' + u.no });
  }
  for (const x of f.circulation) push(x.rect, { kind: x.kind, label: x.label, own: 'ortak' });
  for (const p of f.coreParts) push(p.rect, { kind: p.kind, label: p.label, own: 'core' + p.label, rect: p.rect });
  spans.sort((p, q) => p.a - q.a || p.b - q.b);
  // Aynı mahalin bitişik parçalarını birleştir
  const out = [];
  for (const s of spans) { const l = out[out.length - 1]; if (l && l.id !== undefined && l.id === s.id && l.unit === s.unit && Math.abs(l.b - s.a) < 0.02) l.b = s.b; else out.push({ ...s }); }
  return { spans: out, L };
}

/**
 * in: { floors, core, roomsOf(i), levels, axis, pos, rules, roof: {type, slope}, W, D }
 * out: { L, walls:[{a,b,z0,z1,ext}], slabs:[{a,b,z0,z1}], openings:[{at,t,z0,z1,kind}], spaces, stairs, shafts, roofPoly, raft, ground }
 */
export function buildSection(m) {
  const { floors, levels, axis, pos, rules } = m;
  const c = axis === 'y' ? 0 : 1, L = axis === 'y' ? m.D : m.W;
  const slab = rules.get('qty.slabThickness'), tExt = rules.get('unit.exteriorWall'), tParty = rules.get('unit.partyWall'), tCore = rules.get('core.wallThickness');
  const dh = rules.get('qty.doorHeight');
  const o = { L, axis, pos, walls: [], slabs: [], openings: [], spaces: [], stairs: [], shafts: [], beyond: [] };
  const lv = levels.list.filter((x) => x.floor !== null && x.floor >= 0);
  floors.forEach((f, i) => {
    const z = lv[i].z, h = lv[i].h, top = z + h - slab;
    const rooms = f.commercial ? {} : m.roomsOf(i) || {};
    const { spans } = cutFloor(f, rooms, axis, pos);
    const start = f.terrace && axis === 'y' ? f.terrace[3] : 0;
    const inside = spans.filter((s) => s.kind !== 'balkon');
    // Döşeme: merdiven ve asansör boşluğunda kesilir (zemin katta süreklidir)
    const holes = i === 0 && !m.levels.list.some((x) => x.floor !== null && x.floor < 0) ? [] : inside.filter((s) => s.kind === 'elevator' || s.kind === 'shaft' || s.kind === 'stair');
    let cur = 0;
    for (const q of holes.slice().sort((p, r) => p.a - r.a)) { if (q.a + tCore - cur > 0.05) o.slabs.push({ a: cur, b: q.a + tCore / 2, z0: z - slab, z1: z }); cur = q.b - tCore / 2; }
    if (L - cur > 0.05) o.slabs.push({ a: cur, b: L, z0: z - slab, z1: z });
    // Duvarlar: mahal sınırları
    const bounds = new Map();
    for (const s of inside) for (const [v, side] of [[s.a, 'r'], [s.b, 'l']]) { const k = v.toFixed(2); const e = bounds.get(k) || { v, l: null, r: null }; e[side] = s; bounds.set(k, e); }
    for (const { v, l, r } of bounds.values()) {
      const ext = v < start + 0.03 || v > L - 0.03;
      const core = [l, r].some((s) => s && ['stair', 'elevator', 'shaft', 'service'].includes(s.kind));
      const party = !ext && !core && (!l || !r || l.own !== r.own);
      const open = l && r && ['hall', 'corridor', 'entrance'].includes(l.kind) && ['hall', 'corridor', 'entrance'].includes(r.kind);
      if (open) continue;
      const t = ext ? tExt : core ? tCore : party ? tParty : 0.1;
      const wa = ext ? (v < start + 0.03 ? v : v - t) : v - t / 2;
      o.walls.push({ a: wa, b: wa + t, z0: z, z1: top, ext, party });
      const at = (w) => LIVE_OPEN(w, pos, c) && Math.abs(w.a[1 - c] - v) < 0.06 && Math.abs(w.b[1 - c] - v) < 0.06;
      for (const s of [l, r]) if (s && s.room) {
        for (const w of s.room.windows || []) if (at(w)) o.openings.push({ a: wa, b: wa + t, z0: z + (w.high ? 1.6 : 0.9), z1: z + (w.high ? 2.2 : 2.4), kind: 'window' });
        for (const d of [...(s.room.doors || []), ...(s.room.entrance ? [s.room.entrance] : [])]) if (at(d)) o.openings.push({ a: wa, b: wa + t, z0: z, z1: z + dh, kind: 'door' });
      }
    }
    for (const s of spans) {
      if (s.kind === 'balkon') { o.slabs.push({ a: s.a, b: s.b, z0: z - slab, z1: z, balcony: true }); const outer = s.a < 0 ? s.a : s.b - 0.05; o.beyond.push({ a: outer, b: outer + 0.05, z0: z, z1: z + rules.get('roof.parapet'), kind: 'railing' }); if (s.room) for (const d of s.room.doors) { const v = s.a < 0 ? 0 : L; if (LIVE_OPEN(d, pos, c)) o.openings.push({ a: v ? L - tExt : 0, b: v ? L : tExt, z0: z, z1: z + 2.2, kind: 'door' }); } continue; }
      if (s.kind === 'stair') o.stairs.push({ ...s, z, h, floor: i });
      else if (s.kind === 'elevator' || s.kind === 'shaft') o.shafts.push({ ...s, z0: z, z1: z + h });
      else o.spaces.push({ a: s.a, b: s.b, z, h, label: s.label, unit: s.unit, id: s.id, floor: i, kind: s.kind });
    }
  });
  o.top = levels.top;
  o.slabs.push({ a: 0, b: L, z0: o.top - slab, z1: o.top, roof: true });
  // Bodrumlar ve temel
  for (const b of levels.list.filter((x) => x.floor !== null && x.floor < 0)) {
    const bl = m.basement && m.basement.ok ? m.basement.levels[-b.floor - 1] : null;
    if (bl) { cutBasement(o, m, bl, b, levels); continue; }
    o.slabs.push({ a: 0, b: L, z0: b.z - (b === levels.list[1] ? 0 : slab), z1: b.z });
    const t = rules.get('qty.basementWall');
    o.walls.push({ a: 0, b: t, z0: b.z, z1: b.z + b.h - slab, ext: true }, { a: L - t, b: L, z0: b.z, z1: b.z + b.h - slab, ext: true });
    o.spaces.push({ a: t, b: L - t, z: b.z, h: b.h, label: b.name + ' (otopark, sığınak, teknik)', kind: 'bodrum', floor: b.floor });
  }
  o.baseA = Math.min(0, ...(o.voids || []).map((q) => q.a)); o.baseB = Math.max(L, ...(o.voids || []).map((q) => q.b));
  o.raft = { a: o.baseA - 0.5, b: o.baseB + 0.5, z0: levels.low - levels.raft, z1: levels.low };
  if (!levels.list.some((x) => x.floor !== null && x.floor < 0) && levels.low < lv[0].z - slab - 0.01) o.fill = { a: 0, b: L, z0: levels.low, z1: lv[0].z - slab };
  // Çatı
  const ov = 0.5, W = m.W, D = m.D, ridgeAlongX = W >= D, span = Math.min(W, D);
  const rise = (span / 2) * m.roof.slope;
  const across = ridgeAlongX === (axis === 'y'); // kesit mahyaya dik mi
  const T = o.top;
  if (m.roof.type === 'flat') o.parapets = [{ a: 0, b: tExt, z0: T, z1: T + rules.get('roof.parapet') }, { a: L - tExt, b: L, z0: T, z1: T + rules.get('roof.parapet') }];
  else if (across) o.roofPoly = [[-ov, T], [L + ov, T], [L / 2, T + rise]];
  else if (m.roof.type === 'gable') { const y = Math.max(0, 1 - Math.abs(pos - (axis === 'y' ? W : D) / 2) / (span / 2)) * rise; o.roofPoly = [[-ov, T], [L + ov, T], [L + ov, T + y], [-ov, T + y]]; }
  else { const y = Math.max(0, 1 - Math.abs(pos - (axis === 'y' ? W : D) / 2) / (span / 2)) * rise; const ins = span / 2 * (rise ? y / rise : 0); o.roofPoly = [[-ov, T], [L + ov, T], [L - ins, T + y], [ins, T + y]]; }
  o.ridge = T + (m.roof.type === 'flat' ? 0 : rise);
  return o;
}

/** Bodrum katının kesiti: gerçek dış hat, hacimler, bahçe altı döşemesi ve rampa */
function cutBasement(o, m, l, b, levels) {
  const { rules, axis, pos } = m, c = axis === 'y' ? 0 : 1, d = 1 - c, L = o.L, slab = rules.get('qty.slabThickness'), t = rules.get('qty.basementWall'), P = m.basement;
  const cut = (r) => (r[c] < pos - 1e-6 && r[c + 2] > pos + 1e-6 ? [r[d], r[d + 2]] : null), top = b.z + b.h - slab, last = b === levels.list[1];
  const iv = []; for (const q of [l.outline, ...l.ext].map(cut).filter(Boolean).sort((p, q) => p[0] - q[0])) { const e = iv[iv.length - 1]; if (e && q[0] <= e[1] + 0.01) e[1] = Math.max(e[1], q[1]); else iv.push(q.slice()); }
  const IR = l.inRamp, rp = IR && cut(IR.rect), along = rp && d === 1, zg = Math.min(levels.list.find((x) => x.floor === 0).z, 0) - rules.get('basement.soil'), gs = rules.get('basement.gardenSlab');
  o.voids = o.voids || []; o.ramps = o.ramps || [];
  for (const [a, e] of iv) {
    const first = l.index === 1, zt = first ? zg - gs : top;
    o.voids.push({ a, b: e, z0: b.z, z1: top });
    if (!last) o.slabs.push({ a, b: e, z0: b.z - slab, z1: b.z });
    if (first) { if (a < -0.01) o.slabs.push({ a: along ? Math.max(a, rp[1]) : !along && rp ? Math.max(a, Math.min(0, rp[1])) : a, b: 0, z0: zg - gs, z1: zg, garden: true }); if (e > L + 0.01) o.slabs.push({ a: L, b: !along && rp && rp[0] >= L - 0.01 ? Math.min(e, rp[0]) : e, z0: zg - gs, z1: zg, garden: true }); }
    if (!(along && Math.abs(a - l.outline[1]) < 0.6)) o.walls.push({ a, b: a + t, z0: b.z, z1: a < -0.01 ? zt : top, ext: true });
    o.walls.push({ a: e - t, b: e, z0: b.z, z1: e > L + 0.01 ? zt : top, ext: true });
  }
  o.slabs = o.slabs.filter((q) => q.b - q.a > 0.02);
  if (rp && !along && l.index === 1 && !iv.some(([a, e]) => a < rp[0] + 0.1 && e > rp[1] - 0.1)) { const z = IR.z0 + ((IR.z1 - IR.z0) * (pos - IR.rect[1])) / (IR.rect[3] - IR.rect[1]); o.voids.push({ a: rp[0], b: rp[1], z0: z, z1: 0 }); if (z < -0.05) o.walls.push(rp[0] < 0 ? { a: rp[0], b: rp[0] + 0.25, z0: z - 0.2, z1: 0, ext: true } : { a: rp[1] - 0.25, b: rp[1], z0: z - 0.2, z1: 0, ext: true }); }
  if (rp) { const zAt = (y) => { const k = (y - IR.rect[1]) / (IR.rect[3] - IR.rect[1]); return IR.z0 + (IR.z1 - IR.z0) * (IR.dir > 0 ? k : 1 - k); }; if (along) o.ramps.push({ pts: [[rp[0], zAt(IR.rect[1])], [rp[1], zAt(IR.rect[3])]], label: `Rampa %${Math.round(((IR.z0 - IR.z1) / (IR.rect[3] - IR.rect[1])) * 100)}` }); else o.ramps.push({ pts: [[rp[0], zAt(pos)], [rp[1], zAt(pos)]], label: 'Rampa' }); }
  const sp = (q, label, kind, id) => o.spaces.push({ a: q[0], b: q[1], z: b.z, h: b.h, label, kind, unit: id ? 'ortak' : undefined, id, floor: b.floor });
  for (const a of [...l.aisles, ...l.walk]) { const q = cut(a.rect); if (q && !(rp && along && q[0] < rp[1])) sp(q, a.label, 'otopark'); }
  const st = l.stalls.map((s) => cut(s.rect)).filter(Boolean).sort((p, q) => p[0] - q[0]), g = [];
  for (const q of st) { const e = g[g.length - 1]; if (e && q[0] - e[1] < 0.35) { e[1] = q[1]; e.n++; } else { const x = q.slice(); x.n = 1; g.push(x); } }
  for (const q of g) sp(q, q.n > 1 ? `${q.n} park yeri` : 'Park yeri', 'otopark');
  const ring = (r, w, label, id) => { const q = cut(r); if (!q) return; o.walls.push({ a: q[0], b: q[0] + w, z0: b.z, z1: top }, { a: q[1] - w, b: q[1], z0: b.z, z1: top }); if (label) sp([q[0] + w, q[1] - w], label, 'bodrum', id); };
  for (const r of l.rooms) ring(r.rect, r.kind === 'siginak' ? 0.3 : 0.1, r.label, r.kind);
  ring(P.lobby, 0.1, 'Otopark giriş holü', 'hol');
  for (const p of P.coreParts) { const q = cut(p.rect); if (!q) continue; o.walls.push({ a: q[0] - 0.12, b: q[0] + 0.13, z0: b.z, z1: top }, { a: q[1] - 0.13, b: q[1] + 0.12, z0: b.z, z1: top }); if (p.kind === 'stair') o.stairs.push({ ...p, a: q[0], b: q[1], z: b.z, h: b.h, floor: b.floor }); else if (p.kind === 'elevator' || p.kind === 'shaft') o.shafts.push({ ...p, a: q[0], b: q[1], z0: b.z, z1: b.z + b.h }); }
}

/** Merdiven profili: kat holünden başlayan 1. kol, ara sahanlık, geri dönen 2. kol. Dönüş: {cut:[[s,z]], beyond:[[s,z]], landing} */
export function stairProfile(st, core, last) {
  const S = stairFor(core, st.h), t = 0.25, n = S.perFlight, rh = S.riserHeight, tr = core.tread;
  const s0 = st.a + t + 0.05 + (core.floorLanding || 0);
  const up = [[s0, st.z]];
  for (let k = 1; k <= n; k++) { const x = s0 + (k - 1) * tr; up.push([x, st.z + k * rh]); if (k < n) up.push([x + tr, st.z + k * rh]); }
  const mid = st.z + n * rh, x1 = s0 + (n - 1) * tr;
  const back = [[x1, mid]];
  const n2 = S.risers - n;
  for (let k = 1; k <= n2; k++) { const x = x1 - (k - 1) * tr; back.push([x, mid + k * rh]); if (k < n2) back.push([x - tr, mid + k * rh]); }
  return last ? null : { cut: up, beyond: back, landing: { a: x1, b: st.b - t, z: mid } };
}
