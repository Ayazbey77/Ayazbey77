/**
 * Statik kalıp planlarından BETON ve KALIP metrajı.
 * Kalıp planı, kolon düşey açılımı, kiriş açılımı ve temel planı paftaBul() ile bulunur.
 * Her kat planı metreye çevrilip dikdörtgen ızgaraya bölünür; her hücre tek bir elemana aittir
 * (kolon/perde > çevre perdesi > kiriş > döşeme/boşluk/merdiven), böylece çift sayım olmaz.
 */
import { paftaBul, paftaPrims } from './paftalar.js';
import { yuv, tr, kutuAl, alan, icinde, eksenParalel, birlestir, koordinatlar, enYakin, formulKur } from './geometri.js';

const AD = String.raw`[A-ZÇĞİÖŞÜ]{1,4}-?\d+[A-Z]?`;
const RE_AD = new RegExp(`^(${AD})$`), RE_ADOLCU = new RegExp(`^(${AD})(?:\\s*\\(\\s*(\\d+)\\s*/\\s*(\\d+)\\s*\\)|\\s+(\\d{2,3})\\s*/\\s*(\\d{2,3}))$`), RE_OLCU = /^\(\s*(\d+)\s*\/\s*(\d+)\s*\)$/;
const RE_ADBAS = new RegExp(`^${AD}(\\s*\\(|$)`);
const RE_ADCAP = new RegExp(`^(${AD})\\s*\\(\\s*[Øø∅Φ]\\s*(\\d{2,3})\\s*\\)$`);
const RE_DOS = /^(D[A-ZÇĞİÖŞÜ]?-?\d+)(?:\s+(.*))?$/, RE_KAL = /^(?:[dh]\s*=\s*)?(\d{1,2})\s*cm$|^[dh]\s*=\s*(\d{1,2})$/i;
const RE_DISI = /AXIS|AKS|DIM|OLCU|ÖLÇ|ölç|REBAR|DONAT|SECTION|KESIT|KESİT|LGP|MATERIAL|TABLE|HIDDEN/i;
const RE_BOSLUK = /ASANS|BO[ŞS]LUK|GALER|[ŞS]AFT|BACA/i;
const R = (t) => t.s.toLocaleUpperCase('tr');

/** Paftayı metreye çevirir (k: çizim birimi / metre) */
function yerel(pr, X, Y, k) {
  const fx = (x) => (x - X) / k, fy = (y) => (y - Y) / k;
  const T = [], S = [], P = [], C = [];
  for (const p of pr) {
    if (p.t === 'T') T.push({ s: p.s.trim(), x: fx(p.x), y: fy(p.y), h: p.h / k, rot: ((p.rot % 360) + 360) % 360, layer: p.layer });
    else if (p.t === 'L') S.push([fx(p.x1), fy(p.y1), fx(p.x2), fy(p.y2), p.layer]);
    else if (p.t === 'P') {
      const pts = p.pts.map(([x, y]) => [fx(x), fy(y)]);
      let kapali = p.closed;
      if (pts.length > 3 && Math.hypot(pts[0][0] - pts.at(-1)[0], pts[0][1] - pts.at(-1)[1]) < 0.003) { pts.pop(); kapali = true; }
      P.push({ pts, kapali, layer: p.layer });
      for (let i = 0; i + 1 < pts.length + (kapali ? 1 : 0); i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; S.push([a[0], a[1], b[0], b[1], p.layer]); }
    } else if (p.t === 'C') C.push({ x: fx(p.x), y: fy(p.y), r: p.r / k });
  }
  return { T, S, P, C };
}
/** Yazı orta noktası */
const merkez = (t) => {
  const a = (t.rot * Math.PI) / 180, w = 0.3 * t.h * t.s.length, h = t.h / 2;
  return [t.x + Math.cos(a) * w - Math.sin(a) * h, t.y + Math.sin(a) * w + Math.cos(a) * h];
};
/** Ad yazısının altındaki (aynı açıda) ek yazı */
function altYazi(T, t, re) {
  const a = (t.rot * Math.PI) / 180;
  let en = null, ed = Infinity;
  for (const u of T) {
    if (u === t || Math.abs(u.rot - t.rot) > 2 || !re.test(u.s)) continue;
    const dx = u.x - t.x, dy = u.y - t.y, boy = dx * Math.cos(a) + dy * Math.sin(a), dik = -dx * Math.sin(a) + dy * Math.cos(a);
    if (dik < 0.3 * t.h && dik > -2.6 * t.h && Math.abs(boy) < 4 * t.h && Math.hypot(boy, dik) < ed) { ed = Math.hypot(boy, dik); en = u; }
  }
  return en;
}
/** Planın çizim birimi / metre oranı: "(a/b)" cm yazıları ile kapalı dış çizgilerin kenarlarından */
function olcekBul(pr) {
  const T = pr.filter((p) => p.t === 'T'), P = pr.filter((p) => p.t === 'P' && p.pts.length >= 4).map((p) => kutuAl(p.pts));
  const oy = new Map();
  for (const t of T) {
    const e = t.s.match(/\((\d+)\s*\/\s*(\d+)\)/) ?? t.s.match(RE_ADOLCU), m = e && (e[1] && /^\d+$/.test(e[1]) ? e : [e[0], e[2] ?? e[4], e[3] ?? e[5]]); if (!m || !t.h) continue;
    const u = Math.max(+m[1], +m[2]) / 100, q = Math.min(+m[1], +m[2]) / 100;
    for (const b of P) {
      const w = b[2] - b[0], h = b[3] - b[1], U = Math.max(w, h), Q = Math.min(w, h), k = U / u;
      if (k < 0.05 || Math.abs(Q / q - k) > 0.02 * k) continue;
      if (Math.hypot((b[0] + b[2]) / 2 - t.x, (b[1] + b[3]) / 2 - t.y) > U + 8 * t.h) continue;
      for (const s of [1, 2, 4, 5, 10, 20, 50, 100, 1000, 0.5]) if (Math.abs(k - s) < 0.02 * s) oy.set(s, (oy.get(s) || 0) + 1);
    }
  }
  return [...oy].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/* ------------------------------------------------------------------ kat planı */
function katOku(flat, pf, kirisAc = new Map()) {
  const pr = paftaPrims(flat, pf), k = olcekBul(pr);
  if (!k) return null;
  const [X, Y] = pf.kutu;
  const { T, S, P, C } = yerel(pr, X, Y, k);
  const K = { pf, k, X, Y, T, sutunlar: [], duvarlar: [], kirisler: [], etiketler: [], notlar: [] };
  const genis = (pf.kutu[2] - X) / k, yuk = (pf.kutu[3] - Y) / k;

  // --- döşeme etiketleri
  for (const t of T) {
    const m = t.s.match(RE_DOS); if (!m) continue;
    let d = null;
    const km = (m[2] || '').match(RE_KAL) || (m[2] || '').match(/(?:^|\s)[dh]\s*=\s*(\d{1,2})(?!\d)/i) || altYazi(T, t, RE_KAL)?.s.match(RE_KAL);
    if (km) d = +(km[1] || km[2]) / 100;
    const [cx, cy] = merkez(t);
    K.etiketler.push({ ad: m[1], d, x: cx, y: cy, h: t.h, nervur: /\d\s*\+\s*\d{2}/.test(m[2] || '') });
  }
  // --- ad + ölçü yazıları
  const adlar = [];
  for (const t of T) {
    let m = t.s.match(RE_ADCAP);
    if (m) { adlar.push({ ad: m[1], b: null, h: null, cap: +m[2] / 100, t, ot: t }); continue; }
    m = t.s.match(RE_ADOLCU);
    if (m) { adlar.push({ ad: m[1], b: +(m[2] ?? m[4]) / 100, h: +(m[3] ?? m[5]) / 100, t, ot: t }); continue; }
    m = t.s.match(RE_AD);
    if (!m || RE_DOS.test(t.s)) continue;
    const o = altYazi(T, t, RE_OLCU), om = o && o.s.match(RE_OLCU);
    adlar.push({ ad: m[1], b: om ? +om[1] / 100 : null, h: om ? +om[2] / 100 : null, t, ot: o || t });
  }
  // --- kolon / perde dış çizgileri
  const kapali = P.filter((p) => p.kapali && p.pts.length >= 4).map((p) => ({ ...p, bb: kutuAl(p.pts), A: alan(p.pts) }))
    .filter((p) => p.A > 0.02 && p.A < 0.25 * genis * yuk && eksenParalel(p.pts));
  const uzaklik = (a, p) => Math.min(...[a.t, a.ot].map((t) => { const [x, y] = merkez(t); return Math.hypot(Math.max(p.bb[0] - x, 0, x - p.bb[2]), Math.max(p.bb[1] - y, 0, y - p.bb[3])); }));
  const ciftler = [];
  for (const a of adlar) if (a.b) for (const p of kapali) {
    const w = p.bb[2] - p.bb[0], h = p.bb[3] - p.bb[1];
    if (Math.abs(Math.max(w, h) - Math.max(a.b, a.h)) > 0.012 || Math.abs(Math.min(w, h) - Math.min(a.b, a.h)) > 0.012 || p.pts.length > 5) continue;
    const u = uzaklik(a, p); if (u < 1.0) ciftler.push([u, a, p]);
  }
  ciftler.sort((p, q) => p[0] - q[0]);
  const alinan = new Set(), kullanilan = new Set();
  for (const [, a, p] of ciftler) if (!alinan.has(a) && !kullanilan.has(p)) { alinan.add(a); kullanilan.add(p); K.sutunlar.push({ ...a, p, tutuyor: true }); }
  const kolonKatman = new Set(K.sutunlar.map((s) => s.p.layer));
  // yazılı ölçüsü tutmayan/olmayan düşey elemanlar (çekirdek perde vb.): aynı katmandaki kalan dış çizgiler
  for (const p of kapali) {
    if (kullanilan.has(p) || !kolonKatman.has(p.layer)) continue;
    const ad = adlar.filter((a) => !alinan.has(a)).map((a) => [uzaklik(a, p), a]).sort((x, y) => x[0] - y[0])[0];
    if (ad && ad[0] < 0.6) { alinan.add(ad[1]); K.sutunlar.push({ ...ad[1], p, tutuyor: !ad[1].b }); }
    else K.sutunlar.push({ ad: `adsız-${tr(p.bb[0])};${tr(p.bb[1])}`, b: null, h: null, p, tutuyor: false, adsiz: true });
    kullanilan.add(p);
  }
  // --- dairesel kolonlar: çap yazısı + aynı çapta daire (ızgarada çevre karesi olarak yer tutar)
  for (const a of adlar) {
    if (alinan.has(a) || !a.cap) continue;
    const [x, y] = merkez(a.t), r = a.cap / 2;
    const c = C.filter((q) => Math.abs(2 * q.r - a.cap) < 0.012 && Math.hypot(q.x - x, q.y - y) < a.cap + 1).sort((p, q) => Math.hypot(p.x - x, p.y - y) - Math.hypot(q.x - x, q.y - y))[0];
    if (!c) continue;
    const pts = [[c.x - r, c.y - r], [c.x + r, c.y - r], [c.x + r, c.y + r], [c.x - r, c.y + r]];
    alinan.add(a); K.sutunlar.push({ ...a, p: { pts, bb: kutuAl(pts), A: Math.PI * r * r }, tutuyor: true, daire: true });
  }
  // --- eğik yerleştirilmiş kolonlar: kolon katmanındaki döndürülmüş dikdörtgenler
  for (const p of P) {
    if (!p.kapali || p.pts.length !== 4 || eksenParalel(p.pts) || !kolonKatman.has(p.layer)) continue;
    const kenar = p.pts.map((q, i) => Math.hypot(q[0] - p.pts[(i + 1) % 4][0], q[1] - p.pts[(i + 1) % 4][1]));
    const kosegen = [0, 1].map((i) => Math.hypot(p.pts[i][0] - p.pts[i + 2][0], p.pts[i][1] - p.pts[i + 2][1]));
    if (Math.min(...kenar) < 0.15 || Math.abs(kosegen[0] - kosegen[1]) > 0.01) continue;
    const bb = kutuAl(p.pts), olcu = [Math.max(kenar[0], kenar[1]), Math.min(kenar[0], kenar[1])];
    const ad = adlar.filter((a) => !alinan.has(a)).map((a) => [uzaklik(a, { bb }), a]).sort((u, v) => u[0] - v[0])[0];
    const q = { ...p, bb, A: alan(p.pts) };
    if (ad && ad[0] < 0.8) { alinan.add(ad[1]); K.sutunlar.push({ ...ad[1], p: q, egik: olcu, tutuyor: !ad[1].b || (Math.abs(olcu[0] - Math.max(ad[1].b, ad[1].h)) < 0.012 && Math.abs(olcu[1] - Math.min(ad[1].b, ad[1].h)) < 0.012) }); }
    else K.sutunlar.push({ ad: `adsız-${tr(bb[0])};${tr(bb[1])}`, b: null, h: null, p: q, egik: olcu, tutuyor: false, adsiz: true });
  }
  // --- çevre perdeleri: içine adı yazılmış, ölçü yazısı olmayan uzun dörtgenler
  for (const a of adlar) {
    if (alinan.has(a) || a.b) continue;
    const [x, y] = merkez(a.t);
    const p = kapali.filter((q) => !kullanilan.has(q) && icinde(q.pts, x, y)).sort((u, v) => u.A - v.A)[0];
    if (!p) continue;
    const w = p.bb[2] - p.bb[0], h = p.bb[3] - p.bb[1];
    if (Math.max(w, h) / Math.min(w, h) < 3 || Math.min(w, h) > 0.8) continue;
    alinan.add(a); kullanilan.add(p); K.duvarlar.push({ ad: a.ad, p, t: Math.min(w, h), L: Math.max(w, h), yatay: w >= h });
  }
  // --- sınır çizgileri (eksenlere paralel)
  const H = [], V = [];
  // döşeme etiketini çevreleyen küçük kutular sınır çizgisi değildir
  const kutuSeg = new Set();
  for (const p of P) {
    const b = kutuAl(p.pts);
    // pafta çerçevesi de sınır sayılmaz
    if (p.kapali && b[2] - b[0] > 0.85 * genis && b[3] - b[1] > 0.85 * yuk) p.pts.forEach((a) => kutuSeg.add(`${a[0]};${a[1]}`));
    if (p.kapali && b[2] - b[0] < 1.2 && b[3] - b[1] < 1.2 && K.etiketler.some((e) => e.x > b[0] && e.x < b[2] && e.y > b[1] && e.y < b[3])) p.pts.forEach((a) => kutuSeg.add(`${a[0]};${a[1]}`));
  }
  for (const [x1, y1, x2, y2, layer] of S) {
    if (kutuSeg.has(`${x1};${y1}`) && kutuSeg.has(`${x2};${y2}`)) continue;
    if (RE_DISI.test(layer)) continue;
    const boy = Math.hypot(x2 - x1, y2 - y1);
    if (boy < 0.003 || boy > 0.8 * Math.max(genis, yuk)) continue;
    if (Math.abs(y1 - y2) < 0.003) H.push([(y1 + y2) / 2, Math.min(x1, x2), Math.max(x1, x2)]);
    else if (Math.abs(x1 - x2) < 0.003) V.push([(x1 + x2) / 2, Math.min(y1, y2), Math.max(y1, y2)]);
  }
  // basamak çizgileri herhangi bir katmanda olabilir (ölçü katmanı dahil)
  K.basamak = S.map(([x0, y0, x1, y1]) => [Math.min(x0, x1), Math.min(y0, y1), Math.max(x0, x1), Math.max(y0, y1)]).filter(([x0, y0, x1, y1]) => x1 - x0 < 0.003 || y1 - y0 < 0.003);
  // kesiti planda yazmayan kiriş: kendi açılımındaki kesit kullanılır
  for (const a of adlar) {
    const ac = !alinan.has(a) && !a.b && !adlar.some((x) => x.ad === a.ad && x.b && !x.acilimdan) && kirisAc.get(`${katAnahtar(pf)}|${a.ad}`);
    if (ac) Object.assign(a, { b: ac.b, h: ac.h, acilimdan: true });
  }
  kirisBul(K, adlar.filter((a) => !alinan.has(a) && a.b), H, V);
  // ölçüsü okunamayan eleman adları sessizce atlanmaz
  const onek = (ad) => ad.match(/^\D+/)[0];
  const kolOnek = new Set([...K.sutunlar, ...K.duvarlar].filter((e) => !e.adsiz).map((e) => onek(e.ad))), kirOnek = new Set(K.kirisler.map((e) => onek(e.ad)));
  const tanidik = new Set([...K.sutunlar, ...K.duvarlar, ...K.kirisler].map((e) => e.ad));
  const yapi = K.sutunlar.length ? kutuAl(K.sutunlar.flatMap((e) => e.p.pts)) : null; // malzeme tablosu vb. plan dışı yazılar hariç
  K.okunamayan = adlar.filter((a) => !alinan.has(a) && !a.b && !tanidik.has(a.ad) && yapi && a.t.x > yapi[0] - 1.5 && a.t.x < yapi[2] + 1.5 && a.t.y > yapi[1] - 1.5 && a.t.y < yapi[3] + 1.5 && (kolOnek.has(onek(a.ad)) || kirOnek.has(onek(a.ad))))
    .map((a) => ({ ...a, tur: kirOnek.has(onek(a.ad)) ? 'kiris' : 'kolon' }));
  K.asmolen = T.some((t) => RE_NERVUR.test(R(t)));
  // nervür yazısı yoksa yalnız uzun (≥1,6 m) çizgi dizileri diş sayılır (merdiven basamakları karışmasın)
  const enAz = K.asmolen ? 0 : 1.6;
  K.disCizgi = [...seriAyikla(H, K.kirisler.filter((b) => b.yon === 'x'), enAz).map(([c, a, b]) => [(a + b) / 2, c]), ...seriAyikla(V, K.kirisler.filter((b) => b.yon === 'y'), enAz).map(([c, a, b]) => [c, (a + b) / 2])];
  izgara(K, H, V, C, P);
  return K;
}

const RE_NERVUR = /ASMOLEN|NERV|D[İI][ŞS]L[İI] D|KASET|^N\s?\d{1,2}\/\d{2}\b|\b\d{1,2}\s*\+\s*[1-4]\d\b.*|\(\s*\d{1,2}\s*\+\s*\d{2}\s*\)/;
/** Eşit aralıklı (≤0,8 m) en az dört eşit boylu paralel çizgi: nervür/blok çizimidir, döşeme sınırı değildir */
function seriAyikla(seg, kirisler, enAz = 0) {
  const kirisKenari = (s) => kirisler.some((b) => !b.bulunamadi && (Math.abs(s[0] - b.c0) < 0.005 || Math.abs(s[0] - b.c1) < 0.005));
  const grup = new Map();
  for (const s of seg) if (!kirisKenari(s) && s[2] - s[1] >= enAz) { const a = `${s[1].toFixed(2)}|${s[2].toFixed(2)}`; (grup.get(a) || grup.set(a, []).get(a)).push(s); }
  const at = new Set();
  for (const l of grup.values()) {
    l.sort((a, b) => a[0] - b[0]);
    let bas = 0;
    for (let i = 1; i <= l.length; i++) if (i === l.length || l[i][0] - l[i - 1][0] > 0.8) { if (i - bas >= 4) for (let j = bas; j < i; j++) at.add(l[j]); bas = i; }
  }
  for (let i = seg.length - 1; i >= 0; i--) if (at.has(seg[i])) seg.splice(i, 1);
  return [...at];
}
/** Nervürlü döşeme ölçüleri (m): h toplam, t üst plak, bw nervür genişliği, aks nervür aks aralığı */
function nervurOlcu(yazilar) {
  const bul = (re) => { for (const s of yazilar) { const m = s.match(re); if (m) return +m[1] / 100; } return null; };
  const t = bul(/(?:PLAK|\bT|\bHF|\bDF)\s*[=:]\s*(\d{1,2})(?!\d)/), bw = bul(/(?:NERV[ÜU]R(?:\s*GEN[İI][ŞS]L[İI][ĞG][İI])?|\bBW)\s*[=:]\s*(\d{1,2})(?!\d)/);
  const aks = bul(/AKS(?:\s*ARALI[ĞG]I)?\s*[=:]\s*(\d{2,3})/), net = bul(/(?:ASMOLEN|BLOK)\s*(?:GEN[İI][ŞS]L[İI][ĞG][İI])?\s*[=:]\s*(\d{2,3})/);
  return { t, bw, aks: aks ?? (net !== null && bw !== null ? net + bw : null), h: bul(/(?:TOPLAM|\bH|\bD)\s*[=:]\s*(\d{2})(?!\d)/), kaset: yazilar.some((s) => /KASET|[ÇC][İI]FT Y[ÖO]NL/.test(s)) };
}

/* ------------------------------------------------------------------ kirişler */
function kirisBul(K, adlar, H, V) {
  const gruplar = (seg) => {
    const c = koordinatlar(seg.map((s) => s[0])), g = c.map(() => []);
    for (const s of seg) g[enYakin(c, s[0])].push([s[1], s[2]]);
    return { c, ar: g.map((x) => birlestir(x)) };
  };
  const G = { x: gruplar(H), y: gruplar(V) }; // x: yatay kiriş (çizgiler y=sabit)
  const dolu = [...K.sutunlar, ...K.duvarlar].map((s) => s.p);
  const kapaliMi = (yon, c0, c1, g0, g1) => dolu.some((p) => {
    const b = p.bb, [u0, v0, u1, v1] = yon === 'x' ? [b[0], b[1], b[2], b[3]] : [b[1], b[0], b[3], b[2]];
    return u0 < g1 - 0.01 && u1 > g0 + 0.01 && v0 < c1 - 0.01 && v1 > c0 + 0.01;
  });
  const dikVar = (yon, u, c0, c1) => (yon === 'x' ? V : H).some((s) => Math.abs(s[0] - u) < 0.01 && s[1] < c1 + 0.004 && s[2] > c0 - 0.004);
  const aday = [];
  for (const a of adlar) {
    const yon = Math.abs(Math.sin((a.t.rot * Math.PI) / 180)) < 0.02 ? 'x' : Math.abs(Math.cos((a.t.rot * Math.PI) / 180)) < 0.02 ? 'y' : null;
    const b = a.b;
    if (!yon) { K.notlar.push({ tur: 'egikKiris', a }); continue; }
    let en = null;
    for (const t of [a.t, a.ot]) {
      const [mx, my] = merkez(t), u = yon === 'x' ? mx : my, v = yon === 'x' ? my : mx, yarim = 0.3 * t.h * t.s.length;
      const { c, ar } = G[yon];
      for (let i = 0; i < c.length; i++) {
        if (c[i] > v + 0.05 || c[i] < v - b - 0.05) continue;
        const A = ar[i].find(([p, q]) => q > u - yarim && p < u + yarim); if (!A) continue;
        for (let j = i + 1; j < c.length && c[j] - c[i] < b + 0.02; j++) {
          if (Math.abs(c[j] - c[i] - b) > 0.012 || v > c[j] + 0.05) continue;
          const B = ar[j].find(([p, q]) => q > u - yarim && p < u + yarim); if (!B) continue;
          const sapma = Math.abs(v - (c[i] + c[j]) / 2);
          if (!en || sapma < en.sapma) en = { sapma, i, j, u, A, B };
        }
      }
      if (en) break;
    }
    if (!en) { aday.push({ ...a, yon, bulunamadi: true }); continue; }
    const { c, ar } = G[yon], c0 = c[en.i], c1 = c[en.j];
    const uzat = (liste, parca) => {
      const n = liste.indexOf(parca);
      let [p, q] = liste[n];
      for (let m = n + 1; m < liste.length && liste[m][0] - q < 0.7 && !kapaliMi(yon, c0, c1, q, liste[m][0]) && dikVar(yon, q, c0, c1) && dikVar(yon, liste[m][0], c0, c1); m++) q = liste[m][1];
      for (let m = n - 1; m >= 0 && p - liste[m][1] < 0.7 && !kapaliMi(yon, c0, c1, liste[m][1], p) && dikVar(yon, p, c0, c1) && dikVar(yon, liste[m][1], c0, c1); m--) p = liste[m][0];
      return [p, q];
    };
    const A = uzat(ar[en.i], en.A), B = uzat(ar[en.j], en.B);
    let s0 = Math.max(A[0], B[0]), s1 = Math.min(A[1], B[1]);
    // kolon/perde dış çizgileri kiriş kenarıyla aynı doğruda olabilir: şeride giren her düşey eleman kirişi keser
    for (const p of dolu) {
      const q = p.bb, [u0, v0, u1, v1] = yon === 'x' ? q : [q[1], q[0], q[3], q[2]];
      if (v0 > c1 - 0.01 || v1 < c0 + 0.01) continue;
      const om = (u0 + u1) / 2;
      if (om < en.u) s0 = Math.max(s0, u1); else s1 = Math.min(s1, u0);
    }
    aday.push({ ...a, yon, c0, c1, u: en.u, s0, s1 });
  }
  // aynı şeritte iki ad varsa aradaki dik elemandan böl
  const iyi = aday.filter((a) => !a.bulunamadi).sort((p, q) => p.u - q.u);
  for (let i = 0; i < iyi.length; i++) for (let j = i + 1; j < iyi.length; j++) {
    const p = iyi[i], q = iyi[j];
    if (p.yon !== q.yon || Math.abs(p.c0 - q.c0) > 0.01 || p.s1 <= q.s0 + 0.01) continue;
    const orta = (p.u + q.u) / 2, dik = (p.yon === 'x' ? V : H).filter((s) => s[0] > p.u && s[0] < q.u && s[1] < p.c1 + 0.004 && s[2] > p.c0 - 0.004).map((s) => s[0]).sort((a, b) => Math.abs(a - orta) - Math.abs(b - orta))[0];
    if (dik === undefined) { p.cakisik = q.cakisik = true; p.s1 = orta; q.s0 = orta; } else { p.s1 = dik; q.s0 = dik; }
  }
  K.kirisler = aday;
}

/* ------------------------------------------------------------------ ızgara ve yüzler */
function izgara(K, H, V, C, P) {
  const kir = K.kirisler.filter((b) => !b.bulunamadi);
  const rect = (b) => (b.yon === 'x' ? [b.s0, b.c0, b.s1, b.c1] : [b.c0, b.s0, b.c1, b.s1]);
  const vx = [], vy = [];
  for (const s of H) { vy.push(s[0]); vx.push(s[1], s[2]); }
  for (const s of V) { vx.push(s[0]); vy.push(s[1], s[2]); }
  for (const e of [...K.sutunlar, ...K.duvarlar]) for (const [x, y] of e.p.pts) { vx.push(x); vy.push(y); }
  for (const b of kir) { const r = rect(b); vx.push(r[0], r[2]); vy.push(r[1], r[3]); }
  const xs = koordinatlar(vx), ys = koordinatlar(vy);
  xs.unshift(xs[0] - 1); xs.push(xs.at(-1) + 1); ys.unshift(ys[0] - 1); ys.push(ys.at(-1) + 1);
  const nx = xs.length - 1, ny = ys.length - 1, N = nx * ny;
  const tip = new Int8Array(N), kim = new Int32Array(N).fill(-1); // tip: 0 boş, 1 kolon, 2 duvar, 3 kiriş
  const boya = (bb, fn) => {
    const i0 = enYakin(xs, bb[0]), i1 = enYakin(xs, bb[2]), j0 = enYakin(ys, bb[1]), j1 = enYakin(ys, bb[3]);
    for (let j = j0; j < j1; j++) for (let i = i0; i < i1; i++) fn(j * nx + i, (xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2);
  };
  kir.forEach((b, n) => boya(rect(b), (c) => { tip[c] = 3; kim[c] = n; }));
  K.duvarlar.forEach((e, n) => boya(e.p.bb, (c, x, y) => { if (icinde(e.p.pts, x, y)) { tip[c] = 2; kim[c] = n; } }));
  K.sutunlar.forEach((e, n) => boya(e.p.bb, (c, x, y) => { if (icinde(e.p.pts, x, y)) { tip[c] = 1; kim[c] = n; } }));
  // duvar çizgileri: dEn[i sınırı, j hücre], dBoy[i hücre, j sınırı]
  const dEn = new Uint8Array((nx + 1) * ny), dBoy = new Uint8Array(nx * (ny + 1));
  for (const [x, a, b] of V) { const i = enYakin(xs, x); for (let j = enYakin(ys, a); j < enYakin(ys, b); j++) dEn[j * (nx + 1) + i] = 1; }
  for (const [y, a, b] of H) { const j = enYakin(ys, y); for (let i = enYakin(xs, a); i < enYakin(xs, b); i++) dBoy[j * nx + i] = 1; }
  const komsular = (c) => {
    const i = c % nx, j = (c / nx) | 0, o = [];
    if (i > 0) o.push([c - 1, dEn[j * (nx + 1) + i], ys[j + 1] - ys[j], 'y']);
    if (i < nx - 1) o.push([c + 1, dEn[j * (nx + 1) + i + 1], ys[j + 1] - ys[j], 'y']);
    if (j > 0) o.push([c - nx, dBoy[j * nx + i], xs[i + 1] - xs[i], 'x']);
    if (j < ny - 1) o.push([c + nx, dBoy[(j + 1) * nx + i], xs[i + 1] - xs[i], 'x']);
    return o;
  };
  const hA = (c) => (xs[(c % nx) + 1] - xs[c % nx]) * (ys[((c / nx) | 0) + 1] - ys[(c / nx) | 0]);
  const yuz = new Int32Array(N).fill(-1), yuzler = [];
  for (let c0 = 0; c0 < N; c0++) {
    if (tip[c0] || yuz[c0] >= 0) continue;
    const y = { no: yuzler.length, hucre: [c0], A: 0, etiket: [], tur: null, bb: [Infinity, Infinity, -Infinity, -Infinity] };
    yuz[c0] = y.no;
    for (let n = 0; n < y.hucre.length; n++) {
      const c = y.hucre[n], i = c % nx, j = (c / nx) | 0;
      y.A += hA(c);
      y.bb = [Math.min(y.bb[0], xs[i]), Math.min(y.bb[1], ys[j]), Math.max(y.bb[2], xs[i + 1]), Math.max(y.bb[3], ys[j + 1])];
      if (i === 0 || j === 0 || i === nx - 1 || j === ny - 1) y.tur = 'dis';
      for (const [d, duvar] of komsular(c)) if (!duvar && !tip[d] && yuz[d] < 0) { yuz[d] = y.no; y.hucre.push(d); }
    }
    yuzler.push(y);
  }
  const hucreBul = (x, y) => {
    let i = enYakin(xs, x); if (xs[i] > x) i--; let j = enYakin(ys, y); if (ys[j] > y) j--;
    return i >= 0 && j >= 0 && i < nx && j < ny ? j * nx + i : -1;
  };
  for (const e of K.etiketler) {
    const c = hucreBul(e.x, e.y);
    if (c >= 0 && yuz[c] >= 0 && yuzler[yuz[c]].tur !== 'dis') { yuzler[yuz[c]].etiket.push(e); yuzler[yuz[c]].tur = 'doseme'; }
    else K.notlar.push({ tur: 'etiketDisarida', e });
  }
  // kiriş birleşim köşeleri: kenarı kiriş genişliğini aşmayan, en az iki taşıyıcıya değen küçük kare
  for (const y of yuzler) {
    if (y.tur || y.A > 0.5) continue;
    let en = -1, wmax = 0;
    const deg = new Set();
    for (const c of y.hucre) for (const [d, duvar] of komsular(c)) {
      if (!tip[d]) continue;
      deg.add(`${tip[d]};${kim[d]}`);
      if (tip[d] === 3) { wmax = Math.max(wmax, kir[kim[d]].b); if (!duvar && (en < 0 || kir[kim[d]].h > kir[en].h)) en = kim[d]; }
    }
    if (en >= 0 && deg.size >= 2 && Math.max(y.bb[2] - y.bb[0], y.bb[3] - y.bb[1]) <= wmax + 0.01) { y.tur = 'kose'; for (const c of y.hucre) { tip[c] = 3; kim[c] = en; } }
  }
  // etiketsiz bitişik yüzleri grupla (merdiven basamak çizgileri yüzleri parçalar)
  const isaretli = P.filter((p) => p.kapali && p.pts.length >= 3 && !eksenParalel(p.pts) && alan(p.pts) > 0.02 && !K.sutunlar.some((s) => s.egik && s.p.layer === p.layer)).map((p) => { const b = kutuAl(p.pts); return [p.pts.reduce((t, q) => t + q[0], 0) / p.pts.length, p.pts.reduce((t, q) => t + q[1], 0) / p.pts.length, b]; });
  const nokta = (list, g) => list.some(([x, y]) => { const c = hucreBul(x, y); return c >= 0 && yuz[c] >= 0 && g.has(yuz[c]); });
  const yazilar = (re) => K.T.filter((t) => re.test(R(t))).map(merkez);
  const merd = yazilar(/MERD[İI]VEN/), bos = yazilar(RE_BOSLUK), sayilar = K.T.filter((t) => /^([1-9]|[12]\d)$/.test(t.s)).map((t) => [...merkez(t), +t.s]);
  const gorulen = new Set();
  for (const y of yuzler) {
    if (y.tur || gorulen.has(y.no)) continue;
    const g = [y.no]; gorulen.add(y.no);
    for (let n = 0; n < g.length; n++) for (const c of yuzler[g[n]].hucre) for (const [d] of komsular(c)) if (!tip[d] && !yuzler[yuz[d]].tur && !gorulen.has(yuz[d])) { gorulen.add(yuz[d]); g.push(yuz[d]); }
    const set = new Set(g);
    const basamak = new Set(sayilar.filter(([x, yy]) => { const c = hucreBul(x, yy); return c >= 0 && set.has(yuz[c]); }).map((s) => s[2]));
    const tur = nokta(merd, set) || basamak.size >= 5 ? 'merdiven' : nokta(bos, set) || nokta(isaretli, set) || nokta(C.filter((c) => c.r < 0.3).map((c) => [c.x, c.y]), set) ? 'bosluk' : 'bilinmeyen';
    for (const n of g) { yuzler[n].tur = tur; yuzler[n].grup = y.no; }
  }
  // basamak numarası taşıyan ve merdivene 1 m'den yakın parçalar (kiriş altından devam eden kol) merdivendir
  const merdivenKutu = yuzler.filter((y) => y.tur === 'merdiven').map((y) => y.bb);
  for (const [x, y0] of sayilar) {
    const c = hucreBul(x, y0);
    if (c < 0 || yuz[c] < 0 || yuzler[yuz[c]].tur !== 'bilinmeyen') continue;
    const g = yuzler[yuz[c]].grup, parca = yuzler.filter((y) => y.tur === 'bilinmeyen' && y.grup === g);
    if (parca.some((p) => merdivenKutu.some((b) => Math.max(b[0] - p.bb[2], p.bb[0] - b[2], 0) < 1 && Math.max(b[1] - p.bb[3], p.bb[1] - b[3], 0) < 0.1))) parca.forEach((p) => { p.tur = 'merdiven'; });
  }
  // adı yazmayan, içinde yalnız kalınlık yazan alan da döşemedir (merdiven ve boşluk sınıflaması bittikten sonra)
  let adsizNo = 0;
  for (const t of K.T) {
    const m = t.s.match(RE_KAL); if (!m) continue;
    const [x, v] = merkez(t), c = hucreBul(x, v);
    if (c < 0 || yuz[c] < 0 || yuzler[yuz[c]].tur !== 'bilinmeyen' || yuzler[yuz[c]].A < 0.5) continue;
    const y = yuzler[yuz[c]];
    y.etiket.push({ ad: `adsız döşeme ${++adsizNo}`, d: +(m[1] || m[2]) / 100, x, y: v, h: t.h, adsiz: true }); y.tur = 'doseme';
  }
  Object.assign(K, { xs, ys, nx, ny, tip, kim, yuz, yuzler, komsular, hA, kir, rect });
}

/* ------------------------------------------------------------------ açılımlar */
/** Kiriş açılımından net açıklık ve kesit: ad yazısının altındaki cm ölçüleri */
const katAnahtar = (pf) => pf.kat || pf.baslik.replace(/(KALIP PLANI|K[İI]R[İI][ŞS] A[ÇC]ILIM).*$/i, '').trim();
function kirisAcilimOku(flat, paftalar) {
  const m = new Map();
  for (const pf of paftalar) {
    const T = paftaPrims(flat, pf).filter((p) => p.t === 'T' && p.h > 0);
    const aciklik = olcuZinciri(paftaPrims(flat, pf));
    for (const t of T) {
      const a = t.s.match(new RegExp(`^(${AD})(?:\\s*\\((\\d+)/(\\d+)\\))?$`));
      if (!a) continue;
      const u = t.h; // yazı yüksekliği ölçek birimi olarak
      // aynı sıradaki sonraki kiriş adı: kesit ve açıklık bu addan öncesinde aranır (komşunun yazısı alınmaz)
      const sonraki = T.filter((o) => o !== t && RE_ADBAS.test(o.s) && Math.abs(o.h - u) < 0.1 * u && Math.abs(o.y - t.y) < u && o.x > t.x + 2 * u).sort((p, q) => p.x - q.x)[0];
      const son = sonraki ? sonraki.x : t.x + 60 * u;
      const olcu = a[2] ? [a[0], a[2], a[3]] : T.filter((o) => RE_OLCU.test(o.s) && Math.abs(o.y - t.y) < 2 * u && o.x > t.x - u && o.x < son && o.h > 0.8 * u).sort((p, q) => p.x - q.x).map((o) => o.s.match(RE_OLCU))[0];
      if (!olcu) continue;
      m.set(`${katAnahtar(pf)}|${a[1]}`, { b: +olcu[1] / 100, h: +olcu[2] / 100, x0: t.x - 6 * u, x1: sonraki ? sonraki.x + 2 * u : son, y: t.y, u, x: t.x, aciklik });
    }
  }
  return m;
}
/** Açılımda bu kirişin mesnetleri arasındaki ölçü çizgisinde yazan açıklıklar arasından plana en yakını (m) */
function acilimBoyu(a, L) {
  const adaylar = a.aciklik.filter((s) => s.y < a.y && s.y > a.y - 16 * a.u && s.xa >= a.x - 4 * a.u && s.x0 >= a.x0 && s.xa < a.x1 && a.x <= (s.xa + s.xb) / 2);
  // yazılan sayı hatalı olabilir: parça, ÇİZİLEN boyuyla bulunur; değer olarak yazılan okunur
  return adaylar.filter((s) => Math.abs(s.geo - L) < 0.1).map((s) => [Math.abs(s.geo - L), Math.abs(s.v - L), s.v]).sort((p, q) => p[0] - q[0] || p[1] - q[1])[0]?.[2] ?? null;
}
/** Paftadaki ölçü çizgisi parçaları: sayı + altındaki çizgi + iki uç işareti, boy sayıyla orantılı */
function olcuZinciri(pr) {
  const L = pr.filter((p) => p.t === 'L');
  const ham = [];
  for (const t of pr) {
    if (t.t !== 'T' || !t.h || !/^\d{2,4}$/.test(t.s) || Math.abs(Math.sin((t.rot * Math.PI) / 180)) > 0.02) continue;
    const cx = t.x + 0.3 * t.h * t.s.length;
    const alt = L.filter((l) => Math.abs(l.y1 - l.y2) < 0.02 * t.h && l.y1 < t.y + 0.1 * t.h && l.y1 > t.y - 1.5 * t.h && Math.min(l.x1, l.x2) <= cx && Math.max(l.x1, l.x2) >= cx).sort((p, q) => q.y1 - p.y1)[0];
    if (!alt) continue;
    const uc = L.filter((l) => Math.abs(l.x1 - l.x2) < 0.02 * t.h && Math.min(l.y1, l.y2) < alt.y1 && Math.max(l.y1, l.y2) > alt.y1 && Math.abs(l.y2 - l.y1) < 4 * t.h).map((l) => l.x1);
    const xa = Math.max(...uc.filter((x) => x < cx)), xb = Math.min(...uc.filter((x) => x > cx));
    if (Number.isFinite(xa) && Number.isFinite(xb)) ham.push({ x0: t.x, y: t.y, v: +t.s / 100, xa, xb });
  }
  const oran = ham.map((h) => (h.xb - h.xa) / h.v).sort((a, b) => a - b), f = oran[oran.length >> 1];
  return ham.map((h) => ({ ...h, geo: (h.xb - h.xa) / f }));
}
/** Kolon düşey açılımı: standart kat kotu olmayan üst kot ve perde boşlukları */
function duseyOku(flat, paftalar, kotlar) {
  const ustKot = new Map(), bosluk = new Map(), cikarim = new Set(), kotlari = new Map();
  for (const pf of paftalar) {
    const pr = paftaPrims(flat, pf), T = pr.filter((p) => p.t === 'T');
    const baslik = T.map((t) => ({ t, m: t.s.match(new RegExp(`^(${AD})\\b.*(PERDE|KOLON)\\s+DETAY`, 'i')) })).filter((b) => b.m);
    const yakinBaslik = (x, y) => baslik.map((b) => [Math.hypot(b.t.x + 0.3 * b.t.h * b.t.s.length - x, (b.t.y - y) * 0.4), b]).filter(([, b]) => b.t.y > y - b.t.h).sort((p, q) => p[0] - q[0])[0];
    const isaretler = new Map();
    for (const t of T) {
      if (!/^[+\-±]?\d+\.\d\d$/.test(t.s)) continue;
      const b = yakinBaslik(t.x, t.y);
      if (b && b[0] < 40 * b[1].t.h) (isaretler.get(b[1].m[1]) || isaretler.set(b[1].m[1], new Set()).get(b[1].m[1])).add(Number(t.s.replace('±', '')));
    }
    for (const [ad, set] of isaretler) if (set.size === 2) kotlari.set(ad, [...set].sort((a, b) => a - b));
    for (const t of T) {
      if (!/^\+\d+\.\d\d$/.test(t.s) || kotlar.some((k) => Math.abs(k - +t.s) < 0.005)) continue;
      const b = yakinBaslik(t.x, t.y);
      if (b && b[0] < 40 * b[1].t.h) ustKot.set(b[1].m[1], Math.max(ustKot.get(b[1].m[1]) ?? -1e9, +t.s));
    }
    // üst kotu yazılmamış açılım, aynı sırada kotu yazılı bir açılımla aynı tepe çizgisine çizilmişse aynı kottadır
    const yatay = pr.flatMap((p) => (p.t === 'L' ? [p] : p.t === 'P' ? p.pts.map((a, i) => { const z = p.pts[(i + 1) % p.pts.length]; return { x1: a[0], y1: a[1], x2: z[0], y2: z[1] }; }).slice(0, p.closed ? undefined : -1) : [])).filter((p) => Math.abs(p.y1 - p.y2) < 0.001 * Math.abs(p.x1 - p.x2));
    const tepeler = baslik.map((b) => {
      const h = b.t.h, cx = b.t.x + 0.3 * h * b.t.s.length;
      let tepe = -Infinity;
      for (const p of yatay) if (Math.abs(p.x2 - p.x1) > 8 * h && Math.abs((p.x1 + p.x2) / 2 - cx) < 16 * h && p.y1 < b.t.y - 0.3 * h && p.y1 > b.t.y - 12 * h) tepe = Math.max(tepe, p.y1);
      return { ad: b.m[1], tepe, y: b.t.y, h };
    });
    // Kendi kot yazısı olmayan eleman: tepesi aynı sıradaki diğerlerinden yüksek çiziliyse yüksekliği kesin sayılmaz
    for (const t of tepeler) {
      if (ustKot.has(t.ad) || !(t.tepe > -Infinity)) continue;
      const aile = (ad) => ad.replace(/\d{2}[A-Z]?$/, ''); // aynı katın elemanları (ör. S2xx)
      const sira = tepeler.filter((u) => u.tepe > -Infinity && Math.abs(u.y - t.y) < t.h && aile(u.ad) === aile(t.ad));
      const say = sira.map((u) => [sira.filter((v) => Math.abs(v.tepe - u.tepe) < 0.2 * t.h).length, u.tepe]).sort((p, q) => q[0] - p[0] || p[1] - q[1])[0];
      const r = tepeler.find((u) => ustKot.has(u.ad) && !cikarim.has(u.ad) && Math.abs(u.y - t.y) < t.h && Math.abs(u.tepe - t.tepe) < 0.2 * t.h);
      if (!r && (sira.length < 3 || t.tepe - say[1] < 0.5 * t.h)) continue;
      cikarim.add(t.ad);
      if (r) ustKot.set(t.ad, ustKot.get(r.ad));
    }
    const kose = pr.filter((p) => p.t === 'L' && Math.abs(p.x2 - p.x1) > 0.05 && Math.abs(p.y2 - p.y1) > 0.05).map((p) => kutuAl([[p.x1, p.y1], [p.x2, p.y2]]).concat(Math.sign((p.x2 - p.x1) * (p.y2 - p.y1))));
    for (let i = 0; i < kose.length; i++) {
      const a = kose[i];
      if (a[4] < 0 || !kose.some((b) => b[4] < 0 && [0, 1, 2, 3].every((n) => Math.abs(a[n] - b[n]) < 0.02))) continue;
      const [x0, y0, x1, y1] = a, b = yakinBaslik((x0 + x1) / 2, (y0 + y1) / 2);
      if (!b) continue;
      const sayi = T.filter((t) => /^\d{2,3}$/.test(t.s));
      const gen = sayi.filter((t) => Math.abs(t.rot) < 2 && t.x > x0 && t.x < x1 && t.y > y0 - 8 * t.h && t.y < y1 + 8 * t.h);
      const yk = sayi.filter((t) => Math.abs(t.rot - 90) < 2 && t.y > y0 - t.h && t.y < y1 && t.x > x0 - 12 * (x1 - x0) && t.x < x1 + (x1 - x0));
      let en = null;
      for (const w of gen) for (const h of yk) {
        const kw = (x1 - x0) / (+w.s / 100), kh = (y1 - y0) / (+h.s / 100), s = Math.abs(kw - kh) / kw;
        if (s < 0.02 && (!en || s < en.s)) en = { s, w: +w.s / 100, h: +h.s / 100 };
      }
      const ad = b[1].m[1];
      (bosluk.get(ad) || bosluk.set(ad, []).get(ad)).push(en ? { w: en.w, h: en.h } : { w: null, h: null });
    }
  }
  return { ustKot, bosluk, cikarim, kotlari };
}

/* ------------------------------------------------------------------ temel */
const RE_TEKIL = /^(?:T|TB|TT|TM)-?\d+[A-Z]?(?![\wÇĞİÖŞÜ])/, RE_SUREKLI = /^(?:(?:ST|SRT|SL|TL)-?\d+[A-Z]?(?![\wÇĞİÖŞÜ])|S[ÜU]REKL[İI] TEMEL(?=\s*(?:\(|B\s*=|\d)))/, RE_BAG = /^(?:BK|BAK|BH|BKX|BKY|BA[ĞG] K[İI]R[İI][ŞS][İI])\s*-?\d+[A-Z]?(?![\wÇĞİÖŞÜ])/;
function temelSistemi(flat, pf) {
  const T = paftaPrims(flat, pf).filter((p) => p.t === 'T').map(R).map((s) => s.trim());
  const radye = T.some((s) => /RADYE/.test(s)) || /RADYE/.test(pf.baslik.toLocaleUpperCase('tr'));
  const ayrik = T.some((s) => RE_TEKIL.test(s) || RE_SUREKLI.test(s)) || /TEK[İI]L|S[ÜU]REKL[İI]/.test(pf.baslik.toLocaleUpperCase('tr'));
  return { radye, ayrik: ayrik && !(radye && !T.some((s) => RE_SUREKLI.test(s))) };
}
/** Tekil temel, sürekli temel ve bağ kirişleri. Okunamayan hiçbir temel sessizce atlanmaz. */
function ayrikTemel(flat, pf, boyutlar, { satir, uyari, tEksik, sonuc }) {
  const pr = paftaPrims(flat, pf), k = olcekBul(pr) ?? olcekKolondan(pr, boyutlar) ?? olcekOrtak(pr);
  if (!k) return tEksik('Temel planının ölçeği belirlenemedi.');
  const [X, Y] = pf.kutu, { T, S, P } = yerel(pr, X, Y, k), kat = 'TEMEL';
  const dunya = (b) => [X + b[0] * k, Y + b[1] * k, X + b[2] * k, Y + b[3] * k].map((v) => yuv(v, 3));
  sonuc.katlar.unshift(kat);
  const gw = (pf.kutu[2] - X) / k, gh = (pf.kutu[3] - Y) / k;
  const dortgen = P.filter((p) => p.kapali && p.pts.length === 4 && eksenParalel(p.pts)).map((p) => ({ ...p, bb: kutuAl(p.pts), A: alan(p.pts) })).filter((p) => !(p.bb[2] - p.bb[0] > 0.8 * gw && p.bb[3] - p.bb[1] > 0.8 * gh));
  const kolonMu = (p) => boyutlar.some(([U, Q]) => Math.abs(Math.max(p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]) - U) < 0.012 && Math.abs(Math.min(p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]) - Q) < 0.012);
  const kolonlar = dortgen.filter(kolonMu);
  /** ad yazısı + altındaki ölçü/yükseklik yazıları */
  const oku = (t) => {
    const ek = [altYazi(T, t, /[\d]/)].filter(Boolean); if (ek[0]) ek.push(...[altYazi(T, ek[0], /[\d]/)].filter(Boolean));
    const metin = [t, ...ek.filter((u) => !RE_TEKIL.test(u.s) && !RE_SUREKLI.test(u.s) && !RE_BAG.test(u.s))].map(R).join(' ');
    const govde = metin.replace(/^\S+?-?\d+[A-Z]?\s*/, ' ');
    const o = govde.match(/(\d{2,4})\s*[/X×*]\s*(\d{2,4})(?:\s*[/X×*]\s*(\d{2,3}))?/), h = govde.match(/\bH\s*[=:]\s*(\d{2,3})(?:\s*[/-]\s*(\d{2,3}))?/);
    const bb = o ? null : govde.match(/\bB\s*[=:]\s*(\d{2,3})/);
    return { a: o ? +o[1] / 100 : bb ? +bb[1] / 100 : null, b: o ? +o[2] / 100 : null, h: h ? +h[1] / 100 : o?.[3] ? +o[3] / 100 : null, egimli: !!h?.[2], metin };
  };
  const yapilar = [];
  // --- tekil temeller
  const alinan = new Set(), adSay = new Map();
  for (const t of T) {
    const m = R(t).match(RE_TEKIL); if (!m) continue;
    const o = oku(t), [x, y] = merkez(t), ad = m[0];
    const uzak = (p) => Math.hypot(Math.max(p.bb[0] - x, 0, x - p.bb[2]), Math.max(p.bb[1] - y, 0, y - p.bb[3]));
    const uyan = (p) => o.a && Math.abs(Math.max(p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]) - Math.max(o.a, o.b)) < 0.02 && Math.abs(Math.min(p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]) - Math.min(o.a, o.b)) < 0.02;
    const p = dortgen.filter((q) => !alinan.has(q) && !kolonMu(q) && q.A >= 0.36 && q.A < 60 && uzak(q) < 1.5).sort((u, v) => (uyan(v) ? 1 : 0) - (uyan(u) ? 1 : 0) || uzak(u) - uzak(v) || v.A - u.A)[0];
    // tablo satırı (dış çizgisiz tekrar) temel sayılmaz
    if (!p && yapilar.some((z) => z.ad === ad)) continue;
    if (p) alinan.add(p);
    adSay.set(ad, (adSay.get(ad) || 0) + 1);
    yapilar.push({ ad, o, p, uyan: p && uyan(p), t });
  }
  // aynı adlı temellerin ölçü/yüksekliği bir kez yazılır
  for (const z of yapilar) for (const alanAdi of ['a', 'b', 'h']) z.o[alanAdi] ??= yapilar.find((q) => q.ad === z.ad && q.o[alanAdi])?.o[alanAdi] ?? null;
  const genelH = (() => { const v = [...new Set(T.map((t) => R(t).match(/(?:TEMEL\s*(?:Y[ÜU]KSEKL[İI][ĞG][İI]|KALINLI[ĞG]I)|T[ÜU]M TEMELLER.*?H)\s*[=:]\s*(\d{2,3})/)).filter(Boolean).map((x) => +x[1] / 100))]; return v.length === 1 ? v[0] : null; })();
  for (const z of yapilar) {
    const { ad, o, p } = z, h = o.h ?? genelH;
    const drawn = p ? [p.bb[2] - p.bb[0], p.bb[3] - p.bb[1]] : null;
    const kutu = p ? dunya(p.bb) : dunya([z.t.x - 0.5, z.t.y - 0.5, z.t.x + 0.5, z.t.y + 0.5]);
    const celiski = o.a && drawn && !(p && Math.abs(Math.max(...drawn) - Math.max(o.a, o.b)) < 0.02 && Math.abs(Math.min(...drawn) - Math.min(o.a, o.b)) < 0.02) ? `tekil temel: yazılı ölçü ${Math.round(o.a * 100)}/${Math.round(o.b * 100)}, çizilen ${Math.round(drawn[0] * 100)}/${Math.round(drawn[1] * 100)}; yazılı ölçü kullanıldı` : null;
    const boy = o.a ? [o.a, o.b] : drawn;
    if (o.egimli || !boy) {
      const neden = o.egimli ? 'tekil temel: eğimli (iki yükseklikli) kesit; kesit detayından hacim okunamadı' : 'tekil temel: plan ölçüsü ve dış çizgisi okunamadı';
      satir('beton.temel', ad, 'temel', kat, null, neden, kutu); satir('kalip.temel', ad, 'temel', kat, null, neden, kutu); continue;
    }
    const not = [celiski, !p && 'tekil temel: planda dış çizgisi bulunamadı, yazılı ölçü kullanıldı'].filter(Boolean).join('; ');
    const rb = satir('beton.temel', ad, 'temel', kat, h ? [[boy[0], boy[1], h]] : null, h ? not : 'tekil temel: yükseklik yazılı değil', kutu);
    const rk = satir('kalip.temel', ad, 'temel', kat, h ? [[2, boy[0] + boy[1], h]] : null, h ? not : 'tekil temel: yükseklik yazılı değil', kutu);
    if (!h) for (const [r, c] of [[rb, (boy[0] * boy[1]) / 100], [rk, (2 * (boy[0] + boy[1])) / 100]]) { r.sorunGrubu = `tekil-yukseklik:${ad}`; r.girdi = { etiket: 'Temel yüksekliği', birim: 'cm', sabit: 0, carpan: yuv(c, 5), formul: `${String(yuv(c, 5)).replace('.', ',')}×{d}` }; }
  }
  const engel = yapilar.filter((z) => z.p).map((z) => ({ p: z.p }));
  // --- çizgiler
  const H = [], V = [];
  for (const [x1, y1, x2, y2, layer] of S) {
    if (RE_DISI.test(layer) || Math.hypot(x2 - x1, y2 - y1) < 0.003 || Math.hypot(x2 - x1, y2 - y1) > 0.85 * Math.max(gw, gh)) continue;
    if (Math.abs(y1 - y2) < 0.003) H.push([y1, Math.min(x1, x2), Math.max(x1, x2)]); else if (Math.abs(x1 - x2) < 0.003) V.push([x1, Math.min(y1, y2), Math.max(y1, y2)]);
  }
  const adli = (re, tur) => T.map((t) => [t, R(t).match(re)]).filter(([, m]) => m).map(([t, m]) => { const o = oku(t); return { ad: m[0].replace(/\s+/g, ''), o, t, ot: t, tur, b: o.a, h: o.b }; });
  const tekle = (l) => { for (const z of l) { z.b ??= l.find((q) => q.ad === z.ad && q.b)?.b ?? null; z.h ??= l.find((q) => q.ad === z.ad && q.h)?.h ?? z.o.h; } return l; };
  // --- bağ kirişleri
  const bag = tekle(adli(RE_BAG, 'bag'));
  const Kb = { sutunlar: engel, duvarlar: [], notlar: [] };
  kirisBul(Kb, bag.filter((z) => z.b && z.h), H, V);
  const gorulenRect = new Set();
  for (const z of [...(Kb.kirisler ?? []), ...bag.filter((q) => !q.b || !q.h).map((q) => ({ ...q, bulunamadi: true }))]) {
    const bos = [z.t.x - 0.5, z.t.y - 0.5, z.t.x + 0.5, z.t.y + 0.5];
    if (z.bulunamadi) { const neden = !z.b || !z.h ? 'bağ kirişi: kesit (b/h) okunamadı' : 'bağ kirişi: planda kenar çizgileri bulunamadı'; satir('beton.temel', z.ad, 'temel', kat, null, neden, dunya(bos)); satir('kalip.temel', z.ad, 'temel', kat, null, neden, dunya(bos)); continue; }
    const rect = z.yon === 'x' ? [z.s0, z.c0, z.s1, z.c1] : [z.c0, z.s0, z.c1, z.s1], anahtar = rect.map((v) => v.toFixed(2)).join();
    if (gorulenRect.has(anahtar)) continue; gorulenRect.add(anahtar);
    const L = z.s1 - z.s0;
    satir('beton.temel', z.ad, 'temel', kat, [[z.b, z.h, L]], null, dunya(rect)); satir('kalip.temel', z.ad, 'temel', kat, [[2, z.h, L]], null, dunya(rect));
  }
  // --- sürekli temeller
  const serit = tekle(adli(RE_SUREKLI, 'serit'));
  const amp = T.map(R).filter((s) => /AMPATMAN/.test(s));
  const ampOlcu = amp.map((s) => s.match(/AMPATMAN\D{0,8}(\d{2,3})\s*[/X×*]\s*(\d{2,3})/)).filter(Boolean).map((m) => ({ B: +m[1] / 100, ha: +m[2] / 100 }))[0] ?? null;
  const parcalar = [];
  if (serit.some((z) => z.b && z.h)) {
    const Ks = { sutunlar: [], duvarlar: [], notlar: [] };
    kirisBul(Ks, serit.filter((z) => z.b && z.h), H, V);
    const cizgi = (seg, c, u) => birlestir(seg.filter((q) => Math.abs(q[0] - c) < 0.004).map((q) => [q[1], q[2]]), 2.0).find(([p, q]) => q > u - 0.3 && p < u + 0.3);
    for (const z of Ks.kirisler) {
      if (z.bulunamadi) { parcalar.push({ ...z, yok: true }); continue; }
      const seg = z.yon === 'x' ? H : V, A = cizgi(seg, z.c0, z.u), Bc = cizgi(seg, z.c1, z.u);
      const s0 = Math.min(A?.[0] ?? z.s0, Bc?.[0] ?? z.s0), s1 = Math.max(A?.[1] ?? z.s1, Bc?.[1] ?? z.s1);
      const rect = z.yon === 'x' ? [s0, z.c0, s1, z.c1] : [z.c0, s0, z.c1, s1];
      if (!parcalar.some((q) => q.rect && q.rect.every((v, i) => Math.abs(v - rect[i]) < 0.02))) parcalar.push({ ...z, rect });
    }
  }
  for (const z of [...serit.filter((q) => !q.b || !q.h), ...parcalar.filter((q) => q.yok)]) {
    const neden = !z.b || !z.h ? 'sürekli temel: kesit (b/h) okunamadı' : 'sürekli temel: planda kenar çizgileri bulunamadı';
    const kutu = dunya([z.t.x - 0.5, z.t.y - 0.5, z.t.x + 0.5, z.t.y + 0.5]);
    satir('beton.temel', z.ad, 'temel', kat, null, neden, kutu); satir('kalip.temel', z.ad, 'temel', kat, null, neden, kutu);
  }
  const dolu = parcalar.filter((q) => q.rect);
  if (amp.length && !ampOlcu) for (const z of dolu) { const neden = 'sürekli temel: ampatman yazıyor ama ölçüsü (genişlik/yükseklik) okunamadı'; satir('beton.temel', z.ad, 'temel', kat, null, neden, dunya(z.rect)); satir('kalip.temel', z.ad, 'temel', kat, null, neden, dunya(z.rect)); }
  else if (dolu.length) {
    // birleşim alanı ızgarayla: kesişimler bir kez sayılır
    const birlesim = (rects) => {
      const xs = koordinatlar(rects.flatMap((r) => [r[0], r[2]])), ys = koordinatlar(rects.flatMap((r) => [r[1], r[3]])), sahip = new Map(), A = rects.map(() => 0), C = rects.map(() => 0);
      for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
        const x = (xs[i] + xs[i + 1]) / 2, y = (ys[j] + ys[j + 1]) / 2;
        let n = -1; rects.forEach((r, m) => { if (x > r[0] && x < r[2] && y > r[1] && y < r[3] && (n < 0 || dolu[m].h > dolu[n].h)) n = m; });
        if (n >= 0) sahip.set(`${i},${j}`, n);
      }
      for (const [a, n] of sahip) {
        const [i, j] = a.split(',').map(Number), w = xs[i + 1] - xs[i], h = ys[j + 1] - ys[j];
        A[n] += w * h;
        for (const [di, dj, u] of [[-1, 0, h], [1, 0, h], [0, -1, w], [0, 1, w]]) if (!sahip.has(`${i + di},${j + dj}`)) C[n] += u;
      }
      return { A, C };
    };
    const govde = birlesim(dolu.map((z) => z.rect));
    const ek = ampOlcu ? birlesim(dolu.map((z) => { const e = (ampOlcu.B - z.b) / 2; return [z.rect[0] - e, z.rect[1] - e, z.rect[2] + e, z.rect[3] + e]; })) : null;
    dolu.forEach((z, i) => {
      const bt = ek ? [[ek.A[i], ampOlcu.ha], [govde.A[i], { f: [z.h, ampOlcu.ha] }]] : [[govde.A[i], z.h]];
      const kt = ek ? [[ek.C[i], ampOlcu.ha], [govde.C[i], { f: [z.h, ampOlcu.ha] }]] : [[govde.C[i], z.h]];
      satir('beton.temel', z.ad, 'temel', kat, bt, null, dunya(z.rect)); satir('kalip.temel', z.ad, 'temel', kat, kt, null, dunya(z.rect));
    });
  }
  sonuc.sayim.temel = sonuc.satirlar.filter((r) => r.kalem === 'beton.temel' && r.kat === kat).length;
  // --- altında temel okunamayan kolon bırakılmaz
  const tabanlar = [...engel.map((e) => e.p.bb), ...dolu.map((z) => z.rect)];
  const acikta = kolonlar.filter((c) => { const x = (c.bb[0] + c.bb[2]) / 2, y = (c.bb[1] + c.bb[3]) / 2; return !tabanlar.some((b) => x > b[0] - 0.01 && x < b[2] + 0.01 && y > b[1] - 0.01 && y < b[3] + 0.01); });
  if (acikta.length) tEksik(`Temel planında ${acikta.length} kolonun altındaki temel (tekil/sürekli) okunamadı.`);
  if (!sonuc.satirlar.some((r) => r.kat === kat)) tEksik('Temel planında tekil/sürekli temel okunamadı.');
}
/** Kapalı dörtgenlerin büyüklüğünden çizim birimi */
function olcekOrtak(pr) {
  const u = pr.filter((p) => p.t === 'P' && p.pts.length >= 4 && p.pts.length <= 5).map((p) => kutuAl(p.pts)).map((b) => Math.min(b[2] - b[0], b[3] - b[1])).sort((a, b) => a - b), o = u[u.length >> 1];
  return [1, 100, 1000].find((k) => o / k >= 0.2 && o / k <= 5) ?? null;
}
/** Temel planında "(a/b)" yazısı yoksa ölçek, kat planındaki kolon boyutlarıyla eşleştirilerek bulunur */
function olcekKolondan(pr, boyutlar) {
  const P = pr.filter((p) => p.t === 'P' && p.pts.length >= 4 && p.pts.length <= 5).map((p) => kutuAl(p.pts));
  const skor = [1, 100, 1000, 10, 2].map((k) => [P.filter((b) => { const u = Math.max(b[2] - b[0], b[3] - b[1]) / k, q = Math.min(b[2] - b[0], b[3] - b[1]) / k; return boyutlar.some(([U, Q]) => Math.abs(u - U) < 0.006 && Math.abs(q - Q) < 0.006); }).length, k]).sort((a, b) => b[0] - a[0])[0];
  return skor[0] >= 3 ? skor[1] : null;
}
/**
 * Temel kesitinde U biçimli çift çizgi (çukur iç ve dış yüzü). derinlik: radye üstünden çukur tabanına (m).
 * Yatay ve döndürülmüş kesitler ayrı ayrı aranır -> [{a: iç genişlik, t: perde, tb: taban, yon}]
 */
function cukurKesit(S, derinlik, d) {
  const bulunan = [];
  for (const [yon, ix, iy] of [['x', 0, 1], ['y', 1, 0]]) {
    const yatay = [], dikey = [];
    for (const s of S) {
      const u0 = s[ix], v0 = s[iy], u1 = s[ix + 2], v1 = s[iy + 2];
      if (Math.abs(v0 - v1) < 0.003 && Math.abs(u1 - u0) > 0.5) yatay.push([v0, Math.min(u0, u1), Math.max(u0, u1)]);
      else if (Math.abs(u0 - u1) < 0.003) dikey.push([u0, Math.min(v0, v1), Math.max(v0, v1)]);
    }
    const kollar = (h, yukari) => [h[1], h[2]].map((u) => dikey.filter((q) => Math.abs(q[0] - u) < 0.005 && Math.abs((yukari > 0 ? q[1] : q[2]) - h[0]) < 0.005).map((q) => q[2] - q[1]).sort((a, b) => b - a)[0]);
    let en = null;
    for (const ic of yatay) for (const dis of yatay) {
      const a = ic[2] - ic[1], w = dis[2] - dis[1], t = (w - a) / 2;
      if (t < 0.15 || t > 0.8 || a < 1 || a > 5 || Math.abs(ic[1] + ic[2] - dis[1] - dis[2]) > 0.02) continue;
      const yukari = ic[0] > dis[0] ? 1 : -1, ki = kollar(ic, yukari), kd = kollar(dis, yukari);
      if (!ki[0] || !ki[1] || !kd[0] || !kd[1] || Math.abs(ki[0] - ki[1]) > 0.02) continue;
      const olcek = ki[0] / derinlik, tam = Math.round(olcek);
      if (tam < 1 || tam > 2 || Math.abs(olcek - tam) > 0.04) continue;
      const tb = Math.abs(ic[0] - dis[0]) / tam;
      if (tb < 0.2 || tb > 1.2 || Math.abs(kd[0] / tam - (derinlik + tb - d)) > 0.05) continue;
      if (!en || a > en.a) en = { a: yuv(a, 2), t: yuv(t, 2), tb: yuv(tb, 2), yon };
    }
    if (en) bulunan.push(en);
  }
  return bulunan;
}
function temelOku(flat, pf, boyutlar = []) {
  const pr = paftaPrims(flat, pf), k = olcekBul(pr) ?? olcekKolondan(pr, boyutlar);
  if (!k) return null;
  const [X, Y] = pf.kutu, { T, S, P } = yerel(pr, X, Y, k);
  const rt = T.find((t) => /RADYE/i.test(t.s) && /cm|^RADYE$/i.test(t.s));
  const yaziD = [];
  for (const t of T) {
    if (/^RADYE$/i.test(t.s)) { const a = altYazi(T, t, RE_KAL); if (a) yaziD.push(+a.s.match(RE_KAL)[1] / 100); }
    const m = t.s.match(/RADYE\D{0,8}(\d{2,3})\s*cm/i); if (m) yaziD.push(+m[1] / 100);
  }
  const kotD = [...new Set(T.filter((t) => /^-\d+\.\d\d$/.test(t.s)).map((t) => yuv(pf.kot - +t.s, 2)))];
  // sütun dış çizgilerini içeren bölgenin dış sınırı
  const kol = P.filter((p) => p.kapali && p.pts.length >= 4 && eksenParalel(p.pts)).map((p) => kutuAl(p.pts)).filter((b) => Math.min(b[2] - b[0], b[3] - b[1]) >= 0.19 && Math.min(b[2] - b[0], b[3] - b[1]) <= 0.8 && Math.max(b[2] - b[0], b[3] - b[1]) <= 6);
  const H = [], V = [];
  for (const [x1, y1, x2, y2, layer] of S) {
    if (RE_DISI.test(layer) || Math.hypot(x2 - x1, y2 - y1) < 0.003) continue;
    if (Math.abs(y1 - y2) < 0.003) H.push([y1, Math.min(x1, x2), Math.max(x1, x2)]); else if (Math.abs(x1 - x2) < 0.003) V.push([x1, Math.min(y1, y2), Math.max(y1, y2)]);
  }
  const G = { etiketler: [], sutunlar: [], duvarlar: [], kirisler: [], notlar: [], T: [] };
  // pafta çerçevesi (paftanın büyük kısmını kaplayan çizgiler) sınır sayılmaz
  const gw = (pf.kutu[2] - X) / k, gh = (pf.kutu[3] - Y) / k;
  const cerceveDegil = ([c, a, b], yatay) => b - a < 0.85 * (yatay ? gw : gh);
  izgara(G, H.filter((h) => cerceveDegil(h, true)), V.filter((v) => cerceveDegil(v, false)), [], []);
  const set = new Map();
  for (const b of kol) {
    const i = enYakin(G.xs, (b[0] + b[2]) / 2), j = enYakin(G.ys, (b[1] + b[3]) / 2), c = Math.min(j, G.ny - 1) * G.nx + Math.min(i, G.nx - 1);
    set.set(c, (set.get(c) || 0) + 1);
  }
  // dış olmayan bitişik hücre bileşenleri
  const dis = (c) => G.yuzler[G.yuz[c]].tur === 'dis', bil = new Int32Array(G.tip.length).fill(-1), liste = [];
  for (let c = 0; c < bil.length; c++) {
    if (bil[c] >= 0 || dis(c)) continue;
    const g = [c]; bil[c] = liste.length;
    for (let n = 0; n < g.length; n++) for (const [d] of G.komsular(g[n])) if (bil[d] < 0 && !dis(d)) { bil[d] = liste.length; g.push(d); }
    liste.push({ g, kol: 0 });
  }
  for (const [c, n] of set) if (bil[c] >= 0) liste[bil[c]].kol += n;
  const en = liste.sort((a, b) => b.kol - a.kol || b.g.length - a.g.length)[0];
  if (!en || !en.kol) return { d: null, yaziD, kotD };
  let A = 0, cevre = 0, bb = [Infinity, Infinity, -Infinity, -Infinity];
  const ic = new Set(en.g);
  for (const c of en.g) {
    const i = c % G.nx, j = (c / G.nx) | 0; A += G.hA(c);
    bb = [Math.min(bb[0], G.xs[i]), Math.min(bb[1], G.ys[j]), Math.max(bb[2], G.xs[i + 1]), Math.max(bb[3], G.ys[j + 1])];
    for (const [d, , u] of G.komsular(c)) if (!ic.has(d)) cevre += u;
  }
  const d = yaziD[0] ?? null;
  const cukurKot = Math.min(...T.filter((t) => /^-\d+\.\d\d$/.test(t.s)).map((t) => +t.s));
  const kesit = d && pf.kot - d - cukurKot > 0.05 ? cukurKesit(S, yuv(pf.kot - cukurKot, 3), d) : null;
  // asansör kuyusu: temel planındaki boşluk sembolü (köşegenli kapalı çizgi) ve ASANSÖR yazısı
  const asYazi = T.filter((t) => /ASANS/.test(R(t))).map(merkez);
  const cukur = P.filter((p) => p.kapali && !eksenParalel(p.pts)).map((p) => kutuAl(p.pts))
    .filter((b) => (b[2] - b[0]) * (b[3] - b[1]) < 20 && asYazi.some(([x, v]) => x > b[0] - 0.3 && x < b[2] + 0.3 && v > b[1] - 0.3 && v < b[3] + 0.3))
    .sort((a, b) => (a[2] - a[0]) * (a[3] - a[1]) - (b[2] - b[0]) * (b[3] - b[1]))[0];
  const cukurA = cukur ? (cukur[2] - cukur[0]) * (cukur[3] - cukur[1]) : null;
  return { kesit, cukurKot, cukurA, cukurKenar: cukur ? [cukur[2] - cukur[0], cukur[3] - cukur[1]] : null, asansorVar: asYazi.length > 0, d, yaziD, kotD, A, cevre, bb, kolonSayisi: en.kol, kutu: [X + bb[0] * k, Y + bb[1] * k, X + bb[2] * k, Y + bb[3] * k], rt };
}

/* ------------------------------------------------------------------ ana */
/** Kat sıra numarası: bodrum eksi, zemin 0, normal n; tanınmıyorsa null */
function katNo(pf) {
  const k = (pf.kat ?? pf.baslik).toLocaleUpperCase('tr'), n = Number((k.match(/(\d+)\s*\./) || [])[1] ?? 0);
  if (/BODRUM/.test(k)) return -(n || 1);
  if (/ZEM[İI]N/.test(k)) return 0;
  if (/NORMAL/.test(k)) return n || 1;
  const m = k.match(/(\d+)\s*\.\s*KAT/);
  return m ? +m[1] : null;
}
const blokAdi = (pf) => { const S = pf.baslik.toLocaleUpperCase('tr'), m = S.match(/(?:^|[\s(])([A-Z]\d?|\d{1,2})\s*[- ]?\s*BLOK/) || S.match(/BLOK\s*[- ]?\s*([A-Z]\d?)(?![A-ZÇĞİÖŞÜ])/); return m ? m[1] : null; };
/** Paftaları bloklara ayırır: başlıktaki "X BLOK"; yoksa aynı başlıklı farklı içerikli TAM pafta takımı */
function bloklaraAyir(paftalar) {
  const eksikler = [], uyarilar = [];
  for (const p of paftalar.kopyalar ?? []) uyarilar.push({ seviye: 'uyari', mesaj: `"${p.baslik}" paftası birden çok kez çizilmiş; bir kez sayıldı.`, kutu: p.kutu });
  const adli = [...new Set(paftalar.map(blokAdi).filter(Boolean))];
  if (adli.length) {
    const gruplar = adli.map((blok) => ({ blok, paftalar: paftalar.filter((p) => blokAdi(p) === blok) }));
    const adsiz = paftalar.filter((p) => !blokAdi(p));
    if (adsiz.length) { gruplar[0].paftalar.push(...adsiz); if (adli.length > 1) uyarilar.push({ seviye: 'uyari', mesaj: `${adsiz.length} paftanın başlığında blok adı yok; ${adli[0]} bloğuna sayıldı.` }); }
    return { gruplar, eksikler, uyarilar };
  }
  const anahtar = new Map();
  for (const p of paftalar) { const a = `${p.tur}|${p.kat ?? ''}`; (anahtar.get(a) || anahtar.set(a, []).get(a)).push(p); }
  const liste = [...anahtar.values()], n = Math.max(1, ...liste.map((l) => l.length));
  if (n === 1) return { gruplar: [{ blok: null, paftalar }], eksikler, uyarilar };
  const sirali = liste.map((l) => [...l].sort((a, b) => a.kutu[0] - b.kutu[0] || a.kutu[1] - b.kutu[1]));
  const tam = sirali.filter((l) => ['kalip', 'temel'].includes(l[0].tur)).every((l) => l.length === n) && sirali.some((l) => l[0].tur === 'temel');
  if (tam) {
    uyarilar.push({ seviye: 'uyari', mesaj: `Başlıklarda blok adı yok; aynı başlıklı farklı ${n} pafta takımı ${n} ayrı blok sayıldı. Blok sayısını kontrol edin.` });
    return { gruplar: Array.from({ length: n }, (_, i) => ({ blok: `${i + 1}`, paftalar: sirali.map((l) => l[i]).filter(Boolean) })), eksikler, uyarilar };
  }
  for (const l of sirali.filter((x) => x.length > 1)) {
    const neden = `"${l[0].baslik}" başlıklı ${l.length} farklı pafta var; hangisinin geçerli olduğu belli değil (yalnız ilki okundu)`;
    uyarilar.push({ seviye: 'hata', mesaj: neden });
    const kalemler = l[0].tur === 'kalip' ? ['beton.kolon', 'beton.kiris', 'beton.doseme', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme'] : l[0].tur === 'temel' ? ['beton.temel', 'kalip.temel'] : [];
    for (const kalem of kalemler) eksikler.push({ kalem, neden });
  }
  return { gruplar: [{ blok: null, paftalar: sirali.map((l) => l[0]) }], eksikler, uyarilar };
}
export function betonKalipOku(flat) {
  const { gruplar, eksikler, uyarilar } = bloklaraAyir(paftaBul(flat));
  const parcalar = gruplar.map((g) => blokOku(flat, g.paftalar));
  const sonuc = parcalar[0], cok = gruplar.length > 1;
  parcalar.forEach((p, i) => {
    const blok = gruplar[i].blok;
    for (const s of p.satirlar) { s.blok = blok; if (cok) s.id = `${blok}|${s.id}`; }
    if (cok) for (const e of p.eksikler) e.neden = `${blok} blok: ${e.neden}`;
    if (!i) return;
    sonuc.satirlar.push(...p.satirlar); sonuc.uyarilar.push(...p.uyarilar); sonuc.eksikler.push(...p.eksikler);
    for (const [k, v] of Object.entries(p.sayim)) sonuc.sayim[k] += v;
    for (const k of p.katlar) if (!sonuc.katlar.includes(k)) sonuc.katlar.push(k);
  });
  sonuc.bloklar = gruplar.map((g) => g.blok).filter(Boolean);
  sonuc.uyarilar.push(...uyarilar); sonuc.eksikler.push(...eksikler);
  return sonuc;
}
function blokOku(flat, paftalar) {
  const sonuc = { satirlar: [], uyarilar: [], eksikler: [], sayim: { kolon: 0, perde: 0, bodrumPerde: 0, kiris: 0, doseme: 0, temel: 0, merdiven: 0 }, katlar: [], bloklar: [] };
  const uyari = (seviye, mesaj, kutu) => sonuc.uyarilar.push(kutu ? { seviye, mesaj, kutu } : { seviye, mesaj });
  const idler = new Map();
  const satir = (kalem, ad, tur, kat, terimler, neden, kutu) => {
    let id = `${kalem}|${kat ?? '-'}|${ad}`;
    const n = (idler.get(id) || 0) + 1; idler.set(id, n); if (n > 1) id += `#${n}`;
    let { formul, deger } = terimler ? formulKur(terimler) : { formul: '', deger: null };
    if (deger !== null && !(deger >= 0)) { neden = [neden, 'hesap eksi çıktı'].filter(Boolean).join('; '); deger = null; formul = ''; }
    const s = { id, kalem, ad, tur, kat, blok: null, miktar: deger, birim: kalem.startsWith('beton') ? 'm³' : 'm²', formul, durum: deger === null ? 'belirsiz' : neden ? 'uyarili' : 'kesin', kutu };
    if (s.durum !== 'kesin') s.neden = neden || 'miktar hesaplanamadı';
    sonuc.satirlar.push(s);
    return s;
  };
  const secenek = (etiket, terimler) => { const { formul, deger } = formulKur(terimler); return { etiket, miktar: deger, formul }; };
  const planlar = paftalar.filter((p) => p.tur === 'kalip').sort((a, b) => (katNo(a) ?? 1e9) - (katNo(b) ?? 1e9) || (a.kot ?? 1e9) - (b.kot ?? 1e9));
  if (!planlar.length) {
    for (const kalem of ['beton.kolon', 'beton.kiris', 'beton.doseme', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme']) sonuc.eksikler.push({ kalem, neden: 'Kalıp planı paftası bulunamadı (başlıkta "KALIP PLANI" ve çerçeve gerekli).' });
    return sonuc;
  }
  const temelPf = paftalar.find((p) => p.tur === 'temel');
  const temelKot = temelPf?.kot ?? null;
  // tek paftada birden çok kat: kotlar yazılı listeden ya da komşu kottan (eşit yükseklik kabulü uyarıyla)
  let oncekiKot = temelKot;
  const ortakH = new Map();
  for (const pf of planlar) {
    if (pf.ortakKatlar && pf.kot === null) {
      const n = pf.ortakKatlar.length, i = pf.ortakKatlar.indexOf(pf.kat);
      const yazili = [...new Set(paftaPrims(flat, pf).filter((t) => t.t === 'T' && /^[+\-±]?\d+\.\d\d$/.test(t.s)).map((t) => Number(t.s.replace('±', ''))))].sort((a, b) => a - b);
      if (yazili.length >= n) pf.kot = yazili[i];
      else if (yazili.length === 1 && oncekiKot !== null) {
        if (!ortakH.has(pf.baslik)) ortakH.set(pf.baslik, yuv(yazili[0] - oncekiKot));
        if (ortakH.get(pf.baslik) > 0) { pf.kot = yuv(oncekiKot + ortakH.get(pf.baslik)); pf.kotUyari = `"${pf.baslik}" paftasında katların kotları ayrı yazmıyor; kat yükseklikleri eşit kabul edildi`; }
      }
    }
    oncekiKot = pf.kot;
  }
  // eksik kat: kat sırasındaki boşluk, diğer paftaların başlıkları ve kot sıçraması
  const varOlan = new Set(planlar.map(katNo).filter((n) => n !== null));
  const beklenen = new Set(paftalar.filter((p) => ['kolonAplikasyon', 'kirisAcilim'].includes(p.tur)).map(katNo).filter((n) => n !== null));
  if (varOlan.size) { for (let n = Math.min(...varOlan); n <= Math.max(...varOlan); n++) beklenen.add(n); }
  const eksikKat = [...beklenen].filter((n) => !varOlan.has(n)).sort((a, b) => a - b);
  const yukseklik = planlar.map((pf, i) => { const alt = i ? planlar[i - 1].kot : temelKot; return pf.kot !== null && alt !== null && pf.kot > alt ? yuv(pf.kot - alt) : null; });
  const sicrama = yukseklik.map((H, i) => { const diger = yukseklik.filter((v, j) => j !== i && v !== null).sort((a, b) => a - b); return H !== null && diger.length > 0 && H >= 1.9 * diger[diger.length >> 1]; });
  const katYazisi = (n) => (n < 0 ? `${-n}. BODRUM KAT` : n === 0 ? 'ZEMİN KAT' : `${n}. NORMAL KAT`);
  const eksikNot = eksikKat.length ? `${eksikKat.map(katYazisi).join(', ')} kalıp planı çizimde yok` : sicrama.some(Boolean) ? `${planlar.filter((_, i) => sicrama[i]).map((p) => p.kat).join(', ')} altında kot sıçraması var; arada bir katın kalıp planı eksik olabilir` : null;
  if (planlar.length && eksikNot) for (const kalem of ['beton.kolon', 'beton.kiris', 'beton.doseme', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme']) sonuc.eksikler.push({ kalem, neden: eksikNot });
  const kotlar = planlar.map((p) => p.kot).concat(temelKot ?? []).filter((v) => v !== null);
  const boyutlar = [];
  const kirisAc = kirisAcilimOku(flat, paftalar.filter((p) => p.tur === 'kirisAcilim'));
  const katlar = planlar.map((pf) => katOku(flat, pf, kirisAc));
  for (const K of katlar) for (const e of K?.sutunlar ?? []) { const b = e.p.bb; boyutlar.push([Math.max(b[2] - b[0], b[3] - b[1]), Math.min(b[2] - b[0], b[3] - b[1])]); }
  const temel = temelPf && temelKot !== null ? temelOku(flat, temelPf, boyutlar) : null;
  if (temel?.d) kotlar.push(yuv(temelKot - temel.d, 2));
  const dusey = duseyOku(flat, paftalar.filter((p) => p.tur === 'kolonDusey'), kotlar);
  const acilimKat = new Set([...kirisAc.keys()].map((k) => k.split('|')[0]));
  let asansorAlan = null;

  for (const K of katlar) {
    if (!K) continue;
    const yazi = K.T.filter((t) => /ASANS/.test(R(t))).map(merkez);
    for (const y of K.yuzler) if (y.tur === 'bosluk' && yazi.some(([x, v]) => x > y.bb[0] && x < y.bb[2] && v > y.bb[1] && v < y.bb[3])) asansorAlan = Math.max(asansorAlan ?? 0, K.yuzler.filter((z) => z.tur === 'bosluk' && z.grup === y.grup).reduce((t, z) => t + z.A, 0));
  }

  const rihtBul = (K) => K?.T.map((t) => t.s.match(/R\s*:\s*(\d+)\s*\*\s*([\d.,]+)\s*\/\s*(\d+)/)).find(Boolean);
  /** Merdiven: kalıp çizimden ölçülür; plak kalınlığı hiçbir paftada yoksa beton için tek sayı (d) istenir. */
  function merdivenIsle(K, kat, yuzler, Hkat, kutu) {
    const uyan = (m) => m && Hkat !== null && Math.abs((+m[1] * +m[2].replace(',', '.')) / 100 - Hkat) < 0.05;
    const kendi = rihtBul(K), m = kendi ?? katlar.map(rihtBul).find(uyan);
    const ekle = (kalem, terim, neden) => { const r = satir(kalem, 'Merdiven', 'merdiven', kat, terim, neden, kutu); r.sorunGrubu = 'merdiven'; return r; };
    if (!m) { for (const kalem of ['beton.merdiven', 'kalip.merdiven']) ekle(kalem, null, 'basamak (rıht/basış) bilgisi hiçbir planda okunamadı'); return; }
    const r = +m[2].replace(',', '.') / 100, t = +m[3] / 100, n = +m[1], k = Math.sqrt(r * r + t * t) / t;
    // kol genişliği: basış aralığıyla (t) yan yana dizilen eşit boylu basamak çizgilerinin boyu
    const bb = kutuAl(yuzler.flatMap((y) => [[y.bb[0], y.bb[1]], [y.bb[2], y.bb[3]]]));
    const ic = K.basamak.filter(([x0, y0, x1, y1]) => x0 > bb[0] - 0.1 && x1 < bb[2] + 0.1 && y0 > bb[1] - 0.1 && y1 < bb[3] + 0.1 && x1 - x0 + y1 - y0 >= 0.8 && x1 - x0 + y1 - y0 <= 2.5);
    const skor = ic.map((p) => {
      const dikey = p[2] - p[0] < 0.003, boy = p[2] - p[0] + p[3] - p[1];
      const komsu = ic.filter((q) => (q[2] - q[0] < 0.003) === dikey && Math.abs(q[2] - q[0] + q[3] - q[1] - boy) < 0.02 && Math.abs(Math.abs(dikey ? q[0] - p[0] : q[1] - p[1]) - t) < 0.015 && Math.abs(dikey ? q[1] - p[1] : q[0] - p[0]) < 0.05).length;
      return [komsu ? 1 : 0, boy];
    }).filter((x) => x[0]);
    const b = skor.map(([, v]) => [skor.filter((x) => Math.abs(x[1] - v) < 0.02).length, v]).sort((p, q) => q[0] - p[0])[0];
    if (!b || b[0] < 4) { for (const kalem of ['beton.merdiven', 'kalip.merdiven']) ekle(kalem, null, `merdiven kol genişliği basamak çizgilerinden ölçülemedi. ${kaynak}`); return; }
    const gen = yuv(b[1], 2);
    // basış sayısı çizimden: rıht sayısıyla biten basamak numaraları ya da tek düz kolun çizgileri; yoksa rıht−1 (son basış sahanlık döşemesidir)
    const icinde = (x, v) => yuzler.some((y) => x > y.bb[0] && x < y.bb[2] && v > y.bb[1] && v < y.bb[3]);
    const nolar = K.T.filter((q) => /^\d{1,2}$/.test(q.s)).map((q) => [...merkez(q), +q.s]).filter(([x, v]) => x > bb[0] - 0.5 && x < bb[2] + 0.5 && v > bb[1] - 0.5 && v < bb[3] + 0.5);
    const numarali = nolar.length && Math.max(...nolar.map((q) => q[2])) === n ? new Set(nolar.filter(([x, v]) => icinde(x, v)).map((q) => q[2])).size : 0;
    const kol = ic.filter((q) => Math.abs(q[2] - q[0] + q[3] - q[1] - gen) < 0.02), dik = kol.filter((q) => q[2] - q[0] < 0.003);
    const duz = kol.length && (dik.length === kol.length || dik.length === 0) ? koordinatlar(kol.map((q) => (dik.length ? q[0] : q[1]))).length - 1 : 0;
    const bs = numarali >= n - 2 && numarali <= n ? numarali : duz === n || duz === n - 1 ? duz : n - 1;
    const basisKaynak = bs === numarali ? 'çizimdeki basamak numaralarından' : bs === duz ? 'çizimdeki basamak çizgilerinden' : `rıht−1 alındı${nolar.length ? `; çizimdeki numaralar ${Math.max(...nolar.map((q) => q[2]))}'de bitiyor` : ''}`;
    const kaynak = `${kendi ? '' : 'basamak bilgisi bu planda yok, aynı kat yüksekliğindeki planın yazısı alındı; '}${n} rıht × ${tr(r * 100)} cm, basış ${m[3]} cm, ${bs} basış (${basisKaynak}); ${n} rıht alnı kalıplanır${bs < n ? ', son rıht sahanlık döşemesine dayanır' : ''} (sahanlık döşeme satırlarındadır)`;
    // plak kalınlığı: "MERDİVEN ... d=15" yazısı ya da merdivenin içinde/yanında tek başına kalınlık yazısı
    const bbG = [bb[0] - 0.6, bb[1] - 0.6, bb[2] + 0.6, bb[3] + 0.6];
    const dYazi = [...new Set([
      ...[...flat.prims.filter((q) => q.t === 'T').map(R).filter((v) => /MERD[İI]VEN/.test(v)), ...K.T.filter((t) => t.x > bbG[0] - 2 && t.x < bbG[2] + 2 && t.y > bbG[1] - 2 && t.y < bbG[3] + 2).map(R).filter((v) => /PLAK/.test(v))]
        .map((v) => v.match(/(?:\b[DH]\s*[=:]\s*|KALINLI[ĞG]I?\s*[=:]?\s*)(\d{1,2})(?!\d)/)).filter(Boolean).map((x) => +x[1] / 100),
      ...K.T.filter((t) => RE_KAL.test(t.s) && t.x > bbG[0] && t.x < bbG[2] && t.y > bbG[1] && t.y < bbG[3] && !K.etiketler.some((e) => Math.hypot(t.x - e.x, t.y - e.y) < 0.8)).map((t) => { const x = t.s.match(RE_KAL); return +(x[1] || x[2]) / 100; }),
    ])].filter((v) => v >= 0.08 && v <= 0.35);
    if (dYazi.length) {
      const d = dYazi[0];
      const s = ekle('beton.merdiven', [[bs, gen, t, k, d], [bs, gen, t, r / 2]], dYazi.length > 1 ? `merdiven için farklı kalınlık yazıları var (${dYazi.map((v) => `${Math.round(v * 100)} cm`).join(' / ')}); ${Math.round(d * 100)} cm kullanıldı` : null);
      if (dYazi.length > 1) s.secenekler = dYazi.map((v) => secenek(`d=${Math.round(v * 100)} cm`, [[bs, gen, t, k, v], [bs, gen, t, r / 2]]));
      ekle('kalip.merdiven', [[bs, gen, t, k], [n, r, gen]], `çizimden ölçüldü: eğik alt yüz + rıht alınları (kol genişliği ${tr(gen)} m); yan alınlar eklenmedi. ${kaynak}`);
      return;
    }
    const beton = ekle('beton.merdiven', null, `merdiven plak kalınlığı hiçbir paftada yazılı/çizili değil; kalınlık (cm) girilmeli. Kol genişliği ${tr(gen)} m (çizimden); ${kaynak}`);
    const sabit = yuv((bs * gen * t * r) / 2), carpan = yuv((bs * gen * t * k) / 100, 5);
    beton.girdi = { etiket: 'Merdiven plak kalınlığı', birim: 'cm', sabit, carpan, formul: `${tr(sabit)}+${String(carpan).replace('.', ',')}×{d}` };
    ekle('kalip.merdiven', [[bs, gen, t, k], [n, r, gen]], `çizimden ölçüldü: eğik alt yüz + rıht alınları (kol genişliği ${tr(gen)} m); yan alınlar eklenmedi. ${kaynak}`);
  }
  const katIsle = (pf, ki) => {
    const kat = pf.kat || pf.baslik;
    sonuc.katlar.push(kat);
    const alt = ki ? planlar[ki - 1].kot : temelKot;
    const altNo = ki ? katNo(planlar[ki - 1]) : null, buNo = katNo(pf);
    const atlanan = sicrama[ki] || (buNo !== null && eksikKat.some((n) => n < buNo && (altNo === null || n > altNo)));
    const Hkat = !atlanan && yukseklik[ki] !== null ? yukseklik[ki] : null;
    const hNeden = Hkat !== null ? null : atlanan ? 'alttaki katın kalıp planı yok; kat yüksekliği belirlenemedi' : 'kat yüksekliği için iki kot (alt ve üst döşeme/temel üstü) okunamadı';
    const hUyari = pf.kotUyari ?? null;
    const K = katlar[ki];
    if (!K) {
      uyari('hata', `${kat}: planın ölçeği "(a/b)" ölçülü elemanlardan belirlenemedi; kat okunamadı.`, pf.kutu);
      for (const kalem of ['beton.kolon', 'beton.kiris', 'beton.doseme', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme']) sonuc.eksikler.push({ kalem, neden: `${kat}: plan ölçeği belirlenemedi` });
      return;
    }
    const { xs, ys, nx, tip, kim, yuz, yuzler, komsular, hA, kir } = K;
    const dunya = (b) => [K.X + b[0] * K.k, K.Y + b[1] * K.k, K.X + b[2] * K.k, K.Y + b[3] * K.k].map((v) => yuv(v, 3));
    const gruplar = new Map();
    for (const y of yuzler) if (y.tur === 'bilinmeyen') {
      const g = gruplar.get(y.grup) || { no: y.grup, A: 0, bb: y.bb, komsu: new Set() }; g.A += y.A;
      for (const c of y.hucre) for (const [d] of komsular(c)) if (tip[d]) g.komsu.add((tip[d] === 1 ? K.sutunlar : tip[d] === 2 ? K.duvarlar : kir)[kim[d]].ad);
      g.bb = kutuAl([[g.bb[0], g.bb[1]], [g.bb[2], g.bb[3]], [y.bb[0], y.bb[1]], [y.bb[2], y.bb[3]]]); gruplar.set(y.grup, g);
    }
    let bi = 0;
    for (const g of gruplar.values()) g.ad = `etiketsiz alan ${++bi}`;
    const komsuNotu = (set) => {
      const g = [...set].map((no) => gruplar.get(no)).filter((x) => x && x.A >= 0.02);
      return g.length ? `bitişiğindeki ${g.map((x) => `${tr(x.A)} m²`).join(' ve ')} alanda döşeme adı/kalınlığı yok; döşemesiz (çizildiği gibi) hesaplandı` : null;
    };
    // aynı alanda çelişen kalınlıklar: en çok yazılan (eşitse kalın) kullanılır, diğerleri seçenek olur
    const dSecim = (y) => {
      const say = new Map(); for (const e of y.etiket) if (e.d) say.set(e.d, (say.get(e.d) || 0) + 1);
      return [...say].sort((a, b) => b[1] - a[1] || b[0] - a[0]).map((x) => x[0]);
    };
    const dYuz = yuzler.map((y) => (y.tur === 'doseme' ? dSecim(y)[0] ?? null : null));
    const bosMu = (c) => !tip[c] && ['dis', 'bosluk', 'merdiven', 'bilinmeyen'].includes(yuzler[yuz[c]].tur);
    const dHucre = (c) => (!tip[c] ? dYuz[yuz[c]] : null);

    // kiriş hücrelerinin üstündeki döşeme kalınlığı: kirişe iki yandan bakan döşemeler
    const ustD = new Float64Array(tip.length), pay = new Map(), kirHucre = kir.map(() => []);
    for (let c = 0; c < tip.length; c++) if (tip[c] === 3) kirHucre[kim[c]].push(c);
    const bilinmezD = kir.map(() => false), kirBag = kir.map(() => new Set());
    kir.forEach((b, n) => {
      const adim = b.yon === 'x' ? nx : 1, eksen = b.yon === 'x' ? (c) => c % nx : (c) => (c / nx) | 0;
      const kesit = new Map();
      for (const c of kirHucre[n]) (kesit.get(eksen(c)) || kesit.set(eksen(c), []).get(eksen(c))).push(c);
      const bulunan = [];
      for (const [, cs] of kesit) {
        let en = null;
        for (const yon of [-adim, adim]) {
          let c = cs[0];
          while (tip[c] === 3 && kim[c] === n) c += yon;
          if (!tip[c]) {
            const y = yuzler[yuz[c]];
            if (y.tur === 'doseme') { const d = dYuz[y.no]; if (d === null) bilinmezD[n] = true; else if (!en || d > en.d) en = { d, y: y.no }; } else if (y.tur === 'bilinmeyen') kirBag[n].add(y.grup);
          }
        }
        bulunan.push([cs, en]);
      }
      const sik = bulunan.map((x) => x[1]).filter(Boolean).sort((p, q) => q.d - p.d)[0] ?? null;
      for (const [cs, en] of bulunan) {
        // döşemesiz dilim (köşe birleşimi): yalnız dilimde döşeme yoksa ve komşu dilimde varsa devralır
        const kose = cs.some((c) => yuzler[yuz[c]]?.tur === 'kose');
        const e = en ?? (kose ? sik : null);
        if (!e) continue;
        for (const c of cs) { ustD[c] = e.d; pay.set(e.y, (pay.get(e.y) || 0) + hA(c)); }
      }
    });

    /* --- döşemeler */
    const merdivenVar = yuzler.filter((y) => y.tur === 'merdiven');
    const dosSatir = [];
    for (const y of yuzler) {
      if (y.tur !== 'doseme') continue;
      const adlar = [...new Set(y.etiket.map((e) => e.ad))], ad = adlar.join('+'), d = dYuz[y.no];
      const kutu = dunya(y.bb);
      sonuc.sayim.doseme += adlar.length;
      let serbest = 0; const bag = new Set();
      for (const c of y.hucre) for (const [n, , u] of komsular(c)) if (bosMu(n) && yuz[n] !== y.no) { serbest += u; if (yuzler[yuz[n]].tur === 'bilinmeyen') bag.add(yuzler[yuz[n]].grup); }
      const dler = dSecim(y);
      const celiski = dler.length > 1 ? `aynı alanda farklı kalınlık yazıları (${dler.map((v) => `${Math.round(v * 100)} cm`).join(' / ')}); ${Math.round(d * 100)} cm kullanıldı` : null;
      const supheli = d !== null && (d < 0.06 || d > 0.6) ? `döşeme kalınlığı ${tr(d * 100)} cm yazılmış; olağan değil, projeden kontrol edin` : null;
      const ust = pay.get(y.no) || 0;
      // nervürlü (asmolen) döşeme: dolu plak gibi hesaplanmaz
      const icerde = K.T.filter((t) => { const [x, v] = merkez(t); return x > y.bb[0] && x < y.bb[2] && v > y.bb[1] && v < y.bb[3]; }).map(R);
      const genel = K.T.filter((t) => RE_NERVUR.test(R(t)));
      const disli = K.disCizgi.filter(([x, v]) => x > y.bb[0] && x < y.bb[2] && v > y.bb[1] && v < y.bb[3]).length >= 4;
      const nervurlu = disli || y.etiket.some((e) => e.nervur) || icerde.some((t) => RE_NERVUR.test(t)) || (genel.length > 0 && d >= 0.2 && !yuzler.some((z) => z.tur === 'doseme' && genel.some((t) => { const [x, v] = merkez(t); return x > z.bb[0] && x < z.bb[2] && v > z.bb[1] && v < z.bb[3]; })));
      if (nervurlu) {
        const n = nervurOlcu([...icerde, ...K.T.filter((t) => RE_NERVUR.test(R(t)) || /PLAK|NERV|ASMOLEN/.test(R(t))).map(R)]), h = d ?? n.h;
        const eksik = [!h && 'toplam yükseklik', !n.t && 'üst plak kalınlığı', !n.bw && 'nervür genişliği', !n.aks && 'nervür aralığı', n.kaset && 'çift yönlü (kaset) düzen desteklenmiyor'].filter(Boolean);
        const beton = eksik.length ? null : [[y.A, n.t], [y.A, { f: [h, n.t] }, n.bw / n.aks], ...(ust > 0.0005 ? [[ust, h]] : [])];
        satir('beton.doseme', ad, 'doseme', kat, beton, eksik.length ? `asmolen döşeme: nervür ölçüsü okunamadı (${eksik.join(', ')}); dolu döşeme gibi hesaplanmadı` : komsuNotu(bag), kutu);
        satir('kalip.doseme', ad, 'doseme', kat, serbest > 0.005 && h ? [[y.A], [serbest, h]] : [[y.A]], [!h && 'asmolen döşeme yüksekliği okunamadı; alın kalıbı eklenmedi', komsuNotu(bag)].filter(Boolean).join('; '), kutu);
        continue;
      }
      const hacim = (v) => (ust > 0.0005 ? [[y.A, v], [ust, v]] : [[y.A, v]]), kalipT = (v) => (serbest > 0.005 ? [[y.A], [serbest, v]] : [[y.A]]);
      const yok = d === null ? 'döşeme kalınlığı yazısı okunamadı' : null;
      const adsiz = y.etiket.some((e) => e.adsiz) ? `döşeme adı yazmıyor; alan içindeki ${Math.round(d * 100)} cm kalınlık yazısıyla hesaplandı` : null;
      const rb = satir('beton.doseme', ad, 'doseme', kat, d === null ? null : hacim(d), yok || [adsiz, celiski, supheli].filter(Boolean).join('; '), kutu);
      const rk = satir('kalip.doseme', ad, 'doseme', kat, d === null ? null : kalipT(d), yok || [adsiz, celiski, supheli, komsuNotu(bag)].filter(Boolean).join('; '), kutu);
      dosSatir.push({ y, satirlar: [rb, rk] });
      if (celiski) for (const [r, t] of [[rb, hacim], [rk, kalipT]]) { r.sorunGrubu = `doseme-kalinlik:${dler.map((v) => Math.round(v * 100)).join('/')}`; r.secenekler = dler.map((v) => secenek(`d=${Math.round(v * 100)} cm`, t(v))); }
    }
    for (const g of gruplar.values()) {
      if (g.A < 0.02) continue;
      const okunamadi = [...K.okunamayan, ...K.kirisler.filter((b) => b.bulunamadi)].find((a) => { const [x, v] = merkez(a.t); return x > g.bb[0] - 0.6 && x < g.bb[2] + 0.6 && v > g.bb[1] - 0.6 && v < g.bb[3] + 0.6; });
      if (okunamadi) {
        for (const kalem of ['beton.doseme', 'kalip.doseme']) satir(kalem, g.ad, 'doseme', kat, null, `${okunamadi.ad} okunamadığı için çevresindeki ${tr(g.A)} m² alanın döşeme mi kiriş mi olduğu belli değil`, dunya(g.bb));
        continue;
      }
      const komsu = [...g.komsu].slice(0, 4).join(', ');
      // döşeme kalemi de uyarıyı taşısın: aynı kiriş/kolona değen döşeme satırları uyarılı olur
      const degen = (hucreler) => new Set(hucreler.flatMap((c) => komsular(c).filter(([d]) => tip[d]).map(([d]) => `${tip[d]};${kim[d]}`)));
      const bos = degen(yuzler.filter((y) => y.tur === 'bilinmeyen' && y.grup === g.no).flatMap((y) => y.hucre));
      const yakin = dosSatir.filter((q) => [...degen(q.y.hucre)].some((a) => bos.has(a)));
      for (const r of (yakin.length ? yakin : dosSatir).flatMap((q) => q.satirlar)) {
        const not = `bitişiğindeki ${tr(g.A)} m² alanda döşeme adı/kalınlığı yok, bu alan metraja katılmadı`;
        if (r.durum === 'belirsiz' || r.neden?.includes(not)) continue;
        r.durum = 'uyarili'; r.neden = r.neden ? `${r.neden}; ${not}` : not;
      }
      uyari('hata', `${kat}: ${komsu} arasındaki ${tr(g.A)} m² (${tr(g.bb[2] - g.bb[0])}×${tr(g.bb[3] - g.bb[1])}) alanda döşeme adı/kalınlığı yok, metraja katılmadı.`
        + (asansorAlan !== null && Math.abs(asansorAlan - g.A) < 0.05 ? ' Boyutu asansör boşluğu ile aynı.' : ''), dunya(g.bb));
    }
    for (const n of K.notlar) if (n.tur === 'etiketDisarida') { for (const kalem of ['beton.doseme', 'kalip.doseme']) satir(kalem, n.e.ad, 'doseme', kat, null, 'döşeme sınırı kapanmıyor veya etiket kat dış sınırının dışında', dunya([n.e.x - 0.5, n.e.y - 0.5, n.e.x + 0.5, n.e.y + 0.5])); }

    /* --- kirişler */
    let kirAyak = 0;
    for (const b of K.kirisler) {
      const kutuY = b.yon === 'x' ? [b.s0, b.c0, b.s1, b.c1] : [b.c0, b.s0, b.c1, b.s1];
      sonuc.sayim.kiris++;
      if (b.bulunamadi) {
        const [x, y] = merkez(b.t);
        for (const kalem of ['beton.kiris', 'kalip.kiris']) satir(kalem, b.ad, 'kiris', kat, null, `planda ${tr(b.b)} m aralıklı kiriş kenar çizgisi çifti bulunamadı`, dunya([x - 0.5, y - 0.5, x + 0.5, y + 0.5]));
        continue;
      }
      const n = kir.indexOf(b), L = b.s1 - b.s0, kutu = dunya(kutuY);
      kirAyak += b.b * L;
      const nedenler = [];
      let fark = null;
      if (b.acilimdan) nedenler.push('kesit planda yazmıyor, kirişin açılımından alındı');
      if (b.cakisik) nedenler.push('aynı şeritte iki kiriş adı var, aralarındaki sınır bulunamadı');
      const ac = kirisAc.get(`${katAnahtar(pf)}|${b.ad}`);
      if (ac) {
        if (Math.abs(ac.b - b.b) > 0.001 || Math.abs(ac.h - b.h) > 0.001) nedenler.push(`kesit uyuşmuyor: planda ${Math.round(b.b * 100)}/${Math.round(b.h * 100)}, açılımda ${Math.round(ac.b * 100)}/${Math.round(ac.h * 100)}`);
        const La = acilimBoyu(ac, L);
        const kesitFarkli = Math.abs(ac.b - b.b) > 0.001 || Math.abs(ac.h - b.h) > 0.001, boyFarkli = La !== null && Math.abs(La - L) > 0.031;
        if (kesitFarkli || boyFarkli) fark = { b: ac.b, h: ac.h, L: boyFarkli ? La : L, anahtar: kesitFarkli ? `kiris-kesit:${Math.round(b.b * 100)}/${Math.round(b.h * 100)}-${Math.round(ac.b * 100)}/${Math.round(ac.h * 100)}` : `kiris-boy:${tr(L)}-${tr(La)}` };
        if (La === null || Math.abs(La - L) > 0.031) nedenler.push(`net açıklık planda ${tr(L)} m, kiriş açılımında ${La === null ? 'karşılığı bulunamadı' : `${tr(La)} m`}`);
      } else if (acilimKat.has(katAnahtar(pf))) nedenler.push(`kiriş açılımında ${b.ad} bulunamadı (planda ${tr(L)} m); ikinci kaynakla doğrulanamadı`);
      const not = komsuNotu(kirBag[n]);
      if (not) nedenler.push(not);
      // beton: döşeme altında kalan kısım; köşe birleşimleri ayrı terim
      const grup = new Map(); let koseA = 0;
      const gov = new Map();
      for (const c of kirHucre[n]) {
        const kose = yuzler[yuz[c]]?.tur === 'kose', g = `${kose ? 1 : 0}|${ustD[c]}`;
        gov.set(g, (gov.get(g) || 0) + hA(c)); if (kose) koseA += hA(c);
      }
      const terim = [];
      for (const [g, A] of [...gov].sort()) {
        const [kose, d] = g.split('|').map(Number);
        const boy = A / b.b;
        terim.push(!kose && Math.abs(boy - yuv(boy)) < 2e-4 ? [b.b, d ? { f: [b.h, d] } : b.h, boy] : [A, d ? { f: [b.h, d] } : b.h]);
      }
      // kalıp: alt yüz + yanlar (komşuya göre yükseklik)
      let altA = 0;
      for (const c of kirHucre[n]) {
        altA += hA(c);
        for (const [d, , u] of komsular(c)) {
          if (tip[d]) continue;
          const y = yuzler[yuz[d]];
          const yk = bosMu(d) ? b.h : b.h - (dYuz[y.no] ?? ustD[c]);
          if (yk > 0.001) grup.set(yuv(yk), (grup.get(yuv(yk)) || 0) + u);
        }
      }
      const kt = [Math.abs(altA - b.b * L) < 2e-4 ? [b.b, L] : [altA], ...[...grup].sort((p, q) => q[0] - p[0]).map(([yk, u]) => [u, yk])];
      let bt = terim, kt2 = kt;
      if (fark) {
        const oran = fark.L / L;
        bt = [...gov].sort().map(([g, A]) => { const d = +g.split('|')[1]; return [(A / b.b) * oran, fark.b, d ? { f: [fark.h, d] } : fark.h]; });
        kt2 = [[fark.b, fark.L], ...[...grup].map(([yk, u]) => [u * oran, yk + fark.h - b.h])];
      }
      const yok = bilinmezD[n] ? 'bitişik döşemenin kalınlığı yazılı değil/okunamadı' : null;
      if (yok) nedenler.push(yok);
      if (fark) nedenler.push('kirişin kendi açılımındaki değer kullanıldı');
      const beton = satir('beton.kiris', b.ad, 'kiris', kat, !yok && bt.length ? bt : null, nedenler.join('; '), kutu);
      const kalip = satir('kalip.kiris', b.ad, 'kiris', kat, yok ? null : kt2, nedenler.join('; '), kutu);
      if (fark && !yok) for (const [r, plan] of [[beton, terim], [kalip, kt]]) { r.sorunGrubu = fark.anahtar; r.secenekler = [{ etiket: 'Kiriş açılımı', miktar: r.miktar, formul: r.formul }, secenek('Kalıp planı', plan)]; }
    }
    const kBicim = new Set(K.kirisler.map((b) => b.ad.replace(/\d/g, '9'))), planAd = new Set([...K.kirisler, ...K.sutunlar, ...K.duvarlar, ...K.okunamayan, ...K.notlar.map((n) => n.a).filter(Boolean)].map((e) => e.ad));
    const kayip = [...kirisAc.keys()].map((a) => a.split('|')).filter(([k, ad]) => k === katAnahtar(pf) && kBicim.has(ad.replace(/\d/g, '9')) && !planAd.has(ad)).map(([, ad]) => ad);
    if (kayip.length) for (const kalem of ['beton.kiris', 'kalip.kiris', 'beton.doseme', 'kalip.doseme']) sonuc.eksikler.push({ kalem, neden: `${kat}: kiriş açılımında ${kayip.join(', ')} var ama kalıp planında adı yok; bu kiriş ve altındaki alan metraja girmedi` });
    for (const a of K.okunamayan) for (const kalem of [`beton.${a.tur}`, `kalip.${a.tur}`]) satir(kalem, a.ad, a.tur, kat, null, `planda ${a.ad} yazıyor ama kesit ölçüsü veya dış çizgisi okunamadı`, dunya([a.t.x - 0.5, a.t.y - 0.5, a.t.x + 0.5, a.t.y + 0.5]));
    for (const n of K.notlar) if (n.tur === 'egikKiris') for (const kalem of ['beton.kiris', 'kalip.kiris']) satir(kalem, n.a.ad, 'kiris', kat, null, 'eğik (eksenlere paralel olmayan) kiriş otomatik hesaplanmıyor', dunya([n.a.t.x - 0.5, n.a.t.y - 0.5, n.a.t.x + 0.5, n.a.t.y + 0.5]));

    /* --- kolon, perde, çevre perdesi */
    const adSay = new Map(); for (const e of [...K.sutunlar, ...K.duvarlar]) adSay.set(e.ad, (adSay.get(e.ad) || 0) + 1);
    for (const [ad, n] of adSay) if (n > 1) uyari('uyari', `${kat}: ${ad} adı ${n} ayrı elemanda kullanılmış; hepsi ayrı ayrı sayıldı, adlandırmayı kontrol edin.`, pf.kutu);
    const hucreleri = (t, n) => { const o = []; for (let c = 0; c < tip.length; c++) if (tip[c] === t && kim[c] === n) o.push(c); return o; };
    const yanKalip = (cs, t, n, H) => {
      const g = new Map(); let bilinmez = false, temas = 0; const bag = new Set();
      for (const c of cs) for (const [d, , u] of komsular(c)) {
        if (tip[d] === t && kim[d] === n) continue;
        let yk;
        if (tip[d] === 1 || tip[d] === 2) { temas += u; continue; }
        if (tip[d] === 3) yk = H - kir[kim[d]].h;
        else if (bosMu(d)) { yk = H; if (yuzler[yuz[d]].tur === 'bilinmeyen') bag.add(yuzler[yuz[d]].grup); }
        else { const dd = dHucre(d); if (dd === null) { bilinmez = true; yk = H; } else yk = H - dd; }
        g.set(yuv(yk), (g.get(yuv(yk)) || 0) + u);
      }
      return { terim: [...g].sort((p, q) => q[0] - p[0]).map(([yk, u]) => [u, yk]), bilinmez, temas, bag };
    };
    K.sutunlar.forEach((s, n) => {
      const bb = s.p.bb, [w, h] = s.egik ?? [bb[2] - bb[0], bb[3] - bb[1]], dikdortgen = s.p.pts.length === 4;
      // cm'ye yuvarlanmış boyutlar: 150/25 = 6 tam olarak perdedir (kayan nokta hatası olmasın)
      const uzun = Math.round(Math.max(w, h) * 100), kisa = Math.round(Math.min(w, h) * 100);
      const tur = dikdortgen && uzun < 6 * kisa ? 'kolon' : 'perde';
      sonuc.sayim[tur]++;
      const ust = dusey.ustKot.get(s.ad);
      const H = Hkat !== null && ust !== undefined && ust > pf.kot ? yuv(ust - alt) : Hkat;
      const kutu = dunya(bb), cs = hucreleri(1, n);
      const nedenler = [];
      if (hNeden) nedenler.push(hNeden);
      if (hUyari) nedenler.push(hUyari);
      if (s.adsiz) nedenler.push('dış çizgisi var ama adı/ölçüsü yazılmamış');
      else if (!s.tutuyor) nedenler.push(`yazılı ölçü (${Math.round(s.b * 100)}/${Math.round(s.h * 100)}) çizilen dış çizgiyle (${Math.round(w * 100)}/${Math.round(h * 100)}) uyuşmuyor`);
      const A = alan(s.p.pts);
      // kendi düşey açılımında yazan kotlar kat yüksekliğiyle çelişiyorsa açılım esas alınır
      // (üst kot kalıp planında da yazılıysa yükseltilmiş döşemedir, çelişki değildir)
      const kk = dusey.kotlari.get(s.ad), planda = (v) => K.T.some((t) => /^[+\-]?\d+\.\d\d$/.test(t.s) && Math.abs(Number(t.s) - v) < 0.005);
      const Ha = Hkat !== null && kk && Math.abs(kk[0] - alt) < 0.011 && Math.abs(kk[1] - pf.kot) > 0.05 && !planda(kk[1]) ? yuv(kk[1] - kk[0]) : null;
      if (Ha !== null) {
        const not = `kat kotlarına göre yükseklik ${tr(Hkat)} m, kolon açılımındaki kotlara göre ${tr(Ha)} m; açılım kullanıldı`;
        const hb = (v) => (s.daire ? [[3.142, s.cap / 2, s.cap / 2, v]] : dikdortgen ? [[w, h, v]] : [[A, v]]);
        for (const [kalem, t] of [[`beton.${tur}`, hb], [`kalip.${tur}`, (v) => (s.daire ? [[yuv(3.142 * s.cap), v]] : yanKalip(cs, 1, n, v).terim)]]) {
          const r = satir(kalem, s.ad, tur, kat, t(Ha), [...nedenler, not].join('; '), kutu);
          r.sorunGrubu = `yukseklik-celiski:${tr(Hkat)}-${tr(Ha)}`; r.secenekler = [secenek(`Kolon açılımı ${tr(Ha)} m`, t(Ha)), secenek(`Kat kotu ${tr(Hkat)} m`, t(Hkat))];
        }
        return;
      }
      if (s.daire || s.egik) {
        const d = Math.max(0, ...dYuz.filter((v) => v !== null)), [u, v] = s.egik ?? [], r = s.daire ? s.cap / 2 : null;
        satir(`beton.${tur}`, s.ad, tur, kat, H === null ? null : s.daire ? [[3.142, r, r, H]] : [[u, v, H]], nedenler.join('; '), kutu);
        satir(`kalip.${tur}`, s.ad, tur, kat, H === null ? null : [[s.daire ? yuv(3.142 * s.cap) : yuv(2 * (u + v)), { f: [H, d] }]], [...nedenler, `${s.daire ? 'dairesel' : 'eğik yerleştirilmiş'} kolon: kalıp = çevre×(yükseklik−döşeme), kiriş birleşimleri düşülmedi`].join('; '), kutu);
        return;
      }
      const olcuSorunu = !s.adsiz && !s.tutuyor, cikarim = Hkat !== null && dusey.cikarim.has(s.ad);
      if (cikarim) nedenler.push(ust !== undefined && H !== Hkat ? `açılımda bu elemanın kot yazısı yok; yanındaki elemanla aynı tepe çizgisinden +${tr(ust)} (${tr(H)} m) olduğu sanılıyor, kat yüksekliği ${tr(Hkat)} m` : `açılımda tepe çizgisi diğer elemanlardan yüksek ama kot yazısı yok; kat yüksekliği ${tr(Hkat)} m doğrulanmalı`);
      const beton = satir(`beton.${tur}`, s.ad, tur, kat, H === null ? null : dikdortgen ? [[w, h, H]] : [[A, H]], nedenler.join('; '), kutu);
      const hacim = (boy) => (dikdortgen ? [[w, h, boy]] : [[A, boy]]);
      if (H !== null && cikarim && H !== Hkat) {
        beton.sorunGrubu = `yukseklik:${tr(H)}`;
        beton.secenekler = [secenek(`Yükseklik ${tr(H)} m (+${tr(ust)})`, hacim(H)), secenek(`Kat yüksekliği ${tr(Hkat)} m`, hacim(Hkat))];
      } else if (H !== null && olcuSorunu) {
        beton.sorunGrubu = `kolon-olcu:${Math.round(s.b * 100)}/${Math.round(s.h * 100)}`;
        beton.secenekler = [secenek('Yazılı ölçü', [[s.b, s.h, H]]), secenek('Çizilen dış çizgi', hacim(H))];
      }
      if (H === null) { satir(`kalip.${tur}`, s.ad, tur, kat, null, hNeden, kutu); return; }
      const y = yanKalip(cs, 1, n, H);
      const kalip = satir(`kalip.${tur}`, s.ad, tur, kat, y.bilinmez ? null : y.terim, [...nedenler, y.bilinmez ? 'bitişik döşemenin kalınlığı yazılı değil/okunamadı' : komsuNotu(y.bag)].filter(Boolean).join('; '), kutu);
      if (cikarim && H !== Hkat && !y.bilinmez) {
        kalip.sorunGrubu = `yukseklik:${tr(H)}`;
        kalip.secenekler = [secenek(`Yükseklik ${tr(H)} m (+${tr(ust)})`, y.terim), secenek(`Kat yüksekliği ${tr(Hkat)} m`, yanKalip(cs, 1, n, Hkat).terim)];
      }
    });
    K.duvarlar.forEach((e, n) => {
      sonuc.sayim.bodrumPerde++;
      const kutu = dunya(e.p.bb), cs = hucreleri(2, n), bos = dusey.bosluk.get(e.ad) || [];
      const nedenler = [];
      if (hNeden) nedenler.push(hNeden);
      if (bos.some((b) => b.w === null)) nedenler.push('perde açılımında boşluk var ama yazılı ölçüsü okunamadı/çizimle tutmuyor');
      const olculu = bos.filter((b) => b.w !== null);
      satir('beton.bodrumPerde', e.ad, 'bodrumPerde', kat, Hkat === null ? null : [[e.L, e.t, Hkat], ...olculu.map((b) => [-1, b.w, b.h, e.t])], nedenler.join('; '), kutu);
      if (Hkat === null) { satir('kalip.bodrumPerde', e.ad, 'bodrumPerde', kat, null, hNeden, kutu); return; }
      const y = yanKalip(cs, 2, n, Hkat);
      satir('kalip.bodrumPerde', e.ad, 'bodrumPerde', kat, y.bilinmez ? null : [...y.terim, ...olculu.flatMap((b) => [[-2, b.w, b.h], [2, b.w, e.t], [2, b.h, e.t]])], [...nedenler, y.bilinmez ? 'bitişik döşemenin kalınlığı yazılı değil/okunamadı' : komsuNotu(y.bag)].filter(Boolean).join('; '), kutu);
    });

    /* --- merdiven ve boşluklar */
    if (merdivenVar.length) {
      sonuc.sayim.merdiven++;
      const bb = kutuAl(merdivenVar.flatMap((y) => [[y.bb[0], y.bb[1]], [y.bb[2], y.bb[3]]]));
      merdivenIsle(K, kat, merdivenVar, Hkat, dunya(bb));
    }
    /* --- bağımsız alan kontrolü */
    let dis = 0, bosA = 0, merdA = 0, bilA = 0;
    for (let c = 0; c < tip.length; c++) if (tip[c] || yuzler[yuz[c]].tur !== 'dis') dis += hA(c);
    for (const y of yuzler) { if (y.tur === 'bosluk') bosA += y.A; else if (y.tur === 'merdiven') merdA += y.A; else if (y.tur === 'bilinmeyen') bilA += y.A; }
    const dosA = yuzler.reduce((t, y) => t + (y.tur === 'doseme' ? y.A : 0), 0);
    const kolA = K.sutunlar.reduce((t, s) => t + alan(s.p.pts), 0), duvA = K.duvarlar.reduce((t, s) => t + s.L * s.t, 0);
    let koseA = 0; for (const y of yuzler) if (y.tur === 'kose') koseA += y.A;
    const toplam = dosA + bosA + merdA + kolA + duvA + kirAyak + koseA, fark = dis - toplam;
    const oran = Math.abs(fark) / dis;
    uyari(oran > 0.005 || bilA > 0.005 * dis ? 'uyari' : 'bilgi', `${kat} alan kontrolü: dış sınır ${tr(dis)} m² = döşeme ${tr(dosA)} + kiriş ${tr(kirAyak + koseA)} + kolon/perde ${tr(kolA + duvA)} + boşluk ${tr(bosA)} + merdiven ${tr(merdA)}; fark ${tr(fark)} m² (%${tr((100 * fark) / dis)})${bilA > 0.0005 ? `, bunun ${tr(bilA)} m²'si etiketsiz alan` : ''}.`, pf.kutu);
    const uzayan = K.sutunlar.filter((s) => (dusey.ustKot.get(s.ad) ?? -1e9) > pf.kot);
    if (uzayan.length) uyari('bilgi', `${kat}: ${uzayan.map((s) => `${s.ad} üst kotu +${tr(dusey.ustKot.get(s.ad))}`).join(', ')} (kolon açılımından); yükseklik buna göre alındı.`, pf.kutu);
  };
  planlar.forEach(katIsle);

  /* --- temel */
  const tEksik = (neden) => ['beton.temel', 'kalip.temel'].forEach((kalem) => sonuc.eksikler.push({ kalem, neden }));
  const sistem = temelPf ? temelSistemi(flat, temelPf) : null;
  if (sistem?.ayrik) {
    if (sistem.radye) tEksik('Temel planında radye ile birlikte tekil/sürekli temel adları var; yalnız radye okunamaz, karma sistem elle kontrol edilmeli.');
    ayrikTemel(flat, temelPf, boyutlar, { satir, uyari, tEksik, sonuc });
  } else if (!temelPf) tEksik('Temel uygulama planı paftası bulunamadı.');
  else if (!temel || !temel.A) tEksik('Temel planında dış sınır kapanmıyor veya plan ölçeği belirlenemedi.');
  else {
    const kat = 'TEMEL';
    sonuc.katlar.unshift(kat);
    sonuc.sayim.temel = 1;
    const celiski = temel.d === null ? 'radye kalınlığı yazısı okunamadı' : temel.yaziD.some((d) => Math.abs(d - temel.d) > 0.001) ? 'radye kalınlığı yazıları birbiriyle çelişiyor' : !temel.kotD.some((d) => Math.abs(d - temel.d) < 0.011) ? `radye kalınlığı ${tr(temel.d)} m kesit kotlarıyla doğrulanamadı` : null;
    const asansor = temel.asansorVar || asansorAlan !== null;
    const kuyu = asansor && temel.cukurA === null ? 'asansör kuyusunun radyedeki boşluk sınırı temel planında okunamadı; boşluk düşülmedi' : null;
    const bosA = temel.cukurA ?? 0;
    const hacim = (d) => [[temel.A, d], ...(bosA ? [[-1, bosA, d]] : [])], kenar = (d) => [[temel.cevre, d]];
    const rb = satir('beton.temel', 'Radye', 'temel', kat, temel.d === null ? null : hacim(temel.d), [celiski, kuyu].filter(Boolean).join('; '), temel.kutu);
    const rk = satir('kalip.temel', 'Radye kenar', 'temel', kat, temel.d === null ? null : kenar(temel.d), celiski, temel.kutu);
    const okunan = [...new Set([...temel.yaziD, ...temel.kotD.filter((d) => d > 0.15 && d < 2)].map((d) => yuv(d, 2)))];
    if (celiski && !kuyu && temel.d !== null && okunan.length > 1) for (const [r, t] of [[rb, hacim], [rk, kenar]]) { r.sorunGrubu = 'radye-kalinlik'; r.secenekler = okunan.map((d) => secenek(`d=${Math.round(d * 100)} cm`, t(d))); }
    if (asansor) {
      const k0 = temel.kesit?.[0];
      if (k0 && temel.d) {
        const xk = temel.kesit.find((q) => q.yon === 'x'), yk = temel.kesit.find((q) => q.yon === 'y');
        const a = xk?.a ?? temel.cukurKenar?.[0], b = yk?.a ?? temel.cukurKenar?.[1], { t, tb } = k0;
        const derinlik = yuv(temelKot - temel.cukurKot, 3), alt = yuv(derinlik - temel.d, 3);
        if (a && b) {
          const fark = temel.cukurKenar && (Math.abs(a - temel.cukurKenar[0]) > 0.03 || Math.abs(b - temel.cukurKenar[1]) > 0.03)
            ? ` Temel planındaki kuyu boşluğu ${tr(temel.cukurKenar[0])}×${tr(temel.cukurKenar[1])} m, kesitte ${tr(a)}×${tr(b)} m; çukur için kesit, radye boşluğu için plan kullanıldı.` : '';
          const neden = `temel kesitinden ölçüldü: perde ${tr(t)} m, taban ${tr(tb)} m, derinlik ${tr(derinlik)} m.${fark}`;
          satir('beton.temel', 'Asansör çukuru', 'temel', kat, [[a + 2 * t, b + 2 * t, tb], [2, a + b + 2 * t, t, alt]], neden, temel.kutu).sorunGrubu = 'asansor-cukuru';
          satir('kalip.temel', 'Asansör çukuru', 'temel', kat, [[2, a + b, derinlik], [2, a + b + 4 * t, alt + tb]], `${neden} İç ve dış yüz kalıbı.`, temel.kutu).sorunGrubu = 'asansor-cukuru';
        } else uyari('hata', 'Asansör çukurunun plan boyutu okunamadı; çukur perde ve taban betonu metraja katılmadı.', temel.kutu);
      } else uyari('hata', 'Asansör çukurunun perde ve taban kalınlıkları hiçbir kesitte okunamadı; çukur betonu ve kalıbı metraja katılmadı.', temel.kutu);
    }
  }
  uyari('bilgi', 'Grobeton, parapet, baca, çatı konstrüksiyonu ve açılımı olmayan detay betonları bu metraja dahil değildir.');
  return sonuc;
}
