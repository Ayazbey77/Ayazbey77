/** Tek bir kat planı: mahal yazıları, kapı/pencere etiketleri, oda çokgenleri, duvar boyları. Uzunluklar cm (ızgara) cinsindendir. */
import { sade, icinde, katmanSinifi, medyan } from './ortak.js';
import { Izgara, B, kasaDuzle, olc, yarikVar, dizi } from './izgara.js';
import { ALAN_RE } from './pafta.js';
import { kotOku } from './kesit.js';

const MAHAL = /BEKLEME|LOUNGE|RESEPSIYON|DERSLIK|SINIF|ATOLYE|LAB|SALON|MUTFAK|\bODA|\bOD\b|\bOD\.|BANYO|\bWC\b|W\.C|DUS\b|ANTRE|\bHOL|HOLU|BALKON|KILER|DEPO|OFIS|DUKKAN|SIGINAK|TERAS|KORIDOR|CAMASIR|GIYINME|EBEVEYN|MESCIT|OTOPARK|TEKNIK|KAZAN|HIDROFOR|HIDRAFOR|JENERATOR|ENERJI|HABERLESME|MUSTEMILAT|LOBI|\bALANI?$|MERDIVEN|ASANSOR|GALERI|BAHCE|KAPICI|VESTIYER|DOLAP|SAFT|ARSIV|YEMEKHANE|TOPLANTI|KAFE|MAGAZA|VERANDA|KIS BAH|SOYUNMA|HAMAM|SAUNA|SPOR/;
const MAHAL_DEGIL = /BRUT|EMSAL|TOPLAM|GIRISI?$|GIRIS\b|KAPLAMA|KAP\.|LIFTI|=|KAPI$|PLAN|KESIT|HAVALANDIRMA|B\.?A\.|YUKSEK|PERDE|DUVAR/;
export const BOSLUK = /ASANSOR|GALERI|BOSLU|SAFT|\bBACA|^H\.?B\.?$|MERDIVEN/;
export const ACIK_MAHAL = /BALKON|TERAS|VERANDA|BAHCE/;
const KAPI = /^(?:(K\w{0,3}|KAPI|D\d{0,2})\s*[-=: ]\s*)(\d{2,3})\s*[\/X]\s*(\d{3})$/, CIPLAK = /^(\d{2,3})\s*[\/X]\s*(\d{3})$/, PENCERE = /^(P\w{0,3}|PEN\w*)\s*[-=: ]\s*(\d{2,3})\s*[\/X]\s*(\d{2,3})$/;
const KAP = /^(DOS|DOSEME|ZEMIN|YER|DUV|DUVAR|TAV|TAVAN)\.?\s*(?:KAP(?:LAMA(?:SI)?)?)?\.?\s*[=:]\s*(.+)$/;
const DUVARLIK = B.duvar | B.kolon | B.aciklik;

export function etiketler(yazi) {
  const kapi = [], pen = [], alan = [], ad = [], kap = [], esik = [], kot = [], perde = [], surgulu = [], asansor = [], diger = [];
  for (const t of yazi) {
    let m; if (/SURGULU/.test(t.S)) surgulu.push(t); if (/ASANSOR/.test(t.S)) asansor.push(t);
    if ((m = KAPI.exec(t.S))) kapi.push({ t, ad: m[1], w: +m[2], h: +m[3] });
    else if ((m = CIPLAK.exec(t.S)) && +m[1] >= 60 && +m[1] <= 250 && +m[2] >= 190 && +m[2] <= 260) kapi.push({ t, ad: '', w: +m[1], h: +m[2], ciplak: true });
    else if ((m = PENCERE.exec(t.S))) pen.push({ t, ad: m[1], w: +m[2], h: +m[3] });
    else if ((m = KAP.exec(t.S))) kap.push({ t, tur: /^(DUV)/.test(m[1]) ? 'duv' : /^TAV/.test(m[1]) ? 'tav' : 'dos', deger: m[2].trim(), ham: t.s.replace(/^[^=:]*[=:]\s*/, '') });
    else if (!/[<>]/.test(t.S) && (m = ALAN_RE.exec(t.S)) && /M(?:2|²|\^2)?\.?$/.test(t.S)) alan.push({ t, A: Number(m[1].replace(',', '.')), yazi: m[1] });
    else if ((m = /^H\s*[=:]\s*(\d+[.,]?\d*)$/.exec(t.S))) esik.push({ t, h: Number(m[1].replace(',', '.')) });
    else if (/^[+\-±]\s*\d+[.,]\d\d$/.test(t.S)) kot.push({ t, k: kotOku(t.S.replace(' ', '')) });
    else if (/BETONARME PERDE|B\.?A\.? PERDE/.test(t.S) && t.S.length < 25) perde.push(t);
    else if (MAHAL.test(t.S) && !MAHAL_DEGIL.test(t.S) && t.S.length < 32) ad.push({ t });
    else if (/^H\.?B\.?$/.test(t.S)) ad.push({ t });
    else if (/[A-Z]{3}/.test(t.S) && !MAHAL_DEGIL.test(t.S) && !/:|M2|M²/.test(t.S) && t.S.length < 28) diger.push({ t });
  }
  return { kapi, pen, alan, ad, kap, esik, kot, perde, surgulu, asansor, diger };
}

/** Yaklaşık yazı ortası: TEXT sol-alt köşeden başlar */
export const orta = (t, b) => { const h = t.h > 0 && t.h < 45 * b ? t.h : 12 * b, w = t.s.length * h * 0.42, r = (t.rot * Math.PI) / 180; return [t.x + Math.cos(r) * w - Math.sin(r) * h / 2, t.y + Math.sin(r) * w + Math.cos(r) * h / 2]; };
function esle(A, C, uzak, b) { // birebir, en yakından başlayarak
  const c = []; for (const a of A) for (const q of C) { const dx = Math.abs(a.t.x - q.t.x), dy = Math.abs(a.t.y - q.t.y), e = dy + 0.35 * dx + (/^\d/.test(q.t.S) && !q.tur ? 0.4 * uzak : 0); if (dy < uzak && dx < 1.6 * uzak) c.push([e, a, q]); }
  c.sort((p, q) => p[0] - q[0]); const m = new Map(), k = new Set(); for (const [, a, q] of c) if (!m.has(a) && !k.has(q)) { m.set(a, q); k.add(q); } return m;
}

/** Alan yazılarını ad ve kaplama yazılarıyla birleştirir */
export function mahaller(e, b) {
  const h = medyan(e.alan.concat(e.alan.length ? [] : e.ad).map((q) => q.t.h).filter((v) => v > 0)) || 12 * b;
  const ad = esle(e.alan, e.ad, 8 * h, b), out = [], kul = new Set();
  const k = {}; for (const tur of ['dos', 'duv', 'tav']) k[tur] = esle(e.alan, e.kap.filter((q) => q.tur === tur), 9 * h, b);
  for (const a of e.alan) {
    let n = ad.get(a); if (!n) { // sözlükte olmayan mahal adı: alan yazısının hemen üstünde/altında, aynı hizada ve ondan küçük olmayan yazı
      const u = (e.diger || []).filter((q) => !kul.has(q) && Math.abs(q.t.y - a.t.y) < 3.5 * h && Math.abs(q.t.x - a.t.x) < 6 * h && q.t.h >= 0.95 * (a.t.h || h) && q.t.h < 3 * (a.t.h || h) && Math.abs(((q.t.rot - a.t.rot + 540) % 360) - 180) < 5).sort((p, q) => Math.abs(p.t.y - a.t.y) - Math.abs(q.t.y - a.t.y))[0]; if (u) n = u; }
    let isim = n ? n.t.s : null; if (n) kul.add(n);
    if (n && /^(ODASI|HOLU|ALANI|KUYUSU|BOSLUGU)$/.test(n.t.S)) { const u = e.ad.concat(e.diger || []).find((q) => q !== n && Math.abs(q.t.x - n.t.x) < 6 * h && q.t.y - n.t.y > 0 && q.t.y - n.t.y < 3.5 * h); if (u) { isim = u.t.s + ' ' + isim; kul.add(u); } }
    out.push({ ad: isim, S: isim ? sade(isim) : '', A: a.A, t: a.t, adT: n?.t, dos: k.dos.get(a)?.deger, duv: k.duv.get(a)?.deger, tav: k.tav.get(a)?.deger, ham: { dos: k.dos.get(a)?.ham, duv: k.duv.get(a)?.ham, tav: k.tav.get(a)?.ham } });
  }
  // alanı yazılmamış ama kaplaması yazılmış mahal: alan sonra çizimden ölçülür (A = null)
  const kk = new Set(); for (const tur of ['dos', 'duv', 'tav']) for (const q of k[tur].values()) kk.add(q);
  const bos = e.ad.filter((q) => !kul.has(q)), k2 = {}; for (const tur of ['dos', 'duv', 'tav']) k2[tur] = esle(bos, e.kap.filter((q) => q.tur === tur && !kk.has(q)), 11 * (h || 12 * b), b);
  const adsiz = []; for (const q of bos) { const d = k2.dos.get(q), u = k2.duv.get(q), v = k2.tav.get(q); if (!d && !u && !v) { adsiz.push(q); continue; } out.push({ ad: q.t.s, S: q.t.S, A: null, alansiz: true, t: q.t, adT: q.t, dos: d?.deger, duv: u?.deger, tav: v?.deger, ham: { dos: d?.ham, duv: u?.ham, tav: v?.ham } }); }
  return { mahal: out, adsiz };
}

/** Çizim birimi: kapı yayı yarıçapı / yazılı genişlik; kapı yoksa pencere çizgisi. -> 1 cm'nin birim karşılığı ya da null */
export function birimBul(kapi, yay) {
  const o = []; for (const k of kapi) { let en = null, d = Infinity; for (const a of yay) { const e = Math.hypot(a.x - k.t.x, a.y - k.t.y); if (e < d && e < 3 * a.r) { d = e; en = a; } } if (en) o.push(en.r / k.w); }
  if (o.length < 1) return null; const m = medyan(o);
  for (const b of [0.01, 0.1, 1, 10]) if (m > 0.8 * b && m < 1.15 * b) return b;
  return null;
}

/** Kapı ve pencere etiketini çizimdeki yerine oturtur: merkez, eksen, genişlik */
function acikliklar(e, prims, b) {
  const yay = [], cizgi = [];
  for (const p of prims) {
    if (p.t === 'A') { const s = ((p.a1 - p.a0) % 360 + 360) % 360, r = p.r / b; if (r > 45 && r < 170 && s > 55 && s < 125) yay.push(p); }
    else if (p.t === 'L') cizgi.push([p.x1, p.y1, p.x2, p.y2, p.layer]);
    else if (p.t === 'P' && p.pts.length < 40) for (let i = 0; i + 1 < p.pts.length + (p.closed ? 1 : 0); i++) { const q = p.pts[(i + 1) % p.pts.length]; cizgi.push([...p.pts[i], ...q, p.layer]); }
  }
  // aynı yer ve yarıçaptaki yaylar tektir
  const yy = []; for (const a of yay) if (!yy.some((q) => Math.hypot(q.x - a.x, q.y - a.y) < 3 * b && Math.abs(q.r - a.r) < 3 * b && Math.abs(((q.a0 - a.a0 + 540) % 360) - 180) < 5)) yy.push(a);
  const uz = cizgi.filter((c) => Math.hypot(c[2] - c[0], c[3] - c[1]) > 30 * b), out = [], cift = [];
  const uc = (a, der) => [a.x + a.r * Math.cos((der * Math.PI) / 180), a.y + a.r * Math.sin((der * Math.PI) / 180)];
  for (const k of tekEtiket(e.kapi, b)) for (const a of yy) {
    const r = a.r / b / k.w; if (r < 0.8 || r > 1.12) continue;
    const [ox, oy] = orta(k.t, b), m = uc(a, a.a0 + (((a.a1 - a.a0) % 360 + 360) % 360) / 2), d = Math.min(Math.hypot(a.x - ox, a.y - oy), Math.hypot(m[0] - ox, m[1] - oy), Math.hypot((a.x + m[0]) / 2 - ox, (a.y + m[1]) / 2 - oy));
    if (d < 1.4 * k.w * b) cift.push([d, k, a]);
  }
  cift.sort((p, q) => p[0] - q[0]); const kk = new Map(), ka = new Set(), kanat = new Set();
  for (const [, k, a] of cift) if (!kk.has(k) && !ka.has(a)) { kk.set(k, a); ka.add(a); }
  const yer = (a) => { // kanat çizgisi hangi uçtaysa kapı boşluğu öbür uçtadır
    const u = [uc(a, a.a0), uc(a, a.a1)], v = u.map((q) => uz.filter((c) => { const f = (x, y, p, r) => Math.hypot(x - p, y - r) < 9 * b; return (f(c[0], c[1], a.x, a.y) && f(c[2], c[3], q[0], q[1])) || (f(c[2], c[3], a.x, a.y) && f(c[0], c[1], q[0], q[1])); }));
    const ay = v.map((l) => l.filter((c) => c[4] === a.layer).length), say = v.map((l) => l.length); // kanat, yayla aynı katmandadır; boşluk tarafında kasa çizgileri çoktur
    const i = !ay[0] !== !ay[1] ? (ay[0] ? 1 : 0) : !say[0] !== !say[1] ? (say[0] ? 1 : 0) : say[0] !== say[1] ? (say[0] > say[1] ? 0 : 1) : -1; if (i < 0) return null; for (const c of v[1 - i]) kanat.add(c); return u[i];
  };
  for (const k of tekEtiket(e.kapi, b)) {
    const a = kk.get(k), o = { tur: 'kapi', ad: k.ad, w: k.w, h: k.h, t: k.t, kanit: !!a };
    if (a) { const s = yer(a); if (s) Object.assign(o, { x: (a.x + s[0]) / 2, y: (a.y + s[1]) / 2, ux: (s[0] - a.x) / a.r, uy: (s[1] - a.y) / a.r }); hizala(o, uz, b); }
    if (o.x === undefined) { const c = cizgiYeri(k, uz, b); if (c) { Object.assign(o, c); o.kanit = true; } }
    o.asansor = e.surgulu.some((t) => Math.hypot(t.x - k.t.x, t.y - k.t.y) < 60 * b) && e.asansor.some((t) => Math.hypot(t.x - k.t.x, t.y - k.t.y) < 400 * b);
    if (!(k.ciplak && !o.kanit)) out.push(o); // '100/220' gibi adsız ölçü ancak yanında kapı çizimi varsa kapıdır
  }
  for (const k of tekEtiket(e.pen, b)) { const c = cizgiYeri(k, uz, b); out.push({ tur: 'pencere', ad: k.ad, w: k.w, h: k.h, t: k.t, kanit: !!c, ...(c || {}) }); }
  // etiketle eşleşmeyen kanat: bir kapının boşluğunun içindeyse o kapınındır (çift kanat, eşit olmayan kanat, yazısı çizimiyle tutmayan kapı)
  for (const a of yy) if (!ka.has(a)) {
    const s2 = yer(a), nokta = s2 ? [[a.x, a.y], s2] : [[a.x, a.y]];
    let o = out.find((q) => q.tur === 'kapi' && q.x !== undefined && nokta.every(([x, y]) => { const dx = (x - q.x) / b, dy = (y - q.y) / b; return Math.abs(dx * q.ux + dy * q.uy) <= q.w / 2 + 25 && Math.abs(-dx * q.uy + dy * q.ux) <= 45; }));
    if (!o) { const r = a.r / b; let d = Infinity; for (const q of out) if (q.tur === 'kapi' && q.x === undefined && !q.asansor && (Math.abs(r - q.w) <= 2 || Math.abs(2 * r - q.w) <= 4)) { const f = Math.min(...nokta.map(([x, y]) => Math.hypot(x - q.t.x, y - q.t.y))); if (f < 1.6 * q.w * b && f < d) { d = f; o = q; } } if (o && s2) { Object.assign(o, { x: (a.x + s2[0]) / 2, y: (a.y + s2[1]) / 2, ux: (s2[0] - a.x) / a.r, uy: (s2[1] - a.y) / a.r }); hizala(o, uz, b); } if (o) o.kanit = true; }
    if (!o) continue; ka.add(a); const r = Math.round(a.r / b); if (r > o.w * 1.12) o.kanat = r;
  }
  // aynı boşluğa düşen aynı ölçülü ikinci etiket (başka yazı biçimi) sayılmaz
  const tek = []; let kopya = 0; for (const o of out) if (o.x !== undefined && tek.some((q) => q.tur === o.tur && q.w === o.w && q.h === o.h && q.x !== undefined && Math.hypot(q.x - o.x, q.y - o.y) < 25 * b)) kopya++; else tek.push(o);
  for (const o of tek) { let en = null, d = (0.75 * o.w + 60) * b; for (const s of e.esik) { const f = Math.hypot(s.t.x - o.t.x, s.t.y - o.t.y); if (o.tur === 'pencere' && f < d) { d = f; en = s; } } o.esik = en ? en.h : null; }
  return { aciklik: tek, bosYay: yy.filter((a) => !ka.has(a)), kopya, kanat, uz };
}
const tekEtiket = (l, b) => l.filter((k, i) => !l.slice(0, i).some((q) => q.w === k.w && q.h === k.h && Math.hypot(q.t.x - k.t.x, q.t.y - k.t.y) < 6 * b));
/** Yay merkezi kasadan birkaç cm kaçık olabilir: ekseni ve merkezi kapının kendi kasa/eşik çizgilerine oturtur */
function hizala(o, uz, b) {
  const n = Math.hypot(o.ux, o.uy); o.ux /= n; o.uy /= n; const l = [];
  for (const c of uz) {
    let dx = c[2] - c[0], dy = c[3] - c[1]; const L = Math.hypot(dx, dy); if (L < 0.85 * o.w * b || L > 1.15 * o.w * b) continue; dx /= L; dy /= L; if (dx * o.ux + dy * o.uy < 0) { dx = -dx; dy = -dy; }
    if (Math.abs(dx * o.uy - dy * o.ux) > 0.12 || Math.hypot((c[0] + c[2]) / 2 - o.x, (c[1] + c[3]) / 2 - o.y) > 28 * b) continue; l.push([dx, dy, (c[0] + c[2]) / 2, (c[1] + c[3]) / 2]);
  }
  if (!l.length) { if (Math.abs(o.ux) < 0.08) { o.ux = 0; o.uy = Math.sign(o.uy); } else if (Math.abs(o.uy) < 0.08) { o.uy = 0; o.ux = Math.sign(o.ux); } return; }
  const m = (i) => { const v = l.map((q) => q[i]); return (Math.min(...v) + Math.max(...v)) / 2; }; o.ux = medyan(l.map((q) => q[0])); o.uy = medyan(l.map((q) => q[1])); o.x = m(2); o.y = m(3); if (l.length > 1) o.oturdu = true;
}
/** Etikete paralel, boyu yazılı genişlikte ve yan yana en az iki çizgi */
function cizgiYeri(k, uz, b) {
  const r = (k.t.rot * Math.PI) / 180, ux = Math.cos(r), uy = Math.sin(r), [ox, oy] = orta(k.t, b), w = k.w * b, l = [];
  for (const c of uz) {
    const L = Math.hypot(c[2] - c[0], c[3] - c[1]); if (Math.abs(L - w) > Math.max(4 * b, 0.04 * w)) continue;
    if (Math.abs((c[2] - c[0]) * uy - (c[3] - c[1]) * ux) > 0.03 * L) continue;
    const mx = (c[0] + c[2]) / 2 - ox, my = (c[1] + c[3]) / 2 - oy, al = Math.abs(mx * ux + my * uy), en = mx * -uy + my * ux;
    if (al < 0.5 * w + 25 * b && Math.abs(en) < 75 * b) l.push({ al, en, x: (c[0] + c[2]) / 2, y: (c[1] + c[3]) / 2, d: Math.abs(en) + 0.5 * al, L });
  }
  l.sort((p, q) => p.d - q.d); const a = l[0]; if (!a) return null;
  const g = l.filter((q) => Math.abs((q.x - a.x) * ux + (q.y - a.y) * uy) < 6 * b && Math.abs(q.en - a.en) < 45 * b), en = g.map((q) => q.en); const lo = Math.min(...en), hi = Math.max(...en);
  if (hi - lo < 3 * b) return null;
  const m = (lo + hi) / 2 - a.en; return { x: a.x - uy * m, y: a.y + ux * m, ux, uy, oturdu: true };
}

export function planOku(pf, yaziHepsi, primsHepsi, b, esya = new Set(), genis = false) {
  const e = etiketler(yaziHepsi), { mahal, adsiz } = mahaller(e, b);
  const ac = acikliklar(e, primsHepsi, b);
  // çalışma penceresi: mahal ve doğrama yazılarının çevresi + 12 m
  const n = [...mahal.map((m) => m.t), ...adsiz.map((q) => q.t), ...ac.aciklik.map((o) => o.t)], k = [Infinity, Infinity, -Infinity, -Infinity];
  for (const t of n) { k[0] = Math.min(k[0], t.x); k[1] = Math.min(k[1], t.y); k[2] = Math.max(k[2], t.x); k[3] = Math.max(k[3], t.y); }
  const pay = (genis ? 3000 : 1200) * b; let pen = [Math.max(pf.kutu[0], k[0] - pay), Math.max(pf.kutu[1], k[1] - pay), Math.min(pf.kutu[2], k[2] + pay), Math.min(pf.kutu[3], k[3] + pay)];
  const sonuc = { mahal, adsiz, aciklik: ac.aciklik, bosYay: ac.bosYay, kopya: ac.kopya, etiket: e, gecit: [], duvar: [], sivaVar: false, cati: !!pf.cati };
  if (!mahal.length || !(pen[2] > pen[0]) || (pen[2] - pen[0]) * (pen[3] - pen[1]) / b / b > 6e7) return sonuc;
  // pencereyi yapının çizgilerine daralt (aks çizgileri ve boş kâğıt ızgaraya girmesin)
  let daraldi = false;
  if (!genis) {
    const q = [Infinity, Infinity, -Infinity, -Infinity]; let say = 0; const kat = (x, y) => { if (x < pen[0] || x > pen[2] || y < pen[1] || y > pen[3]) return; if (x < q[0]) q[0] = x; if (x > q[2]) q[2] = x; if (y < q[1]) q[1] = y; if (y > q[3]) q[3] = y; };
    for (const p of primsHepsi) { const s = katmanSinifi(p.layer); if (s !== 'duvar' && s !== 'kolon' && s !== 'aciklik') continue; say++; if (p.t === 'L') { kat(p.x1, p.y1); kat(p.x2, p.y2); } else if (p.t === 'P') for (const [x, y] of p.pts) kat(x, y); }
    for (const t of n) kat(t.x, t.y);
    if (say > 50) { const m = 150 * b, d = [Math.max(pen[0], q[0] - m), Math.max(pen[1], q[1] - m), Math.min(pen[2], q[2] + m), Math.min(pen[3], q[3] + m)]; daraldi = d.some((v, i) => v !== pen[i]); for (const i of [0, 1]) d[i] = pen[i] + Math.floor((d[i] - pen[i]) / b) * b; /* ızgara hizası değişmesin */ pen = d; }
  }
  const iz = new Izgara(pen, b); sonuc.iz = iz;
  for (const t of yaziHepsi) { const q = /BRUT.*?ALAN.*?[:=]\s*(\d+[.,]?\d*)\s*M/.exec(t.S); if (q) { sonuc.brut = Number(q[1].replace(',', '.')); break; } }
  const parca = [], kolonP = [], bbox = [Infinity, Infinity, -Infinity, -Infinity], kanat = new Set([...ac.kanat].map((c) => c.slice(0, 4).join()));
  for (const p of primsHepsi) {
    const s = katmanSinifi(p.layer); if (s === 'disla' || esya.has(p)) continue;
    if (p.t === 'L') parca.push([s, p.x1, p.y1, p.x2, p.y2, p.layer]);
    else if (p.t === 'P') {
      const m = p.pts.length; if (sonuc.brut && p.closed && m > 4 && Math.abs(olc(p.pts).alan) / b / b > 1.05 * sonuc.brut) continue; // brüt alandan büyük kapalı çizgi: saçak/parsel sınırı
      for (let i = 0; i + 1 < m + (p.closed ? 1 : 0); i++) {
        const q = p.pts[i], r = p.pts[(i + 1) % m]; parca.push([s, q[0], q[1], r[0], r[1], p.layer]);
      }
      if (m <= 9 && (p.closed || Math.hypot(p.pts[0][0] - p.pts[m - 1][0], p.pts[0][1] - p.pts[m - 1][1]) < b)) kolonP.push({ s, layer: p.layer, pts: p.pts.map(([x, y]) => [(x - iz.x0) / b, (y - iz.y0) / b]) });
    }
  }
  // Katman adı söylemiyorsa: boyunun yarısı sıva çizgisine 1-4 cm paralel giden katman duvardır
  const sivaD = parca.filter((q) => q[0] === 'siva'); sonuc.sivaVar = sivaD.length > 20;
  const duvarKat = new Set();
  if (sonuc.sivaVar) {
    for (const q of sivaD) iz.ciz(q[1], q[2], q[3], q[4], B.siva);
    const say = new Map();
    for (const q of parca) if (q[0] === 'bilinmeyen') {
      const L = Math.hypot(q[3] - q[1], q[4] - q[2]) / b; if (L < 20) continue; const nx = -(q[4] - q[2]) / L / b, ny = (q[3] - q[1]) / L / b; let v = 0, t = 0;
      for (let d = 3; d < L - 3; d += 5) { const x = (q[1] - iz.x0) / b + ny * d, y = (q[2] - iz.y0) / b - nx * d; t++; for (const s of [-4, -3, -2, -1, 1, 2, 3, 4]) { const X = Math.round(x + nx * s), Y = Math.round(y + ny * s); if (X >= 0 && Y >= 0 && X < iz.w && Y < iz.h && iz.g[Y * iz.w + X] & B.siva) { v++; break; } } }
      const o = say.get(q[5]) || say.set(q[5], [0, 0]).get(q[5]); o[0] += t ? (v / t) * L : 0; o[1] += L;
    }
    for (const [l, [v, t]] of say) if (v > 1500 && v > 0.45 * t) duvarKat.add(l);
  }
  sonuc.duvarCizgi = parca.reduce((t, q) => t + (q[0] === 'duvar' || duvarKat.has(q[5]) ? 1 : 0), 0);
  const cizB = (q, uzat = 0) => { const L = Math.hypot(q[3] - q[1], q[4] - q[2]) || 1, a = ((q[3] - q[1]) / L) * uzat * b, c = ((q[4] - q[2]) / L) * uzat * b; return [q[1] - a, q[2] - c, q[3] + a, q[4] + c]; };
  const acikP = [], digerP = [];
  for (const q of parca) {
    if (kanat.has(q.slice(1, 5).join())) continue;
    const L = Math.hypot(q[3] - q[1], q[4] - q[2]) / b;
    if (q[0] === 'siva') { if (!sonuc.sivaVar) iz.ciz(...cizB(q), B.siva); }
    else if (q[0] === 'aciklik') { if (L >= 40) acikP.push(q); }
    else { const bit = q[0] === 'duvar' || duvarKat.has(q[5]) ? B.duvar : q[0] === 'kolon' ? B.kolon : q[0] === 'merdiven' ? B.merdiven : B.diger; iz.ciz(...cizB(q, bit === B.duvar || bit === B.kolon ? 0.5 : 0), bit); if (bit === B.diger && L >= 40 && L <= 500) digerP.push(q); }
  }
  // Kapı/pencere boşluğu, iki yanındaki duvar yüzünün hizasından kapatılır; kasa, pervaz ve eşik çizgileri oda sınırına karışmaz
  const yuzler = parca.filter((q) => (q[0] === 'siva' || q[0] === 'duvar' || q[0] === 'kolon' || duvarKat.has(q[5])) && Math.hypot(q[3] - q[1], q[4] - q[2]) > 4 * b);
  const kapanan = [];
  for (const o of ac.aciklik) if (o.x !== undefined) {
    const yz = [[], []], sinir = o.oturdu ? 24 : 32;
    for (const q of yuzler) {
      const ax = (q[1] - o.x) / b, ay = (q[2] - o.y) / b, cx = (q[3] - o.x) / b, cy = (q[4] - o.y) / b, va = -ax * o.uy + ay * o.ux, vc = -cx * o.uy + cy * o.ux; if (Math.abs(va - vc) > 1.5 || Math.abs(va) > sinir) continue;
      const ta = ax * o.ux + ay * o.uy, tc = cx * o.ux + cy * o.uy, t0 = Math.min(ta, tc), t1 = Math.max(ta, tc);
      if (Math.min(t1, -o.w / 2 - 2) - Math.max(t0, -o.w / 2 - 22) > 3) yz[0].push(va); if (Math.min(t1, o.w / 2 + 22) - Math.max(t0, o.w / 2 + 2) > 3) yz[1].push(va);
    }
    // iki yandaki duvar yüzleri: dar olan yan duvar kalınlığını, içteki yüz kapanma hizasını verir (kolon çıkıntısı basamak olarak kalır)
    const ar = yz.map((l) => (l.length ? [Math.min(...l), Math.max(...l)] : null)).filter((l) => l && l[1] - l[0] >= 6); if (!ar.length) continue;
    const dar = ar.sort((p, q) => p[1] - p[0] - q[1] + q[0])[0], orta1 = (dar[0] + dar[1]) / 2;
    const v = [Math.max(...ar.map((l) => l[0]).filter((q) => q < orta1)), Math.min(...ar.map((l) => l[1]).filter((q) => q > orta1))]; if (!(v[1] - v[0] >= 6)) continue;
    kapanan.push(o); const e = o.w / 2 + 12;
    for (const k of v) iz.ciz(o.x + (-o.ux * e) * b - o.uy * k * b, o.y + (-o.uy * e) * b + o.ux * k * b, o.x + (o.ux * e) * b - o.uy * k * b, o.y + (o.uy * e) * b + o.ux * k * b, B.aciklik);
    const km = (v[0] + v[1]) / 2; o.x -= o.uy * km * b; o.y += o.ux * km * b; o.kalin = v[1] - v[0];
  }
  const kapandi = (q) => { const mx = (q[1] + q[3]) / 2, my = (q[2] + q[4]) / 2; return kapanan.some((o) => { const dx = (mx - o.x) / b, dy = (my - o.y) / b; return Math.abs(dx * o.ux + dy * o.uy) < o.w / 2 + 12 && Math.abs(-dx * o.uy + dy * o.ux) < 26; }); };
  for (const q of acikP) iz.ciz(...cizB(q, 9), kapandi(q) ? B.ham : B.aciklik);
  const ekler = []; // boşta biten duvar uçları
  for (const q of parca) if (q[0] === 'siva' || q[0] === 'duvar' || q[0] === 'kolon' || duvarKat.has(q[5])) {
    const L = Math.hypot(q[3] - q[1], q[4] - q[2]); if (L < 15 * b) continue; const ux = (q[3] - q[1]) / L, uy = (q[4] - q[2]) / L;
    for (const [x, y, s] of [[q[1], q[2], -1], [q[3], q[4], 1]]) { const d = iz.uzat(x, y, ux * s, uy * s, 0xff, 100); if (d) ekler.push([x, y, x + ux * s * d * b, y + uy * s * d * b, d <= 30 ? B.kisa : B.ek]); }
  }
  for (const q of ekler) iz.ciz(...q);
  // iki ucu da duvara değen çizgi (kapısız geçiş, lento): eşya çizgisinden farklı olarak mahalli böler
  { const dayali = (x, y) => { const cx = iz.cx(x), cy = iz.cy(y); for (let dy = -3; dy <= 3; dy++) for (let dx = -3; dx <= 3; dx++) { const X = cx + dx, Y = cy + dy; if (X >= 0 && Y >= 0 && X < iz.w && Y < iz.h && iz.g[Y * iz.w + X] & (DUVARLIK | B.siva)) return true; } return false; }; for (const q of digerP) if (dayali(q[1], q[2]) && dayali(q[3], q[4])) iz.ciz(...cizB(q, 1), B.bag); }
  // yerine oturan kapı/pencerenin kendi hizasını da kapat (kasası çizilmemiş ya da açık katmanı tanınmayan kapılar)
  for (const o of ac.aciklik) if (o.x !== undefined) { o.cx = (o.x - iz.x0) / b; o.cy = (o.y - iz.y0) / b; if (o.tur === 'kapi' && !kapanan.includes(o)) iz.ciz(o.x - o.ux * (o.w / 2 + 6) * b, o.y - o.uy * (o.w / 2 + 6) * b, o.x + o.ux * (o.w / 2 + 6) * b, o.y + o.uy * (o.w / 2 + 6) * b, B.aciklik); }
  const aciklikMi = (mx, my, ux, uy, L) => ac.aciklik.some((o) => o.cx !== undefined && Math.abs(o.ux * uy - o.uy * ux) < 0.1 && Math.abs((mx - o.cx) * -o.uy + (my - o.cy) * o.ux) < 40 && Math.abs((mx - o.cx) * o.ux + (my - o.cy) * o.uy) < o.w / 2 + 5 && L < o.w + 30);
  const kolonlar = kolonP.filter((q) => q.s === 'kolon'); sonuc.kolonlar = kolonlar;
  // --- odalar
  const K0 = DUVARLIK | B.siva | B.kisa, S = [K0, K0 | B.ek, K0 | B.bag, K0 | B.bag | B.ek, K0 | B.diger, K0 | B.ek | B.diger, K0 | B.ham, K0 | B.ham | B.ek | B.diger, 255 | B.ham | B.bag]; let sivaK = [];
  mahal.forEach((m, i) => { m.no = i + 1; }); const merdivenYazi = yaziHepsi.filter((t) => t.S.length < 40 && (/MERDIVEN/.test(t.S) && !/PLAN|EVI|KOT/.test(t.S) || /^R ?[:=]? ?\d{1,2} ?[*X+] ?\d{2}/.test(t.S)));
  for (const m of [...mahal].sort((p, q) => (p.A ?? 1e9) - (q.A ?? 1e9))) {
    if (m.dos === undefined && m.duv === undefined && BOSLUK.test(m.S)) continue; // boşluk: kaplaması yok, ölçülmez
    let en = null, kaba = null; const [ax, ay] = orta(m.t, b);
    let onceki = '', oncekiSay = 0;
    for (const maske of S) {
      if (en && en.acik < 5 && en.fark < 0.03) break;
      const s = iz.bos(iz.cx(ax), iz.cy(ay), maske | B.merdiven); if (!s) continue;
      const r = iz.tasir(s[0], s[1], maske, m.A === null ? 3e6 : Math.max(2e4, 2.2 * m.A * 1e4)); if (!r) continue; const im = [r.x0, r.x1, r.y0, r.y1].join(); if (im === onceki && Math.abs(r.say - oncekiSay) < 0.01 * r.say) continue; onceki = im; oncekiSay = r.say; // yalnız içerideki eşya çizgisi değişti
      let ham = iz.kontur(r, maske); if (!ham || ham.length < 3) continue;
      let bol = r; if ((m.A === null || Math.abs(olc(ham).alan - m.A) < 0.6 * m.A) && yarikVar(dikenAt(ham))) { const y = iz.yumusat(r); if (y) { bol = y; ham = iz.kontur(y, maske) || ham; } }
      const p0 = dikenAt(kasaDuzle(dikenAt(ham), aciklikMi)), kb = iz.kaba(p0, B.duvar | B.kolon, B.siva, medyan(sivaK) || 0); sivaK.push(...kb.kay); if (sivaK.length > 400) sivaK = sivaK.slice(-200);
      for (const p of kb.kay.length ? [p0, dikenAt(kasaDuzle(dikenAt(kb.p), aciklikMi))] : [p0]) {
        const o = olc(p), serbest = serbestKolon(p, kolonlar), ks = serbest.reduce((t, q) => t + q.alan, 0);
        const f = m.A === null ? [0] : [o.alan, o.alan - ks, o.alan + kolonGirinti(iz, p)].map((v) => Math.abs(v - m.A)), fark = Math.min(...f) / (m.A || 1), acik = acikKenar(iz, p, maske);
        const c = { p, alan: o.alan, cevre: o.cevre, serbest, fark, maske, acik, kol: ks, r: bol, tohum: s };
        if (!kaba || fark < kaba.fark) kaba = c;
        const uygun = fark <= 0.03 || Math.min(...f) <= 0.05;
        if (uygun && (!en || (acik < 5 && en.acik >= 5) || (fark < en.fark - 0.002 && (acik < 5 || en.acik >= 5)))) { en = c; iz.boya(c.r, m.no); }
      }
    }
    if (!kaba && m.A) m.isin = isinOlc(iz, ax, ay, m.A); // sınırı kapanmayan mahal: karşılıklı duvar aralığı
    m.iz = en; m.kaba = kaba; if (m.A === null && en) m.A = Math.round((en.alan - en.kol) * 100) / 100;
    if (!en && kaba && kaba.fark < 0.35) { const r = iz.tasir(kaba.tohum[0], kaba.tohum[1], kaba.maske, 4e6); if (r) iz.boya(r, m.no); } // ölçüsü tutmasa da boşluklar doğru mahalle bağlansın
  }
  // --- merdiven evi: merdiven çizgileri engel sayılmadan taşan bölgenin duvarları, içindeki mahallerin duvarları düşülerek
  sonuc.merdiven = [];
  if (!pf.cati) for (const t of merdivenYazi) {
    const [mx, my] = orta(t, b), bolge = (z) => z && (z.iz || z.kaba)?.p; let q = null, sd = null, dolu = false, enKucuk = Infinity;
    const bosNokta = [...mahal, ...adsiz.map((a) => ({ S: a.t.S, t: a.t }))].filter((m) => /ASANSOR|SAFT|^H\.?B/.test(m.S)).map((m) => orta(m.t, b)).map(([x, y]) => [iz.cx(x), iz.cy(y)]);
    for (const M of [K0 | B.ham | B.ek, K0 | B.ham | B.ek | B.diger]) { // asansör/galeri boşluğuna taşan bölge kabul edilmez
      sd = iz.bos(iz.cx(mx), iz.cy(my), M); if (!sd) continue; const s0 = sd;
      if (sonuc.merdiven.some((k) => noktaIcinde(k.p, s0[0], s0[1])) || mahal.some((m) => !(BOSLUK.test(m.S) && !m.dos) && bolge(m) && noktaIcinde(bolge(m), s0[0], s0[1]))) { dolu = true; break; } // zaten sayıldı
      const r = iz.tasir(sd[0], sd[1], M, 3e6); if (!r || r.say < 4e4 || r.say >= enKucuk || bosNokta.some(([x, y]) => iz.damga[y * iz.w + x] === r.no)) continue; let k = iz.kontur(r, M); if (!k) continue; if (yarikVar(dikenAt(k))) { const y = iz.yumusat(r); if (y) k = iz.kontur(y, M) || k; }
      q = k; enKucuk = r.say; // en dar bölge: merdiven ve bağlı olduğu hol
    }
    if (dolu) continue; if (!q) { (sonuc.merdivenYok ??= []).push(t); continue; }
    q = dikenAt(kasaDuzle(dikenAt(q), aciklikMi)); const o = olc(q), ic = mahal.filter((m) => { const z = m.iz || m.kaba; if (!z || (BOSLUK.test(m.S) && !m.dos)) return false; const [x, y] = orta(m.t, b); return noktaIcinde(q, iz.cx(x), iz.cy(y)); });
    const dv = (z) => z.cevre - z.acik / 100; sonuc.merdiven.push({ p: q, t, cevre: o.cevre, duvar: o.cevre - acikKenar(iz, q) / 100, ic: ic.map((m) => m.no), icDuvar: ic.reduce((s2, m) => s2 + dv(m.iz || m.kaba), 0) });
  }
  // daraltılan pencere bir mahalli kesmiş olabilir: o zaman geniş pencereyle baştan
  if (daraldi && mahal.some((m) => !m.kaba && !(m.dos === undefined && m.duv === undefined && BOSLUK.test(m.S))) && kenarDolu(iz)) return planOku(pf, yaziHepsi, primsHepsi, b, esya, true);
  if (iz) yanlar(iz, ac.aciklik, mahal);
  duvarlar(iz, sonuc, b);
  sonuc.etiketsizPen = etiketsizPencere(primsHepsi, ac, b);
  return sonuc;
}
/** Üst üste gidip gelen sıfır genişlikli dikenleri siler (oda içine giren tek çizgi) */
function dikenAt(p) {
  p = [...p]; for (let i = 0, g = 0; i < p.length && p.length > 4 && g < 1e4; g++) {
    const n = p.length, a = p[(i + n - 1) % n], q = p[i], c = p[(i + 1) % n], ux = q[0] - a[0], uy = q[1] - a[1], vx = c[0] - q[0], vy = c[1] - q[1], u = Math.hypot(ux, uy), v = Math.hypot(vx, vy);
    if (u < 0.02 || v < 0.02 || Math.abs(ux * vy - uy * vx) < 1e-3 * u * v) { p.splice(i, 1); i = Math.max(0, i - 2); } else i++;
  }
  return p;
}
export const noktaIcinde = (p, x, y) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > y !== p[j][1] > y && x < ((p[j][0] - p[i][0]) * (y - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; };
export const uzaklik = (p, x, y) => { let d = Infinity; for (let i = 0; i < p.length; i++) { const a = p[i], q = p[(i + 1) % p.length], dx = q[0] - a[0], dy = q[1] - a[1], L = dx * dx + dy * dy, t = L ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / L)) : 0; d = Math.min(d, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy)); } return d; };
function serbestKolon(p, kol) { const out = []; for (const k of kol) if (k.pts.every(([x, y]) => noktaIcinde(p, x, y) && uzaklik(p, x, y) > 1.5)) { const o = olc(k.pts); if (o.alan > 0.02 && !out.some((q) => Math.hypot(q.x - k.pts[0][0], q.y - k.pts[0][1]) < 2)) out.push({ ...o, x: k.pts[0][0], y: k.pts[0][1] }); } return out; }
/** Kolonun odaya taşan kısmının alanı (m²): yazılı alan çoğu projede kolon düşülmeden verilir */
function kolonGirinti(iz, p) {
  let t = 0; const n = p.length;
  for (let i = 0; i < n; i++) {
    const a = p[(i + n - 1) % n], q = p[i], r = p[(i + 1) % n], d = p[(i + 2) % n], L = Math.hypot(r[0] - q[0], r[1] - q[1]); if (L < 15) continue;
    const ux = (r[0] - q[0]) / L, uy = (r[1] - q[1]) / L; let say = 0, k = 0;
    for (let f = 0.1; f < 0.95; f += 0.1) { const x = Math.round(q[0] + ux * L * f), y = Math.round(q[1] + uy * L * f); let v = false; for (let e = -1; e <= 1; e++) { const X = x + Math.round(-uy * e), Y = y + Math.round(ux * e); if (X >= 0 && Y >= 0 && X < iz.w && Y < iz.h && iz.g[Y * iz.w + X] & B.kolon) v = true; } say++; if (v) k++; }
    if (k < 0.7 * say) continue;
    const h1 = (q[0] - a[0]) * -uy + (q[1] - a[1]) * ux, h2 = -((d[0] - r[0]) * -uy + (d[1] - r[1]) * ux); // içeri (sola) doğru basamaklar
    const g = [h1, h2].filter((h) => h > 0.5 && h < 60); if (g.length) t += (L * Math.min(...g)) / 1e4;
  }
  return t;
}
/** Duvar/kolon/doğrama çizgisine dayanmayan çevre uzunluğu (cm) */
const acikKenar = (iz, p) => kenarlar(iz, p).reduce((t, k) => t + (k.dolu ? 0 : k.L), 0);
/** Çevrenin ~5 cm'lik parçaları: { x, y, ux, uy, L, dolu } ; dolu = duvar, kolon, sıva ya da doğrama çizgisine dayanıyor */
function kenarlar(iz, p) {
  const out = [], { w, h, g } = iz;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], q = p[(i + 1) % p.length], L = Math.hypot(q[0] - a[0], q[1] - a[1]); if (L < 1e-6) continue; const n = Math.max(1, Math.round(L / 5)), e = L < 30 ? 8 : 6, dolu = new Uint8Array(n);
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n, x = Math.round(a[0] + (q[0] - a[0]) * f), y = Math.round(a[1] + (q[1] - a[1]) * f); for (let dy = -e; dy <= e && !dolu[j]; dy++) for (let dx = -e; dx <= e; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h && g[Y * w + X] & (DUVARLIK | B.siva | B.kisa)) { dolu[j] = 1; break; } } }
    // açık kenarın ucu dik duvara değdiği için dolu görünür: baştaki ve sondaki en çok 10 cm açık sayılır
    if (n > 5) for (const [bas, yon] of [[0, 1], [n - 1, -1]]) { let k = 0; while (k < 3 && dolu[bas + yon * k]) k++; if (k > 0 && k < 3) for (let z = 0; z < k; z++) dolu[bas + yon * z] = 0; }
    for (let j = 0; j < n; j++) { const f = (j + 0.5) / n; out.push({ x: a[0] + (q[0] - a[0]) * f, y: a[1] + (q[1] - a[1]) * f, ux: (q[0] - a[0]) / L, uy: (q[1] - a[1]) / L, L: L / n, dolu: !!dolu[j] }); }
  }
  return out;
}
/** Boşluğun, mahal çevresine duvar olarak girmiş boyu (cm): çevrede olmayan boşluk duvardan düşülemez. o = { cx, cy, ux, uy, w } */
export function cevredeki(iz, z, o) {
  z.parcalar ??= kenarlar(iz, z.p); let t = 0;
  for (const k of z.parcalar) { if (!k.dolu || Math.abs(k.ux * o.uy - k.uy * o.ux) > 0.15) continue; const dx = k.x - o.cx, dy = k.y - o.cy; if (Math.abs(dx * o.ux + dy * o.uy) <= o.w / 2 && Math.abs(-dx * o.uy + dy * o.ux) < 50) t += k.L; }
  return t;
}
/** Oda çevresinin sıva çizgisi çizilmiş oranı */
function sivaOrani(iz, m) {
  if (m.sivaO !== undefined) return m.sivaO; const p = (m.iz || m.kaba)?.p; if (!p) return (m.sivaO = 0); let v = 0, t = 0;
  for (let i = 0; i < p.length; i++) { const a = p[i], q = p[(i + 1) % p.length], L = Math.hypot(q[0] - a[0], q[1] - a[1]); for (let d = 3; d < L; d += 6) { t++; const x = Math.round(a[0] + ((q[0] - a[0]) * d) / L), y = Math.round(a[1] + ((q[1] - a[1]) * d) / L); let s = 0; for (let e = -4; e <= 4 && !s; e++) if (iz.g[(y + e) * iz.w + x] & B.siva || iz.g[y * iz.w + x + e] & B.siva) s = 1; v += s; } }
  return (m.sivaO = t ? v / t : 0);
}
/** Her boşluğun iki yanındaki mahal (yoksa 0) */
function yanlar(iz, ac, mahal) {
  for (const o of ac) if (o.cx !== undefined) {
    // her yanda sırayla rastlanan iki farklı mahal (kapı boşluğu bir mahallin bölgesine katılmış olabilir)
    const yan = [1, -1].map((s) => { const ilk = new Map(), ikinci = new Map(); for (const f of [-0.3, 0, 0.3]) { let a = 0; for (let d = 2; d < 60; d++) { const x = Math.round(o.cx + o.ux * o.w * f - o.uy * s * d), y = Math.round(o.cy + o.uy * o.w * f + o.ux * s * d); if (x < 0 || y < 0 || x >= iz.w || y >= iz.h) break; const v = iz.sahip[y * iz.w + x]; if (!v || v === a) continue; if (!a) { a = v; ilk.set(v, (ilk.get(v) || 0) + 1); } else { ikinci.set(v, (ikinci.get(v) || 0) + 1); break; } } } return [ilk, ikinci].map((m) => [...m].sort((p, q) => q[1] - p[1])[0]?.[0] || 0); });
    o.yan = [yan[0][0], yan[1][0]]; if (o.yan[0] === o.yan[1]) o.yan[1] = yan[0][1] || yan[1][1] || 0;
  }
}

/** Duvar içi hücrelerden kalınlığa göre boy; ayrıca iki mahal arasındaki kapısız geçitler */
function duvarlar(iz, sonuc, b) {
  const { w, h, g, sahip } = iz, E = DUVARLIK | B.diger | B.kisa, n = w * h, kom = dizi('kom', Int32Array, n), st = dizi('st', Int32Array, n), dis = new Set();
  const engel = (i) => (g[i] & E) !== 0; let no = 0; const list = [null];
  // sıva çizgisi açıklık değildir; dış bölge kenardan taşar
  const kos = (tohum, id) => (list[id] = { id, ...iz.parca(tohum, E, kom, id) });
  const kenar = []; for (let x = 0; x < w; x++) kenar.push(x, (h - 1) * w + x); for (let y = 0; y < h; y++) kenar.push(y * w, y * w + w - 1);
  // yapının dışı: çizgiler (sıva ve eksik duvar uzatması dahil, dış merdiven hariç) engel sayılarak kenardan taşırılır
  const disTasir = (M, hedef, id) => iz.doldur(kenar, M, hedef, id);
  disTasir(255 & ~B.merdiven, kom, ++no); list[1] = { id: 1, x0: 0, y0: 0, x1: w - 1, y1: h - 1, say: n, mah: 0 }; dis.add(1);
  for (let i = 0; i < n; i++) if (!kom[i] && !sahip[i] && !(g[i] & E)) kos(i, ++no);
  // hariç hücreler: kolonlar, kapı/pencere boşlukları, 'betonarme perde' yazılı parçalar
  const haric = dizi('haric', Uint8Array, n);
  for (const k of sonuc.kolonlar) { let a = w, c = h, d = 0, e = 0; for (const [x, y] of k.pts) { a = Math.min(a, x); c = Math.min(c, y); d = Math.max(d, x); e = Math.max(e, y); } for (let y = Math.max(0, Math.ceil(c)); y <= Math.min(h - 1, e); y++) for (let x = Math.max(0, Math.ceil(a)); x <= Math.min(w - 1, d); x++) if (noktaIcinde(k.pts, x, y)) haric[y * w + x] = 1; }
  for (const o of sonuc.aciklik) if (o.cx !== undefined) {
    if (Math.abs(o.ux * o.uy) < 1e-4) { const X = Math.abs(o.ux) > 0.5 ? o.w / 2 : 25, Y = Math.abs(o.ux) > 0.5 ? 25 : o.w / 2, x1 = Math.min(w - 1, Math.round(o.cx + X)); for (let y = Math.max(0, Math.round(o.cy - Y)); y <= Math.min(h - 1, Math.round(o.cy + Y)); y++) haric.fill(1, y * w + Math.max(0, Math.round(o.cx - X)), y * w + x1 + 1); continue; }
    for (let u = -o.w / 2; u <= o.w / 2; u += 0.5) for (let v = -25; v <= 25; v += 0.5) { const x = Math.round(o.cx + o.ux * u - o.uy * v), y = Math.round(o.cy + o.uy * u + o.ux * v); if (x >= 0 && y >= 0 && x < w && y < h) haric[y * w + x] = 1; }
  }
  const perde = new Set(); for (const t of sonuc.etiket.perde) { const [ox, oy] = orta(t, b), s = iz.bos(iz.cx(ox), iz.cy(oy), E, 20); if (s) { const k = kom[s[1] * w + s[0]]; if (list[k] && !dis.has(k)) perde.add(k); } }
  sonuc.perdeParca = perde.size;
  const acikMah = new Set(sonuc.mahal.filter((m) => ACIK_MAHAL.test(m.S)).map((m) => m.no));
  // duvar içi olabilecek hücreler; sonraki adımlar yalnız bunları gezer
  const uy = dizi('uy', Uint8Array, n); let nU = 0; for (let i = 0; i < n; i++) if (kom[i] > 1 && !haric[i] && !perde.has(kom[i])) { uy[i] = 1; st[nU++] = i; } const U = st.slice(0, nU);
  const komsu = (i, adim, sinir) => { for (let d = 1, j = i; d < 20; d++) { j += adim; if (j < 0 || j >= n || (sinir && ((j / w) | 0) !== ((i / w) | 0))) return -1; if (sahip[j]) return sahip[j]; if (kom[j] === 1) return -1; } return 0; }; // yüzle sıva çizgisi arasındaki ince boşluk atlanır
  // --- geçitler: iki mahal arasında, iki ucu dik çizgiyle kapalı, yüzünde sıva çizgisi olmayan ve kolon/kapı olmayan parça
  if (sonuc.sivaVar) for (const k of list) if (k && k.id > 1 && !k.mah && !perde.has(k.id)) {
    const bw = k.x1 - k.x0 + 2, bh = k.y1 - k.y0 + 2, kal = Math.min(bw, bh), uz = Math.max(bw, bh); if (kal < 5 || kal > 45 || uz < 60 || uz > 450 || k.say < 0.95 * (bw - 1) * (bh - 1)) continue;
    let hr = 0; for (let y = k.y0; y <= k.y1; y += 2) for (let x = k.x0; x <= k.x1; x += 2) hr += haric[y * w + x] ? 4 : 0; if (hr > 0.3 * k.say) continue;
    const yatay = bw >= bh, yuz = [0, 0], sah = [new Map(), new Map()]; let ornek = 0;
    for (let t = 4; t < uz - 4; t += 4) { ornek++; [-1, 1].forEach((s, q) => { let sv = 0, o = 0; for (let d = 0; d < 14; d++) { const x = yatay ? k.x0 + t : (s < 0 ? k.x0 - 1 - d : k.x1 + 1 + d), y = yatay ? (s < 0 ? k.y0 - 1 - d : k.y1 + 1 + d) : k.y0 + t; if (x < 0 || y < 0 || x >= w || y >= h) break; const i = y * w + x; if (g[i] & B.siva) sv = 1; if (sahip[i]) { o = sahip[i]; break; } } yuz[q] += sv; if (o) sah[q].set(o, (sah[q].get(o) || 0) + 1); }); }
    const m = sah.map((q) => [...q].sort((p, r) => r[1] - p[1])[0]?.[0] || 0);
    if (yuz[0] < 0.15 * ornek && yuz[1] < 0.15 * ornek && m[0] && m[1] && m[0] !== m[1] && !acikMah.has(m[0]) && !acikMah.has(m[1]) && m.every((q) => sivaOrani(iz, sonuc.mahal[q - 1]) > 0.25)) sonuc.gecit.push({ en: uz, kal, m, kutu: [k.x0, k.y0, k.x1, k.y1], id: k.id });
  }
  const gec = new Set(sonuc.gecit.map((q) => q.id)); if (gec.size) for (let z = 0; z < nU; z++) if (gec.has(kom[U[z]])) uy[U[z]] = 0;
  // --- kalınlığa göre boy
  const boy = new Map(), kalH = dizi('kalH', Uint8Array, n), disH = dizi('disH', Uint8Array, n); const ekle = (t, d, v) => { const q = (d ? 'dis|' : 'ic|') + t; boy.set(q, (boy.get(q) || 0) + v); };
  const uzun = (j, adim, t) => { let k = 1; for (let q = j + adim; q >= 0 && q < n && !(g[q] & E); q += adim) if (++k > t) return true; for (let q = j - adim; q >= 0 && q < n && !(g[q] & E); q -= adim) if (++k > t) return true; return false; };
  // iki yüzü de duvar/kolon/doğrama çizgisi olmalı (mobilya, tefriş çizgileri duvar sayılmaz); katmanı hiç tanınmayan çizimde her çizgi olur
  const yuzBit = sonuc.duvarCizgi > 40 ? DUVARLIK | B.kisa : E;
  const isle = (i, adim, t, dik) => { const y0 = i - adim, y1 = i + t * adim; if (y0 >= 0 && !(g[y0] & yuzBit) || y1 < n && !(g[y1] & yuzBit)) return; let u = 0, k = 0; for (let q = 0, j = i; q < t; q++, j += adim) { if (uy[j]) u++; if (uzun(j, dik, t)) k++; } if (u < 0.6 * t || k < 0.5 * t) return; const sinir = adim === 1, a = komsu(i, -adim, sinir), c = komsu(i + (t - 1) * adim, adim, sinir), d = a === -1 || c === -1 || acikMah.has(a) || acikMah.has(c); if (sonuc.cati && !(a > 0 || c > 0)) return; /* çatı planında parapet ve çatı çizgisi duvar değildir */ ekle(t + 1, d, 1); for (let q = 0, j = i; q < t; q++, j += adim) { kalH[j] = t + 1; disH[j] = d ? 1 : 0; } };
  // kesit: iki duvar çizgisi arasında 6-44 cm; her kesit ilk uygun hücresinde bir kez işlenir
  for (const [adim, dik] of [[1, w], [w, 1]]) for (let z = 0; z < nU; z++) {
    const i = U[z]; if (!uy[i] || uy[i - adim]) continue; let a = i, b = i, ilk = true;
    while (a - adim >= 0 && !(g[a - adim] & E) && i - a <= 45 * adim) { a -= adim; if (uy[a]) { ilk = false; break; } } if (!ilk) continue;
    while (b + adim < n && !(g[b + adim] & E) && b - a <= 45 * adim) b += adim;
    const t = (b - a) / adim + 1; if (t >= 6 && t <= 44) isle(a, adim, t, dik);
  }
  // köşe ve T birleşimleri: hiçbir doğrultuda ince olmayan küçük parça, komşu duvara (dış duvar öncelikli) orta çizgi boyu olarak eklenir
  const gz = dizi('gz', Uint8Array, n);
  for (let z = 0; z < nU; z++) {
    const i0 = U[z];
    if (kalH[i0] || gz[i0] || !uy[i0]) continue;
    let m = 0, x0 = w, x1 = 0, y0 = h, y1 = 0; const kmu = new Map(); gz[i0] = 1; st[m++] = i0; let bas = 0;
    while (bas < m && m < 6000) { const i = st[bas++], y = (i / w) | 0, x = i - y * w; if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; for (let yon = 0; yon < 4; yon++) { const j = yon === 0 ? i + 1 : yon === 1 ? i - 1 : yon === 2 ? i + w : i - w; if (j < 0 || j >= n || g[j] & E) continue; if (kalH[j]) { const k = (disH[j] ? 1000 : 0) + kalH[j]; kmu.set(k, (kmu.get(k) || 0) + 1); } else if (!gz[j] && uy[j]) { gz[j] = 1; st[m++] = j; } } }
    if (!kmu.size || x1 - x0 > 60 || y1 - y0 > 60 || m < 9) continue;
    const [k] = [...kmu].sort((p, q) => (q[0] >= 1000) - (p[0] >= 1000) || q[1] - p[1])[0], t = k % 1000; ekle(t, k >= 1000, ((x1 - x0 + 2) * (y1 - y0 + 2)) * (m / ((x1 - x0 + 1) * (y1 - y0 + 1))) / t);
  }
  sonuc.boy = boy;
  // balkon/terasın açık (korkuluk/parapet) kenarı: sıvasız ve hemen ötesi yapının dışı
  for (const m of sonuc.mahal) if (ACIK_MAHAL.test(m.S)) {
    const z = m.iz || m.kaba; if (!z) continue; const k = { acik: 0, bina: 0, yanDis: 0, yanBalkon: 0 };
    z.p.forEach((q, i) => {
      const r = z.p[(i + 1) % z.p.length], L = Math.hypot(r[0] - q[0], r[1] - q[1]); if (L < 1) return; const ux = (r[0] - q[0]) / L, uy = (r[1] - q[1]) / L, N = Math.max(1, Math.round(L / 6));
      for (let a = 0; a < N; a++) { const x = q[0] + ux * L * ((a + 0.5) / N), y = q[1] + uy * L * ((a + 0.5) / N); let sv = false, t = 'bina';
        for (let e = -4; e <= 60; e++) { const X = Math.round(x + uy * e), Y = Math.round(y - ux * e); if (X < 0 || Y < 0 || X >= w || Y >= h) { t = 'dis'; break; } const j = Y * w + X; if (e <= 4 && g[j] & B.siva) sv = true; if (e < 1) continue; if (kom[j] === 1) { t = sonuc.sivaVar ? (sv ? 'yanDis' : 'acik') : e >= 14 ? 'yanDis' : 'acik'; break; } if (sahip[j] && sahip[j] !== m.no) { t = acikMah.has(sahip[j]) ? 'yanBalkon' : 'bina'; break; } }
        k[t === 'dis' ? 'acik' : t] += L / N; }
    });
    z.kenar = k; z.acikKenar = k.acik;
  }
  // yapının dış hattı (balkonlar dahil)
  const en = sonuc.mahal.filter((m) => m.iz && !ACIK_MAHAL.test(m.S)).sort((p, q) => q.A - p.A)[0];
  // dışarısı olmayan en büyük parça; 40 cm'den ince uzantılar (aks çizgileri) atılır
  const hat = (disi, id) => { const q = iz.kabaKontur(disi, id); return q && dikenAt(q); };
  if (en) {
    sonuc.disHat = hat(kom, 1); const f = (q) => (q ? Math.abs(olc(q).alan - sonuc.brut) / sonuc.brut : 1);
    if (sonuc.brut && f(sonuc.disHat) > 0.03) { gz.fill(0); disTasir(255 & ~B.merdiven & ~B.diger, gz, 1); const q = hat(gz, 1); if (f(q) < f(sonuc.disHat)) sonuc.disHat = q; } // saçak izdüşümü gibi duvar olmayan çizgiler
    sonuc.disFark = sonuc.brut ? f(sonuc.disHat) : null;
  }
  // boşluğun bulunduğu duvar: iki yanındaki parçanın kalınlığı
  for (const o of sonuc.aciklik) if (o.cx !== undefined) {
    const say = new Map(); for (const s of [-1, 1]) for (let u = 4; u < 45; u += 3) for (let v = -14; v <= 14; v += 2) { const x = Math.round(o.cx + s * o.ux * (o.w / 2 + u) - o.uy * v), y = Math.round(o.cy + s * o.uy * (o.w / 2 + u) + o.ux * v); if (x < 0 || y < 0 || x >= w || y >= h) continue; const t = kalH[y * w + x]; if (t) say.set(t, (say.get(t) || 0) + 1); }
    o.kal = [...say].sort((p, q) => q[1] - p[1])[0]?.[0] || null;
    // dışa bakıyor mu: bir yanında ilk boş hücre yapının dışı mı (şaft ve aydınlık iç sayılır)
    o.cephe = [1, -1].some((s) => { for (let d = 3; d < 90; d++) { const x = Math.round(o.cx - o.uy * s * d), y = Math.round(o.cy + o.ux * s * d); if (x < 0 || y < 0 || x >= w || y >= h || kom[y * w + x] === 1) return true; const i = y * w + x; if (sahip[i]) return false; } return false; });
    o.dis = o.cephe || o.yan.some((q) => acikMah.has(q));
  }
}

/** Küçük blok yerleşimleri (duş teknesi, dolap, klozet...) katmanı duvar bile olsa duvar değildir. Her prim için yerleşimin boyutuna bakar. */
export function esyaIsaretle(flat, b) {
  const k = new Map(), n = new Map(), sira = new Map(), kutu = new Map();
  for (const i of flat.inserts) { const y = i.src ? i.src + '/' + i.name : i.name; k.set(y, (k.get(y) || 0) + 1); }
  for (const p of flat.prims) if (p.src) n.set(p.src, (n.get(p.src) || 0) + 1);
  const grup = new Array(flat.prims.length);
  flat.prims.forEach((p, i) => {
    if (!p.src) return; const N = n.get(p.src), K = k.get(p.src) || 1, s = sira.get(p.src) || 0; sira.set(p.src, s + 1);
    const g = p.src + '#' + (N % K ? 0 : Math.floor(s / (N / K))); let q = kutu.get(g); if (!q) kutu.set(g, q = { a: Infinity, b: Infinity, c: -Infinity, d: -Infinity, kapi: false }); grup[i] = q;
    const s2 = p.t === 'L' ? [[p.x1, p.y1], [p.x2, p.y2]] : p.t === 'P' ? p.pts : null; if (!s2) return;
    for (const [x, y] of s2) { if (x < q.a) q.a = x; if (x > q.c) q.c = x; if (y < q.b) q.b = y; if (y > q.d) q.d = y; }
    const sn = katmanSinifi(p.layer); if (sn === 'aciklik' || sn === 'kolon') q.kapi = true;
  });
  const out = new Set(); flat.prims.forEach((p, i) => { const q = grup[i]; if (!q || q.kapi) return; const w = (q.c - q.a) / b, h = (q.d - q.b) / b; if (w < 230 && h < 230 && w > 15 && h > 15) out.add(p); }); return out;
}

/** Pencere katmanında çizilmiş ama yanında ölçü etiketi olmayan pencereler */
function etiketsizPencere(prims, ac, b) {
  const l = []; for (const p of prims) if (p.t === 'L' && /PENCERE|WINDOW/.test(sade(p.layer)) && katmanSinifi(p.layer) === 'aciklik') { const L = Math.hypot(p.x2 - p.x1, p.y2 - p.y1) / b; if (L < 40) continue; const x = (p.x1 + p.x2) / 2, y = (p.y1 + p.y2) / 2; if (!ac.aciklik.some((o) => (o.x === undefined ? Math.hypot(o.t.x - x, o.t.y - y) < (o.w + 60) * b : Math.hypot(o.x - x, o.y - y) < (o.w / 2 + 30) * b))) l.push({ x, y, L }); }
  const g = []; for (const q of l) { const o = g.find((r) => Math.hypot(r.x - q.x, r.y - q.y) < 45 * b); if (o) { o.n++; o.L = Math.max(o.L, q.L); } else g.push({ ...q, n: 1 }); } return g.filter((q) => q.n > 1);
}
/** Alanı yazılmamış mahallin çizimden ölçülen alanı (m²) ve sınırı; kapalı değilse null */
export function alanOlc(iz, t, b) {
  const [x, y] = orta(t, b);
  for (const maske of [DUVARLIK | B.siva | B.kisa, 255 & ~B.merdiven]) { const s = iz.bos(iz.cx(x), iz.cy(y), maske); if (!s) continue; const r = iz.tasir(s[0], s[1], maske, 2e6); if (!r || r.say < 2500) continue; const p = iz.kontur(r, maske); if (p) return { p, ...olc(p) }; } return null;
}

/** Pencerenin kenarına (20 cm) duvar benzeri çizgi değiyor mu */
function kenarDolu(iz) { const { w, h, g } = iz, m = B.duvar | B.kolon | B.aciklik; for (let k = 0; k < 20; k++) { for (let x = 0; x < w; x++) if (g[k * w + x] & m || g[(h - 1 - k) * w + x] & m) return true; for (let y = 0; y < h; y++) if (g[y * w + k] & m || g[y * w + w - 1 - k] & m) return true; } return false; }

/** Yazı yerinden dört yöne ilk duvar çizgisine kadar ölçer; kesin aralık + yazılı alandan dikdörtgen çevre. -> { en, boy, cevre (cm) } ya da null */
function isinOlc(iz, ax, ay, A) {
  const { w, h, g } = iz, M = DUVARLIK | B.siva | B.kisa | B.ham, cx = iz.cx(ax), cy = iz.cy(ay);
  const git = (x, y, dx, dy) => { for (let k = 0; k < 3000; k++) { const X = x + dx * k, Y = y + dy * k; if (X < 0 || Y < 0 || X >= w || Y >= h) return null; if (g[Y * w + X] & M) return k; } return null; };
  const ara = (dx, dy) => { const l = []; for (let o = -40; o <= 40; o += 10) { const x = cx + dy * o, y = cy + dx * o, a = git(x, y, dx, dy), c = git(x, y, -dx, -dy); if (a !== null && c !== null && a + c > 60) l.push(a + c); } return medyan(l); };
  const d = [ara(1, 0), ara(0, 1)].filter((q) => q !== null).sort((p, q) => p - q); if (!d.length) return null;
  const en = d[0], boy = d[1] && Math.abs((d[0] * d[1]) / 1e4 - A) < 0.1 * A ? d[1] : (A * 1e4) / en; return boy > 12 * en ? null : { en, boy, cevre: 2 * (en + boy) };
}
