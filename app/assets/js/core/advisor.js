/**
 * Akıllı denge – daire karışımı önerileri.
 * Kullanılabilir kat alanına (çekirdek ve hol düşüldükten sonra) hedef alanları en iyi uyan karışımları bulur.
 * Deterministik sayım (enumeration) – rastgelelik yoktur.
 */
export function suggestMixes(availableArea, rules, { maxUnits = 6, limit = 5, frontage = null, types: only = null } = {}) {
  const types = only || Object.keys(rules.unitTypes).filter((t) => !rules.unitType(t).commercial && t !== 'Villa');
  const out = [];
  const rec = (start, cur) => {
    if (cur.length) {
      const sum = cur.reduce((s, t) => s + rules.unitType(t).targetGross, 0);
      const fill = sum / availableArea;
      if (fill >= 0.85 && fill <= 1.06) {
        const distinct = new Set(cur).size;
        const facadeNeed = cur.reduce((s, t) => s + rules.unitType(t).minFacade, 0);
        // Dış cephe kabaca: 2 × (W + D) – çekirdek payı; frontage bilinmiyorsa kontrol yapılmaz
        const facadeOk = frontage === null || facadeNeed <= frontage * 0.95;
        const score = 1 - Math.abs(fill - 0.95) * 3 - (distinct - 1) * 0.06 - (facadeOk ? 0 : 0.4);
        out.push({ mix: cur.slice(), fill, score, facadeOk });
      }
    }
    if (cur.length >= maxUnits) return;
    for (let i = start; i < types.length; i++) {
      const next = [...cur, types[i]];
      const s = next.reduce((a, t) => a + rules.unitType(t).targetGross, 0);
      if (s > availableArea * 1.06) continue;
      rec(i, next);
    }
  };
  rec(0, []);
  out.sort((a, b) => b.score - a.score || a.mix.length - b.mix.length);
  return out.slice(0, limit);
}

export function mixLabel(mix) {
  const c = {};
  for (const t of mix) c[t] = (c[t] || 0) + 1;
  return Object.entries(c).sort((a, b) => a[0].localeCompare(b[0])).map(([t, n]) => (n > 1 ? `${n} × ${t}` : t)).join(' + ');
}

/**
 * Bina geneli hedef karışım: tip yüzdeleri (ör. {'2+1': 50, '1+1': 30, '3+1': 20}), kat başına daire sayısı ve
 * konut kat sayısı verilir; toplam daire sayısı yüzdelere en büyük kalan yöntemiyle paylaştırılır, sonra daireler
 * katlara alan dengesi gözetilerek dağıtılır (büyük daireler önce, en az dolu kata). Deterministiktir.
 * Dönüş: { counts: {tip: adet}, mixes: [[...], ...] } (konut katları sırasıyla)
 */
export function distributeTargetMix(perc, perFloor, floorCount, rules) {
  const types = Object.keys(perc).filter((t) => Number(perc[t]) > 0 && rules.unitType(t));
  const total = Math.max(0, Math.round(perFloor) * Math.max(0, floorCount));
  const psum = types.reduce((a, t) => a + Number(perc[t]), 0);
  if (!types.length || !total || psum <= 0) return { counts: {}, mixes: [] };
  const raw = types.map((t) => ({ t, v: (total * Number(perc[t])) / psum }));
  raw.forEach((r) => { r.n = Math.floor(r.v); r.rem = r.v - r.n; });
  let left = total - raw.reduce((a, r) => a + r.n, 0);
  raw.slice().sort((a, b) => b.rem - a.rem || rules.unitType(b.t).targetGross - rules.unitType(a.t).targetGross).forEach((r) => { if (left > 0) { r.n++; left--; } });
  const counts = Object.fromEntries(raw.map((r) => [r.t, r.n]));
  const units = raw.flatMap((r) => Array(r.n).fill(r.t)).sort((a, b) => rules.unitType(b).targetGross - rules.unitType(a).targetGross);
  const mixes = Array.from({ length: floorCount }, () => []);
  const area = Array(floorCount).fill(0);
  for (const t of units) {
    let best = -1;
    for (let f = 0; f < floorCount; f++) if (mixes[f].length < perFloor && (best < 0 || area[f] < area[best] - 1e-9)) best = f;
    if (best < 0) break;
    mixes[best].push(t); area[best] += rules.unitType(t).targetGross;
  }
  return { counts, mixes };
}
