/** Statik çizimdeki paftaları (kalıp planı, kolon aplikasyonu, açılımlar, temel) başlık yazısı ve çerçevesinden bulur. */
const TUR = [[/TEMEL(?!.*(KAT|KOLON)).*(KALIP|APL[İI]KASYON|YERLE[ŞS][İI]M)\s*PLANI/, 'temel'], [/KALIP PLANI/, 'kalip'], [/KOLON APL[İI]KASYON/, 'kolonAplikasyon'], [/K[İI]R[İI][ŞS] A[ÇC]ILIM/, 'kirisAcilim'], [/KOLON D[ÜU][ŞS]EY/, 'kolonDusey'], [/TEMEL.*UYGULAMA|TEMEL PLANI/, 'temel'], [/TEMEL DONATI/, 'temelDonati']];
export const katAdi = (s) => { const m = s.toLocaleUpperCase('tr').match(/(\d+\s*\.?\s*)?(BODRUM|ZEM[İI]N|NORMAL|ASMA|[ÇC]ATI|TERAS)\s*KAT[Iİ]?/); return m ? m[0].replace(/\s+/g, ' ').replace(/(\d)\s*\.?\s*/, '$1.').trim() : null; };
/** Tek paftada birden çok kat: "1.2.3. NORMAL KAT", "1-3. NORMAL KAT", "1. VE 2. NORMAL KAT" -> her kat ayrı ad */
export function katAdlari(s) {
  const S = s.toLocaleUpperCase('tr');
  const m = S.match(/((?:\d+\s*\.?\s*(?:,|-|–|\/|&|VE|\+)?\s*)+)(NORMAL|BODRUM)\s*KAT/);
  if (m) {
    const aralik = m[1].match(/^\s*(\d+)\s*\.?\s*[-–]\s*(\d+)\s*\.?\s*$/);
    const n = aralik ? Array.from({ length: Math.max(0, Math.min(60, aralik[2] - aralik[1] + 1)) }, (_, i) => Number(aralik[1]) + i) : [...m[1].matchAll(/\d+/g)].map((x) => Number(x[0]));
    if (n.length > 1 && new Set(n).size === n.length) return n.map((k) => `${k}.${m[2]} KAT`);
  }
  const t = katAdi(s); return t ? [t] : [null];
}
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
    const adlar = katAdlari(t.s);
    for (const kat of adlar) out.push({ baslik: t.s, tur: tur[1], kat, kot: kot && adlar.length === 1 ? Number(kot.s) : null, olcek: olcek ? Number(olcek[1]) : null, kutu: kap, ortakKatlar: adlar.length > 1 ? adlar : null });
  }
  return kopyaAyikla(flat, out);
}
/** Aynı pafta ikinci kez çizilmişse (blok ya da patlatılmış) yalnız ilki kalır. Dönen dizinin `kopyalar` alanı ayıklananları, `celiskiler` alanı aynı başlıklı ama içeriği farklı paftaları tutar. */
function kopyaAyikla(flat, liste) {
  const imza = (p) => { const [a, b] = p.kutu; const o = []; for (const q of flat.prims) if (q.t === 'T' && kutuIcinde(p.kutu, q.x, q.y)) o.push([q.s, q.x - a, q.y - b, Math.max(q.h || 0, 1e-9)]); return o; };
  const ortakSay = (i, j) => { const m = new Map(); for (const e of i) (m.get(e[0]) || m.set(e[0], []).get(e[0])).push(e); let n = 0; for (const [s, x, y, h] of j) { const l = m.get(s), k = l ? l.findIndex((e) => Math.abs(e[1] - x) < h && Math.abs(e[2] - y) < h) : -1; if (k >= 0) { l.splice(k, 1); n++; } } return n; };
  const ilk = new Map(), kalan = [], kopyalar = [], celiskiler = [];
  for (const p of liste) {
    const k = [p.tur, p.kat, p.baslik.replace(/\s+/g, ' ')].join('|'), v = ilk.get(k);
    if (!v) { ilk.set(k, { p, i: null }); kalan.push(p); continue; }
    if (v.p.kutu.every((x, i) => x === p.kutu[i])) continue;
    v.i ??= imza(v.p); const j = imza(p), ortak = ortakSay(v.i, j);
    if (ortak >= 0.98 * Math.max(v.i.length, j.length)) kopyalar.push(p); else { celiskiler.push(p); kalan.push(p); }
  }
  kalan.kopyalar = kopyalar; kalan.celiskiler = celiskiler; return kalan;
}
export const paftaPrims = (flat, pf) => flat.prims.filter((p) => (p.t === 'P' ? kutuIcinde(pf.kutu, ...p.pts[0]) : p.t === 'L' || p.t === 'D' ? kutuIcinde(pf.kutu, p.x1, p.y1) : kutuIcinde(pf.kutu, p.x, p.y)));
