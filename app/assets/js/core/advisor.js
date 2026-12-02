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
