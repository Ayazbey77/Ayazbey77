/**
 * AYAZ STUDIO – Kat planı ve daire dağıtım motoru (Aşama 1: temel apartman kat planı)
 *
 * Yerel çerçeve: bina oturumu dikdörtgeni W (cephe, x) × D (derinlik, y). y = 0 ön (yol) cephesidir.
 * Daireler dikdörtgen parçaların birleşimi olarak tanımlanır; alanlar analitik hesaplanır
 * (rastgelelik yoktur – aynı girdi daima aynı sonucu verir).
 */
import polygonClipping from '../../vendor/polygon-clipping/polygon-clipping.esm.js';
import { area as polyArea } from './geometry.js';
import { layoutRooms } from './rooms.js';

const R2 = (v) => Math.round(v * 100) / 100;
const DOOR = 1.0; // daire giriş kapısı için gereken asgari temas uzunluğu (m)

/* ------------------------------------------------------------------ */
/*  Çekirdek                                                            */
/* ------------------------------------------------------------------ */
/** Verilen kat yüksekliği için basamak hesabı (zemin kat ticari olduğunda normal kattan yüksektir) */
export function stairFor(core, h) {
  const risers = Math.ceil(h / core.maxRiser - 1e-9), perFlight = Math.ceil(risers / 2);
  return { risers, perFlight, riserHeight: h / risers };
}

export function computeCore(rules, { floorHeight, maxHeight = floorHeight, elevator, secondStair = false, protectedHall = false, stacked = false, elevators = 1, installed = elevator }) {
  const opt = (k, d) => { try { return rules.get(k); } catch (e) { return d; } };
  const fw = rules.get('core.stairFlightWidth');
  const well = rules.get('core.stairWell');
  const t = rules.get('core.wallThickness');
  // PAİY m.31: asansörsüz binada rıht ≤ 16 cm (2a+b = 60–64 → basamak 29 cm), asansörlü binada ≤ 18 cm
  // Yalnızca asansör yeri bırakılan (3 katlı) binada asansör yoktur: rıht yine ≤ 16 cm
  const maxRiser = installed ? rules.get('core.stairMaxRiser') : opt('core.stairMaxRiserNoElevator', 0.16);
  const tread = installed ? rules.get('core.stairTread') : opt('core.stairTreadNoElevator', 0.29);
  const risers = Math.ceil(floorHeight / maxRiser - 1e-9);
  const perFlight = Math.ceil(risers / 2);
  // Merdiven evi en yüksek kata göre derinleşir; aksi halde yüksek zemin katta merdiven üst kata ulaşmaz
  const run = (Math.ceil(Math.ceil(Math.max(floorHeight, maxHeight) / maxRiser - 1e-9) / 2) - 1) * tread;
  let hallD = rules.get('core.hallMinWidth');
  if (stacked) hallD = Math.max(hallD, 2 * DOOR + 0.3);
  // Kat sahanlığı kat holüyle ortaktır (hol derinliği ≥ kol genişliği ise çekirdek içinde ayrıca ayrılmaz)
  const floorLanding = hallD >= fw - 1e-9 ? 0 : fw;
  const stairW = R2(2 * fw + well + 2 * t);
  const stairD = R2(run + fw + floorLanding + 2 * t);
  // Asansör kuyusu merdivenle ortak duvar kullanır (tek duvar)
  const nEl = elevator ? Math.max(1, elevators) : 0;
  const elevW = elevator ? R2(nEl * (rules.get('core.elevatorShaftWidth') + t)) : 0;
  const elevD = elevator ? R2(rules.get('core.elevatorShaftDepth') + 2 * t) : 0;
  const shaftSz = rules.get('core.shaftSize');
  const nStairs = secondStair ? 2 : 1;
  const depth = R2(Math.max(stairD, elevD));
  // Tesisat şaftı asansör yanındaki boşluğa sığıyorsa çekirdeği genişletmez
  const shaftInGap = elevator && depth - elevD >= shaftSz + t - 1e-9;
  const shaft = shaftInGap ? 0 : shaftSz;
  const width = R2(nStairs * stairW + elevW + shaft);
  if (protectedHall) hallD = Math.max(hallD, opt('fire.protectedHallDepth', 1.8), rules.get('fire.protectedHallArea') / width);
  hallD = R2(hallD);
  return {
    width, depth, hallDepth: hallD, stairW, stairD, elevW, elevD, shaft, shaftInGap, shaftSize: shaftSz, nStairs, elevator, elevators: nEl,
    maxRiser, risers, perFlight, riserHeight: floorHeight / risers, tread, flightWidth: fw, floorLanding, protectedHall, secondStair,
  };
}

function coreParts(core, x0, y0, flipY = false) {
  const parts = [];
  let x = x0;
  const yb = (h) => (flipY ? y0 + core.depth - h : y0);
  for (let s = 0; s < core.nStairs; s++) {
    parts.push({ kind: 'stair', label: s ? 'Yangın merdiveni' : 'Merdiven', rect: [x, yb(core.stairD), x + core.stairW, yb(core.stairD) + core.stairD] });
    x += core.stairW;
  }
  if (core.elevator) {
    parts.push({ kind: 'elevator', label: core.elevators > 1 ? `Asansör ×${core.elevators}` : 'Asansör', rect: [x, yb(core.elevD), x + core.elevW, yb(core.elevD) + core.elevD] });
    if (core.shaftInGap) {
      const gy = flipY ? y0 : y0 + core.elevD;
      parts.push({ kind: 'shaft', label: 'Şaft', rect: [x, gy, x + core.elevW, gy + core.depth - core.elevD] });
    }
    x += core.elevW;
  }
  if (core.shaft > 0) parts.push({ kind: 'shaft', label: 'Şaft', rect: [x, y0, x + core.shaft, y0 + core.depth] });
  // Çekirdek bloğu içinde merdiven/asansör derinliği farkından kalan boşluk → çekirdek dolgusu
  for (const p of parts.slice()) {
    if (p.kind === 'shaft' || (p.kind === 'elevator' && core.shaftInGap)) continue;
    const h = p.rect[3] - p.rect[1];
    if (core.depth - h > 0.01) {
      const yy = flipY ? y0 : p.rect[3];
      parts.push({ kind: 'service', label: 'Servis/depo', rect: [p.rect[0], yy, p.rect[2], yy + core.depth - h] });
    }
  }
  return parts;
}

/* ------------------------------------------------------------------ */
/*  Yardımcı alan hesapları                                             */
/* ------------------------------------------------------------------ */
const rArea = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
const valid = (r) => r[2] - r[0] > 1e-6 && r[3] - r[1] > 1e-6;

// Bitişik nizam: komşuya bitişik yan cepheler (sağır) – planBuilding süresince ayarlanır
let BLIND = {};
let OVERHANG = null; // cephe bazında izin verilen açık çıkma derinliği (PAİY m.41)
function facadeOf(pieces, W, D) {
  let front = 0, rear = 0, left = 0, right = 0;
  for (const r of pieces) {
    if (Math.abs(r[1]) < 1e-6) front += r[2] - r[0];
    if (Math.abs(r[3] - D) < 1e-6) rear += r[2] - r[0];
    if (!BLIND.left && Math.abs(r[0]) < 1e-6) left += r[3] - r[1];
    if (!BLIND.right && Math.abs(r[2] - W) < 1e-6) right += r[3] - r[1];
  }
  return { front, rear, left, right, total: front + rear + left + right };
}

/** İki dikdörtgen kümesi arasındaki ortak kenar uzunluğu */
function contactLength(A, B) {
  let s = 0;
  for (const a of A) for (const b of B) {
    // dikey temas
    if (Math.abs(a[2] - b[0]) < 1e-6 || Math.abs(a[0] - b[2]) < 1e-6) s += Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    // yatay temas
    if (Math.abs(a[3] - b[1]) < 1e-6 || Math.abs(a[1] - b[3]) < 1e-6) s += Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  }
  return s;
}

function uniquePerms(arr) {
  const out = [];
  const a = arr.slice().sort();
  const used = new Array(a.length).fill(false);
  const cur = [];
  (function rec() {
    if (cur.length === a.length) { out.push(cur.slice()); return; }
    for (let i = 0; i < a.length; i++) {
      if (used[i] || (i > 0 && a[i] === a[i - 1] && !used[i - 1])) continue;
      used[i] = true; cur.push(a[i]); rec(); cur.pop(); used[i] = false;
    }
  })();
  return out;
}

/**
 * Oda yerleşimi için daire gövdesinin cephe boyunca gereken genişliği (m).
 * full: tam program (ayrı mutfak), min: açık mutfakla asgari. Oda modülü ölçümlerinden türetilmiştir
 * (1+1 ≈ 7,7 / 5,7 m; 2+1 ≈ 10 / 8 m; 3+1 ≈ 12,3 / 10,3 m; her yatak odası +2,3 m).
 */
export function roomFacadeNeed(type, rules) {
  const spec = rules.unitType(type);
  if (!spec || spec.commercial) return { full: 0, min: 0 };
  const m = /^(\d)\+/.exec(type);
  const b = m ? Number(m[1]) : 1;
  if (b === 0 || type === '1+0') return { full: 5.0, min: 4.5 };
  const full = 5.4 + 2.3 * b;
  return { full, min: full - 2.0 };
}

/** Bir satır aralığını [xa, xb] hedef alanlara göre orantılı böler */
function splitRow(xa, xb, y0, y1, types, rules) {
  const tg = types.map((t) => rules.unitType(t).targetGross);
  const sum = tg.reduce((s, v) => s + v, 0);
  const L = xb - xa;
  const ws = tg.map((v) => (L * v) / sum);
  const out = [];
  let x = xa;
  types.forEach((t, i) => {
    const w = i === types.length - 1 ? xb - x : ws[i];
    out.push({ type: t, pieces: [[x, y0, x + w, y1]] });
    x += w;
  });
  return out;
}

/* ------------------------------------------------------------------ */
/*  Strateji A: Merkez çekirdek kolonu (n ≤ 4)                          */
/* ------------------------------------------------------------------ */
function layoutCenterColumn(W, D, core, types, rules, fixed) {
  const n = types.length;
  const cw = core.width, cd = core.depth, hd = core.hallDepth;
  if ((n === 1 ? cw + 3 > W : cw > W - 2 * 3) || cd + hd > D) return null;
  const slotsets = [];
  if (n === 1) slotsets.push([['L']]); // tek daire: çekirdek kenarda, daire etrafını sarar
  if (n === 2) slotsets.push([['L'], ['R']]);
  if (n === 3) { slotsets.push([['L'], ['RF', 'RB']]); slotsets.push([['LF', 'LB'], ['R']]); }
  if (n === 4) slotsets.push([['LF', 'LB'], ['RF', 'RB']]);
  if (!slotsets.length) return null;

  const perms = uniquePerms(types);
  const pool = new Map();
  const minUnitW = 4.5; // daha dar daire işlevsel oda bölümlemesine izin vermez
  const cxCandidates = [];
  if (fixed) cxCandidates.push(fixed.cx);
  else if (n === 1) { cxCandidates.push(0); }
  else for (let cx = minUnitW; cx <= W - cw - minUnitW + 1e-9; cx += 0.05) cxCandidates.push(R2(cx));
  for (const slots of slotsets) {
    const flat = slots.flat();
    const stackedL = slots[0].length === 2, stackedR = slots[1] && slots[1].length === 2;
    const stacked = stackedL || stackedR;
    if (stacked && core.hallDepth < 2 * DOOR + 0.3 - 1e-9) continue;
    const yhCandidates = [];
    if (fixed) yhCandidates.push(fixed.yh);
    // Tek sıra dairelerde çekirdek derinlikte ortalanır: önde/arkada kalan kolon parçaları oda ölçeğinde olur
    else if (!stacked) yhCandidates.push(n === 1 ? R2(D - cd - hd) : R2((D - cd - hd) / 2));
    else for (let yh = 0; yh <= D - cd - hd + 1e-9; yh += 0.1) yhCandidates.push(R2(yh));
    for (const perm of perms) {
      const tmap = {}; flat.forEach((s, i) => { tmap[s] = perm[i]; });
      for (const cx of cxCandidates) {
        if (n > 1 && (cx < minUnitW - 1e-9 || W - cx - cw < minUnitW - 1e-9)) continue;
        for (const yh of yhCandidates) {
          const yc = yh + hd, ye = yc + cd; // çekirdek y aralığı
          const ys = yh + hd / 2; // istifli dairelerin ayrım çizgisi (hol ortası)
          const xm = cx + cw / 2;
          const units = {};
          const add = (k, r) => { if (valid(r)) (units[k] = units[k] || []).push(r); };
          if (n === 1) {
            // Çekirdek sol kenarda (cx=0) – daire kalan U/L biçimli alanı alır
            add('L', [cw, 0, W, D]);
            add('L', [0, 0, cw, yh]);
            add('L', [0, ye, cw, D]);
          } else {
            // Sol taraf
            if (stackedL) { add('LF', [0, 0, cx, ys]); add('LB', [0, ys, cx, D]); add('LF', [cx, 0, xm, yh]); add('LB', [cx, ye, xm, D]); }
            else { add('L', [0, 0, cx, D]); add('L', [cx, 0, xm, yh]); add('L', [cx, ye, xm, D]); }
            if (stackedR) { add('RF', [cx + cw, 0, W, ys]); add('RB', [cx + cw, ys, W, D]); add('RF', [xm, 0, cx + cw, yh]); add('RB', [xm, ye, cx + cw, D]); }
            else { add('R', [cx + cw, 0, W, D]); add('R', [xm, 0, cx + cw, yh]); add('R', [xm, ye, cx + cw, D]); }
          }
          const hall = [n === 1 ? 0 : cx, yh, (n === 1 ? 0 : cx) + cw, yh + hd];
          const cand = buildCandidate({ W, D, core, rules, units, tmap, circulation: [{ kind: 'hall', label: 'Kat holü', rect: hall }], coreOrigin: [hall[0], yc], meta: { strategy: 'center', cx: n === 1 ? 0 : cx, yh } });
          if (cand) keep(pool, perm.join() + slots.length + flat.join() + Math.round(cx * 2) + '|' + Math.round(yh * 2), cand);
        }
      }
    }
  }
  return pickRoomFeasible(pool, rules);
}

/* ------------------------------------------------------------------ */
/*  Strateji B/C: Orta koridor – çekirdek ortada veya uçta (n = 2..8)  */
/* ------------------------------------------------------------------ */
function layoutCorridor(W, D, core, types, rules, corePos, fixed) {
  const n = types.length;
  if (n < 2 || n > 8) return null;
  const cwid = rules.get('core.corridorWidth');
  const cw = core.width, cd = core.depth;
  const minDepth = 5.0;
  if (D < minDepth + cwid + cd) return null;
  const cx = fixed ? fixed.cx : corePos === 'center' ? R2((W - cw) / 2) : 0;
  const sorted = types.slice().sort((a, b) => rules.unitType(b).targetGross - rules.unitType(a).targetGross);
  // Ön sıraya giden alt kümeler (sıralı kombinasyonlar, tekrarlar elenerek)
  const subsets = new Map();
  const m = sorted.length;
  for (let mask = 1; mask < (1 << m) - 1; mask++) {
    const f = [], b = [];
    for (let i = 0; i < m; i++) (mask & (1 << i) ? f : b).push(sorted[i]);
    const key = f.join(',') + '|' + b.join(',');
    if (!subsets.has(key)) subsets.set(key, { f, b });
  }
  const pool = new Map();
  const ycCands = [];
  if (fixed) ycCands.push(fixed.yc);
  else for (let yc = minDepth; yc <= D - cwid - cd + 1e-9; yc += 0.1) ycCands.push(R2(yc));
  for (const { f, b } of subsets.values()) {
    // arka sıra: çekirdeğin solu/sağı
    const splits = [];
    if (corePos === 'center' || (fixed && fixed.cx > 0 && fixed.cx + cw < W)) {
      for (let k = 0; k <= b.length; k++) splits.push([b.slice(0, k), b.slice(k)]);
    } else splits.push([[], b]); // çekirdek solda → tüm arka daireler sağda
    for (const [bl, br] of splits) {
      if (cx < 1e-6 && bl.length) continue;
      if (cx > 1e-6 && cx < 3 && bl.length) continue;
      if (W - cx - cw < 3 && br.length) continue;
      // Çekirdeğin bir yanındaki arka bölge daireye atanmadan boş kalamaz
      if (cx > 0.5 && !bl.length) continue;
      if (W - cx - cw > 0.5 && !br.length) continue;
      for (const yc of ycCands) {
        const y2 = yc + cwid; // arka sıra başlangıcı
        const ye = y2 + cd;
        const units = {};
        const tmap = {};
        let idx = 0;
        const put = (list) => list.forEach((u) => { const k = 'U' + idx++; tmap[k] = u.type; units[k] = u.pieces; });
        // Ön sıra: büyük daireler köşelere
        const fo = arrangeEnds(f, rules);
        put(splitRow(0, W, 0, yc, fo, rules));
        const leftBack = splitRow(0, cx, y2, D, arrangeEnds(bl, rules), rules);
        const rightBack = splitRow(cx + cw, W, y2, D, arrangeEnds(br, rules), rules);
        // Çekirdek arkasında kalan alan komşu arka dairelere
        if (D - ye > 0.01) {
          const xm = cx + cw / 2;
          const lastL = leftBack[leftBack.length - 1], firstR = rightBack[0];
          if (lastL && firstR) { lastL.pieces.push([cx, ye, xm, D]); firstR.pieces.push([xm, ye, cx + cw, D]); }
          else if (lastL) lastL.pieces.push([cx, ye, cx + cw, D]);
          else if (firstR) firstR.pieces.push([cx, ye, cx + cw, D]);
        }
        put(leftBack); put(rightBack);
        // Koridor: uçlardaki ölü alanı köşe dairelere ver
        // Koridor, ilk/son dairede en az kapı genişliği kadar temas sağlayacak şekilde kırpılır
        const rowUnits = Object.entries(units).filter(([, ps]) => ps.some((r) => Math.abs(r[3] - yc) < 1e-6 || Math.abs(r[1] - y2) < 1e-6));
        const starts = rowUnits.map(([, ps]) => Math.min(...ps.filter((r) => Math.abs(r[3] - yc) < 1e-6 || Math.abs(r[1] - y2) < 1e-6).map((r) => r[2])));
        const ends = rowUnits.map(([, ps]) => Math.max(...ps.filter((r) => Math.abs(r[3] - yc) < 1e-6 || Math.abs(r[1] - y2) < 1e-6).map((r) => r[0])));
        let c0 = Math.min(cx, Math.max(0, Math.min(...starts) - 1.6));
        let c1 = Math.max(cx + cw, Math.min(W, Math.max(...ends) + 1.6));
        if (c0 < 1.2) c0 = 0;
        if (W - c1 < 1.2) c1 = W;
        const corridor = [c0, yc, c1, y2];
        // Koridor uçları: ön sıradaki uç dairelere eklenir
        const frontKeys = Object.keys(units).slice(0, fo.length);
        if (c0 > 0) units[frontKeys[0]].push([0, yc, c0, y2]);
        if (c1 < W) units[frontKeys[frontKeys.length - 1]].push([c1, yc, W, y2]);
        const cand = buildCandidate({ W, D, core, rules, units, tmap, circulation: [{ kind: 'corridor', label: 'Kat koridoru', rect: corridor }], coreOrigin: [cx, y2], meta: { strategy: corePos === 'center' ? 'corridor-center' : 'corridor-end', cx, yc } });
        if (cand) keep(pool, `${f.join()}|${bl.join()}|${br.join()}|${Math.round(yc * 2)}`, cand);
      }
    }
  }
  return pickRoomFeasible(pool, rules);
}

/** Büyük daireleri uçlara (köşe = iki cephe) yerleştirir */
function arrangeEnds(list, rules) {
  const s = list.slice().sort((a, b) => rules.unitType(b).targetGross - rules.unitType(a).targetGross);
  const out = new Array(s.length);
  let l = 0, r = s.length - 1;
  s.forEach((t, i) => { if (i % 2 === 0) out[l++] = t; else out[r--] = t; });
  return out;
}

/** Aynı yarım metrelik konumdaki adaylardan yalnız en yüksek puanlıyı saklar (binlerce aday bellekte birikmez) */
function keep(pool, key, cand) { const e = pool.get(key); if (!e || cand.score > e.score + 1e-9) pool.set(key, cand); }

/**
 * Kat planı adayları arasından seçim: puanı en yüksek, birbirinden farklı (≈0,5 m) en fazla 14 aday için
 * odalar gerçekten yerleştirilir; odası sığmayan dairesi en az olan, eşitlikte puanı yüksek aday seçilir.
 */
function pickRoomFeasible(poolMap, rules) {
  if (!poolMap.size) return null;
  const pool = [...poolMap.values()];
  pool.sort((a, b) => b.score - a.score);
  const sig = (c) => c.units.map((u) => u.type + ':' + u.pieces.map((r) => r.map((v) => Math.round(v * 2)).join(',')).join(';')).sort().join('|');
  const seen = new Set(), picks = [];
  for (const c of pool) {
    const k = sig(c);
    if (seen.has(k)) continue;
    seen.add(k); picks.push(c);
    if (picks.length >= 14) break;
  }
  let best = null;
  for (const c of picks) {
    const circ = c.circulation.map((x) => x.rect);
    let fails = 0;
    for (const u of c.units) {
      if (u.spec && u.spec.commercial) continue;
      const r = layoutRooms({ pieces: u.pieces, type: u.type }, { W: c.W, D: c.D, circulation: circ, rules, blind: BLIND });
      if (!r.ok) fails++;
    }
    c.roomFails = fails;
    // Oda sığmayan her daire puanı belirgin düşürür; ama küçük puan farkında oda planı çıkan aday tercih edilir
    const eff = c.score - 25 * fails;
    if (!best || eff > best.eff + 1e-9) best = { c, eff };
    if (fails === 0 && c === picks[0]) break;
  }
  return best.c;
}

/* ------------------------------------------------------------------ */
/*  Aday değerlendirme ve puanlama                                       */
/* ------------------------------------------------------------------ */
function buildCandidate({ W, D, core, rules, units, tmap, circulation, coreOrigin, meta }) {
  const floorArea = W * D;
  const coreParts0 = coreParts(core, coreOrigin[0], coreOrigin[1]);
  const coreArea = core.width * core.depth;
  const circArea = circulation.reduce((s, c) => s + rArea(c.rect), 0);
  const list = [];
  let unitSum = 0;
  for (const [slot, pieces] of Object.entries(units)) {
    const type = tmap[slot];
    const spec = rules.unitType(type);
    const gross = pieces.reduce((s, r) => s + rArea(r), 0);
    const fac = facadeOf(pieces, W, D);
    const door = contactLength(pieces, circulation.map((c) => c.rect));
    const xs = pieces.flatMap((r) => [r[0], r[2]]), ys = pieces.flatMap((r) => [r[1], r[3]]);
    const bw = Math.max(...xs) - Math.min(...xs), bd = Math.max(...ys) - Math.min(...ys);
    list.push({ slot, type, pieces, gross, facade: fac, door, bw, bd, target: spec.targetGross, spec });
    unitSum += gross;
  }
  // Erişim kontrolü – kapı teması olmayan daire geçersizdir
  if (list.some((u) => u.door < DOOR - 1e-6)) return null;
  const leftover = floorArea - unitSum - coreArea - circArea;
  const eff = unitSum / floorArea;

  // Puanlama (0–100 alt puanlar)
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const sEff = clamp01((eff - 0.65) / (0.88 - 0.65));
  // Hedef alana uyum: göreli sapmaların karesel ortalaması (RMS) – dengeli dağılımı ödüllendirir
  const rms = Math.sqrt(list.reduce((s, u) => s + ((u.gross - u.target) / u.target) ** 2, 0) / list.length);
  const sFit = clamp01(1 - rms / 0.4);
  const sFac = list.reduce((s, u) => s + clamp01(u.facade.total / u.spec.minFacade), 0) / list.length;
  const maxDepth = rules.get('unit.maxDepthNoLight');
  const sShape = list.reduce((s, u) => {
    const ratio = Math.max(u.bw, u.bd) / Math.max(0.1, Math.min(u.bw, u.bd));
    let v = ratio <= 2 ? 1 : clamp01(1 - (ratio - 2) / 2);
    const lightDepth = u.facade.total > 0 ? (u.gross / Math.max(u.facade.front + u.facade.rear, u.facade.left + u.facade.right, 0.1)) : 99;
    if (lightDepth > maxDepth) v *= 0.6;
    if (u.pieces.length > 3) v *= 0.85; // çok parçalı (girintili) daire
    if (Math.min(u.bw, u.bd) < 4.5) v *= 0.25; // 4,5 m'den dar/sığ daire
    return s + v;
  }, 0) / list.length;
  // Tip aralığı dışına taşma: aşım oranıyla orantılı ceza
  const excess = list.reduce((s, u) => s + (u.gross < u.spec.minGross ? (u.spec.minGross - u.gross) / u.spec.minGross : u.gross > u.spec.maxGross ? (u.gross - u.spec.maxGross) / u.spec.maxGross : 0), 0) / list.length;
  const hardPenalty = Math.max(0.3, 1 - 2 * excess);
  const score = (0.3 * sEff + 0.3 * sFit + 0.2 * sFac + 0.2 * sShape) * 100 * hardPenalty;
  return { W, D, units: list, circulation, coreParts: coreParts0, coreRect: [coreOrigin[0], coreOrigin[1], coreOrigin[0] + core.width, coreOrigin[1] + core.depth], coreArea, circArea, unitSum, leftover, eff, floorArea, score, sub: { eff: sEff * 100, fit: sFit * 100, facade: sFac * 100, shape: sShape * 100 }, meta };
}

/* ------------------------------------------------------------------ */
/*  Zemin kat ticari (dükkan) planı – aynı çekirdek konumuyla           */
/* ------------------------------------------------------------------ */
function layoutCommercialGround(W, D, core, base, shopCount, rules) {
  const cx = base.coreRect[0], cw = core.width;
  const coreY0 = base.coreRect[1];
  // Konut girişi: cepheden çekirdeğe dar geçiş + çekirdek önünde asansör/merdiven holü (gerçekçi ölçü)
  const ew = Math.min(cw, rules.get('core.entranceWidth'));
  const hd = Math.min(core.hallDepth, coreY0);
  const ex0 = R2(cx + (cw - ew) / 2);
  const lobby = { kind: 'hall', label: 'Giriş holü', rect: [cx, coreY0 - hd, cx + cw, coreY0] };
  const entrance = { kind: 'entrance', label: 'Bina girişi', rect: [ex0, 0, ex0 + ew, coreY0 - hd] };
  const sideL = coreY0 - hd > 0.01 && ex0 - cx > 0.01 ? [cx, 0, ex0, coreY0 - hd] : null;
  const sideR = coreY0 - hd > 0.01 && cx + cw - ex0 - ew > 0.01 ? [ex0 + ew, 0, cx + cw, coreY0 - hd] : null;
  const back = D - (coreY0 + core.depth) > 0.01 ? [cx, coreY0 + core.depth, cx + cw, D] : null;
  const leftW = cx, rightW = W - cx - cw;
  const minW = rules.get('shop.minWidth');
  let nL = 0, nR = 0;
  const maxL = Math.floor(leftW / minW + 1e-9), maxR = Math.floor(rightW / minW + 1e-9);
  const want = Math.max(1, shopCount || 0);
  // Dükkanları genişliğe orantılı dağıt
  for (let i = 0; i < want; i++) {
    if (nL < maxL && (nR >= maxR || leftW / (nL + 1) >= rightW / (nR + 1))) nL++;
    else if (nR < maxR) nR++;
  }
  const shops = [];
  const warnings = [];
  if (nL + nR < want) warnings.push(`İstenen ${want} dükkan, asgari ${minW} m cephe genişliğiyle sığmıyor; ${nL + nR} dükkan yerleştirildi.`);
  const mk = (x0, x1, k) => { for (let i = 0; i < k; i++) { const w = (x1 - x0) / k; shops.push({ pieces: [[x0 + i * w, 0, x0 + (i + 1) * w, D]] }); } };
  mk(0, leftW, nL); mk(cx + cw, W, nR);
  // Giriş koridorunun iki yanındaki kolon parçaları komşu dükkanlara
  const lShop = shops.find((s) => Math.abs(s.pieces[0][2] - cx) < 1e-6), rShop = shops.find((s) => Math.abs(s.pieces[0][0] - (cx + cw)) < 1e-6);
  const extraCirc = [];
  for (const [piece, own, alt] of [[sideL, lShop, rShop], [sideR, rShop, lShop]]) {
    if (!piece) continue;
    if (own) own.pieces.push(piece); else if (alt && alt === rShop && piece === sideL) extraCirc.push(piece); else if (alt) extraCirc.push(piece); else extraCirc.push(piece);
  }
  if (back && shops.length) {
    const xm = cx + cw / 2;
    const l = shops.filter((s) => Math.abs(s.pieces[0][2] - cx) < 1e-6)[0];
    const r = shops.filter((s) => Math.abs(s.pieces[0][0] - (cx + cw)) < 1e-6)[0];
    if (l && r) { l.pieces.push([cx, back[1], xm, D]); r.pieces.push([xm, back[1], cx + cw, D]); }
    else (l || r).pieces.push(back);
  }
  const units = shops.map((s, i) => {
    const gross = s.pieces.reduce((a, r) => a + rArea(r), 0);
    return { slot: 'S' + i, type: 'dükkan', pieces: s.pieces, gross, facade: facadeOf(s.pieces, W, D), door: 0, target: null, spec: null, commercial: true };
  });
  units.forEach((u) => { if (u.facade.front < minW - 1e-6) warnings.push(`Dükkan cephesi ${R2(u.facade.front)} m < ${minW} m.`); });
  const unitSum = units.reduce((a, u) => a + u.gross, 0);
  return {
    W, D, units, commercial: true, circulation: [entrance, lobby, ...extraCirc.map((r) => ({ kind: 'service', label: 'Servis', rect: r }))], coreParts: base.coreParts, coreRect: base.coreRect,
    coreArea: base.coreArea, circArea: rArea(entrance.rect) + rArea(lobby.rect) + extraCirc.reduce((a, r) => a + rArea(r), 0), unitSum, eff: unitSum / (W * D), floorArea: W * D, leftover: 0, warnings, meta: base.meta,
  };
}

/** Zemin kat konut: bina girişi için hol önü (veya koridor ucu) giriş holüne dönüştürülür */
function groundResidential(W, D, core, base, types, rules) {
  const m = base.meta;
  let plan = null;
  if (m.strategy === 'center') plan = layoutCenterColumn(W, D, core, types, rules, { cx: m.cx, yh: m.yh });
  else if (m.strategy === 'corridor-rot') plan = layoutCorridorRot(W, D, core, types, rules, { cx: m.cx, yc: m.yc });
  else plan = layoutCorridor(W, D, core, types, rules, m.strategy === 'corridor-center' ? 'center' : 'end', { cx: m.cx, yc: m.yc });
  if (!plan) return null;
  const notes = [];
  if (m.strategy === 'center' && m.yh > 0.01) {
    // Hol önündeki kolon parçasından yalnızca giriş koridoru ayrılır; yanlar dairelere kalır
    const ew = Math.min(core.width, rules.get('core.entranceWidth'));
    const ex0 = R2(m.cx + (core.width - ew) / 2);
    const entr = [ex0, 0, ex0 + ew, m.yh];
    plan.units.forEach((u) => {
      u.pieces = u.pieces.flatMap((r) => subtractRect(r, entr));
      u.gross = u.pieces.reduce((a, r) => a + rArea(r), 0);
      u.facade = facadeOf(u.pieces, W, D);
    });
    plan.circulation.push({ kind: 'entrance', label: 'Bina girişi', rect: entr });
  } else if (m.strategy === 'center') {
    notes.push('Kat holü ön cepheye bitişik: bina girişi doğrudan holden.');
  } else if (m.strategy === 'corridor-rot') {
    const c = plan.circulation[0].rect;
    if (c[1] > 0) {
      const ext = [c[0], 0, c[2], c[1]];
      plan.units.forEach((u) => { u.pieces = u.pieces.flatMap((r) => subtractRect(r, ext)); u.gross = u.pieces.reduce((a, r) => a + rArea(r), 0); u.facade = facadeOf(u.pieces, W, D); });
      plan.circulation.push({ kind: 'entrance', label: 'Bina girişi (ön cephe)', rect: ext });
    } else notes.push('Bina girişi koridorun ön cephedeki ucundan.');
  } else {
    const c = plan.circulation[0].rect;
    if (c[0] > 0) {
      const ext = [0, c[1], c[0], c[3]];
      plan.units.forEach((u) => { u.pieces = u.pieces.flatMap((r) => subtractRect(r, ext)); u.gross = u.pieces.reduce((a, r) => a + rArea(r), 0); u.facade = facadeOf(u.pieces, W, D); });
      plan.circulation.push({ kind: 'entrance', label: 'Bina girişi (yan cephe)', rect: ext });
    } else notes.push('Bina girişi koridorun yan cephedeki ucundan.');
  }
  plan.unitSum = plan.units.reduce((a, u) => a + u.gross, 0);
  plan.circArea = plan.circulation.reduce((a, c) => a + rArea(c.rect), 0);
  plan.eff = plan.unitSum / (W * D);
  plan.notes = notes;
  return plan;
}

function subtractRect(r, cut) {
  const ix0 = Math.max(r[0], cut[0]), iy0 = Math.max(r[1], cut[1]), ix1 = Math.min(r[2], cut[2]), iy1 = Math.min(r[3], cut[3]);
  if (ix1 - ix0 <= 1e-6 || iy1 - iy0 <= 1e-6) return [r];
  const out = [];
  if (iy0 > r[1]) out.push([r[0], r[1], r[2], iy0]);
  if (iy1 < r[3]) out.push([r[0], iy1, r[2], r[3]]);
  if (ix0 > r[0]) out.push([r[0], iy0, ix0, iy1]);
  if (ix1 < r[2]) out.push([ix1, iy0, r[2], iy1]);
  return out.filter(valid);
}

/* ------------------------------------------------------------------ */
/*  Ana giriş noktası                                                   */
/* ------------------------------------------------------------------ */
export const STRATEGY_LABEL = {
  center: 'Merkez çekirdek',
  'corridor-center': 'Orta koridor + merkez çekirdek',
  'corridor-end': 'Orta koridor + yan çekirdek',
  'corridor-rot': 'Derinlemesine koridor (derin parsel)',
};

/** x↔y ayna dönüşümü (derin oturumda koridoru derinlik yönünde çalıştırmak için) */
const swapR = (r) => [r[1], r[0], r[3], r[2]];
function swapPlan(c, W, D) {
  if (!c) return c;
  c.W = W; c.D = D;
  for (const u of c.units) { u.pieces = u.pieces.map(swapR); u.facade = facadeOf(u.pieces, W, D); const t = u.bw; u.bw = u.bd; u.bd = t; }
  c.circulation = c.circulation.map((x) => ({ ...x, rect: swapR(x.rect) }));
  c.coreParts = c.coreParts.map((x) => ({ ...x, rect: swapR(x.rect) }));
  c.coreRect = swapR(c.coreRect);
  c.meta = { ...c.meta, strategy: 'corridor-rot', rot: true };
  return c;
}
/** Derin oturum: koridor ön cepheye dik (yoldan içeri), daireler yan cephelere bakar – yalnız ayrık nizamda */
function layoutCorridorRot(W, D, core, types, rules, fixed) {
  return swapPlan(layoutCorridor(D, W, core, types, rules, 'end', fixed), W, D);
}

/**
 * input: { W, D, floors, groundUse: 'konut'|'ticari', shopCount, typicalMix: ['2+1','2+1'], groundMix?: [...],
 *          floorMixes?: { [floorIndex]: [...] }, zoning: { elevatorRequired, protectedHallRequired, secondStairRequired, typicalHeight, groundHeight } }
 */
export function planBuilding(input, rules) {
  BLIND = input.blind || {};
  OVERHANG = input.overhang || null;
  const { W, D, floors } = input;
  const errors = [], warnings = [];
  const mix = (input.typicalMix || []).filter((t) => rules.unitType(t));
  if (!(W > 0 && D > 0)) return { ok: false, errors: ['Bina oturumu tanımlı değil.'], alternatives: [] };
  if (!mix.length) return { ok: false, errors: ['Normal kat için en az bir daire tipi seçiniz.'], alternatives: [] };
  if (mix.length > 8) return { ok: false, errors: ['Bir katta en fazla 8 daire planlanabilir (Aşama 1).'], alternatives: [] };

  const zr = input.zoning || {};
  const floorMixes = [];
  for (let f = 0; f < floors; f++) {
    if (f === 0 && input.groundUse === 'ticari') floorMixes.push(null);
    else floorMixes.push(((input.floorMixes && input.floorMixes[f]) || (f === 0 && input.groundMix) || mix).filter((t) => rules.unitType(t)));
  }
  const resMixes = floorMixes.filter(Boolean);
  const maxUnits = Math.max(...resMixes.map((m) => m.length), 0);
  const needStack = resMixes.some((m) => m.length >= 3 && m.length <= 4);
  const core = computeCore(rules, {
    floorHeight: zr.typicalHeight || rules.get('floor.typicalHeight'),
    maxHeight: floors > 1 ? Math.max(zr.typicalHeight || 0, zr.groundHeight || 0) || undefined : undefined,
    elevator: !!zr.elevatorRequired,
    secondStair: !!zr.secondStairRequired,
    protectedHall: !!zr.protectedHallRequired,
    stacked: needStack,
    elevators: zr.elevatorCount || 1,
    installed: zr.elevatorInstalled !== undefined ? !!zr.elevatorInstalled : !!zr.elevatorRequired,
  });
  // Toplam kat alanı ile daire sayısı uyum ön kontrolü
  const totalTarget = mix.reduce((s, t) => s + rules.unitType(t).targetGross, 0);
  const avail = W * D - core.width * core.depth - core.width * core.hallDepth;
  for (const [fi, fm] of Object.entries(input.floorMixes || {})) {
    if (!fm || !fm.length || +fi >= floors) continue;
    const tt = fm.filter((t) => rules.unitType(t)).reduce((s, t) => s + rules.unitType(t).targetGross, 0);
    if (tt > avail * 1.15) warnings.push(`${floorName(+fi)}: seçilen daireler (≈${R2(tt)} m²) kullanılabilir alana (≈${R2(avail)} m²) sığmıyor.`);
    else if (tt < avail * 0.7) warnings.push(`${floorName(+fi)}: seçilen daireler (≈${R2(tt)} m²) kullanılabilir alanın çok altında; daireler istenenden büyük çıkacak.`);
  }
  if (totalTarget > avail * 1.15) warnings.push(`Seçilen daireler (hedef toplam ${R2(totalTarget)} m²) normal kattaki kullanılabilir alana (≈${R2(avail)} m²) sığmıyor. Daire sayısını azaltmayı veya daha küçük tip seçmeyi değerlendiriniz.`);
  if (totalTarget < avail * 0.7) warnings.push(`Seçilen daireler (hedef toplam ${R2(totalTarget)} m²) kullanılabilir alanın (≈${R2(avail)} m²) çok altında; daireler hedeften büyük çıkacak. Daire sayısını artırmayı değerlendiriniz.`);

  // Stratejiler – çekirdek konumu tipik kat karışımına göre belirlenir
  // Tipik kat = kullanıcının normal kat karışımı (kata özel dağılımlar çekirdek/stratejiyi belirlemez)
  const typical = mix;
  const strategies = [];
  const tryAdd = (name, fn) => { const p = fn(); if (p) strategies.push({ name, plan: p }); };
  if (typical.length <= 4) tryAdd('center', () => layoutCenterColumn(W, D, core, typical, rules));
  if (typical.length >= 2) {
    tryAdd('corridor-center', () => layoutCorridor(W, D, core, typical, rules, 'center'));
    tryAdd('corridor-end', () => layoutCorridor(W, D, core, typical, rules, 'end'));
    // Derin parsel (ayrık nizam, derinlik ≥ 1,25 × cephe): koridor derinlemesine
    if (!BLIND.left && !BLIND.right && D >= 1.25 * W) tryAdd('corridor-rot', () => layoutCorridorRot(W, D, core, typical, rules));
  }
  if (!strategies.length) {
    errors.push(`${typical.length} daireli kat için bu bina oturumunda (${R2(W)} × ${R2(D)} m) uygun yerleşim üretilemedi: çekirdek (${R2(core.width)} × ${R2(core.depth)} m) ve daireler sığmıyor. Daire sayısını azaltınız veya oturum ölçülerini kontrol ediniz.`);
    return { ok: false, errors, warnings, core, alternatives: [], rejected: [] };
  }
  const alternatives = [];
  const rejected = [];
  for (const s of strategies) {
    const floorPlans = [];
    const altWarn = [];
    let ok = true;
    for (let f = 0; f < floors; f++) {
      const m = floorMixes[f];
      let p;
      if (!m) p = layoutCommercialGround(W, D, core, s.plan, input.shopCount || 2, rules);
      else if (f === 0) p = groundResidential(W, D, core, s.plan, m, rules);
      else if (sameMix(m, typical)) p = s.plan;
      else {
        const meta = s.plan.meta;
        p = meta.strategy === 'corridor-rot' ? layoutCorridorRot(W, D, core, m, rules, { cx: meta.cx, yc: meta.yc }) : meta.strategy === 'center' ? layoutCenterColumn(W, D, core, m, rules, { cx: meta.cx, yh: meta.yh }) : layoutCorridor(W, D, core, m, rules, meta.strategy === 'corridor-center' ? 'center' : 'end', { cx: meta.cx, yc: meta.yc });
      }
      if (!p) { ok = false; altWarn.push(`${floorName(f)}: ${m ? m.join(' + ') : 'ticari'} karışımı bu çekirdek düzeniyle yerleştirilemedi.`); break; }
      floorPlans.push(decorateFloor(p, f, m, core, rules));
    }
    if (!ok) { rejected.push({ strategy: s.name, label: STRATEGY_LABEL[s.name], reasons: altWarn }); continue; }
    // Çekme kat: tipik kat planından ön cephede çekme bandı çıkarılır (teras); çekirdek aynı düşeyde kalır
    if (input.penthouse && input.penthouse.setback > 0) {
      const ph = penthouseFloor(s.plan, input.penthouse.setback, W, D, rules);
      if (ph.plan) { const dp = decorateFloor(ph.plan, floors, typical, core, rules); dp.name = 'Çekme kat'; dp.penthouse = true; dp.terrace = ph.terrace; dp.blind = { ...dp.blind, frontY: ph.terrace[3] }; dp.warnings.unshift(...ph.notes); floorPlans.push(dp); }
      else altWarn.push(ph.reason);
    }
    const score = floorPlans.filter((p) => !p.commercial).reduce((a, p) => a + (p.score || 0), 0) / Math.max(1, floorPlans.filter((p) => !p.commercial).length);
    const allUnits = floorPlans.flatMap((p) => p.units);
    numberUnits(floorPlans);
    const ti = floorPlans.findIndex((p, i) => i > 0 && !p.commercial && floorMixes[i] && sameMix(floorMixes[i], typical));
    alternatives.push({
      typicalIndex: ti,
      id: s.name,
      label: STRATEGY_LABEL[s.name],
      core,
      floors: floorPlans,
      score: R2(score),
      sub: s.plan.sub,
      totals: totals(floorPlans),
      warnings: uniq([...altWarn, ...floorPlans.flatMap((p) => p.warnings)]),
      unitCount: allUnits.filter((u) => !u.commercial).length,
      shopCount: allUnits.filter((u) => u.commercial).length,
    });
  }
  alternatives.sort((a, b) => b.score - a.score);
  return { ok: alternatives.length > 0, errors, warnings, core, alternatives, rejected };
}

function sameMix(a, b) { return a.length === b.length && a.slice().sort().join() === b.slice().sort().join(); }
/** Tipik plandan çekme kat: ön cephede s m'lik bant teras olur (çekirdek/dolaşımla kesişmeyecek şekilde) */
function penthouseFloor(base, s0, W, D, rules) {
  const p = JSON.parse(JSON.stringify({ ...base, units: base.units.map((u) => ({ ...u, spec: undefined })) }));
  const blockY = Math.min(...[p.coreRect[1], ...p.circulation.map((c) => c.rect[1])]);
  const s = Math.min(s0, blockY);
  if (s < 2.5 - 1e-6) return { reason: `Çekme kat: çekirdek/kat holü ön cepheye çok yakın (${R2(blockY)} m); asgari çekme sağlanamadı.` };
  const band = [0, 0, W, s];
  p.units = p.units.map((u) => {
    const spec = rules.unitType(u.type);
    const pieces = u.pieces.flatMap((r) => subtractRect(r, band)).filter(valid);
    const gross = pieces.reduce((a, r) => a + rArea(r), 0);
    return { ...u, spec, pieces, gross, facade: facadeOf(pieces, W, D) };
  }).filter((u) => u.gross >= ((u.spec && u.spec.legalMinGross) || 20));
  if (!p.units.length) return { reason: 'Çekme kat: çekme sonrası daire alanı kalmıyor.' };
  // Terasa bakan yeni cephe: ön cephe olarak sayılır (y = s çizgisi)
  for (const u of p.units) u.facade.front += u.pieces.filter((r) => Math.abs(r[1] - s) < 1e-6).reduce((a, r) => a + r[2] - r[0], 0);
  p.unitSum = p.units.reduce((a, u) => a + u.gross, 0);
  p.floorArea = W * D - W * s;
  p.leftover = 0;
  return { plan: p, terrace: band, notes: [`Çekme kat: ön cepheden ${R2(s)} m çekilerek ${R2(W * s)} m² teras bırakıldı (kat alanı ${R2(W * (D - s))} m²).`] };
}

export function floorName(f) { return f === 0 ? 'Zemin kat' : `${f}. normal kat`; }
function uniq(a) { return [...new Set(a)]; }

function decorateFloor(p0, f, mix, core, rules) {
  // Derin kopya (aynı plan nesnesi birden fazla katta kullanılabilir)
  const p = JSON.parse(JSON.stringify({ ...p0, units: p0.units.map((u) => ({ ...u, spec: undefined })) }));
  p.index = f;
  p.blind = { ...BLIND };
  p.overhang = OVERHANG ? { ...OVERHANG } : null;
  p.name = floorName(f);
  p.commercial = !mix;
  const tExt = rules.get('unit.exteriorWall'), tParty = rules.get('unit.partyWall'), rInt = rules.get('unit.internalWallRatio');
  const common = p.coreArea + p.circArea + Math.max(0, p.leftover || 0);
  const warnings = p.warnings ? p.warnings.slice() : [];
  for (const u of p.units) {
    u.polygon = unionPolygon(u.pieces);
    const perim = u.polygon ? ringPerimeter(u.polygon) : 0;
    const wallArea = u.facade.total * tExt + Math.max(0, perim - u.facade.total) * (tParty / 2);
    u.net = Math.max(0, (u.gross - wallArea) * (1 - (u.commercial ? 0 : rInt)));
    u.commonShare = p.unitSum > 0 ? (common * u.gross) / p.unitSum : 0;
    u.grossWithCommon = u.gross + u.commonShare;
    if (!u.commercial) {
      const spec = rules.unitType(u.type);
      u.target = spec.targetGross;
      u.status = 'ok';
      const legal = spec.legalMinGross || 0;
      if (legal && u.gross < legal) { u.status = 'illegal'; warnings.push(`${p.name}: ${u.type} dairesi ${R2(u.gross)} m² – yönetmelik asgari ölçülerinden türetilen yaklaşık yasal alt sınırın (${legal} m²) altında. ${smallerType(u.type) !== u.type ? `Daire tipini küçültün (ör. ${smallerType(u.type)}) veya daire sayısını azaltın.` : 'Daire sayısını azaltın.'}`); }
      else if (u.gross < (spec.recMinGross || spec.minGross)) { u.status = 'small'; warnings.push(`${p.name}: ${u.type} dairesi ${R2(u.gross)} m² – yasal sınır içinde (≥ ${legal || '—'} m²) ancak ${u.type} için piyasada önerilen ${spec.recMinGross || spec.minGross} m²'nin altında; küçük daire olarak çizildi.`); }
      else if (u.gross > spec.maxGross) { u.status = 'large'; warnings.push(`${p.name}: ${u.type} dairesi ${R2(u.gross)} m² – tip için önerilen azami ${spec.maxGross} m²'nin üzerinde (alan israfı).`); }
      if (u.status === 'ok' && spec.custom && u.gross > spec.targetGross * 1.35) { u.status = 'large'; warnings.push(`${p.name}: ${u.type} dairesi ${R2(u.gross)} m² – istediğiniz ${spec.targetGross} m²'nin belirgin üzerinde.`); }
      if (u.facade.total < spec.minFacade) warnings.push(`${p.name}: ${u.type} dairesinin dış cephe uzunluğu ${R2(u.facade.total)} m – ${u.type} için önerilen asgari ${spec.minFacade} m (pencere imkânı yetersiz).`);
    }
  }
  if (mix) p.advice = floorAdvice(p, rules);
  if (p.coreArea + p.circArea > 0.3 * p.floorArea) warnings.push(`${p.name}: ortak alan (çekirdek + dolaşım) kat alanının %${Math.round(((p.coreArea + p.circArea) / p.floorArea) * 100)}'i – yüksek.`);
  p.commonArea = common;
  p.warnings = warnings;
  return p;
}

const ORDER = ['1+0', '1+1', '2+1', '3+1', '4+1', '5+1'];
function smallerType(t) { const i = ORDER.indexOf(t); return i > 0 ? ORDER[i - 1] : t; }

/**
 * Kat için tavsiye: istenen m² ile çizilen m² arasındaki fark.
 * Fazla alan varsa eklenebilecek daire tipi, eksik alan varsa küçültülecek/çıkarılacak daire önerilir.
 */
export function floorAdvice(p, rules) {
  const res = p.units.filter((u) => !u.commercial);
  if (!res.length) return null;
  const sumT = res.reduce((a, u) => a + rules.unitType(u.type).targetGross, 0);
  const diff = p.unitSum - sumT; // + fazla alan, − eksik alan
  const types = ORDER.filter((t) => rules.unitType(t));
  const out = { diff: R2(diff), items: [] };
  if (diff > 0) {
    // Fazladan sığabilecek en büyük tip (yasal alt sınır ve önerilen asgari ile)
    const fitT = types.filter((t) => rules.unitType(t).targetGross <= diff * 1.05);
    const fitMin = types.filter((t) => rules.unitType(t).minGross <= diff);
    const fitLegal = types.filter((t) => (rules.unitType(t).legalMinGross || 1e9) <= diff);
    if (fitT.length) out.items.push({ kind: 'add', type: fitT[fitT.length - 1], text: `Daireler istenen ölçülerden toplam ≈${Math.round(diff)} m² büyük çıktı. Bu alana bir ${fitT[fitT.length - 1]} (≈${rules.unitType(fitT[fitT.length - 1]).targetGross} m²) daha eklenebilir.` });
    else if (fitMin.length) out.items.push({ kind: 'add', type: fitMin[fitMin.length - 1], text: `Kalan ≈${Math.round(diff)} m²'ye küçük bir ${fitMin[fitMin.length - 1]} eklenebilir (diğer daireler hedefe yaklaşır).` });
    else if (fitLegal.length) out.items.push({ kind: 'add', type: fitLegal[fitLegal.length - 1], text: `Kalan ≈${Math.round(diff)} m²'ye yasal sınırda küçük bir ${fitLegal[fitLegal.length - 1]} sığabilir; ancak daire küçük olur.` });
    // Büyük çıkan daire için bir üst tip
    const big = res.filter((u) => u.gross > rules.unitType(u.type).maxGross);
    for (const u of big.slice(0, 2)) {
      const bigger = ORDER.slice(ORDER.indexOf(u.type) + 1).filter((t) => rules.unitType(t) && u.gross >= rules.unitType(t).minGross);
      if (!bigger.length) continue;
      const t = bigger.reduce((a, b) => (Math.abs(rules.unitType(b).targetGross - u.gross) < Math.abs(rules.unitType(a).targetGross - u.gross) ? b : a));
      out.items.push({ kind: 'upgrade', from: u.type, type: t, text: `${R2(u.gross)} m²'lik ${u.type} dairesi ${t} olarak planlanabilir.` });
    }
  } else if (diff < 0) {
    const small = res.filter((u) => u.gross < rules.unitType(u.type).minGross).sort((a, b) => rules.unitType(b.type).targetGross - rules.unitType(a.type).targetGross);
    if (small.length) {
      const u = small[0];
      if (smallerType(u.type) !== u.type) out.items.push({ kind: 'downgrade', from: u.type, type: smallerType(u.type), text: `Daireler istenenden toplam ≈${Math.round(-diff)} m² küçük. ${u.type} yerine ${smallerType(u.type)} seçilirse diğer daireler istenen ölçüye yaklaşır.` });
      const rm = res.slice().sort((a, b) => rules.unitType(a.type).targetGross - rules.unitType(b.type).targetGross)[0];
      if (res.length > 1) out.items.push({ kind: 'remove', type: rm.type, text: `Veya bir ${rm.type} çıkarılarak kalan dairelere ≈${Math.round(rules.unitType(rm.type).targetGross)} m² aktarılabilir.` });
    }
  }
  const seen = new Set();
  out.items = out.items.filter((x) => (seen.has(x.text) ? false : seen.add(x.text)));
  return out.items.length ? out : null;
}

function numberUnits(floors) {
  let no = 1, shop = 1;
  for (const p of floors) for (const u of p.units.slice().sort((a, b) => (a.pieces[0][1] - b.pieces[0][1]) || (a.pieces[0][0] - b.pieces[0][0]))) {
    if (u.commercial) u.no = 'D' + shop++; else u.no = String(no++);
  }
}

function totals(floors) {
  const t = { floorArea: 0, unitGross: 0, unitNet: 0, common: 0, units: 0, shops: 0, shopArea: 0, byType: {} };
  for (const p of floors) {
    t.floorArea += p.floorArea; t.common += p.commonArea;
    for (const u of p.units) {
      t.unitGross += u.gross; t.unitNet += u.net;
      if (u.commercial) { t.shops++; t.shopArea += u.gross; }
      else { t.units++; t.byType[u.type] = (t.byType[u.type] || 0) + 1; }
    }
  }
  t.efficiency = t.floorArea ? t.unitGross / t.floorArea : 0;
  return t;
}

export function unionPolygon(pieces) {
  try {
    const res = polygonClipping.union(...pieces.map((r) => [[[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]]]));
    if (!res.length) return null;
    res.sort((a, b) => polyArea(b[0]) - polyArea(a[0]));
    return res[0][0].slice(0, -1);
  } catch { return null; }
}
function ringPerimeter(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; }
