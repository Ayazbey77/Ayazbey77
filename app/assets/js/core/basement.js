/**
 * Bodrum kat planlayıcı: otopark yolu, park yerleri, rampa, sığınak ve teknik hacimler.
 * Koordinatlar bina yerel sistemindedir (y = 0 ön cephe, y < 0 ön bahçe). Deterministiktir.
 * Dayanak: Otopark Yönetmeliği m.4, m.5, m.8, Ek-1 (27.12.2025 değişikliği dahil), Sığınak Yönetmeliği m.6-8 (RG 07.11.2025-33070),
 * PAİY m.23/2, m.36. Sınırlar rules-tr.json'dan okunur.
 */
import * as G from './geometry.js';
import { unionPolygon } from './floorplan.js';

const EPS = 1e-6, R2 = (v) => Math.round(v * 100) / 100;
const hit = (a, b, m = 0.005) => a[0] < b[2] - m && a[2] > b[0] + m && a[1] < b[3] - m && a[3] > b[1] + m;
const A = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
const inside = (r, o) => r[0] >= o[0] - EPS && r[1] >= o[1] - EPS && r[2] <= o[2] + EPS && r[3] <= o[3] + EPS;
/** İki dikdörtgenin ortak kenar uzunluğu */
const touch = (a, b) => {
  const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]), oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
  if (Math.abs(a[3] - b[1]) < 0.02 || Math.abs(b[3] - a[1]) < 0.02) return Math.max(0, ox);
  if (Math.abs(a[2] - b[0]) < 0.02 || Math.abs(b[2] - a[0]) < 0.02) return Math.max(0, oy);
  return 0;
};
export const SCOPE_LABEL = { bina: 'Yalnız bina altı', bahce: 'Bina + yan ve arka bahçe altı', on: 'Bina + ön bahçe dahil (idare izniyle)' };

function rectIn(r, poly) {
  const c = [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  const cx = (r[0] + r[2]) / 2, cy = (r[1] + r[3]) / 2;
  const near = c.map(([x, y]) => [x + (cx - x) * 0.002, y + (cy - y) * 0.002]);
  return near.every((p) => G.pointInPolygon(p, poly)) && !poly.some((p) => p[0] > r[0] + 0.02 && p[0] < r[2] - 0.02 && p[1] > r[1] + 0.02 && p[1] < r[3] - 0.02);
}
function grow(rect, poly, dirs, step = 0.1, max = 60) {
  const r = rect.slice();
  for (const [d, lim] of dirs) for (let k = 0; k < (lim || max) / step - EPS; k++) { const q = r.slice(); q[d] = R2(q[d] + (d < 2 ? -step : step)); if (!rectIn(q, poly)) break; r[d] = q[d]; }
  return r;
}

/** Zorunlu araç sayısı – Otopark Yönetmeliği Ek-1; konutta brüt alan, diğerlerinde emsale konu alan (m.8/3) */
export function requiredCars(units, rules) {
  const g = (k) => rules.get(k), rows = {};
  const add = (k, n, v) => { rows[k] = rows[k] || { label: k, units: 0, cars: 0 }; rows[k].units += n; rows[k].cars += v; };
  for (const u of units) {
    if (u.commercial) { add('Dükkân, mağaza', 1, Math.max(1, u.gross / g('parking.shopPerM2'))); continue; }
    if (/^Ofis/.test(u.type)) { add('Büro', 1, Math.max(1, u.gross / g('parking.officePerM2'))); continue; }
    const [k, v] = u.gross < g('parking.unitSmallMax') ? ['Konut < 80 m²', g('parking.perUnitSmall')] : u.gross < g('parking.unitMidMax') ? ['Konut 80–120 m²', g('parking.perUnitMid')] : u.gross < g('parking.unitLargeMax') ? ['Konut 120–180 m²', g('parking.perUnitLarge')] : ['Konut ≥ 180 m²', g('parking.perUnitXL')];
    add(k, 1, v);
  }
  const list = Object.values(rows), sum = list.reduce((a, r) => a + r.cars, 0);
  return { cars: Math.ceil(sum - 1e-3), rows: list.map((r) => ({ ...r, cars: R2(r.cars) })) };
}

/** Sığınak ihtiyacı – Sığınak Yönetmeliği m.7, m.8 */
export function requiredShelter(units, rules, emsalArea = 0) {
  const homes = units.filter((u) => !u.commercial && !/^Ofis/.test(u.type)), other = units.filter((u) => !homes.includes(u));
  const n = homes.length, need = n >= rules.get('shelter.minUnits') || (other.length > 0 && emsalArea >= rules.get('shelter.minEmsal'));
  let p = 0;
  for (const u of homes) { const m = /^(\d)\+(\d)/.exec(u.type), rc = m ? Number(m[1]) + Number(m[2]) : 1; p += rc <= 1 ? 2 : rc === 2 ? 3 : 4; }
  p += Math.ceil(other.reduce((a, u) => a + u.gross, 0) / rules.get('shelter.m2PerPersonOther'));
  const wc = Math.max(1, Math.floor(p / 100) + (p % 100 > 50 ? 1 : 0));
  const net = need ? p * rules.get('shelter.m2PerPerson') : 0;
  return { required: need, persons: p, net, wcPairs: need ? wc : 0, kitchen: need && net > 100, exits: net > 100 ? 2 : 1 };
}

/** Su deposu hacmi (m³) – PAİY m.36 */
export function waterTank(homes, umumi) { return umumi ? 15 : homes < 10 ? 3 : 5 + 0.5 * Math.max(0, homes - 10); }

/* ------------------------------------------------------------------ */
const COL = 0.3; // iki park yerinde bir, kolon için bırakılan aralık (m)
function fillRow(axis, lo, hi, c0, c1, w, blocks, inner, phase = null) {
  // axis 'x': yerler x boyunca dizilir, derinlik [c0,c1] y'de
  const out = []; let s = lo;
  const mk = (p) => (axis === 'x' ? [p, c0, p + w, c1] : [c0, p, c1, p + w]);
  if (!inside(axis === 'x' ? [inner[0], c0, inner[0] + 0.1, c1] : [c0, inner[1], c1, inner[1] + 0.1], inner)) return out;
  const i0 = axis === 'x' ? 0 : 1, per = 2 * w + COL;
  if (phase !== null) { // kolon aksları sabit: phase + k·periyot
    for (let k = Math.floor((lo - phase) / per) - 1; phase + k * per < hi; k++) for (const q of [0, 1]) { const p = phase + k * per + COL / 2 + q * w; if (p < lo - EPS || p + w > hi + EPS) continue; const c = mk(p); if (!blocks.some((b) => hit(c, b))) out.push(c); }
    return out;
  }
  let run = 0;
  while (s + w <= hi + EPS) {
    const r = mk(s), b = blocks.find((q) => hit(r, q));
    if (b) { s = Math.max(s + 0.05, b[i0 + 2]); run = 0; continue; }
    out.push(r); s += w; if (++run % 2 === 0) s += COL;
  }
  return out;
}

/** Sığınak iç düzeni: giriş (dik açı dönüşlü), tuvaletler, mutfak nişi bir şeritte; kalan net alan kişi başı 1 m² */
function shelterDims(sh) {
  const t = 0.3, strip = 1.5 + sh.wcPairs * 2.4 + (sh.kitchen ? 1.3 : 0), sd = 1.9;
  const out = [];
  for (const l of [strip, 6, 7.5, 9, 11, 13, 16, 20]) { if (l < strip - EPS) continue; const d = (sh.net + strip * sd + 1.8) / l; if (d < 3.2 || Math.max(l, d) / Math.min(l, d) > 3.2) continue; out.push({ along: R2(l + 2 * t), deep: R2(Math.ceil((d + 2 * t) * 20) / 20) }); }
  return out;
}
function shelterParts(rect, side, sh) {
  const t = 0.3, q = [rect[0] + t, rect[1] + t, rect[2] - t, rect[3] - t], sd = 1.8;
  const hor = side === 'S' || side === 'N', L0 = hor ? q[0] : q[1];
  const mk = (a, b) => (side === 'S' ? [L0 + a, q[1], L0 + b, q[1] + sd] : side === 'N' ? [L0 + a, q[3] - sd, L0 + b, q[3]] : side === 'W' ? [q[0], L0 + a, q[0] + sd, L0 + b] : [q[2] - sd, L0 + a, q[2], L0 + b]);
  const lane = mk(0, 1.5); lane[side === 'S' ? 3 : side === 'N' ? 1 : side === 'W' ? 2 : 0] += side === 'S' || side === 'W' ? 1.1 : -1.1;
  const parts = [{ label: 'Giriş', rect: lane }]; let s = 1.5;
  for (let i = 0; i < sh.wcPairs; i++) { parts.push({ label: 'WC-E', rect: mk(s, s + 1.2) }, { label: 'WC-K', rect: mk(s + 1.2, s + 2.4) }); s += 2.4; }
  if (sh.kitchen) parts.push({ label: 'Niş', rect: mk(s, s + 1.3) });
  const net = A(q) - parts.reduce((a, p) => a + A(p.rect), 0) - s * 0.1;
  const d = mk(0.3, 1.2), door = hor ? { a: [d[0], side === 'S' ? rect[1] : rect[3]], b: [d[2], side === 'S' ? rect[1] : rect[3]] } : { a: [side === 'W' ? rect[0] : rect[2], d[1]], b: [side === 'W' ? rect[0] : rect[2], d[3]] };
  // İç açıklık giriş bölmesinin yan yüzünde: giren kişi en az bir kez dik açıyla döner
  const u = L0 + 1.5, f = side === 'S' ? q[1] : side === 'N' ? q[3] : side === 'W' ? q[0] : q[2], sg = side === 'S' || side === 'W' ? 1 : -1, c0 = f + sg * (sd + 0.08), c1 = f + sg * (sd + 1.02);
  const inner = hor ? { a: [u, c0], b: [u, c1] } : { a: [c0, u], b: [c1, u] };
  return { parts, net: R2(net), door, inner, strip: s + 2 * t };
}

/** Verilen boyutlar için, erişim alanlarına (yol, koridor, hol) dayanan konum adayları */
function roomSpots(dims, access, inner, solid) {
  const out = [], seen = new Set();
  const push = (r, side) => { r = r.map(R2); const k = r.join() + side; if (seen.has(k) || !inside(r, inner) || solid.some((b) => hit(r, b))) return; seen.add(k); out.push({ rect: r, side }); };
  for (const { along: l, deep: d } of dims) for (const q of access) {
    const xs = [inner[0], inner[2] - l, q[0], q[2] - l], ys = [inner[1], inner[3] - l, q[1], q[3] - l];
    for (const b of solid) { xs.push(b[0] - l, b[2]); ys.push(b[1] - l, b[3]); }
    for (const x of xs) { if (Math.min(x + 1.5, q[2]) - Math.max(x, q[0]) >= 1.2) { push([x, q[3], x + l, q[3] + d], 'S'); push([x, q[1] - d, x + l, q[1]], 'N'); } }
    for (const y of ys) { if (Math.min(y + 1.5, q[3]) - Math.max(y, q[1]) >= 1.2) { push([q[2], y, q[2] + d, y + l], 'W'); push([q[0] - d, y, q[0], y + l], 'E'); } }
  }
  return out;
}

/** Hacmin erişim alanıyla ortak kenarının ortasında kapı */
function doorOn(r, acc, w) {
  let b = null;
  for (const z of acc) {
    const x0 = Math.max(r[0], z[0]), x1 = Math.min(r[2], z[2]), y0 = Math.max(r[1], z[1]), y1 = Math.min(r[3], z[3]);
    const put = (len, d) => { if (len >= w + 0.1 && (!b || len > b.len)) b = { len, ...d }; };
    for (const y of [r[1], r[3]]) if (Math.abs(y - (y === r[1] ? z[3] : z[1])) < 0.02) put(x1 - x0, { a: [(x0 + x1 - w) / 2, y], b: [(x0 + x1 + w) / 2, y] });
    for (const x of [r[0], r[2]]) if (Math.abs(x - (x === r[0] ? z[2] : z[0])) < 0.02) put(y1 - y0, { a: [x, (y0 + y1 - w) / 2], b: [x, (y0 + y1 + w) / 2] });
  }
  return b ? { a: b.a.map(R2), b: b.b.map(R2) } : null;
}

/** Kat holünden otopark yoluna yaya geçişi (bir veya iki parçalı) */
function walkway(lobby, coreR, aisles, blocks, inner) {
  const w = 1.4, L = lobby; let best = null;
  const ok = (r) => A(r) < 0.01 || (inside(r, inner) && !blocks.some((b) => hit(r, b)) && !hit(r, coreR));
  const consider = (rs) => { const q = rs.filter((r) => A(r) > 0.01); if (!q.every(ok)) return; const s = q.reduce((a, r) => a + A(r), 0); if (!best || s < best.s) best = { s, rs: q }; };
  for (const a of aisles) {
    if (touch(L, a) >= 1 || hit(L, a)) return [];
    for (const x of [L[0], (L[0] + L[2] - w) / 2, L[2] - w]) if (x >= a[0] - EPS && x + w <= a[2] + EPS) consider([a[1] >= L[3] ? [x, L[3], x + w, a[1]] : [x, a[3], x + w, L[1]]]);
    for (const y of [L[1], L[3] - w]) if (y >= a[1] - EPS && y + w <= a[3] + EPS) consider([a[0] >= L[2] ? [L[2], y, a[0], y + w] : [a[2], y, L[0], y + w]]);
    for (const [x0, x1] of [[L[0] - w, L[0]], [L[2], L[2] + w]]) { if (x0 < a[0] - EPS || x1 > a[2] + EPS) continue; consider([a[1] >= L[3] ? [x0, L[1], x1, a[1]] : [x0, a[3], x1, L[3]]]); }
  }
  return best ? best.rs : null;
}

/**
 * Tek bodrum katı. o: { outline, entry:{strip:[x0,x1], y, dir, side}, down: null|{...}, coreR, lobby, aw, sh (sığınak bu katta mı), tech:[{label,kind,area}], want, rules }
 */
function planLevel(o) {
  const { outline: B, entry: en, coreR, lobby, aw, rules } = o;
  const t = rules.get('qty.basementWall'), sw = rules.get('parking.stallWidth'), sl = rules.get('parking.stallLength');
  const inner = [B[0] + t, B[1] + t, B[2] - t, B[3] - t];
  const cands = [];
  const step = 0.25;
  const y0 = en.dir > 0 ? Math.max(inner[1], en.y) : inner[1], y1 = en.dir > 0 ? inner[3] - aw : Math.min(inner[3], en.y) - aw;
  const ys = new Set(); for (let y = y0; y <= y1 + EPS; y += step) ys.add(R2(y)); for (const y of [y1, coreR[3], lobby[1] - aw, lobby[3], coreR[1] - aw, inner[1] + sl, inner[3] - aw - sl]) if (y >= y0 - EPS && y <= y1 + EPS) ys.add(R2(y));
  const outer = en.side === 'left' ? en.strip[0] : en.strip[1];
  for (const a of ys) {
    const H = [Math.min(inner[0], en.side === 'left' ? outer : inner[0]), a, Math.max(inner[2], en.side === 'right' ? outer : inner[2]), a + aw];
    if (hit(H, coreR) || hit(H, lobby)) continue;
    // Rampa sonundan yola düz bağlantı
    const link = en.dir > 0 ? [en.strip[0], Math.min(en.y, a), en.strip[1], a] : [en.strip[0], a + aw, en.strip[1], Math.max(en.y, a + aw)];
    const rampB = en.dir > 0 ? [en.strip[0], -1e3, en.strip[1], a] : [en.strip[0], a + aw, en.strip[1], 1e3];
    // Alt kata inen rampa bu katın yolundan başlar
    let downR = null;
    if (o.down) { const d = o.down, dd = d.dirs.map((s) => { const q = s > 0 ? [d.strip[0], a + aw, d.strip[1], a + aw + d.L] : [d.strip[0], a - d.L, d.strip[1], a]; return { q, s }; }).find(({ q, s }) => d.allowed(q, s)); if (!dd) continue; downR = { rect: dd.q, dir: dd.s }; }
    const Hx = downR ? [Math.min(H[0], downR.rect[0]), H[1], Math.max(H[2], downR.rect[2]), H[3]] : H;
    const base = [coreR, lobby, rampB, ...(downR ? [downR.rect] : [])];
    const vUp = [null], vDn = [null];
    if (inner[3] - a - aw > 3.6) for (let x = inner[0]; x + aw <= inner[2] + EPS; x += 0.5) { const q = [R2(x), a + aw, R2(x + aw), inner[3]]; if (!base.some((b) => hit(q, b))) vUp.push(q); }
    if (a - inner[1] > 3.6) for (let x = inner[0]; x + aw <= inner[2] + EPS; x += 0.5) { const q = [R2(x), inner[1], R2(x + aw), a]; if (!base.some((b) => hit(q, b))) vDn.push(q); }
    const half = (V, up, blocks, ph = null) => {
      const row = up ? [a + aw, a + aw + sl] : [a - sl, a], hx = (bl) => fillRow('x', inner[0], inner[2], row[0], row[1], sw, bl, inner, ph);
      if (!V) return hx([...blocks]);
      const vr = (from, bl) => [...fillRow('y', from[0], from[1], V[0] - sl, V[0], sw, bl, inner), ...fillRow('y', from[0], from[1], V[2], V[2] + sl, sw, bl, inner)];
      const bl = [...blocks, V], p1 = hx(bl), q1 = up ? [row[1], V[3]] : [V[1], row[0]], r1 = [...p1, ...vr(q1, [...bl, ...p1])];
      const p2 = vr([V[1], V[3]], bl), r2 = [...p2, ...hx([...bl, ...p2])];
      return r2.length > r1.length ? r2 : r1;
    };
    const solve = (Vu, Vd, extra, ph = null) => { const w0 = o.walk ? o.walk : walkway(lobby, coreR, [Hx, Vu, Vd].filter(Boolean), [rampB, ...(downR ? [downR.rect] : []), ...extra], inner); if (!w0) return null; const bl = [...base, ...w0, ...extra]; return { stalls: [...half(Vu, true, bl, ph), ...half(Vd, false, bl, ph)], walk: w0, ph }; };
    const pick = (list, up) => { let b = { V: null, n: -1 }; for (const V of list) { const s = solve(up ? V : null, up ? null : V, []); if (!s) continue; const n = half(V, up, [...base, ...s.walk]).length - (V ? 0.01 : 0); if (n > b.n) b = { V, n }; } return b.V; };
    const Vu = pick(vUp, true), Vd = pick(vDn, false), s = solve(Vu, Vd, []);
    if (!s) continue;
    cands.push({ a, H: Hx, link, Vu, Vd, downR, base, solve, n: s.stalls.length });
  }
  cands.sort((p, q) => q.n - p.n || p.a - q.a);
  let best = null;
  const score = (n, sh) => Math.min(n, o.want) * 100 + Math.min(4, Math.max(0, n - o.want)) + (sh ? 5000 : 0);
  const per = 2 * sw + COL, phases = Array.from({ length: 9 }, (_, i) => (i * per) / 9);
  for (const c of cands.slice(0, 10)) {
    const variants = o.sh && o.sh.required ? [] : [{ extra: [], room: null }];
    if (o.sh && o.sh.required) {
      for (const [Vu, Vd] of [[c.Vu, c.Vd], [c.Vu, null], [null, c.Vd], [null, null]]) {
        const w = walkway(lobby, coreR, [c.H, Vu, Vd].filter(Boolean), c.base.slice(2), inner); if (!w) continue;
        const acc = [c.H, Vu, Vd, lobby, ...w].filter(Boolean);
        for (const sp of roomSpots(shelterDims(o.sh), acc, inner, [...c.base, c.H, Vu, Vd, ...w].filter(Boolean))) variants.push({ extra: [sp.rect], room: sp, Vu, Vd });
      }
      variants.push({ extra: [], room: null });
    }
    for (const v of variants) {
      const Vu = v.Vu !== undefined ? v.Vu : c.Vu, Vd = v.Vd !== undefined ? v.Vd : c.Vd, up = c.solve(Vu, Vd, v.extra);
      if (!up || (best && score(up.stalls.length + 2, v.room) <= best.q)) continue; // aralıklı dizilim bundan fazlasını veremez
      for (const ph of phases) {
        const s = c.solve(Vu, Vd, v.extra, ph), q = score(s.stalls.length, v.room);
        if (!best || q > best.q) best = { q, c, Vu, Vd, room: v.room, ...s };
      }
    }
    if (best && best.stalls.length >= o.want && (!o.sh || !o.sh.required || best.room)) break;
  }
  if (!best) return null;
  const { c } = best, aisles = [{ rect: c.H, label: 'Otopark yolu' }, best.Vu && { rect: best.Vu, label: 'Otopark yolu' }, best.Vd && { rect: best.Vd, label: 'Otopark yolu' }].filter(Boolean);
  if (A(c.link) > 0.05) aisles.push({ rect: c.link, label: 'Rampa bağlantısı' });
  const rooms = []; let stalls = best.stalls;
  if (best.room) { const p = shelterParts(best.room.rect, best.room.side, o.sh); const q = best.room.rect, hor = 'SN'.includes(best.room.side), len = hor ? q[2] - q[0] : q[3] - q[1], e0 = (hor ? q[2] : q[3]) - 1.6, room = { kind: 'siginak', label: 'Sığınak', rect: q, net: p.net, parts: p.parts, door: p.door, inner: p.inner, side: best.room.side };
    if (o.sh.exits > 1 && len - p.strip >= 1.6) { const y = best.room.side === 'S' ? q[1] : best.room.side === 'N' ? q[3] : best.room.side === 'W' ? q[0] : q[2], strip = hor ? [e0, y - 0.01, e0 + 1.2, y + 0.01] : [y - 0.01, e0, y + 0.01, e0 + 1.2]; if ([c.H, best.Vu, best.Vd].filter(Boolean).some((z) => strip[0] >= z[0] - 0.02 && strip[2] <= z[2] + 0.02 && strip[1] >= z[1] - 0.02 && strip[3] <= z[3] + 0.02)) room.door2 = hor ? { a: [e0 + 0.15, y], b: [e0 + 1.05, y] } : { a: [y, e0 + 0.15], b: [y, e0 + 1.05] }; }
    rooms.push(room); }
  // Teknik hacimler: önce boş kalan yere; yer yoksa ihtiyaç fazlası park yerinin yerine
  const acc = [c.H, best.Vu, best.Vd, lobby, ...best.walk].filter(Boolean);
  for (const q of o.tech || []) {
    const solid = () => [...c.base, ...acc, ...rooms.map((r) => r.rect), ...stalls];
    const dims = [1.6, 2, 2.4, 3, 3.6, 4.4, 5.5, 7].map((d) => ({ deep: d, along: R2(Math.ceil((q.area / d) * 20) / 20) })).filter((d) => d.along >= 1.6 && Math.max(d.along, d.deep) / Math.min(d.along, d.deep) <= 3.5);
    let sp = roomSpots(dims, acc, inner, solid())[0];
    if (!sp) {
      const k = Math.ceil((q.area / sl) / sw - EPS);
      for (let i = stalls.length - 1; i >= 0 && !sp; i--) { const g = [stalls[i]]; for (const s of stalls) if (g.length < k && s !== stalls[i] && touch(g[g.length - 1], s) > sl - 0.1) g.push(s); if (g.length < k || stalls.length - k < Math.min(o.want, stalls.length - k)) continue; const r = [Math.min(...g.map((x) => x[0])), Math.min(...g.map((x) => x[1])), Math.max(...g.map((x) => x[2])), Math.max(...g.map((x) => x[3]))]; stalls = stalls.filter((s) => !g.includes(s)); sp = { rect: r, side: null }; }
    }
    if (sp) rooms.push({ kind: q.kind, label: q.label, rect: sp.rect, net: R2((sp.rect[2] - sp.rect[0] - 0.2) * (sp.rect[3] - sp.rect[1] - 0.2)), side: sp.side, note: q.note });
    else rooms.push({ kind: q.kind, label: q.label, missing: true, area: q.area });
  }
  // Çıkmaz yol kolunu son park yeri / hacim / geçişte bitir
  for (const z of aisles) if (z.rect === best.Vu || z.rect === best.Vd) {
    const up = z.rect === best.Vu, use = [...stalls, ...rooms.filter((q) => !q.missing).map((q) => q.rect), ...best.walk].filter((q) => touch(q, z.rect) > 0.5 && (up ? q[3] > c.a + aw + 0.1 : q[1] < c.a - 0.1));
    z.drop = !use.length; if (use.length) z.rect = up ? [z.rect[0], z.rect[1], z.rect[2], Math.min(z.rect[3], Math.max(...use.map((q) => q[3])))] : [z.rect[0], Math.max(z.rect[1], Math.min(...use.map((q) => q[1]))), z.rect[2], z.rect[3]];
  }
  for (const q of rooms) if (!q.missing && !q.door) q.door = doorOn(q.rect, acc, 1);
  // Kat holü kapısı: yaya geçişi veya otopark yolu tarafında (yangın kapısı)
  const lobbyDoor = doorOn(lobby, best.walk.length ? best.walk : acc.filter((z) => z !== lobby), 1);
  return { lobbyDoor, a: c.a, aw, phase: best.ph, per, aisles: aisles.filter((z) => !z.drop), walk: best.walk.map((r) => ({ rect: r, label: 'Yaya geçişi' })), stalls, rooms, down: c.downR, shelterOk: !o.sh || !o.sh.required || !!best.room };
}

/**
 * m: { W, D, parcel (yerel), roles, edgeTypes, setbacks, blind, coreRect, coreParts, lobby, levels:[{index, z, h}] (B1 ilk), units, umumi,
 *      emsalArea, axes, rules, opts:{scope:'auto'|'bina'|'bahce'|'on', ramp:'auto'|'left'|'right'} }
 */
export function planBasement(m) {
  const { W, D, rules, levels, coreRect: core, lobby } = m, g = (k) => rules.get(k);
  const need = requiredCars(m.units, rules), shelter = requiredShelter(m.units, rules, m.emsalArea);
  const homes = m.units.filter((u) => !u.commercial && !/^Ofis/.test(u.type)).length, tank = waterTank(homes, m.umumi);
  const res = { ok: false, need, shelter, tank, warnings: [], levels: [] };
  if (!levels.length) return { ...res, reason: 'yok' };
  const rw = g('parking.rampWidth'), slope = g('parking.rampSlope'), wall = 0.25, sw = rw + wall;
  const parcel = G.ensureCCW(m.parcel), flip = !G.isCCW(m.parcel), n = parcel.length;
  const vals = (a) => (flip ? G.reverseEdgeValues(a, n) : a);
  const roadOf = vals(m.roles.map((r, i) => r === 'front' || (m.edgeTypes || {})[i] === 'kamusal')), sb = vals(m.setbacks);
  const off = (f) => { const p = G.offsetPolygon(parcel, parcel.map((_, i) => f(i))); return p.polygons.find((q) => G.pointInPolygon([W / 2, D / 2], q)) || p.polygon; };
  const clear = g('basement.clearance'), sideClear = (i) => (sb[i] < 0.01 ? 0 : clear);
  const polyG = off((i) => (roadOf[i] ? Math.max(sb[i] - 0.001, 0) : sideClear(i))), polyF = off((i) => (roadOf[i] ? Math.min(sb[i], g('basement.frontMin')) : sideClear(i)));
  const foot = [0, 0, W, D];
  const outs = [{ scope: 'bina', r: foot }];
  if (polyG) for (const lim of [3, 6, 9, 12, 60]) { outs.push({ scope: 'bahce', r: grow(foot, polyG, [[3, lim], [0]]) }, { scope: 'bahce', r: grow(foot, polyG, [[3, lim], [2]]) }, { scope: 'bahce', r: grow(foot, polyG, [[3, lim]]) }, { scope: 'bahce', r: grow(foot, polyG, [[0, lim], [2, lim]]) }, { scope: 'bahce', r: grow(foot, polyG, [[3, lim], [0], [2]]) }, { scope: 'bahce', r: grow(foot, polyG, [[0], [2], [3, lim]]) }); }
  if (polyF) for (const lim of [3, 60]) outs.push({ scope: 'on', r: grow(foot, polyF, [[1, lim], [3], [0], [2]]) }, { scope: 'on', r: grow(foot, polyF, [[1, lim], [0], [2], [3]]) });
  const seen = new Set(), opt = m.opts || {};
  const order = { bina: 0, bahce: 1, on: 2 };
  let list = outs.filter((o) => { const k = o.r.map((v) => v.toFixed(1)).join(); if (seen.has(k)) return false; seen.add(k); return true; });
  if (opt.scope && opt.scope !== 'auto') { const f = list.filter((o) => o.scope === opt.scope); if (f.length) list = f; }
  list.sort((a, b) => order[a.scope] - order[b.scope] || A(a.r) - A(b.r));

  // Rampa: parsel ön sınırından başlar (m.5/1-c); bina yanındaki bahçe şeridi, yoksa bina içi şerit
  const drop = Math.max(0.1, -levels[0].z), L1 = drop / slope;
  const ramps = [];
  for (const side of ['left', 'right']) {
    if (opt.ramp && opt.ramp !== 'auto' && opt.ramp !== side) continue;
    for (const where of ['bahce', 'bina']) {
      if (where === 'bina' && ramps.some((r) => r.where === 'bahce' && r.side === side)) continue;
      const st = side === 'left' ? (where === 'bahce' ? [-sw, 0] : [0, sw]) : where === 'bahce' ? [W, W + sw] : [W - sw, W];
      const ok = (y) => rectIn([st[0], y, st[1], Math.max(0.5, y + 0.5)], parcel);
      if (where === 'bahce' && ((m.blind || {})[side] || !rectIn([st[0], 0, st[1], Math.min(D, 6)], parcel))) continue;
      if (!ok(-0.05)) { if (!ok(0)) continue; }
      let y = 0; while (y > -40 && ok(R2(y - 0.05))) y = R2(y - 0.05);
      const box = [st[0], y, st[1], y + L1]; if (hit(box, core) || hit(box, lobby)) continue; // merdiven evinin içinden geçemez
      ramps.push({ side, where, strip: st, y0: y, y1: R2(y + L1), L: L1, drop, slope, dir: 1 });
    }
  }
  const aws = need.cars < 15 ? [g('parking.aisle'), g('parking.aisleSmall')] : [g('parking.aisle')];
  const waterA = R2(tank / 2 + 4), tech = [{ kind: 'su', label: 'Su deposu ve hidrofor', area: waterA, note: `${tank} m³ (PAİY m.36)` }, { kind: 'teknik', label: 'Elektrik ve teknik oda', area: g('basement.techArea') }];
  let best = null;
  const tryAll = (o, r, aw) => {
    const lv = [], nL = levels.length; let entry = { strip: r.strip, y: r.y1, dir: 1, side: r.side }, left = need.cars;
    // Rampa şeridi gövdenin dışındaysa bodruma dar bir kol eklenir
    if (r.y1 > o.r[3] - aw - 0.3) return null;
    for (let k = 0; k < nL; k++) {
      const last = k === nL - 1, h = levels[k].h, s2 = entry.side === 'left' ? 'right' : 'left';
      let down = null;
      if (!last) {
        const Ld = levels[k + 1].h / slope, garden = !(m.blind || {})[s2] && rectIn(s2 === 'left' ? [-sw, 0, 0, D] : [W, 0, W + sw, D], parcel), st = s2 === 'left' ? (garden ? [-sw, 0] : [0, sw]) : garden ? [W, W + sw] : [W - sw, W];
        down = { strip: st, L: Ld, side: s2, dirs: [1, -1], allowed: (q, sg) => (sg > 0 ? q[3] + aw <= o.r[3] - 0.3 + EPS : q[1] - aw >= o.r[1] + 0.3 - EPS) && (inside(q, o.r) || rectIn(q, polyF || parcel) || (rectIn(q, parcel) && q[1] >= Math.min(0, r.y0 + g('basement.frontMin')) - EPS)) && !hit(q, core) && !hit(q, lobby) };
      }
      const p = planLevel({ outline: o.r, entry, down, coreR: core, lobby, aw, sh: last ? shelter : null, tech: last ? tech : [], want: last ? left : 999, rules });
      if (!p) return null;
      left = Math.max(0, left - p.stalls.length);
      const ext = [];
      if (r.where === 'bahce' && k === 0 && (r.side === 'left' ? r.strip[0] < o.r[0] - 0.01 : r.strip[1] > o.r[2] + 0.01)) ext.push([r.strip[0], r.strip[r.side === 'left' ? 1 : 0] > o.r[0] + 0.01 && r.strip[r.side === 'left' ? 1 : 0] < o.r[2] - 0.01 ? Math.min(o.r[1], p.a) : Math.min(r.y1, p.a), r.strip[1], p.a + aw]);
      if (k > 0 && (entry.strip[0] < o.r[0] - 0.01 || entry.strip[1] > o.r[2] + 0.01)) ext.push([entry.strip[0], Math.min(entry.rect[1], p.a), entry.strip[1], Math.max(entry.rect[3], p.a + aw)]);
      if (p.down && !inside(p.down.rect, o.r)) ext.push([p.down.rect[0], Math.min(p.down.rect[1], p.a), p.down.rect[2], Math.max(p.down.rect[3], p.a + aw)]);
      const inRamp = k === 0 ? { rect: [r.strip[0], r.y0, r.strip[1], r.y1], z0: 0, z1: levels[0].z, dir: 1, side: r.side } : { rect: entry.rect, z0: levels[k - 1].z, z1: levels[k].z, dir: entry.dir, side: entry.side };
      lv.push({ ...p, inRamp, index: levels[k].index, z: levels[k].z, h, outline: o.r, ext, ramp: k === 0 ? { ...r, rect: [r.strip[0], r.y0, r.strip[1], r.y1] } : null });
      if (!last) entry = { strip: down.strip, y: p.down.dir > 0 ? p.down.rect[3] : p.down.rect[1], dir: p.down.dir, side: s2, rect: p.down.rect };
    }
    // Dış hat, içindekilerin gerektirdiği kadar olur: boşa kazı yapılmaz (bina oturumundan küçülmez)
    const use = lv.flatMap((l) => [...l.stalls, ...l.rooms.filter((q) => !q.missing).map((q) => q.rect), ...l.aisles.map((q) => q.rect), ...l.walk.map((q) => q.rect), ...(l.down && inside(l.down.rect, o.r) ? [l.down.rect] : [])]), t = g('qty.basementWall'), i2 = (q) => [Math.max(q[0], o.r[0] + t), Math.max(q[1], o.r[1] + t), Math.min(q[2], o.r[2] - t), Math.min(q[3], o.r[3] - t)], uu = use.map(i2);
    const box = [Math.min(0, ...uu.map((q) => q[0] - t)), Math.min(0, ...uu.map((q) => q[1] - t)), Math.max(W, ...uu.map((q) => q[2] + t)), Math.max(D, ...uu.map((q) => q[3] + t))].map(R2);
    const wide = lv.some((l) => l.stalls.some((q) => q[0] < -0.01)) || lv.some((l) => l.rooms.some((q) => !q.missing && q.rect[0] < -0.01)), wideR = lv.some((l) => l.stalls.some((q) => q[2] > W + 0.01)) || lv.some((l) => l.rooms.some((q) => !q.missing && q.rect[2] > W + 0.01));
    if (!wide) box[0] = 0; if (!wideR) box[2] = W; // yalnız yol taşıyorsa yan bahçeye girilmez
    for (const l of lv) { l.outline = box; for (const z of l.aisles) { const lo = Math.min(box[0] + t, ...l.ext.map((e) => e[0])), hi = Math.max(box[2] - t, ...l.ext.map((e) => e[2])); if (z.rect[2] - z.rect[0] > aw + 0.6 && z.label === 'Otopark yolu') z.rect = [Math.max(z.rect[0], lo), z.rect[1], Math.min(z.rect[2], hi), z.rect[3]]; } }
    const cars = lv.reduce((a, l) => a + l.stalls.length, 0), sh = lv[nL - 1].shelterOk;
    return { lv, cars, sh, scope: o.scope, r, aw, q: Math.min(cars, need.cars) * 1000 + (sh ? 3000 : 0) - (r.where === 'bina' ? 1500 : 0) - (aw < 5.9 ? 200 : 0) - order[o.scope] * 50 - A(box) * 0.1 };
  };
  for (const aw of aws) { for (const o of list) { for (const r of ramps) { const t = tryAll(o, r, aw); if (t && (!best || t.q > best.q)) best = t; } if (best && best.cars >= need.cars && best.sh && best.r.where === 'bahce') break; } if (best && best.cars >= need.cars && best.sh) break; }
  if (!best) return { ...res, reason: ramps.length ? 'rampa' : 'giris', warnings: [ramps.length ? `Rampa ${R2(L1).toFixed(2).replace('.', ',')} m uzunluk ister (${R2(drop)} m iniş, en çok %${slope * 100} eğim); bu parselde rampadan sonra otopark yolu sığmıyor. Taşıt asansörü (Otopark Yön. m.5/1-ı) veya farklı bodrum yüksekliği gerekir.` : 'Yoldan bodruma rampa için en az 2,75 m net genişlikte şerit bulunamadı.'] };
  // Numaralama, elektrikli araç ve engelli yerleri
  let no = 1; const total = best.cars, ev = need.cars >= 20 ? Math.max(1, Math.ceil(need.cars * 0.05 - EPS)) : 0;
  const c0 = [(core[0] + core[2]) / 2, (core[1] + core[3]) / 2];
  best.lv.forEach((l) => { l.stalls = l.stalls.map((r) => ({ rect: r, no: no++, kind: 'binek' })); });
  const all = best.lv.flatMap((l) => l.stalls), dist = (s) => Math.hypot((s.rect[0] + s.rect[2]) / 2 - c0[0], (s.rect[1] + s.rect[3]) / 2 - c0[1]);
  all.slice().sort((a, b) => dist(b) - dist(a) || a.no - b.no).slice(0, ev).forEach((s) => { s.kind = 'elektrikli'; });
  if (m.umumi) { // Umumi binada 20 yerde 1 engelli yeri (3,50 m): iki yer tek engelli yerine dönüşür
    const nd = Math.max(1, Math.ceil(total / 20)); let done = 0;
    for (const s of all.slice().sort((a, b) => dist(a) - dist(b))) { if (done >= nd) break; const l = best.lv.find((q) => q.stalls.includes(s)), k = l.stalls.find((t) => t !== s && touch(t.rect, s.rect) > 4.8); if (!k || s.kind !== 'binek') continue; l.stalls = l.stalls.filter((t) => t !== k); s.rect = [Math.min(s.rect[0], k.rect[0]), Math.min(s.rect[1], k.rect[1]), Math.max(s.rect[2], k.rect[2]), Math.max(s.rect[3], k.rect[3])]; s.kind = 'engelli'; done++; }
    no = 1; best.lv.forEach((l) => l.stalls.forEach((s) => { s.no = no++; }));
  }
  // Kolon önerisi: park yerleri arasındaki boşluklar ve yol kenarları (park yeri ve yol kolonsuz kalır). İlk bodrumun aksları bütün binaya önerilir.
  const l0 = best.lv[0], xs = [];
  for (let k = Math.floor(-l0.phase / l0.per); l0.phase + k * l0.per < W - 1.2; k++) { const x = l0.phase + k * l0.per; if (x > 1.2) xs.push(R2(x)); }
  const ax = [0.15, ...xs, R2(W - 0.15)], ay = [...new Set([0.3, l0.a - 0.3, l0.a + l0.aw + 0.3, D - 0.3].filter((y) => y >= 0.3 - EPS && y <= D - 0.3 + EPS).map(R2))].sort((p, q) => p - q);
  for (let i = 0; i + 1 < ay.length; i++) if (ay[i + 1] - ay[i] > 7.5) { const y = ay[i] >= l0.a + l0.aw ? ay[i] + 5.2 : ay[i + 1] <= l0.a ? ay[i + 1] - 5.2 : (ay[i] + ay[i + 1]) / 2; if (y - ay[i] > 1.5 && ay[i + 1] - y > 1.5) ay.splice(i + 1, 0, R2(y)); }
  for (let i = ay.length - 1; i > 0; i--) if (ay[i] - ay[i - 1] < 1.2) ay.splice(i === ay.length - 1 ? i - 1 : i, 1);
  const cols = []; let skipped = 0;
  const L26 = 'ABCDEFGHJKLMNPRSTUVYZ';
  ax.forEach((x, i) => ay.forEach((y, k) => {
    const q = [R2(x - 0.15), R2(y - 0.3), R2(x + 0.15), R2(y + 0.3)];
    if (hit(q, core) || hit(q, lobby)) return;
    const busy = (q) => best.lv.some((l) => l.aisles.some((z) => hit(q, z.rect, 0.02)) || l.stalls.some((z) => hit(q, z.rect, 0.02)) || (l.down && hit(q, l.down.rect)) || hit(q, l.inRamp.rect, 0.02));
    if (busy(q)) { // aynı x aksında en yakın boş yere kaydır
      let alt = null; for (let s = 0.1; s <= 2.5 && !alt; s += 0.1) for (const g of [s, -s]) { const z = [q[0], R2(q[1] + g), q[2], R2(q[3] + g)]; if (z[1] < 0 || z[3] > D || hit(z, core, -0.3) || hit(z, lobby) || busy(z) || cols.some((w) => Math.abs(w.rect[0] - z[0]) < 0.1 && Math.abs(w.rect[1] - z[1]) < 2)) continue; alt = z; break; }
      if (!alt) { skipped++; return; }
      cols.push({ name: `${i + 1}${L26[k] || k}`, rect: alt, moved: true }); return;
    }
    cols.push({ name: `${i + 1}${L26[k] || k}`, rect: q });
  }));
  const axes = { x: ax.map((v, i) => ({ v: i === 0 ? 0 : i === ax.length - 1 ? W : v, name: String(i + 1) })), y: ay.map((v, i) => ({ v: i === 0 && v <= 0.31 ? 0 : i === ay.length - 1 && v >= D - 0.31 ? D : v, name: L26[i] || 'Z' + i })) };
  const placed = best.lv.reduce((a, l) => a + l.stalls.length, 0);
  for (const l of best.lv) {
    l.columns = cols; l.ext = l.ext.map((e) => e.map(R2)); l.poly = unionPolygon([l.outline, ...l.ext]);
    const inn = G.offsetPolygon(l.poly, l.poly.map(() => g('qty.basementWall'))); l.inner = inn.polygon;
    l.area = R2(A(l.outline) + l.ext.reduce((a, e) => { const o = l.outline, ix = Math.max(0, Math.min(e[2], o[2]) - Math.max(e[0], o[0])), iy = Math.max(0, Math.min(e[3], o[3]) - Math.max(e[1], o[1])); return a + A(e) - ix * iy; }, 0));
    l.parkArea = R2(l.stalls.reduce((a, s) => a + A(s.rect), 0) + l.aisles.reduce((a, s) => a + A(s.rect), 0));
    l.perimeter = 2 * (l.outline[2] - l.outline[0] + l.outline[3] - l.outline[1]);
    l.name = `${l.index}. bodrum kat`;
  }
  const sh = best.lv[best.lv.length - 1].rooms.find((q) => q.kind === 'siginak');
  const miss = best.lv.flatMap((l) => l.rooms.filter((q) => q.missing));
  best.lv.forEach((l) => { l.rooms = l.rooms.filter((q) => !q.missing); });
  const W1 = res.warnings;
  if (placed < need.cars) W1.push(`${need.cars} araçlık ihtiyacın ${placed} adedi yerleşti; ${need.cars - placed} araç için bir bodrum kat daha, arka bahçede açık otopark, mekanik otopark veya belediyenin kabul edeceği otopark bedeli gerekir.`);
  if (shelter.required && !sh) W1.push(`Sığınak (${shelter.net} m² net) bu kata sığmadı; bir bodrum kat daha gerekir veya bahçede toprak altında yapılmalıdır.`);
  if (best.scope === 'on') W1.push('Bodrum ön bahçe altına taşıyor: idarenin uygun görmesi gerekir (Otopark Yön. m.5/1-b); parsel ön sınırına 3,00 m\'den fazla yaklaşılmadı.');
  if (best.r.where === 'bina') W1.push(`Yan bahçede rampa yeri yok: rampa bina içinden geçiyor. Zemin katta ${rw.toFixed(2).replace('.', ',')} m genişlikte araç geçişi ayrılmalıdır; zemin kat planı buna göre henüz değiştirilmedi.`);
  if (best.aw < 5.9) W1.push('Otopark yolu 4,90 m: yalnız 15 araçtan az ve tek yönlü düzende geçerlidir (Otopark Yön. m.5/1-h-7).');
  if (skipped) W1.push(`${skipped} kolon otopark yoluna veya park yerine geldiği için önerilmedi; burada geniş açıklık oluşur, statik projede çözülmelidir.`);
  if (miss.length) W1.push(`Yer kalmayan teknik hacim: ${miss.map((q) => q.label).join(', ')}.`);
  return { ...res, ok: true, levels: best.lv, placed, ev, scope: best.scope, ramp: best.lv[0].ramp, aisle: best.aw, shelterRoom: sh || null, area: R2(best.lv.reduce((a, l) => a + l.area, 0)), lobby, parcel: m.parcel, coreRect: core, coreParts: m.coreParts || [], umumi: !!m.umumi, columns: cols, axes, skipped };
}

/** Bodrum mahalleri (mahal listesi, IFC ve tablo ortak kaynağı) */
export function basementRooms(l, plan) {
  const out = [{ id: 'otopark', label: 'Otopark', abbr: 'OTP', kind: 'otopark', rects: [...l.aisles.map((a) => a.rect), ...l.walk.map((a) => a.rect), ...l.stalls.map((s) => s.rect)] }];
  if (l.ramp) out.push({ id: 'rampa', label: 'Otopark rampası', abbr: 'ORP', kind: 'rampa', rects: [l.ramp.rect] });
  if (l.down) out.push({ id: 'rampa-alt', label: 'Alt kata inen rampa', abbr: 'ORP', kind: 'rampa', rects: [l.down.rect] });
  out.push({ id: 'hol', label: 'Otopark giriş holü', abbr: 'OGH', kind: 'hol', rects: [plan.lobby] });
  for (const p of plan.coreParts) if (p.kind === 'stair' || p.kind === 'elevator') out.push({ id: 'cek' + p.label, label: p.label, abbr: p.kind === 'stair' ? 'MRD' : 'ASN', kind: p.kind, rects: [p.rect] });
  const AB = { siginak: 'SGN', su: 'SDP', teknik: 'TKO' };
  for (const q of l.rooms) { out.push({ id: q.kind, label: q.label, abbr: AB[q.kind] || 'TKO', kind: q.kind, rects: [q.rect], net: q.net }); (q.parts || []).forEach((p, i) => out.push({ id: `${q.kind}-${i}`, label: 'Sığınak ' + { Giriş: 'girişi', 'WC-E': 'WC (erkek)', 'WC-K': 'WC (kadın)', Niş: 'mutfak nişi' }[p.label], abbr: p.label === 'Giriş' ? 'SGH' : p.label === 'Niş' ? 'MUT' : 'WCC', kind: 'siginak-ic', rects: [p.rect] })); }
  return out.map((r) => ({ ...r, net: R2(r.net !== undefined ? r.net : r.rects.reduce((a, q) => a + A(q), 0)) }));
}
