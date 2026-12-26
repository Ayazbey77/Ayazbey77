/**
 * AYAZ STUDIO – Daire içi oda bölümleme motoru (Aşama 2)
 *
 * Yöntem (deterministik):
 *  1. Dairenin en büyük dikdörtgen parçası "ana gövde"dir. Ana gövdenin en uzun dış cephesi P kabul edilir.
 *  2. Kanonik çerçeve: u = P cephesi boyunca, v = P'den içeri. Gövde L × T.
 *  3. Bantlar: P bandı (derinlik a, pencereli yaşam odaları) | hol şeridi (h) | arka bant (T − a − h: ıslak hacim,
 *     antre, arka cephe varsa yatak odaları, uçlarda yan cephe varsa yaşam odası).
 *  4. a değeri ve arka banda taşınacak yaşam odası sayısı taranır; asgari alan / dar kenar / oran ihlalleri, hedef
 *     alandan sapma ve atıl alan maliyetlendirilir; en düşük maliyetli yerleşim seçilir.
 *  5. Ek parçalar (L biçimli daireler) en uzun temas ettikleri odaya katılır; kapı segmenti ek parçadaysa o parça antre olur.
 */

const EPS = 1e-6;
const HAB = new Set(['salon', 'mutfak', 'yatak', 'yatak2', 'ofis', 'yonetici', 'toplanti']);
const rA = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);

/* ---------------- kanonik çerçeve ---------------- */
function frameFor(main, P) {
  const [x0, y0, x1, y1] = main;
  const horiz = P === 'S' || P === 'N';
  const L = horiz ? x1 - x0 : y1 - y0;
  const T = horiz ? y1 - y0 : x1 - x0;
  const toWorld = ([u0, v0, u1, v1]) => {
    switch (P) {
      case 'S': return [x0 + u0, y0 + v0, x0 + u1, y0 + v1];
      case 'N': return [x1 - u1, y1 - v1, x1 - u0, y1 - v0];
      case 'W': return [x0 + v0, y1 - u1, x0 + v1, y1 - u0];
      default: return [x1 - v1, y0 + u0, x1 - v0, y0 + u1];
    }
  };
  const toCanon = ([x, y]) => {
    switch (P) {
      case 'S': return [x - x0, y - y0];
      case 'N': return [x1 - x, y1 - y];
      case 'W': return [y1 - y, x - x0];
      default: return [y - y0, x1 - x];
    }
  };
  const sideMap = { S: { Q: 'N', Ls: 'W', Rs: 'E' }, N: { Q: 'S', Ls: 'E', Rs: 'W' }, W: { Q: 'E', Ls: 'N', Rs: 'S' }, E: { Q: 'W', Ls: 'S', Rs: 'N' } }[P];
  return { L, T, toWorld, toCanon, sideMap };
}

// Bitişik nizam: komşuya bitişik (sağır) yan cepheler pencere/cephe sayılmaz. BL.left → x=0 (W), BL.right → x=W (E)
let BL = {};
const VIA = { hol: 0, antre: 0, depo: 1, salon: 2, mutfak: 3, yatak2: 4, yatak: 5 }; // ek odaya geçiş önceliği
function facadeSides(r, W, D) {
  return { S: Math.abs(r[1] - (BL.frontY || 0)) < EPS, N: Math.abs(r[3] - D) < EPS, W: !BL.left && Math.abs(r[0]) < EPS, E: !BL.right && Math.abs(r[2] - W) < EPS };
}

/** İki dikdörtgen kümesi arasındaki ortak kenar parçaları */
export function sharedSegments(A, B) {
  const segs = [];
  for (const a of A) for (const b of B) {
    if (Math.abs(a[2] - b[0]) < EPS) { const y0 = Math.max(a[1], b[1]), y1 = Math.min(a[3], b[3]); if (y1 - y0 > EPS) segs.push({ a: [a[2], y0], b: [a[2], y1], into: [-1, 0], len: y1 - y0, ra: a, rb: b }); }
    if (Math.abs(a[0] - b[2]) < EPS) { const y0 = Math.max(a[1], b[1]), y1 = Math.min(a[3], b[3]); if (y1 - y0 > EPS) segs.push({ a: [a[0], y0], b: [a[0], y1], into: [1, 0], len: y1 - y0, ra: a, rb: b }); }
    if (Math.abs(a[3] - b[1]) < EPS) { const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[2], b[2]); if (x1 - x0 > EPS) segs.push({ a: [x0, a[3]], b: [x1, a[3]], into: [0, -1], len: x1 - x0, ra: a, rb: b }); }
    if (Math.abs(a[1] - b[3]) < EPS) { const x0 = Math.max(a[0], b[0]), x1 = Math.min(a[2], b[2]); if (x1 - x0 > EPS) segs.push({ a: [x0, a[1]], b: [x1, a[1]], into: [0, 1], len: x1 - x0, ra: a, rb: b }); }
  }
  return segs;
}

/** Programı daire net alanına ölçekler */
function scaledProgram(type, rules, netArea, holArea, compact = false) {
  let prog = rules.program(type).map((r, i) => ({ ...r, id: `${r.kind}${i}` }));
  if (!prog.length) return prog;
  if (compact) {
    const k = prog.find((r) => r.kind === 'mutfak'), sal = prog.find((r) => r.kind === 'salon');
    if (k && sal) { sal.target += k.target * 0.6; sal.label = 'Salon + açık mutfak'; sal.openKitchen = true; prog = prog.filter((r) => r !== k); }
    if (prog.some((r) => r.kind === 'banyo')) prog = prog.filter((r) => r.kind !== 'wc');
  }
  const sum = prog.reduce((s, r) => s + r.target, 0);
  const avail = Math.max(10, netArea - holArea);
  const k = avail / sum;
  // Islak hacimler hedefin 0,9–1,4 katı arasında kalır; fark yaşam odalarına dağıtılır
  let wetSum = 0;
  for (const r of prog) if (!HAB.has(r.kind)) { r.t = Math.max(r.target * 0.9, Math.min(r.target * 1.4, r.target * k)); wetSum += r.t; }
  const habSum = prog.filter((r) => HAB.has(r.kind)).reduce((s, r) => s + r.target, 0);
  const habAvail = Math.max(5, avail - wetSum);
  for (const r of prog) if (HAB.has(r.kind)) r.t = (r.target * habAvail) / habSum;
  return prog;
}

/* ---------------- yerleşim adayı değerlendirme ---------------- */
const T_PART = 0.10; // iç bölme duvarı (oda ölçüleri duvar ekseninden)

/**
 * Bant uzunluğunu odalara paylaştırır: hedef alana orantılı, ancak her odaya asgari dar kenar,
 * asgari alan ve azami en-boy oranını sağlayan en küçük genişlik güvence altındadır.
 * Fazla genişlik, asgarisinin üzerinde kalan odalardan orantılı olarak alınır. Sığmıyorsa null.
 */
function allocate(total, rooms, depth, rules) {
  const maxAsp = rules.get('unit.maxRoomAspect');
  const net = Math.max(0.5, depth - T_PART);
  const mins = rooms.map((r) => {
    const sp = rules.room(r.kind) || {};
    const byWidth = (sp.minWidth || 0) + T_PART;
    const byArea = sp.minArea ? sp.minArea / net + T_PART + 0.05 : 0;
    const byAspect = HAB.has(r.kind) ? depth / (maxAsp - 0.05) : 0;
    return Math.max(byWidth, byArea, byAspect, 1.0);
  });
  if (mins.reduce((a, b) => a + b, 0) > total + 1e-9) return null;
  const tsum = rooms.reduce((a, r) => a + (r.t || 1), 0);
  let lens = rooms.map((r) => (total * (r.t || 1)) / tsum);
  for (let it = 0; it < 10; it++) {
    let deficit = 0;
    lens = lens.map((l, i) => { if (l < mins[i]) { deficit += mins[i] - l; return mins[i]; } return l; });
    if (deficit < 1e-9) break;
    const slack = lens.map((l, i) => Math.max(0, l - mins[i]));
    const sl = slack.reduce((a, b) => a + b, 0);
    if (sl < deficit - 1e-9) return null;
    lens = lens.map((l, i) => l - (deficit * slack[i]) / sl);
  }
  return lens;
}

/**
 * Hol şeridini yalnızca gereken uzunluğa kısaltır: her oda holle en az 1,0 m temas etmeli ve giriş holde kalmalı.
 * Artan uç parçalar, üstündeki pencereli (P bandı) odaya eklenir – boşa giden koridor alanı odalara döner.
 */
function trimHol(rooms, L, a, h, door, antreIn, du) {
  const hol = rooms.find((r) => r.kind === 'hol');
  if (!hol) return;
  const need = 1.0;
  const others = rooms.filter((r) => r !== hol);
  let u0 = Math.min(...others.map((r) => r.c[2] - need)), u1 = Math.max(...others.map((r) => r.c[0] + need));
  if (antreIn === 'hol') {
    if (door.side === 'L') u0 = 0;
    else if (door.side === 'R') u1 = L;
    else { u0 = Math.min(u0, du - 0.6); u1 = Math.max(u1, du + 0.6); }
  }
  u0 = Math.max(0, u0); u1 = Math.min(L, u1);
  if (u1 - u0 < 1.2) return;
  const pBand = others.filter((r) => r.c[1] < 1e-6 && Math.abs(r.c[3] - a) < 1e-6);
  const give = (lo, hi) => {
    if (hi - lo < 0.3) return false;
    const host = pBand.find((r) => r.c[0] <= lo + 1e-6 && r.c[2] >= hi - 1e-6 && ['salon', 'yatak', 'yatak2', 'mutfak', 'ofis'].includes(r.kind));
    if (!host) return false;
    (host.extra = host.extra || []).push([lo, a, hi, a + h]);
    return true;
  };
  if (u0 > 0.3 && give(0, u0)) hol.c[0] = u0;
  if (L - u1 > 0.3 && give(u1, L)) hol.c[2] = u1;
}
function evaluate(rooms, rules) {
  let cost = 0;
  const maxAsp = rules.get('unit.maxRoomAspect');
  for (const r of rooms) {
    const w = r.c[2] - r.c[0] - T_PART, d = r.c[3] - r.c[1] - T_PART;
    const area = Math.max(0, w) * Math.max(0, d);
    const spec = rules.room(r.kind) || { minArea: 0, minWidth: 0 };
    const minW = Math.min(w, d);
    if (area < spec.minArea) cost += 60 * (spec.minArea - area) / Math.max(1, spec.minArea);
    if (minW < spec.minWidth) cost += 120 * (spec.minWidth - minW);
    if (HAB.has(r.kind)) {
      const asp = Math.max(w, d) / Math.max(0.1, minW);
      if (asp > maxAsp) cost += 6 * (asp - maxAsp);
      if (r.t) cost += 4 * ((area - r.t) / r.t) ** 2;
      if (!r.window) cost += 1000;
    } else if (r.kind === 'depo') cost += 0.6 * area;
    else if (r.t) cost += 1.5 * ((area - r.t) / r.t) ** 2;
  }
  return cost;
}

/**
 * Bir dairenin odalarını oluşturur.
 * unit: { pieces, type }, ctx: { W, D, circulation: [rects], rules }
 */
export function layoutRooms(unit, ctx) {
  BL = ctx.blind || {};
  const res = layoutRoomsCore(unit, ctx, false);
  if (res.ok || unit.commercial || !ctx.rules.program(unit.program || unit.type).some((r) => r.kind === 'mutfak' || r.kind === 'wc')) return res;
  // Yedek: alan yetmiyorsa açık mutfak (salonla birleşik) ve tek ıslak hacimle yeniden dene
  const res2 = layoutRoomsCore(unit, ctx, true);
  if (res2.ok) res2.issues.unshift('Daire alanı tam program için yetersiz: açık (Amerikan) mutfak ve tek ıslak hacim uygulandı.');
  return res2.ok ? res2 : res;
}

function layoutRoomsCore(unit, { W, D, circulation, rules }, compact) {
  const issues = [];
  if (unit.commercial) return { ok: true, rooms: [], issues, commercial: true };
  const h = rules.get('unit.hallWidth') + T_PART; // yönetmelik ölçüsü net; plan ölçüsü duvar ekseninden
  const entr = rules.get('unit.entranceDepth');
  const pieces = unit.pieces.slice().sort((a, b) => rA(b) - rA(a));
  const main = pieces[0];
  const extras = pieces.slice(1);
  // Kapı: daire ile dolaşım arasındaki en uzun temas
  const contacts = sharedSegments(unit.pieces, circulation).sort((a, b) => b.len - a.len);
  if (!contacts.length) return { ok: false, rooms: [], issues: ['Daire dolaşım alanına bağlı değil; oda planı üretilemedi.'] };
  const onMain = contacts.find((c) => c.ra === main && c.len >= 0.95);
  const entry = onMain || contacts[0];
  let antrePiece = null;
  let mainEntry = entry;
  if (entry.ra !== main) {
    antrePiece = entry.ra;
    const link = sharedSegments([antrePiece], [main]).sort((a, b) => b.len - a.len)[0];
    if (!link) return { ok: false, rooms: [], issues: ['Daire girişi ana gövdeye bağlanamadı.'] };
    mainEntry = link;
  }
  // P cephesi: en uzun dış cephe
  const fs = facadeSides(main, W, D);
  const lens = { S: main[2] - main[0], N: main[2] - main[0], W: main[3] - main[1], E: main[3] - main[1] };
  const cands = ['S', 'N', 'W', 'E'].filter((s) => fs[s]).sort((a, b) => lens[b] - lens[a] || ['S', 'N', 'W', 'E'].indexOf(a) - ['S', 'N', 'W', 'E'].indexOf(b));
  if (!cands.length) return { ok: false, rooms: [], issues: ['Dairenin dış cephesi yok; yaşam odaları için pencere sağlanamaz.'] };

  const tPart = T_PART;
  const net = rA(main) * 0.93;
  let best = null;
  for (const P of cands) {
    const F = frameFor(main, P);
    const { L, T } = F;
    const Q = fs[F.sideMap.Q], Ls = fs[F.sideMap.Ls], Rs = fs[F.sideMap.Rs];
    // Giriş kanonik çerçevede
    const ea = F.toCanon(mainEntry.a), eb = F.toCanon(mainEntry.b);
    let door;
    if (Math.abs(ea[1] - T) < 1e-4 && Math.abs(eb[1] - T) < 1e-4) door = { side: 'Q', lo: Math.min(ea[0], eb[0]), hi: Math.max(ea[0], eb[0]) };
    else if (Math.abs(ea[0]) < 1e-4 && Math.abs(eb[0]) < 1e-4) door = { side: 'L', lo: Math.min(ea[1], eb[1]), hi: Math.max(ea[1], eb[1]) };
    else if (Math.abs(ea[0] - L) < 1e-4 && Math.abs(eb[0] - L) < 1e-4) door = { side: 'R', lo: Math.min(ea[1], eb[1]), hi: Math.max(ea[1], eb[1]) };
    else continue; // giriş P cephesinde – bu yön uygun değil
    const du = door.side === 'Q' ? (door.lo + door.hi) / 2 : door.side === 'L' ? 0 : L;
    const prog = scaledProgram(unit.program || unit.type, rules, net, L * h, compact);
    const habs = prog.filter((r) => HAB.has(r.kind));
    const wets = prog.filter((r) => !HAB.has(r.kind));
    const fromDoorEnd = du <= L / 2; // gündüz odaları giriş tarafında

    const aCands = [];
    for (let a = 2.8; a <= T - h - 1.4 + EPS; a += 0.1) aCands.push(Math.round(a * 100) / 100);
    aCands.push(Math.round((T - h) * 100) / 100); // arka bant yok
    for (const a of aCands) {
      const bb = T - a - h;
      const noBack = bb < 1.4 - EPS;
      if (noBack && Math.abs(bb) > 1e-6) continue;
      // Giriş bağlantısı
      let antreIn = null; // 'P' | 'B' | 'hol'
      if (door.side === 'Q') antreIn = noBack ? 'hol' : 'B';
      else {
        const ov = Math.min(door.hi, a + h) - Math.max(door.lo, a);
        if (ov >= 0.9) antreIn = 'hol';
        else if (door.hi <= a + 0.9) antreIn = 'P';
        else if (!noBack) antreIn = 'B';
        else continue;
      }
      const slots = noBack ? 0 : Q ? habs.length - 1 : (Ls ? 1 : 0) + (Rs ? 1 : 0);
      for (let m = 0; m <= Math.min(slots, habs.length - 1); m++) {
        const backHabs = m ? habs.slice(habs.length - m) : [];
        const frontHabs = habs.slice(0, habs.length - m);
        const rooms = [];
        // --- P bandı
        const frontItems = [];
        if (antreIn === 'P') frontItems.push({ kind: 'antre', label: 'Antre', len: entr, fixedEnd: door.side === 'L' ? 'start' : 'end' });
        if (noBack) for (const w of wets) frontItems.push({ ...w, len: Math.max(((rules.room(w.kind) || {}).minWidth || 1) + T_PART, w.t / a) });
        const fixedLen = frontItems.reduce((s, it) => s + it.len, 0);
        const habLenTotal = L - fixedLen;
        if (habLenTotal < frontHabs.length * 2.4) continue;
        const habT = frontHabs.reduce((s, r) => s + r.t, 0);
        const ordered = fromDoorEnd ? frontHabs : frontHabs.slice().reverse();
        let seq = [];
        const antreP = frontItems.find((x) => x.kind === 'antre');
        const wetP = frontItems.filter((x) => x.kind !== 'antre');
        if (antreP && antreP.fixedEnd === 'start') seq.push(antreP);
        const lens = allocate(habLenTotal, ordered, a, rules);
        if (!lens) continue;
        const habSeq = ordered.map((r, k) => ({ ...r, len: lens[k] }));
        if (fromDoorEnd) seq.push(...habSeq, ...wetP);
        else seq.push(...wetP, ...habSeq);
        if (antreP && antreP.fixedEnd === 'end') seq.push(antreP);
        let u = 0;
        for (const it of seq) { rooms.push({ ...it, c: [u, 0, u + it.len, a], window: true }); u += it.len; }
        // --- hol şeridi
        rooms.push({ kind: 'hol', label: 'Hol', c: [0, a, L, a + h], window: false });
        // --- arka bant
        if (!noBack) {
          const back = [];
          const wetLen = (w) => Math.min(3.2, Math.max(((rules.room(w.kind) || {}).minWidth || 1) + T_PART, w.t / bb));
          // antre giriş noktasında, ıslak hacimler antrenin iki yanında
          const mid = [];
          if (antreIn === 'B') mid.push({ kind: 'antre', label: 'Antre', len: entr });
          const wq = wets.map((w) => ({ ...w, len: wetLen(w) }));
          // Islak hacimler kümelenir (tesisat): antrenin bir yanında
          const wetBlock = wq;
          const maxAsp = rules.get('unit.maxRoomAspect');
          const habBack = backHabs.map((r) => ({ ...r, len: Math.max(((rules.room(r.kind) || {}).minWidth || 2.4) + T_PART, r.t / bb, bb / maxAsp, Math.sqrt(((rules.room(r.kind) || {}).minArea || 0)) > 0 ? ((rules.room(r.kind) || {}).minArea + 0.5) / Math.max(0.5, bb - T_PART) + T_PART : 0) }));
          const used = [...mid, ...wetBlock, ...habBack].reduce((s, it) => s + it.len, 0);
          if (used > L + EPS) continue;
          // Yerleşim sırası: pencereli uçlar yaşam odalarına
          let left = [], right = [];
          const placeHabEnds = () => {
            for (const r of habBack) {
              if (Q) { (fromDoorEnd ? right : left).push(r); continue; }
              if (Ls && !left.some((x) => HAB.has(x.kind))) left.unshift(r);
              else if (Rs && !right.some((x) => HAB.has(x.kind))) right.push(r);
              else return false;
            }
            return true;
          };
          if (!placeHabEnds()) continue;
          // Antre konumu (u = du civarı) – ıslak blok antrenin uzak tarafına
          const centerSeq = antreIn === 'B' ? (du < L / 2 ? [...mid, ...wetBlock] : [...wetBlock, ...mid]) : wetBlock;
          const leftLen = left.reduce((s, x) => s + x.len, 0), rightLen = right.reduce((s, x) => s + x.len, 0);
          const centerLen = centerSeq.reduce((s, x) => s + x.len, 0);
          let free = L - leftLen - rightLen - centerLen;
          if (free < -EPS) continue;
          // Merkez dizisini antre girişle hizalanacak şekilde konumla
          let cStart = leftLen;
          if (antreIn === 'B') {
            const antreOffset = du < L / 2 ? 0 : centerLen - entr;
            const want = Math.max(door.lo, Math.min(door.hi - entr, du - entr / 2)) - antreOffset;
            cStart = Math.max(leftLen, Math.min(L - rightLen - centerLen, want));
          } else cStart = fromDoorEnd ? leftLen : L - rightLen - centerLen;
          // Boşluklar: depo (≥ 0,9 m) veya komşuya katılım
          const gapL = cStart - leftLen, gapR = L - rightLen - (cStart + centerLen);
          const full = [...left];
          if (gapL > EPS) full.push({ kind: gapL >= 0.9 ? 'depo' : 'merge', label: 'Depo / kiler', len: gapL });
          full.push(...centerSeq);
          if (gapR > EPS) full.push({ kind: gapR >= 0.9 ? 'depo' : 'merge', label: 'Depo / kiler', len: gapR });
          full.push(...right);
          let uu = 0;
          const v0 = a + h;
          for (const it of full) {
            const c = [uu, v0, uu + it.len, T];
            const win = Q || (Ls && uu < EPS) || (Rs && Math.abs(uu + it.len - L) < EPS);
            if (it.kind === 'merge') { const prev = rooms[rooms.length - 1]; if (prev && prev.c[1] >= v0 - EPS) prev.c[2] = c[2]; uu += it.len; continue; }
            rooms.push({ ...it, c, window: win });
            uu += it.len;
          }
          // 'merge' ilk öğeyse sonraki odaya kat
          if (full[0] && full[0].kind === 'merge') { const firstBack = rooms.find((r) => r.c[1] >= v0 - EPS); if (firstBack) firstBack.c[0] = 0; }
        }
        trimHol(rooms, L, a, h, door, antreIn, du);
        const cost = evaluate(rooms, rules) + (noBack ? 2 : 0);
        if (!best || cost < best.cost - 1e-9) best = { cost, rooms, F, P, a, door, antreIn };
      }
    }
  }
  if (!best) return { ok: false, rooms: [], issues: [`${unit.type} için oda yerleşimi üretilemedi: daire gövdesi (${(main[2] - main[0]).toFixed(2)} × ${(main[3] - main[1]).toFixed(2)} m) programa yetmiyor.`] };

  // Dünya koordinatlarına dönüştür
  const rooms = best.rooms.map((r, i) => {
    const rect = best.F.toWorld(r.c).map((v) => Math.round(v * 1e4) / 1e4);
    const extra = (r.extra || []).map((c) => best.F.toWorld(c).map((v) => Math.round(v * 1e4) / 1e4));
    return { id: `${r.kind}-${i}`, kind: r.kind, label: r.label || (rules.room(r.kind) || {}).label || r.kind, rect, pieces: [rect, ...extra], target: r.t || null, openKitchen: !!r.openKitchen };
  });
  // Ek parçalar
  for (const ex of extras) {
    if (ex === antrePiece) { rooms.push({ id: `antre-ek`, kind: 'antre', label: 'Antre', rect: ex, pieces: [ex] }); continue; }
    // Ek parça: önce temas eden yaşam odalarına (salon öncelikli), küçükse hole; büyük ve cepheliyse ayrı oda
    const contact = (r) => sharedSegments([ex], r.pieces).reduce((t, x) => t + x.len, 0);
    const prio = { salon: 0, yatak: 1, yatak2: 2, mutfak: 3 };
    const habC = rooms.filter((r) => HAB.has(r.kind) && contact(r) >= 1.0).sort((a, b) => prio[a.kind] - prio[b.kind] || contact(b) - contact(a));
    const exArea = rA(ex);
    const exFacade = Object.values(facadeSides(ex, W, D)).some(Boolean);
    const anyC = rooms.filter((r) => contact(r) > EPS).sort((a, b) => contact(b) - contact(a));
    const depoC = rooms.filter((r) => r.kind === 'depo' && contact(r) >= 1.0).sort((a, b) => contact(b) - contact(a));
    const thin = Math.min(ex[2] - ex[0], ex[3] - ex[1]) < 2.0;
    const svcC = anyC.filter((r) => ['hol', 'depo', 'antre'].includes(r.kind) && contact(r) >= 0.9);
    if (thin && svcC.length) svcC[0].pieces.push(ex); // ince şerit yaşam odasını bozmasın
    else if (habC.length && (exArea < 6 || !habC[0].target || rA(habC[0].rect) + exArea <= habC[0].target * 1.6)) habC[0].pieces.push(ex);
    else if (habC.length && exFacade && Math.min(ex[2] - ex[0], ex[3] - ex[1]) >= 2.4) { rooms.push({ id: `ek-${rooms.length}`, kind: 'yatak2', label: 'Ek oda (çalışma)', rect: ex, pieces: [ex] }); issues.push('Plan geometrisi nedeniyle programa ek, pencereli bir çalışma odası oluştu.'); }
    else if (habC.length) habC[0].pieces.push(ex);
    else if (exArea <= 4 && anyC.length) anyC[0].pieces.push(ex);
    else if (depoC.length) {
      // Komşu depo ile birleşir; cepheye dokunuyorsa pencereli ek odaya dönüşür (hol bağlantısı depodan gelir)
      const r = depoC[0];
      r.pieces.push(ex);
      if (exFacade && rA(r.rect) + exArea >= 7 && Math.min(ex[2] - ex[0], ex[3] - ex[1]) >= 2.4) { r.kind = 'yatak2'; r.label = 'Ek oda (çalışma)'; issues.push('Plan geometrisi nedeniyle programa ek, pencereli bir çalışma odası oluştu.'); }
    }
    else if (exFacade && Math.min(ex[2] - ex[0], ex[3] - ex[1]) >= 2.4) rooms.push({ id: `ek-${rooms.length}`, kind: 'yatak2', label: 'Ek oda (çalışma)', rect: ex, pieces: [ex] });
    else if (anyC.length && exArea <= 8) anyC[0].pieces.push(ex);
    else rooms.push({ id: `depo-ek-${rooms.length}`, kind: 'depo', label: 'Depo / kiler', rect: ex, pieces: [ex] });
  }
  // Pencereler, kapılar, kontroller
  const hol = rooms.find((r) => r.kind === 'hol');
  const antre = rooms.find((r) => r.kind === 'antre');
  const connectors = [hol, antre].filter(Boolean);
  for (const r of rooms) {
    r.area = r.pieces.reduce((s, p) => s + rA(p), 0);
    r.net = r.pieces.reduce((s, p) => s + Math.max(0, (p[2] - p[0] - tPart)) * Math.max(0, (p[3] - p[1] - tPart)), 0);
    // Çok parçalı (L) odalarda ölçü ve tefrişat en büyük parça üzerinden değerlendirilir
    if (r.pieces.length > 1) { const score = (q) => rA(q) * (Math.min(q[2] - q[0], q[3] - q[1]) >= 2.0 ? 1 : 0.1); r.rect = r.pieces.slice().sort((a, b) => score(b) - score(a))[0]; }
    r.w = r.rect[2] - r.rect[0]; r.d = r.rect[3] - r.rect[1];
    r.windows = windowSegments(r, W, D);
    r.doors = [];
    if (r !== hol && r !== antre) {
      const segs = sharedSegments(r.pieces, connectors.flatMap((c) => c.pieces)).sort((a, b) => b.len - a.len);
      // Kapı kasasıyla en az 1,00 m duvar gerekir (net 0,90 m, PAİY m.39); hole teması yetmiyorsa komşu mahal üzerinden
      const via = segs.length && segs[0].len >= rules.get('door.room') + 0.1 - 1e-6 ? null : rooms.filter((x) => x !== r && ['salon', 'depo', 'mutfak', 'hol', 'antre', 'yatak', 'yatak2'].includes(x.kind)).flatMap((x) => sharedSegments(r.pieces, x.pieces).map((q) => ({ ...q, via: x }))).filter((q) => q.len >= rules.get('door.room') + 0.1 - 1e-6).sort((a, b) => VIA[a.via.kind] - VIA[b.via.kind] || b.len - a.len)[0];
      if (via && !['banyo', 'wc'].includes(r.kind)) { r.doors.push(placeDoor(via, rules.get('door.room'))); issues.push(`${r.label}: geçiş ${via.via.label.toLocaleLowerCase('tr-TR')} üzerinden (hole yeterli duvar teması yok).`); }
      else if (segs.length) r.doors.push(placeDoor(segs[0], rules.get('door.room')));
      else issues.push(`${r.label}: hole/antreye bağlantısı yok (yalnızca başka oda üzerinden erişim).`);
    }

    if (antre && r === hol) {
      const s = sharedSegments(hol.pieces, antre.pieces).sort((a, b) => b.len - a.len)[0];
      if (s && s.len < 0.9) issues.push('Antre ile hol arasındaki geçiş 0,90 m\'den dar.');
    }
    r.checks = checkRoom(r, rules);
    if (HAB.has(r.kind) && !r.windows.length) { r.checks.ok = false; r.checks.issues.push('Doğal ışık/pencere yok.'); }
  }
  // Daire giriş kapısı: dolaşımla en uzun teması olan mekân (tercihen antre/hol)
  const entCands = rooms.map((r) => ({ r, s: sharedSegments(r.pieces, circulation).sort((a, b) => b.len - a.len)[0] })).filter((x) => x.s && x.s.len >= 0.9)
    .sort((a, b) => (['antre', 'hol'].includes(b.r.kind) ? 1 : 0) - (['antre', 'hol'].includes(a.r.kind) ? 1 : 0) || b.s.len - a.s.len);
  if (entCands.length) {
    const { r, s } = entCands[0];
    r.entrance = placeDoor(s, rules.get('door.unitEntrance'), true);
    if (!['antre', 'hol'].includes(r.kind)) issues.push(`Daire girişi doğrudan ${r.label.toLocaleLowerCase('tr-TR')} mekânına açılıyor.`);
  } else issues.push('Daire giriş kapısı için yeterli temas yok.');
  for (const r of rooms) for (const t of r.checks.issues) issues.push(`${r.label}: ${t}`);
  const habRooms = rooms.filter((r) => HAB.has(r.kind) || ['banyo', 'wc'].includes(r.kind));
  const okCount = habRooms.filter((r) => r.checks.ok).length;
  // Islak hacim düzeni: banyo/wc'ler birbirine bitişik mi (ortak tesisat duvarı)
  const wetRooms = rooms.filter((r) => r.kind === 'banyo' || r.kind === 'wc');
  let wetAdj = 1;
  if (wetRooms.length > 1) {
    const pairs = [];
    for (let i = 0; i < wetRooms.length; i++) for (let j = i + 1; j < wetRooms.length; j++) pairs.push(sharedSegments(wetRooms[i].pieces, wetRooms[j].pieces).length > 0);
    wetAdj = pairs.filter(Boolean).length / pairs.length;
  }
  const depoArea = rooms.filter((r) => r.kind === 'depo').reduce((s, r) => s + r.area, 0);
  if (depoArea > 6) issues.push(`Daire derinliği nedeniyle iç bölgede ${depoArea.toFixed(1)} m² penceresiz alan oluştu (depo/kiler olarak ayrıldı).`);
  return {
    ok: true, rooms, issues, facade: best.P,
    score: { rooms: habRooms.length ? (okCount / habRooms.length) * 100 : 100, wet: wetAdj * 100 },
  };
}

function windowSegments(r, W, D) {
  const segs = [];
  for (const p of r.pieces) {
    if (Math.abs(p[1] - (BL.frontY || 0)) < EPS) segs.push({ a: [p[0], p[1]], b: [p[2], p[1]], side: 'S' });
    if (Math.abs(p[3] - D) < EPS) segs.push({ a: [p[0], D], b: [p[2], D], side: 'N' });
    if (!BL.left && Math.abs(p[0]) < EPS) segs.push({ a: [0, p[1]], b: [0, p[3]], side: 'W' });
    if (!BL.right && Math.abs(p[2] - W) < EPS) segs.push({ a: [W, p[1]], b: [W, p[3]], side: 'E' });
  }
  const isWet = r.kind === 'banyo' || r.kind === 'wc';
  const out = [];
  for (const s of segs) {
    const len = Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
    if (len < 0.9) continue;
    const ww = isWet ? Math.min(0.6, len - 0.4) : r.kind === 'salon' ? Math.min(2.4, len - 0.6) : r.kind === 'mutfak' ? Math.min(1.4, len - 0.6) : r.kind === 'depo' || r.kind === 'hol' || r.kind === 'antre' ? 0 : Math.min(1.6, len - 0.6);
    if (ww < 0.5) continue;
    const dir = [(s.b[0] - s.a[0]) / len, (s.b[1] - s.a[1]) / len];
    const c = [(s.a[0] + s.b[0]) / 2, (s.a[1] + s.b[1]) / 2];
    out.push({ a: [c[0] - dir[0] * ww / 2, c[1] - dir[1] * ww / 2], b: [c[0] + dir[0] * ww / 2, c[1] + dir[1] * ww / 2], side: s.side, high: isWet });
  }
  return out;
}

/** Kapıyı ortak kenarın bir ucuna yakın yerleştirir (mobilya için duvar bırakır). into: odaya doğru */
function placeDoor(seg, width, entrance = false) {
  const len = seg.len;
  const w = Math.min(width, Math.max(0.7, len - 0.1));
  const dir = [(seg.b[0] - seg.a[0]) / len, (seg.b[1] - seg.a[1]) / len];
  const off = entrance ? (len - w) / 2 : Math.min(0.15, (len - w) / 2);
  const a = [seg.a[0] + dir[0] * off, seg.a[1] + dir[1] * off];
  const b = [a[0] + dir[0] * w, a[1] + dir[1] * w];
  // seg.into: sharedSegments(A=oda, B=hol) için A tarafına (odaya) doğrudur
  return { a, b, into: seg.into, width: w };
}

export function checkRoom(r, rules) {
  const spec = rules.room(r.kind) || { minArea: 0, minWidth: 0 };
  const issues = [];
  const minW = Math.min(r.w, r.d) - 0.10;
  if (spec.minArea && r.net < spec.minArea - 1e-6) issues.push(`Net alan ${r.net.toFixed(2)} m² < asgari ${spec.minArea} m² (${spec.source}).`);
  if (spec.minWidth && minW < spec.minWidth - 1e-6) issues.push(`Dar kenar ${minW.toFixed(2)} m < asgari ${spec.minWidth.toFixed(2)} m.`);
  if (HAB.has(r.kind)) {
    const asp = Math.max(r.w, r.d) / Math.max(0.1, Math.min(r.w, r.d));
    if (asp > rules.get('unit.maxRoomAspect') + 1e-6) issues.push(`En-boy oranı ${asp.toFixed(2)} (önerilen ≤ ${rules.get('unit.maxRoomAspect')}).`);
  }
  return { ok: issues.length === 0, issues, minArea: spec.minArea, minWidth: spec.minWidth };
}

export { HAB };

/**
 * Salona bitişik balkon (açık çıkma): dış cephenin dışında, bina oturumu dışına taşar.
 * Zemin katta üretilmez. Çıkmanın bahçe mesafesine taşması PAİY hükümlerine tabidir (parametre: unit.balconyDepth).
 */
export function addBalcony(result, { W, D, rules, floorIndex, blind, overhang }) {
  if (!result.ok || floorIndex < 1) return result;
  BL = blind || {};
  const salon = result.rooms.find((r) => r.kind === 'salon');
  if (!salon || !salon.windows.length) return result;
  const depthOf = (side) => Math.min(rules.get('unit.balconyDepth'), overhang ? overhang[side] : 9);
  const minDepth = (rules.room('balkon') || {}).minWidth || 1.2;
  const party = rules.get('overhang.partyGap'); // bitişik komşu sınırına en az 2,00 m (PAİY m.41/1-b-4)
  const maxLen = rules.get('unit.balconyMaxLength');
  // En uzun pencereli cephe parçası (S veya N tercih)
  const segs = [];
  for (const p of salon.pieces) {
    if (Math.abs(p[1] - (BL.frontY || 0)) < EPS) segs.push({ side: 'S', lo: p[0], hi: p[2] });
    if (Math.abs(p[3] - D) < EPS) segs.push({ side: 'N', lo: p[0], hi: p[2] });
    if (!BL.left && Math.abs(p[0]) < EPS) segs.push({ side: 'W', lo: p[1], hi: p[3] });
    if (!BL.right && Math.abs(p[2] - W) < EPS) segs.push({ side: 'E', lo: p[1], hi: p[3] });
  }
  for (const g of segs) if (g.side === 'S' || g.side === 'N') { if (BL.left) g.lo = Math.max(g.lo, party); if (BL.right) g.hi = Math.min(g.hi, W - party); }
  // Çıkmanın yasal olduğu cepheler; hiçbiri uygun değilse balkon yapılmaz (Fransız balkon önerilir)
  const legal = segs.filter((g) => depthOf(g.side) >= minDepth - 1e-6 && g.hi - g.lo >= 2.0);
  if (segs.length && !legal.length) return { ...result, balconyBlocked: true };
  segs.splice(0, segs.length, ...legal);
  segs.sort((a, b) => (b.hi - b.lo) - (a.hi - a.lo) || 'SNWE'.indexOf(a.side) - 'SNWE'.indexOf(b.side));
  const s = segs[0];
  if (!s || s.hi - s.lo < 2.0) return result;
  const len = Math.min(maxLen, s.hi - s.lo - 0.3);
  const mid = (s.lo + s.hi) / 2;
  const a = mid - len / 2, b = mid + len / 2;
  const depth = depthOf(s.side);
  const fy = BL.frontY || 0;
  if (fy > 0 && s.side === 'S') return result; // çekme katta teras zaten var
  const rect = s.side === 'S' ? [a, -depth, b, 0] : s.side === 'N' ? [a, D, b, D + depth] : s.side === 'W' ? [-depth, a, 0, b] : [W, a, W + depth, b];
  const door = s.side === 'S' ? { a: [mid - 0.45, 0], b: [mid + 0.45, 0], into: [0, -1], width: 0.9 } : s.side === 'N' ? { a: [mid - 0.45, D], b: [mid + 0.45, D], into: [0, 1], width: 0.9 } : s.side === 'W' ? { a: [0, mid - 0.45], b: [0, mid + 0.45], into: [-1, 0], width: 0.9 } : { a: [W, mid - 0.45], b: [W, mid + 0.45], into: [1, 0], width: 0.9 };
  const balkon = { id: 'balkon-0', kind: 'balkon', label: 'Balkon', rect, pieces: [rect], outside: true, side: s.side, area: rA(rect), net: rA(rect), w: rect[2] - rect[0], d: rect[3] - rect[1], windows: [], doors: [door], checks: { ok: true, issues: [] } };
  // Balkon kapısı salon penceresinin yerini alır (pencereli kapı)
  return { ...result, rooms: [...result.rooms, balkon], balcony: { side: s.side, depth, area: rA(rect) } };
}

/* ------------------------------------------------------------------ */
/*  Kullanıcı düzenlemesi: odalar arası duvarı taşıma                    */
/* ------------------------------------------------------------------ */
/**
 * Taşınabilir iç duvarlar: daire içinde bir doğru parçası boyunca iki yanda oda parçaları bulunan ve hiçbir
 * parçanın kesmediği çizgiler (iki oda arası, hol kenarı, birden fazla odayı ayıran bant çizgisi).
 * Dönüş: [{ axis: 'x'|'y', pos, span: [lo, hi], left: [[roomId, pieceIdx]], right: [...], min, max, rooms: [ids] }]
 */
export function movableWalls(result, rules = null) {
  if (!result || !result.ok) return [];
  const cells = [];
  result.rooms.forEach((r) => { if (!r.outside) r.pieces.forEach((p, k) => cells.push({ id: r.id, k, p, kind: r.kind })); });
  const out = [];
  for (const axis of ['x', 'y']) {
    const lo = axis === 'x' ? 0 : 1, hi = axis === 'x' ? 2 : 3, a0 = axis === 'x' ? 1 : 0, a1 = axis === 'x' ? 3 : 2;
    const coords = [...new Set(cells.flatMap((c) => [c.p[lo], c.p[hi]]).map((v) => Math.round(v * 1e4) / 1e4))];
    for (const c of coords) {
      const left = cells.filter((x) => Math.abs(x.p[hi] - c) < 1e-4), right = cells.filter((x) => Math.abs(x.p[lo] - c) < 1e-4);
      if (!left.length || !right.length) continue;
      const crossing = cells.filter((x) => x.p[lo] < c - 1e-4 && x.p[hi] > c + 1e-4);
      // Temas aralıklarını birleştir; kesen parçalar çizgiyi böler
      const ivs = [...left, ...right].map((x) => [x.p[a0], x.p[a1]]).sort((m, n) => m[0] - n[0]);
      const merged = [];
      for (const iv of ivs) { const last = merged[merged.length - 1]; if (last && iv[0] <= last[1] + 1e-4) last[1] = Math.max(last[1], iv[1]); else merged.push([...iv]); }
      for (const [s0, s1] of merged) {
        if (crossing.some((x) => Math.min(x.p[a1], s1) - Math.max(x.p[a0], s0) > 1e-4)) continue;
        const L = left.filter((x) => x.p[a0] >= s0 - 1e-4 && x.p[a1] <= s1 + 1e-4), Rr = right.filter((x) => x.p[a0] >= s0 - 1e-4 && x.p[a1] <= s1 + 1e-4);
        // Tüm parçalar aralık içinde tam olmalı ve iki yan aynı aralığı tamamen örtmeli
        const cover = (arr) => Math.abs(arr.reduce((t, x) => t + (x.p[a1] - x.p[a0]), 0) - (s1 - s0)) < 1e-3;
        if (!L.length || !Rr.length || !cover(L) || !cover(Rr)) continue;
        const ids = new Set([...L, ...Rr].map((x) => x.id));
        if (L.every((x) => Rr.some((y) => y.id === x.id)) && ids.size === 1) continue; // aynı odanın iç ek yeri
        const minOf = (x) => { const sp = rules ? rules.room(x.kind) || {} : {}; return Math.max(0.8, (sp.minWidth || 0.8) * 0.6); };
        const min = Math.max(...L.map((x) => x.p[lo] + minOf(x))), max = Math.min(...Rr.map((x) => x.p[hi] - minOf(x)));
        if (max - min < 0.05) continue;
        out.push({ axis, pos: c, span: [s0, s1], left: L.map((x) => [x.id, x.k]), right: Rr.map((x) => [x.id, x.k]), min, max, rooms: [...ids] });
      }
    }
  }
  return out;
}

/** Bir oda için alanını değiştirebilecek duvar ve gereken konum (m² ile düzenleme) */
export function wallForArea(result, roomId, targetNet, rules) {
  const r = result.rooms.find((x) => x.id === roomId);
  if (!r) return null;
  let best = null;
  for (const w of movableWalls(result, rules)) {
    const mine = [...w.left, ...w.right].filter(([id]) => id === roomId);
    if (!mine.length) continue;
    const onLeft = w.left.some(([id]) => id === roomId);
    const len = mine.reduce((t, [, k]) => { const p = r.pieces[k]; return t + (w.axis === 'x' ? p[3] - p[1] : p[2] - p[0]); }, 0) - 0.1;
    if (len <= 0.3) continue;
    const delta = (targetNet - r.net) / len;
    let pos = w.pos + (onLeft ? delta : -delta);
    const clamped = Math.max(w.min, Math.min(w.max, pos));
    // Tercih: diğer yanda hol/salon gibi esnek mekân, sınırlanmadan tam erişilebilen duvar
    const others = [...w.left, ...w.right].map(([id]) => result.rooms.find((x) => x.id === id)).filter((x) => x && x.id !== roomId);
    const flex = others.some((o) => ['hol', 'salon', 'depo'].includes(o.kind)) ? 0 : 1;
    const score = Math.abs(clamped - pos) * 10 + flex + others.length * 0.1;
    if (!best || score < best.score) best = { wall: w, pos: clamped, exact: Math.abs(clamped - pos) < 1e-3, score };
  }
  return best;
}

/** Duvar düzenlemelerini uygular; etkilenen odaların alan, pencere, kapı ve kontrolleri yeniden hesaplanır */
export function applyWallEdits(result, edits, { W, D, circulation, rules, blind }) {
  if (!result || !result.ok || !edits || !edits.length) return result;
  BL = blind || {};
  const issues = [];
  for (const e of edits) {
    if (e.from === undefined) continue; // eski biçim
    const wall = movableWalls(result, rules).find((w) => w.axis === e.axis && Math.abs(w.pos - e.from) < 0.011 && Math.min(w.span[1], e.span[1]) - Math.max(w.span[0], e.span[0]) > 0.1);
    if (!wall) { issues.push('Bir duvar düzenlemesi plan değiştiği için uygulanamadı.'); continue; }
    const pos = Math.max(wall.min, Math.min(wall.max, e.pos));
    const hi = e.axis === 'x' ? 2 : 3, lo = e.axis === 'x' ? 0 : 1;
    for (const [id, k] of wall.left) { const r = result.rooms.find((x) => x.id === id); r.pieces[k][hi] = pos; r.edited = true; }
    for (const [id, k] of wall.right) { const r = result.rooms.find((x) => x.id === id); r.pieces[k][lo] = pos; r.edited = true; }
  }
  for (const r of result.rooms) if (!r.outside && r.pieces.length) { const score = (q) => rA(q) * (Math.min(q[2] - q[0], q[3] - q[1]) >= 2.0 ? 1 : 0.1); r.rect = r.pieces.slice().sort((a, b) => score(b) - score(a))[0]; }
  const connectors = result.rooms.filter((r) => r.kind === 'hol' || r.kind === 'antre');
  for (const r of result.rooms) {
    if (r.outside) continue;
    r.area = r.pieces.reduce((s, p) => s + rA(p), 0);
    r.net = r.pieces.reduce((s, p) => s + Math.max(0, p[2] - p[0] - T_PART) * Math.max(0, p[3] - p[1] - T_PART), 0);
    r.w = r.rect[2] - r.rect[0]; r.d = r.rect[3] - r.rect[1];
    r.windows = windowSegments(r, W, D);
    if (r.kind !== 'hol' && r.kind !== 'antre') {
      const segs = sharedSegments(r.pieces, connectors.flatMap((c) => c.pieces)).sort((x, y) => y.len - x.len);
      r.doors = segs.length ? [placeDoor(segs[0], rules.get('door.room'))] : [];
    }
    if (r.entrance) { const s = sharedSegments(r.pieces, circulation).sort((x, y) => y.len - x.len)[0]; if (s) r.entrance = placeDoor(s, rules.get('door.unitEntrance'), true); }
    r.checks = checkRoom(r, rules);
    if (HAB.has(r.kind) && !r.windows.length) { r.checks.ok = false; r.checks.issues.push('Doğal ışık/pencere yok.'); }
  }
  result.issues = [...result.issues.filter((t) => !/: (Net alan|Dar kenar|En-boy|Doğal ışık)/.test(t)), ...issues, ...result.rooms.flatMap((r) => r.checks.issues.map((t) => `${r.label}: ${t}`))];
  result.edited = true;
  return result;
}
