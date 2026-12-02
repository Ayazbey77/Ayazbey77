/**
 * AYAZ STUDIO – Tefrişat (mobilya yerleşim) motoru (Aşama 2)
 *
 * Her mobilya gerçek ölçülü bir dikdörtgendir ve önünde kullanım boşluğu (clear) vardır.
 * Kurallar: mobilya oda içinde kalır, başka mobilyayla çakışmaz, kapı açılım alanına girmez,
 * kullanım boşluğu başka mobilyaya çarpmaz, yüksek elemanlar (dolap, buzdolabı) pencere önüne konmaz.
 * Adaylar deterministik olarak (duvar × konum, 5 cm adım) taranır; en düşük cezalı geçerli aday seçilir.
 */

const STEP = 0.05;
const E = 1e-6;
const SIDES = ['S', 'N', 'W', 'E'];

const TOL = 0.005; // 5 mm ölçü toleransı (yuvarlama)
const ov = (a, b, t = 1e-4) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > t && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > t;
const inside = (a, R, t = E) => a[0] >= R[0] - t && a[1] >= R[1] - t && a[2] <= R[2] + t && a[3] <= R[3] + t;
const rnd = (v) => Math.round(v * 1000) / 1000;

/** Duvara dayalı yerleşim: gövde ve ön boşluk dikdörtgenleri */
export function wallPlace(R, side, t, w, d, clear) {
  const [x0, y0, x1, y1] = R;
  switch (side) {
    case 'S': return { body: [x0 + t, y0, x0 + t + w, y0 + d], front: [x0 + t, y0 + d, x0 + t + w, y0 + d + clear], rot: 0 };
    case 'N': return { body: [x0 + t, y1 - d, x0 + t + w, y1], front: [x0 + t, y1 - d - clear, x0 + t + w, y1 - d], rot: 180 };
    case 'W': return { body: [x0, y0 + t, x0 + d, y0 + t + w], front: [x0 + d, y0 + t, x0 + d + clear, y0 + t + w], rot: 270 };
    default: return { body: [x1 - d, y0 + t, x1, y0 + t + w], front: [x1 - d - clear, y0 + t, x1 - d, y0 + t + w], rot: 90 };
  }
}
const wallLen = (R, side) => (side === 'S' || side === 'N' ? R[2] - R[0] : R[3] - R[1]);
const wallCoord = (R, side, p) => (side === 'S' || side === 'N' ? p[0] - R[0] : p[1] - R[1]);
function sideOfSeg(R, s) {
  if (Math.abs(s.a[1] - s.b[1]) < E) return Math.abs(s.a[1] - R[1]) < 0.06 ? 'S' : Math.abs(s.a[1] - R[3]) < 0.06 ? 'N' : null;
  return Math.abs(s.a[0] - R[0]) < 0.06 ? 'W' : Math.abs(s.a[0] - R[2]) < 0.06 ? 'E' : null;
}

/** Kapı açılım alanı (oda içinde kapı genişliği kadar kare) */
export function doorZone(d) {
  const x0 = Math.min(d.a[0], d.b[0]), x1 = Math.max(d.a[0], d.b[0]), y0 = Math.min(d.a[1], d.b[1]), y1 = Math.max(d.a[1], d.b[1]);
  const w = d.width || Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]);
  const [ix, iy] = d.into;
  if (Math.abs(iy) > 0) return iy > 0 ? [x0, y0, x1, y0 + w] : [x0, y0 - w, x1, y0];
  return ix > 0 ? [x0, y0, x0 + w, y1] : [x0 - w, y0, x0, y1];
}

function ctxFor(room) {
  const R = room.rect;
  const doors = [...(room.doors || []), ...(room.entrance ? [room.entrance] : [])];
  const zones = doors.map(doorZone);
  const doorSides = new Set(doors.map((d) => sideOfSeg(R, d)).filter(Boolean));
  const winBySide = {};
  for (const w of room.windows || []) {
    const s = sideOfSeg(R, w);
    if (!s) continue;
    const a = wallCoord(R, s, w.a), b = wallCoord(R, s, w.b);
    (winBySide[s] = winBySide[s] || []).push([Math.min(a, b), Math.max(a, b)]);
  }
  return { R, zones, doorSides, winBySide, placed: [] };
}

function valid(c, cand, opts = {}) {
  if (!inside(cand.body, c.R)) return false;
  if (cand.front && cand.clearNeeded && !inside(cand.front, c.R)) return false;
  for (const z of c.zones) if (ov(cand.body, z)) return false;
  for (const p of c.placed) {
    if (ov(cand.body, p.body)) return false;
    if (cand.front && cand.clearNeeded && ov(cand.front, p.body) && !(opts.allowInFront || []).includes(p.key)) return false;
    if (p.front && p.clearNeeded && ov(cand.body, p.front) && !(opts.allowIn || []).includes(p.key) && !(p.allowItems || []).includes(cand.key)) return false;
  }
  if (cand.tall && cand.side) {
    const wins = c.winBySide[cand.side] || [];
    const t0 = cand.t, t1 = cand.t + cand.w;
    if (wins.some(([a, b]) => Math.min(b, t1) - Math.max(a, t0) > 0.02)) return false;
  }
  return true;
}

function mk(cat, key, extra = {}) {
  const s = cat.items[key];
  return { key, label: s.label, w: s.w, d: s.d, clear: s.clear || 0, tall: !!s.tall, ...extra };
}

/** Bir öğe için en iyi duvar konumunu bulur. score(cand) → ceza (düşük iyi) */
function bestOnWalls(c, item, score, opts = {}) {
  let best = null;
  const sides = opts.sides || SIDES;
  for (const side of sides) {
    const L = wallLen(c.R, side);
    if (L < item.w - E) continue;
    const ts = new Set([0, rnd(L - item.w), rnd((L - item.w) / 2)]);
    for (let t = 0; t <= L - item.w + E; t += STEP) ts.add(rnd(t));
    for (const t of ts) {
      const pl = wallPlace(c.R, side, t, item.w, item.d, item.clear);
      const cand = { ...item, ...pl, side, t, clearNeeded: item.clear > 0 };
      if (!valid(c, cand, opts)) continue;
      const s = score(cand, L);
      if (!best || s < best.s - 1e-9) best = { s, cand };
    }
  }
  return best ? best.cand : null;
}

function commit(c, cand, out) { c.placed.push(cand); out.push(cand); return cand; }

const centerPen = (cand, L) => Math.abs(cand.t + cand.w / 2 - L / 2);
const cornerPen = (cand, L) => Math.min(cand.t, L - cand.t - cand.w);
const hasWin = (c, side) => (c.winBySide[side] || []).length > 0;
const opposite = { S: 'N', N: 'S', W: 'E', E: 'W' };

/* ---------------- oda tarifleri ---------------- */
const RECIPES = {
  yatak(c, cat, out, miss, variant) {
    const nightFits = (bed) => [-1, 1].filter((dir) => {
      const n = mk(cat, 'night');
      const t = dir < 0 ? bed.t - n.w - 0.02 : bed.t + bed.w + 0.02;
      const pl = wallPlace(c.R, bed.side, t, n.w, n.d, 0);
      return valid(c, { ...n, ...pl, side: bed.side, t, clearNeeded: false });
    }).length;
    const bed = bestOnWalls(c, mk(cat, 'bed2', { clear: 0.6 }), (cand, L) => centerPen(cand, L) * 0.3 + (2 - nightFits(cand)) * 2.5 + (hasWin(c, cand.side) ? 3 : 0) + (c.doorSides.has(cand.side) ? 2 : 0) + rot(variant, cand.side));
    if (!bed) { miss.push('Çift kişilik yatak'); return; }
    commit(c, bed, out);
    // komodinler yatağın iki yanında
    for (const dir of [-1, 1]) {
      const n = mk(cat, 'night');
      const t = dir < 0 ? bed.t - n.w - 0.02 : bed.t + bed.w + 0.02;
      const pl = wallPlace(c.R, bed.side, t, n.w, n.d, 0);
      const cand = { ...n, ...pl, side: bed.side, t, clearNeeded: false };
      if (valid(c, cand)) commit(c, cand, out); else miss.push('Komodin');
    }
    const wr = bestOnWalls(c, mk(cat, 'wardrobe'), (cand, L) => cornerPen(cand, L) * 0.5 + (cand.side === bed.side ? 1 : 0) + rot(variant + 1, cand.side));
    if (wr) commit(c, wr, out);
    else { const ws = bestOnWalls(c, mk(cat, 'wardrobeS'), (cand, L) => cornerPen(cand, L)); if (ws) commit(c, ws, out); else miss.push('Gardırop'); }
    const dr = bestOnWalls(c, mk(cat, 'dresser'), (cand, L) => cornerPen(cand, L) * 0.2 + (cand.side === bed.side ? 2 : 0));
    if (dr) commit(c, dr, out);
  },
  yatak2(c, cat, out, miss, variant) {
    const bed = bestOnWalls(c, mk(cat, 'bed1', { clear: 0.6 }), (cand, L) => cornerPen(cand, L) * 0.8 + (c.doorSides.has(cand.side) ? 1.5 : 0) + rot(variant, cand.side));
    if (!bed) { miss.push('Tek kişilik yatak'); return; }
    commit(c, bed, out);
    const desk = bestOnWalls(c, mk(cat, 'desk', { allowItems: ['chair'] }), (cand, L) => (hasWin(c, cand.side) ? 0 : 2) + cornerPen(cand, L) * 0.2);
    if (desk) {
      commit(c, desk, out);
      // sandalye masanın önünde
      const ch = mk(cat, 'chair');
      const f = desk.front;
      const cx = (f[0] + f[2]) / 2, cy = (f[1] + f[3]) / 2;
      const body = [cx - ch.w / 2, cy - ch.d / 2, cx + ch.w / 2, cy + ch.d / 2];
      const cand = { ...ch, body, rot: desk.rot, clearNeeded: false };
      if (valid(c, cand, { allowIn: ['desk'] })) commit(c, cand, out);
    } else miss.push('Çalışma masası');
    const wr = bestOnWalls(c, mk(cat, 'wardrobeS'), (cand, L) => cornerPen(cand, L) * 0.5 + rot(variant + 1, cand.side));
    if (wr) commit(c, wr, out); else miss.push('Dolap');
  },
  salon(c, cat, out, miss, variant, room) {
    if (room.openKitchen) kitchenRun(c, cat, out, miss, variant, true);
    const sofa = bestOnWalls(c, mk(cat, 'sofa', { allowItems: ['ctable'] }), (cand, L) => centerPen(cand, L) * 0.3 + (c.doorSides.has(cand.side) ? 1.5 : 0) - L * 0.15 + rot(variant, cand.side));
    if (!sofa) { miss.push('Koltuk takımı'); return; }
    commit(c, sofa, out);
    // sehpa koltuğun önünde (koltuk boşluğu içinde)
    const ct = mk(cat, 'ctable');
    const f = sofa.front;
    const horiz = sofa.side === 'S' || sofa.side === 'N';
    const mid = horiz ? (f[0] + f[2]) / 2 : (f[1] + f[3]) / 2;
    let body;
    if (sofa.side === 'S') body = [mid - ct.w / 2, f[3], mid + ct.w / 2, f[3] + ct.d];
    else if (sofa.side === 'N') body = [mid - ct.w / 2, f[1] - ct.d, mid + ct.w / 2, f[1]];
    else if (sofa.side === 'W') body = [f[2], mid - ct.w / 2, f[2] + ct.d, mid + ct.w / 2];
    else body = [f[0] - ct.d, mid - ct.w / 2, f[0], mid + ct.w / 2];
    const ctc = { ...ct, body, rot: sofa.rot, clearNeeded: false };
    if (valid(c, ctc)) commit(c, ctc, out); else miss.push('Sehpa');
    // yemek masası serbest yerleşim (sandalyeler dahil blok) – TV'den önce, açık mutfaklı küçük stüdyoda yok
    const diningMiss = [];
    if (!room.openKitchen || (room.net || 0) > 26) placeDining(c, cat, out, diningMiss);
    room._diningInSalon = !diningMiss.length;
    // TV karşı duvarda, koltuğa hizalı
    const tv = bestOnWalls(c, mk(cat, 'tv'), (cand, L) => (cand.side === opposite[sofa.side] ? 0 : 4) + Math.abs((cand.side === 'S' || cand.side === 'N' ? cand.body[0] + cand.w / 2 : cand.body[1] + cand.w / 2) - mid) * 0.8);
    if (tv && tv.side === opposite[sofa.side]) commit(c, tv, out); else if (tv) { commit(c, tv, out); } else miss.push('TV ünitesi');
    if (diningMiss.length) miss.push('Yemek masası (salonda yer yok – mutfakta aranır)');
    const arm = bestOnWalls(c, mk(cat, 'armchair'), (cand, L) => cornerPen(cand, L) + Math.abs(cand.t - (sofa.t + sofa.w)) * 0.1);
    if (arm) commit(c, arm, out);
  },
  mutfak(c, cat, out, miss, variant, room) {
    kitchenRun(c, cat, out, miss, variant, false);
    // Mutfakta kahvaltı / yemek masası (yer varsa)
    const m = [];
    placeDining(c, { items: { dining4: cat.items.dining4 } }, out, m, ['dining4']);
  },
  banyo(c, cat, out, miss, variant) {
    const door = (c.zones[0] || c.R);
    const dc = [(door[0] + door[2]) / 2, (door[1] + door[3]) / 2];
    const sh = bestOnWalls(c, mk(cat, 'shower', { clear: 0.6 }), (cand) => -Math.hypot((cand.body[0] + cand.body[2]) / 2 - dc[0], (cand.body[1] + cand.body[3]) / 2 - dc[1]) + rot(variant, cand.side));
    if (sh) commit(c, sh, out); else miss.push('Duşakabin');
    for (const k of ['wc', 'basin', 'washer']) {
      const it = bestOnWalls(c, mk(cat, k), (cand, L) => cornerPen(cand, L) * 0.3 + rot(variant + 1, cand.side));
      if (it) commit(c, it, out); else miss.push(cat.items[k].label);
    }
  },
  wc(c, cat, out, miss) {
    for (const k of ['wc', 'basinS']) {
      const it = bestOnWalls(c, mk(cat, k), (cand, L) => cornerPen(cand, L) * 0.3);
      if (it) commit(c, it, out); else miss.push(cat.items[k].label);
    }
  },
  antre(c, cat, out, miss) {
    for (const k of ['coat', 'shoe']) {
      const it = bestOnWalls(c, mk(cat, k), (cand, L) => cornerPen(cand, L) * 0.2);
      if (it) commit(c, it, out); else miss.push(cat.items[k].label);
    }
  },
  ofis(c, cat, out, miss) {
    // Çalışma istasyonları: masa + sandalye, sıralar arasında 1,2 m geçiş
    const dw = 1.4, dd = 0.7, aisle = 1.2, chairD = 0.6;
    const R = c.R, horiz = R[2] - R[0] >= R[3] - R[1];
    const L = horiz ? R[2] - R[0] : R[3] - R[1], Dd = horiz ? R[3] - R[1] : R[2] - R[0];
    const rowPitch = dd + chairD + aisle;
    let n = 0;
    for (let row = 0; 0.3 + row * rowPitch + dd + chairD <= Dd - 0.3 + 1e-6; row++) {
      for (let k = 0; 0.4 + (k + 1) * dw <= L - 0.4 + 1e-6; k++) {
        const u0 = 0.4 + k * dw, v0 = 0.3 + row * rowPitch;
        const body = horiz ? [R[0] + u0, R[1] + v0, R[0] + u0 + dw, R[1] + v0 + dd] : [R[0] + v0, R[1] + u0, R[0] + v0 + dd, R[1] + u0 + dw];
        const cand = { key: 'desk', label: 'Çalışma masası', w: dw, d: dd, body, rot: horiz ? 0 : 270, clearNeeded: false };
        if (!valid(c, cand)) continue;
        commit(c, cand, out); n++;
        const cb = horiz ? [body[0] + dw / 2 - 0.25, body[3] + 0.05, body[0] + dw / 2 + 0.25, body[3] + 0.55] : [body[2] + 0.05, body[1] + dw / 2 - 0.25, body[2] + 0.55, body[1] + dw / 2 + 0.25];
        const ch = { key: 'chair', label: 'Sandalye', body: cb, clearNeeded: false };
        if (valid(c, ch)) commit(c, ch, out);
      }
    }
    if (!n) miss.push('Çalışma masası');
    const ws = bestOnWalls(c, mk(cat, 'wardrobeS', { label: 'Arşiv dolabı' }), (cand, L2) => cornerPen(cand, L2));
    if (ws) commit(c, ws, out);
  },
  yonetici(c, cat, out, miss) {
    const desk = bestOnWalls(c, mk(cat, 'desk', { w: 1.6, d: 0.8, label: 'Yönetici masası', clear: 1.0, allowItems: ['chair'] }), (cand, L) => centerPen(cand, L) * 0.3 + (hasWin(c, cand.side) ? 1 : 0));
    if (desk) commit(c, desk, out); else miss.push('Yönetici masası');
    const ws = bestOnWalls(c, mk(cat, 'wardrobeS', { label: 'Dolap' }), (cand, L) => cornerPen(cand, L));
    if (ws) commit(c, ws, out);
    for (let i = 0; i < 2; i++) { const a = bestOnWalls(c, mk(cat, 'armchair'), (cand, L) => cornerPen(cand, L)); if (a) commit(c, a, out); }
  },
  toplanti(c, cat, out, miss) {
    const m = [];
    placeDining(c, { items: { dining6: { ...cat.items.dining6, label: 'Toplantı masası' }, dining4: { ...cat.items.dining4, label: 'Toplantı masası' } } }, out, m);
    if (m.length) miss.push('Toplantı masası');
  },
  hol() {}, depo() {},
  balkon(c, cat, out, miss) {
    for (const k of ['bchair', 'btable', 'bchair']) {
      const it = bestOnWalls(c, mk(cat, k), (cand, L) => cornerPen(cand, L) * 0.1, { sides: ['S', 'N', 'W', 'E'] });
      if (it) commit(c, it, out); else { miss.push(cat.items[k].label); break; }
    }
  },
};

/** Varyant: tercih edilen duvarı döndürür (alternatif yerleşim denemesi) */
function rot(variant, side) { if (!variant) return 0; return SIDES[(variant) % 4] === side ? -1.5 : 0; }

function kitchenRun(c, cat, out, miss, variant, compact) {
  const essentials = ['fridge', 'sink', 'hob'];
  const full = compact ? ['fridge', 'sink', 'counter', 'hob'] : ['fridge', 'counter', 'sink', 'dishw', 'counter', 'hob', 'counter'];
  const needLen = essentials.reduce((s, k) => s + cat.items[k].w, 0) + 0.6;
  // En uygun duvar: kapısız, mümkünse pencereli (evye pencere önünde)
  let best = null;
  for (const side of SIDES) {
    const L = wallLen(c.R, side);
    const pen = (c.doorSides.has(side) ? 3 : 0) + (hasWin(c, side) ? -1 : 0) + Math.max(0, needLen - L) * 2 + rot(variant, side);
    if (!best || pen < best.pen) best = { side, pen, L };
  }
  const { side, L } = best;
  // Duvara sığan en uzun dizi: isteğe bağlı elemanlar (tezgâh, bulaşık mak.) sondan çıkarılır
  let seq = full.slice();
  const len = (q) => q.reduce((s, k) => s + cat.items[k].w, 0);
  while (len(seq) > L - 0.05 && seq.some((k) => !essentials.includes(k))) {
    const idx = seq.map((k, i) => [k, i]).reverse().find(([k]) => !essentials.includes(k))[1];
    seq.splice(idx, 1);
  }
  let t = 0;
  const placedRun = [];
  // Ana duvar boyunca dizi; sığmayanlar komşu duvara (L tezgâh)
  const queue = seq.map((k) => mk(cat, k));
  // Evye pencereye denk gelsin: pencere varsa sırayı pencere merkezine göre kaydır
  for (const it of queue.slice()) {
    let placed = false;
    for (let tt = t; tt <= L - it.w + E; tt += STEP) {
      const pl = wallPlace(c.R, side, rnd(tt), it.w, it.d, it.clear);
      const cand = { ...it, ...pl, side, t: rnd(tt), clearNeeded: true };
      if (valid(c, cand, { allowInFront: [], allowIn: [] }) || validRun(c, cand, placedRun)) { commit(c, cand, out); placedRun.push(cand); t = rnd(tt + it.w); placed = true; break; }
    }
    if (!placed) {
      // komşu duvarlar
      const alt = bestOnWalls(c, it, (cand, LL) => (cand.side === side ? 5 : 0) + cornerPen(cand, LL) * 0.5);
      if (alt) { commit(c, alt, out); placedRun.push(alt); } else if (it.key !== 'counter') miss.push(it.label);
    }
  }
}
function validRun(c, cand, run) {
  // Aynı tezgâh dizisindeki elemanların ön boşlukları ortaktır
  const saved = c.placed;
  c.placed = saved.filter((p) => !run.includes(p));
  const ok = valid(c, cand) && run.every((p) => !ov(p.body, cand.body));
  c.placed = saved;
  return ok;
}

function placeDining(c, cat, out, miss, keys = ['dining6', 'dining4']) {
  for (const key of keys) {
    const s = cat.items[key];
    const chair = 0.6; // sandalye + geri çekme
    for (const [w, d, rotd] of [[s.w, s.d, 0], [s.d, s.w, 90]]) {
      const bw = w + (rotd ? 2 * chair : 2 * chair), bd = d + 2 * chair;
      let best = null;
      for (let x = c.R[0]; x <= c.R[2] - bw + E; x += 0.1) for (let y = c.R[1]; y <= c.R[3] - bd + E; y += 0.1) {
        const block = [x, y, x + bw, y + bd];
        const table = [x + chair, y + chair, x + chair + w, y + chair + d];
        const cand = { key, label: s.label, body: table, block, rot: rotd, clearNeeded: false, w, d };
        if (c.zones.some((z) => ov(block, z))) continue;
        if (c.placed.some((p) => ov(block, p.body) || (p.front && p.clearNeeded && ov(block, p.front)))) continue;
        const cx = x + bw / 2 - (c.R[0] + c.R[2]) / 2, cy = y + bd / 2 - (c.R[1] + c.R[3]) / 2;
        const sc = Math.hypot(cx, cy) * 0.2;
        if (!best || sc < best.sc) best = { sc, cand };
      }
      if (best) {
        const t = best.cand;
        commit(c, { ...t, front: t.block, clearNeeded: false }, out);
        // sandalyeler (gösterim)
        const n = s.chairs, perSide = Math.floor(n / 2) - (n > 4 ? 1 : 0);
        const [tx0, ty0, tx1, ty1] = t.body;
        const ch = 0.45;
        const along = rotd ? ty1 - ty0 : tx1 - tx0;
        const k = rotd ? Math.max(1, Math.round(n / 2 - 1)) : Math.max(1, Math.round(n / 2 - (n > 4 ? 1 : 0)));
        for (let i = 0; i < k; i++) {
          const p = (along / k) * (i + 0.5);
          if (!rotd) { out.push(chairAt(tx0 + p, ty0 - ch / 2 - 0.05)); out.push(chairAt(tx0 + p, ty1 + ch / 2 + 0.05)); }
          else { out.push(chairAt(tx0 - ch / 2 - 0.05, ty0 + p)); out.push(chairAt(tx1 + ch / 2 + 0.05, ty0 + p)); }
        }
        if (n > 4) { if (!rotd) { out.push(chairAt(tx0 - ch / 2 - 0.05, (ty0 + ty1) / 2)); out.push(chairAt(tx1 + ch / 2 + 0.05, (ty0 + ty1) / 2)); } else { out.push(chairAt((tx0 + tx1) / 2, ty0 - ch / 2 - 0.05)); out.push(chairAt((tx0 + tx1) / 2, ty1 + ch / 2 + 0.05)); } }
        void perSide;
        return;
      }
    }
  }
  miss.push('Yemek masası');
}
function chairAt(cx, cy) { const s = 0.45; return { key: 'chair', label: 'Sandalye', body: [cx - s / 2, cy - s / 2, cx + s / 2, cy + s / 2], deco: true }; }

/**
 * Odayı döşer. overrides: { [itemIndex]: { body, rot } } – kullanıcı düzenlemeleri.
 * Dönüş: { items: [...], missing: [...], conflicts: [...] }
 */
export function furnishRoom(room, catalog, { variant = 0, overrides = null } = {}) {
  const recipe = RECIPES[room.kind];
  if (!recipe) return { items: [], missing: [], conflicts: [] };
  const c = ctxFor(room);
  const out = [];
  const miss = [];
  recipe(c, catalog, out, miss, variant, room);
  let items = out.map((it, i) => ({ id: `${room.id}:${i}`, key: it.key, label: it.label, body: it.body.map(rnd), front: it.front ? it.front.map(rnd) : null, rot: it.rot || 0, tall: !!it.tall, deco: !!it.deco, clear: it.clear || 0, clearNeeded: !!it.clearNeeded }));
  if (overrides) {
    items = items.map((it) => (overrides[it.id] ? applyOverride(it, overrides[it.id]) : it)).filter((it) => !it.removed);
  }
  const conflicts = checkConflicts(room, items);
  return { items, missing: miss, conflicts };
}

export function applyOverride(it, o) {
  if (o.removed) return { ...it, removed: true };
  const body = o.body ? o.body.slice() : it.body;
  const front = it.front && o.body ? frontFor(body, o.rot ?? it.rot, it.clear) : it.front;
  return { ...it, body, rot: o.rot ?? it.rot, front, overridden: true };
}

/** Ön boşluk dikdörtgeni: rot 0 → +y, 90 → −x, 180 → −y, 270 → +x yönüne bakar */
export function frontFor(b, rot, clear) {
  if (!clear) return null;
  const r = ((rot % 360) + 360) % 360;
  if (r === 0) return [b[0], b[3], b[2], b[3] + clear];
  if (r === 180) return [b[0], b[1] - clear, b[2], b[1]];
  if (r === 270) return [b[2], b[1], b[2] + clear, b[3]];
  return [b[0] - clear, b[1], b[0], b[3]];
}

/** Çakışma denetimi (kullanıcı düzenlemesinden sonra da çalışır) */
export function checkConflicts(room, items) {
  const R = room.rect;
  const allR = room.pieces || [R];
  const zones = [...(room.doors || []), ...(room.entrance ? [room.entrance] : [])].map(doorZone);
  const conflicts = [];
  const insideAny = (b) => allR.some((p) => inside(b, p, TOL)) || insideUnion(b, allR);
  for (let i = 0; i < items.length; i++) {
    const a = items[i];
    if (a.deco) continue;
    if (!insideAny(a.body)) conflicts.push({ item: a.id, text: `${a.label} oda sınırı dışına taşıyor.` });
    for (const z of zones) if (ov(a.body, z, TOL)) conflicts.push({ item: a.id, text: `${a.label} kapı açılımını engelliyor.` });
    for (let j = i + 1; j < items.length; j++) {
      const b = items[j];
      if (b.deco) continue;
      if (ov(a.body, b.body, TOL)) conflicts.push({ item: a.id, other: b.id, text: `${a.label} ile ${b.label} çakışıyor.` });
    }
    if (a.front && a.clearNeeded) for (const b of items) {
      if (b === a || b.deco) continue;
      const allowed = (a.key === 'sofa' && b.key === 'ctable') || (a.key === 'desk' && b.key === 'chair') || (['sink', 'hob', 'dishw', 'counter', 'fridge'].includes(a.key) && ['sink', 'hob', 'dishw', 'counter', 'fridge'].includes(b.key) && !ov(a.body, b.body));
      if (!allowed && ov(a.front, b.body, TOL)) conflicts.push({ item: a.id, other: b.id, text: `${a.label} önündeki kullanım boşluğu ${b.label} ile kapanıyor.` });
    }
  }
  return conflicts;
}
function insideUnion(b, rects) {
  // Küçük bir örnekleme ile birleşik alan içinde mi (L odalar)
  for (let i = 0; i <= 4; i++) for (let j = 0; j <= 4; j++) {
    const p = [b[0] + ((b[2] - b[0]) * i) / 4, b[1] + ((b[3] - b[1]) * j) / 4];
    if (!rects.some((r) => p[0] >= r[0] - TOL && p[0] <= r[2] + TOL && p[1] >= r[1] - TOL && p[1] <= r[3] + TOL)) return false;
  }
  return true;
}
