/** Statik çizimdeki paftaları (kalıp planı, kolon aplikasyonu, açılımlar, temel) başlık yazısı ve çerçevesinden bulur. */
const TUR = [[/KALIP PLANI/, 'kalip'], [/KOLON APL[İI]KASYON/, 'kolonAplikasyon'], [/K[İI]R[İI][ŞS] A[ÇC]ILIM/, 'kirisAcilim'], [/KOLON D[ÜU][ŞS]EY/, 'kolonDusey'], [/TEMEL.*UYGULAMA|TEMEL PLANI/, 'temel'], [/TEMEL DONATI/, 'temelDonati']];
export const katAdi = (s) => { const m = s.toLocaleUpperCase('tr').match(/(\d+\s*\.?\s*)?(BODRUM|ZEM[İI]N|NORMAL|ASMA|[ÇC]ATI|TERAS)\s*KAT[Iİ]?/); return m ? m[0].replace(/\s+/g, ' ').replace(/(\d)\s*\.?\s*/, '$1.').trim() : null; };
export const kutuIcinde = (k, x, y) => x >= k[0] && x <= k[2] && y >= k[1] && y <= k[3];
export function paftaBul(flat) {
  const cer = [];
  for (const p of flat.prims) if (p.t === 'P' && p.pts.length >= 4) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p.pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; }
    cer.push([a, b, c, d]);
  }
  const out = [];
  for (const t of flat.prims) if (t.t === 'T') {
    const S = t.s.toLocaleUpperCase('tr'); const tur = TUR.find(([r]) => r.test(S)); if (!tur) continue;
    const kap = cer.filter((k) => kutuIcinde(k, t.x, t.y) && k[2] - k[0] > 8 * t.h && k[3] - k[1] > 8 * t.h).sort((p, q) => (q[2] - q[0]) * (q[3] - q[1]) - (p[2] - p[0]) * (p[3] - p[1]))[0];
    if (!kap) continue;
    const kot = flat.prims.filter((q) => q.t === 'T' && /^[+\-±]?\d+\.\d\d$/.test(q.s) && Math.abs(q.x - t.x) < 3 * t.h && Math.abs(q.y - t.y) < 4 * t.h && Math.abs(q.rot - t.rot) < 1)[0];
    const olcek = S.match(/1\s*\/\s*(\d+)/);
    out.push({ baslik: t.s, tur: tur[1], kat: katAdi(t.s), kot: kot ? Number(kot.s) : null, olcek: olcek ? Number(olcek[1]) : null, kutu: kap });
  }
  return out;
}
export const paftaPrims = (flat, pf) => flat.prims.filter((p) => (p.t === 'P' ? kutuIcinde(pf.kutu, ...p.pts[0]) : p.t === 'L' || p.t === 'D' ? kutuIcinde(pf.kutu, p.x1, p.y1) : kutuIcinde(pf.kutu, p.x, p.y)));
