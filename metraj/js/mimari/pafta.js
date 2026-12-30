/** Mimari paftalar: çerçeve + başlık. Blok, birbirine değen çerçeve kümesi içindeki 'X BLOK' yazısından bulunur. */
import { sade, icinde } from './ortak.js';

const kutu = (p) => { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (const [x, y] of p.pts) { if (x < a) a = x; if (y < b) b = y; if (x > c) c = x; if (y > d) d = y; } return [a, b, c, d]; };
const KAT_ADI = /(?:BODRUM|ZEMIN|NORMAL|ASMA|CATI|TERAS|CEKME|TIP)|\d/;

/** 'ZEMİN KAT PLANI' -> ['ZEMİN KAT']; '1.2.3. NORMAL KAT PLANI', '1-4. KAT PLANI' -> her kat ayrı; numarasız 'NORMAL KAT' -> belirsiz */
export function katlariCoz(baslik) {
  const s = sade(baslik);
  if (!/PLANI?\b/.test(s) || /VAZIYET|YERLESIM|MERD|TEMEL|KALIP|TESISAT|TAVAN|KESIT/.test(s)) return null;
  const m = /^(.*?)\s*(KATI?|CATI)?\s*PLANI?\b/.exec(s); if (!m) return null;
  const on = (m[1] + ' ' + (m[2] || '')).trim();
  if (!KAT_ADI.test(on) || on.length > 45) return null;
  const ad = baslik.replace(/\s*PLAN[Iİıi]?.*$/i, '').replace(/\s+/g, ' ').trim();
  if (/^CATI\b/.test(on)) return { katlar: [/KAT/.test(on) ? 'ÇATI KATI' : 'ÇATI'], cati: true };
  const nums = [...on.matchAll(/\d+/g)].map((q) => +q[0]);
  if (nums.length > 1) {
    const ek = /NORMAL/.test(on) ? '. NORMAL KAT' : /BODRUM/.test(on) ? '. BODRUM KAT' : '. KAT';
    const list = /\d\s*\.?\s*(?:-|ILA|–)\s*\d/.test(on) && nums.length === 2 ? Array.from({ length: Math.max(0, nums[1] - nums[0] + 1) }, (_, i) => nums[0] + i) : nums;
    return { katlar: list.map((n) => n + ek) };
  }
  if (!nums.length && /NORMAL|TIP/.test(on)) return { katlar: [ad], kacKat: true };
  return { katlar: [ad.replace(/^(\d+)\s*\.?\s*/, '$1. ')] };
}

export function paftalar(flat) {
  const cer = [], yazi = [], cizgi = [], gorulen = new Set();
  for (const p of flat.prims) {
    if (p.t === 'T') { const k = p.s + '|' + Math.round(p.x * 10) + '|' + Math.round(p.y * 10); if (!gorulen.has(k)) { gorulen.add(k); yazi.push({ ...p, S: sade(p.s) }); } }
    else if (p.t === 'L') cizgi.push(p);
    else if (p.t === 'P' && p.pts.length >= 4 && p.pts.length <= 5) {
      const k = kutu(p), e = (k[2] - k[0]) * 1e-3 + 1e-9, f = (k[3] - k[1]) * 1e-3 + 1e-9;
      if (k[2] - k[0] > 0 && k[3] - k[1] > 0 && p.pts.every(([x, y]) => (x - k[0] < e || k[2] - x < e) && (y - k[1] < f || k[3] - y < f))) cer.push(k);
    }
  }
  const basliklar = yazi.filter((t) => t.S.length < 60 && (katlariCoz(t.s) || /\bKESITI?\b/.test(t.S) && /OLCEK|1 ?\/ ?\d|^[A-Z0-9]+ ?- ?[A-Z0-9]+ KESIT/.test(t.S)));
  // çerçevedeki yazı sayısı için kaba sayım
  const sayYazi = (k, enaz) => { let n = 0; for (const t of yazi) if (icinde(k, t.x, t.y) && ++n >= enaz) return true; return false; };
  const out = [], sorunlu = [];
  for (const t of basliklar) {
    const aday = cer.filter((k) => icinde(k, t.x, t.y)).sort((a, b) => (a[2] - a[0]) * (a[3] - a[1]) - (b[2] - b[0]) * (b[3] - b[1]));
    let k = aday.find((q) => sayYazi(q, 12)) || aday.findLast((q) => sayYazi(q, 4)); // az yazılı küçük paftada en dıştaki çerçeve
    if (k && basliklar.some((u) => u !== t && icinde(k, u.x, u.y))) {
      k = bol(k, t, cizgi); // çerçeve boydan boya çizgiyle ikiye bölünmüşse başlığın olduğu parça
      if (basliklar.some((u) => u !== t && icinde(k, u.x, u.y))) k = null; // birden çok başlığı saran çerçeve pafta değildir
    }
    const kat = katlariCoz(t.s);
    if (k) out.push({ baslik: t.s, tur: kat ? 'plan' : 'kesit', ...(kat || {}), kutu: k, dis: aday.filter((q) => q[2] - q[0] >= k[2] - k[0] && q[3] - q[1] >= k[3] - k[1] && (q[2] - q[0]) < 1.08 * (k[2] - k[0]) && (q[3] - q[1]) < 1.08 * (k[3] - k[1])).at(-1) || k });
    else sorunlu.push({ baslik: t.s, tur: kat ? 'plan' : 'kesit', ...(kat || {}), x: t.x, y: t.y });
  }
  // Çerçevesiz planlar: alan yazıları en yakın plan başlığına verilir
  if (sorunlu.some((q) => q.tur === 'plan') && !out.some((q) => q.tur === 'plan')) {
    const hepsi = [...sorunlu], sahip = new Map(), al = yazi.filter((t) => ALAN_RE.test(t.S) && !out.some((o) => icinde(o.kutu, t.x, t.y)));
    for (const t of al) { let en = null, d = Infinity; for (const q of hepsi) { const e = Math.hypot(q.x - t.x, q.y - t.y); if (e < d) { d = e; en = q; } } (sahip.get(en) || sahip.set(en, []).get(en)).push(t); }
    for (const q of hepsi) if (q.tur === 'plan') {
      const l = sahip.get(q); if (!l) continue;
      const a = [Infinity, Infinity, -Infinity, -Infinity]; for (const t of l) { a[0] = Math.min(a[0], t.x); a[1] = Math.min(a[1], t.y); a[2] = Math.max(a[2], t.x); a[3] = Math.max(a[3], t.y); }
      const e = 0.35 * Math.max(a[2] - a[0], a[3] - a[1], 60 * (l[0].h || 0));
      const k = [a[0] - e, a[1] - e, a[2] + e, a[3] + e];
      out.push({ ...q, kutu: k, dis: k, cercevesiz: true });
    }
  }
  const tek = []; for (const o of out) if (!tek.some((q) => q.tur === o.tur && q.baslik === o.baslik && Math.abs(q.kutu[0] - o.kutu[0]) + Math.abs(q.kutu[1] - o.kutu[1]) < 1e-6 * (Math.abs(o.kutu[0]) + 1) + (o.kutu[2] - o.kutu[0]) * 0.02)) tek.push(o);
  kumele(tek); blokBul(tek, yazi); kumeBirlestir(tek);
  return { paftalar: tek, yazi, sorunlu: out.some((q) => q.cercevesiz) ? [] : sorunlu };
}
export const ALAN_RE = /^(?:NET\s*)?(?:(?:ALANI?|A|S|F)\s*[:=]?\s*)?(\d+(?:[.,]\d+)?(?=\s*M(?:2|²|\^2))|\d+[.,]\d+(?=\s*M\b))\s*M(?:2|²|\^2)?/;

function bol(k, t, cizgi) {
  k = [...k]; const w = k[2] - k[0], h = k[3] - k[1], e = 1e-3 * (w + h);
  for (const c of cizgi) {
    if (Math.abs(c.y1 - c.y2) < e && Math.min(c.x1, c.x2) < k[0] + e && Math.max(c.x1, c.x2) > k[2] - e && c.y1 > k[1] + e && c.y1 < k[3] - e) { if (t.y > c.y1) k[1] = c.y1; else k[3] = c.y1; }
    if (Math.abs(c.x1 - c.x2) < e && Math.min(c.y1, c.y2) < k[1] + e && Math.max(c.y1, c.y2) > k[3] - e && c.x1 > k[0] + e && c.x1 < k[2] - e) { if (t.x > c.x1) k[0] = c.x1; else k[2] = c.x1; }
  }
  return k;
}
function kumele(p) {
  const ata = p.map((_, i) => i), kok = (i) => (ata[i] === i ? i : (ata[i] = kok(ata[i])));
  for (let i = 0; i < p.length; i++) for (let j = 0; j < i; j++) {
    const a = p[i].dis, b = p[j].dis, e = 0.05 * Math.min(a[2] - a[0], b[2] - b[0], a[3] - a[1], b[3] - b[1]);
    if (a[0] <= b[2] + e && b[0] <= a[2] + e && a[1] <= b[3] + e && b[1] <= a[3] + e) ata[kok(i)] = kok(j);
  }
  p.forEach((q, i) => { q.kume = kok(i); });
}
/** Aralıklı dizilmiş paftalar: tek yapılı çizimde hepsi bir takımdır; blok adı taşıyan takım aynı adlı takımla, kesiti olan sahipsiz takım tek plan takımıyla birleşir */
function kumeBirlestir(p) {
  const ad = new Set(p.map((q) => q.blok).filter(Boolean)), plan = new Set(p.filter((q) => q.tur === 'plan').map((q) => q.kume));
  if (ad.size <= 1 && !p.some((q) => q.blokAday.length > 1)) { const b = [...ad][0] || null; for (const q of p) { q.kume = 0; q.blok = b; } }
  else { const ilk = new Map(); for (const q of p) if (q.blok) { if (!ilk.has(q.blok)) ilk.set(q.blok, q.kume); } const cev = new Map(); for (const q of p) if (q.blok) cev.set(q.kume, ilk.get(q.blok)); for (const q of p) if (cev.has(q.kume)) q.kume = cev.get(q.kume); if (plan.size === 1) { const [k] = plan, b = p.find((q) => q.kume === k).blok; for (const q of p) if (!q.blok) { q.kume = k; q.blok = b; } } }
  const no = [...new Set(p.map((q) => q.kume))]; for (const q of p) q.kumeNo = no.indexOf(q.kume) + 1;
}
function blokBul(p, yazi) {
  const oy = new Map();
  for (const t of yazi) {
    const m = /^([A-Z])\d? ?-? ?BLOK$/.exec(t.S) || /^(?:BLOK) ?:? ?([A-Z])$/.exec(t.S); if (!m) continue;
    const q = p.find((o) => icinde(o.kutu, t.x, t.y)); if (!q) continue;
    const o = oy.get(q.kume) || oy.set(q.kume, {}).get(q.kume); o[m[1]] = (o[m[1]] || 0) + 1;
  }
  const no = [...new Set(p.map((q) => q.kume))];
  for (const q of p) { const k = Object.keys(oy.get(q.kume) || {}); q.blok = k.length === 1 ? k[0] : null; q.blokAday = k; q.kumeNo = no.indexOf(q.kume) + 1; }
  // Çizimde adı geçen tek sahipsiz blok ile tek adsız plan kümesi kaldıysa eşleşme zorunludur
  const adlar = new Set(yazi.map((t) => /^([A-Z])\d? ?-? ?BLOK$/.exec(t.S)?.[1]).filter(Boolean));
  const adsiz = [...new Set(p.filter((q) => q.tur === 'plan' && !q.blok).map((q) => q.kume))], adli = new Set(p.map((q) => q.blok).filter(Boolean));
  const kalan = [...adlar].filter((a) => !adli.has(a));
  if (adli.size && adsiz.length === 1 && kalan.length === 1 && !p.some((q) => q.kume === adsiz[0] && q.blokAday.length)) for (const q of p) if (q.kume === adsiz[0]) { q.blok = kalan[0]; q.blokEleme = true; }
  // Tek kümeli çizimde plan içinde yazmıyorsa blok adı aranmaz (tek yapı)
}
