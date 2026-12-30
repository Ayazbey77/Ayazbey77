/**
 * Statik projeden demir (donatı) metrajı okur.  demirOku(flat) -> Sonuc
 *
 * Kural: Bir donatı yalnız ÇİZELGE yerinden bir kez sayılır, çizimdeki tekrarları yalnız sağlama için kullanılır.
 *   Kiriş      : görünüş altına açılmış, boyu (l=) yazılı çubuklar + açıklık etriyesi (adet, aralık, boy). Görünüş içi ve kesit yazıları tekrardır.
 *   Kolon/perde: düşey açılım (adlar listelenmişse her ada bir kez); etriye boyu 'etriye açılımları'ndan, çiroz tablodan.
 *   Döşeme     : kalıp planındaki 'nØd/s l=' yazıları.   Temel: kesit açılımları + plandaki ilave (alt/üst) + filiz ve etriye tabloları.
 * Projede ne yazıyorsa o: çelişen/şüpheli donatı elemanın KENDİ detayındaki değerle (yoksa tablo > plan > komşu görünüş) 'uyarili' olur, öbür okumalar 'secenekler'dedir.
 * Yazılmamış adet/boy çizimden ölçülebiliyorsa ölçülür ('uyarili'), ölçülemiyorsa 'belirsiz' kalır. Sayılmaz: fire ve projede çizilmeyen bindirme. Adet ve boyuyla yazılı sehpa 'uyarili' sayılır.
 * Merdiven donatısının tamamı 'demir.merdiven' kalemindedir.
 */
import { demirKgM } from '../core/kalemler.js';
import { paftaBul, paftaPrims } from './paftalar.js';

const AD = /^\.?([SPKD][A-ZÇĞİÖŞÜ]{0,2}\d{2,3}[A-Z]?)(?:\s*\(\s*(\d+)\s*\/\s*(\d+)\s*\)|\s+(\d{2,3})\s*\/\s*(\d{2,3}))?$/;
const virgul = (v) => String(v).replace('.', ',');
const TR = (s) => s.toLocaleUpperCase('tr');
const med = (a) => { const b = [...a].sort((x, y) => x - y); return b.length ? b[b.length >> 1] : null; };
const topla = (a) => a.reduce((x, y) => x + y, 0);
const m2 = (cm) => virgul(Math.round(cm * 10) / 1000);

/** '2×10Ø8/20 l= 300', '6Ø16+4Ø12 l=410', '11Ø8/20 etr. l=150', 'Ø8 Etr. l= 120', '3Ø14' -> { carpan, parca:[{n,d}], aralik, boy (cm), degisken, ek } */
export function donatiCoz(yazi) {
  const m = yazi.match(/^(Etr\.?\s*)?(?:(\d+)\s*[x×*]\s*)?(\d*)\s*Ø\s*(\d+)((?:\s*\+\s*\d+\s*Ø\s*\d+)*)(?:\s*\/\s*(\d+(?:[.,]\d+)?))?(?:\s*\/?\s*\[(\d+)\])?\s*(.*)$/i);
  if (!m) return null;
  const parca = [{ n: m[3] === '' ? null : Number(m[3]), d: Number(m[4]) }];
  for (const q of m[5].matchAll(/(\d+)\s*Ø\s*(\d+)/g)) parca.push({ n: Number(q[1]), d: Number(q[2]) });
  const son = m[8], b = son.match(/\b[lL]\s*=\s*(-?\d+(?:[.,]\d+)?)/);
  let boy = b ? Number(b[1].replace(',', '.')) : null;
  if (b && /[.,]/.test(b[1])) boy *= 100; // ondalıklı boy metredir
  const ek = son.replace(/\b[lL]\s*=\s*\S+/, '').trim();
  if (!b && !m[6] && ek && !/^(ila|mon|gov|gövde|uç|etr|pil|düz|alt|[uü]st|\()/i.test(ek)) return null;
  return { carpan: m[2] ? Number(m[2]) : 1, parca, aralik: m[6] ? Number(m[6].replace(',', '.')) : null, ucAralik: m[7] ? Number(m[7]) : null, boy,
    degisken: /[lL]\s*=\s*DE[ĞG][İI][ŞS]KEN/i.test(son), ek, etr: !!m[1] || /etr/i.test(son) };
}
const adetYaz = (d) => d.parca.map((p) => `${p.n ?? ''}Ø${p.d}`).join('+');
const parcaTop = (liste) => { const o = new Map(); for (const p of liste) o.set(p.d, (o.get(p.d) || 0) + (p.n || 0)); return o; };
const ayniTop = (a, b) => a.size === b.size && [...a].every(([d, n]) => b.get(d) === n);
const topYaz = (o) => [...o].sort((a, b) => b[0] - a[0]).map(([d, n]) => `${n}Ø${d}`).join('+');

/** Belirsizlik nedeninden kısa, kalıcı grup adı: aynı sorunlar kullanıcıya bir kez sorulabilir */
const GRUPLAR = [[/^\S+ detayında \d+ adet|adı planda \d+ yerde|kirişlerinin adetleri/, 'eleman-adet'], [/olanaksız/, 'olanaksiz-boy'], [/değişken yazılmış/, 'degisken-boy'], [/adet yazılmamış/, 'adet-yok'], [/adet toplam mı/, 'alt-ust'], [/^yazıda boy/, 'boy-cizim'], [/^yazıda \d+ adet/, 'adet-aralik'], [/sığmıyor, yazılan/, 'adet-goz'],
  [/elemana sığmaz|iki etriyenin toplam boyu/, 'temel-etriye-olcu'], [/^sehpa/, 'sehpa'], [/^temel içinde/, 'temel-etriye-tablo'], [/^tabloda/, 'temel-etriye-adet'], [/^filiz boyu/, 'filiz-boy'], [/^filiz/, 'filiz-adet'], [/etriye adedi kendi/, 'etriye-adet-gorunus'],
  [/^açılımda aralık/, 'etriye-aralik'], [/^açılımda Ø/, 'etriye-cap'], [/^düşey açılımda/, 'boyuna-kesit'], [/^başka görünüşte/, 'boyuna-gorunus'], [/^boy bir görünüşte/, 'boyuna-boy'], [/^perde boyu/, 'perde-boy'], [/^perde adedi/, 'perde-adet'],
  [/radye boyutu/, 'radye-hasir'], [/çizelgesinde olmayan/, 'cap'], [/kaç parça/, 'etriye-parca'], [/boy yazılmamış|boyu yaz|boy yok/, 'boy-yok']];
/** Temelde bağ kirişi adı: BK01, BH2, 'BAĞ KİRİŞİ 3' */
const bagAd = (y) => { const m = TR(y).match(/^((?:BAK|BKX|BKY|BK|BH)\s*-?\s*\d{1,3}[A-Z]?|BA[ĞG] K[İI]R[İI][ŞS][İI]\s*-?\s*\d{1,3})(?![A-ZÇĞİÖŞÜ0-9])/); if (!m) return null; const r = [m[0], m[1].replace(/\s+/g, ' ')]; r.bag = true; return r; };
const grupBul = (m) => (GRUPLAR.find(([r]) => r.test(m)) || [0, 'diger'])[1];

/** Paftanın yazı yönü (derece): hep yatay yazılan ad ve başlıkların çoğunluğu. Dönük konmuş pafta düzeltilerek okunur. */
const yonBul = (pr, tur) => {
  const r = tur === 'kirisAcilim' ? /^K[A-ZÇĞİÖŞÜ]{0,2}\d{2,3}(?!\d)/ : /^\.?[SD][A-ZÇĞİÖŞÜ]{0,2}\d{2,3}(?!\d)|^RADYE$|DETAYI$/, say = new Map();
  for (const p of pr) if (p.t === 'T' && r.test(p.s)) { const a = Math.round(p.rot) % 360; say.set(a, (say.get(a) || 0) + 1); }
  return [...say].sort((p, q) => q[1] - p[1])[0]?.[0] || 0;
};
/** Pafta içindeki yazı ve çizgiler; pafta köşesine taşınmış, düz çevrilmiş ve yaklaşık metreye getirilmiş koordinatta */
function sayfaKur(flat, pf) {
  const ham = paftaPrims(flat, pf), yazi = [], cizgi = [], poli = [], aci = yonBul(ham, pf.tur);
  const h0 = med(ham.filter((p) => p.t === 'T' && p.h > 0).map((p) => p.h)) || 0.125, f = 10 ** Math.round(Math.log10(0.125 / h0)); // cm/mm çizim: yazı boyundan
  const [X0, Y0] = pf.kutu, tam = aci % 90 === 0, co = tam ? [1, 0, -1, 0][aci / 90] : Math.cos(aci * Math.PI / 180), si = tam ? [0, 1, 0, -1][aci / 90] : Math.sin(aci * Math.PI / 180);
  const N = (x, y) => [((x - X0) * co + (y - Y0) * si) * f, (-(x - X0) * si + (y - Y0) * co) * f];
  const geri = (k) => { const q = [[k[0], k[1]], [k[2], k[1]], [k[2], k[3]], [k[0], k[3]]].map(([x, y]) => [X0 + (x * co - y * si) / f, Y0 + (x * si + y * co) / f]); return [Math.min(...q.map((v) => v[0])), Math.min(...q.map((v) => v[1])), Math.max(...q.map((v) => v[0])), Math.max(...q.map((v) => v[1]))]; };
  const pr = ham.map((p) => {
    if (p.t === 'T') { const [x, y] = N(p.x, p.y); return { t: 'T', x, y, s: p.s, h: p.h * f, rot: (p.rot - aci + 360) % 360, src: p.src, ham: p }; }
    if (p.t === 'L') { const [x1, y1] = N(p.x1, p.y1), [x2, y2] = N(p.x2, p.y2); return { t: 'L', x1, y1, x2, y2, src: p.src }; }
    return p.t === 'P' ? { t: 'P', pts: p.pts.map(([x, y]) => N(x, y)), closed: p.closed, src: p.src } : p;
  });
  for (const p of pr) {
    if (p.t === 'T') { const r = ((p.rot % 180) + 180) % 180, dik = r > 45 && r < 135, w = p.s.length * p.h * 0.75, isa = p.rot > 135 && p.rot < 315 ? -1 : 1;
      yazi.push({ x: p.x, y: p.y, s: p.s, h: p.h, dik, w, ox: dik ? p.x : p.x + isa * w / 2, oy: dik ? p.y + isa * w / 2 : p.y, src: p.src, don: donatiCoz(p.s), ham: p.ham, geri });
    } else if (p.t === 'L') { const u = Math.hypot(p.x2 - p.x1, p.y2 - p.y1); if (u > 1e-4) cizgi.push({ x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, u, src: p.src }); }
    else if (p.t === 'P') {
      const pts = p.pts.filter((q, i) => !i || Math.hypot(q[0] - p.pts[i - 1][0], q[1] - p.pts[i - 1][1]) > 1e-4); if (pts.length < 2) continue;
      if (p.closed) for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; cizgi.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], u: Math.hypot(b[0] - a[0], b[1] - a[1]) }); }
      else poli.push({ src: p.src, pts, u: topla(pts.slice(1).map((q, i) => Math.hypot(q[0] - pts[i][0], q[1] - pts[i][1]))) });
    }
  }
  // uç noktasına göre çizgi dizini (zincir takibi)
  const uc = new Map(), an = (x, y) => Math.round(x * 500) + ',' + Math.round(y * 500);
  cizgi.forEach((c) => { for (const k of [an(c.x1, c.y1), an(c.x2, c.y2)]) { const a = uc.get(k); if (a) a.push(c); else uc.set(k, [c]); } });
  const komsu = (x, y) => { const out = new Set(); for (const dx of [-0.001, 0, 0.001]) for (const dy of [-0.001, 0, 0.001]) for (const c of uc.get(an(x + dx, y + dy)) || []) if ([[c.x1, c.y1], [c.x2, c.y2]].some(([a, b]) => Math.hypot(a - x, b - y) < 0.002)) out.add(c); return out; };
  const yatay = cizgi.filter((c) => Math.abs(c.y1 - c.y2) < 1e-3).map((c) => ({ c, a: Math.min(c.x1, c.x2), b: Math.max(c.x1, c.x2), k: c.y1 }));
  const dikey = cizgi.filter((c) => Math.abs(c.x1 - c.x2) < 1e-3).map((c) => ({ c, a: Math.min(c.y1, c.y2), b: Math.max(c.y1, c.y2), k: c.x1 }));
  return { pf, yazi, cizgi, poli, komsu, yatay, dikey, sayi: yazi.filter((t) => /^\d+$/.test(t.s)) };
}
/** Başlıkta ya da hemen yanında/altında yazan 'n ADET' */
const adetYazisi = (s, t) => { const o = (y) => Number(TR(y).match(/(\d+)\s*ADET\b/)?.[1]) || null; const i = o(t.s); if (i) return i;
  const q = s.yazi.filter((y) => y !== t && y.dik === t.dik && !y.don && /^\(?\s*\d+\s*ADET\s*\)?$/.test(TR(y.s)) && (t.dik ? Math.abs(y.x - t.x) : Math.abs(y.y - t.y)) < 6 * t.h && Math.abs(y.ox - t.ox) < t.w / 2 + y.w + 3 * t.h && Math.abs(y.oy - t.oy) < 8 * t.h + (t.dik ? t.w / 2 + y.w : 0))
    .sort((p, r) => Math.hypot(p.ox - t.ox, p.oy - t.oy) - Math.hypot(r.ox - t.ox, r.oy - t.oy))[0]; return q ? o(q.s) : null; };
const kutusu = (t, ...ek) => {
  const k = t.dik ? [t.x - t.h, Math.min(t.y, 2 * t.oy - t.y), t.x, Math.max(t.y, 2 * t.oy - t.y)] : [Math.min(t.x, 2 * t.ox - t.x), t.y, Math.max(t.x, 2 * t.ox - t.x), t.y + t.h];
  for (const [x, y] of ek) { k[0] = Math.min(k[0], x); k[1] = Math.min(k[1], y); k[2] = Math.max(k[2], x); k[3] = Math.max(k[3], y); }
  return t.geri(k);
};
/**
 * Yazının altındaki/yanındaki donatı çizgisi. Adaylar yakından uzağa; ölçek biliniyorsa yazılı boyla tutan aday yeğlenir.
 * -> { u: açılmış boy (çizim birimi), kanca: simgesel uç kancası, olcu: kenar ölçülerinden boy (cm)|null, a,b,k, noktalar, tutar } | null
 */
function donatiCizgisi(s, t, enUzak = 1.6, olcek = null) {
  const aday = [], pay = t.w * 0.5;
  const dene = (a, b, k, al) => {
    const boyunca = t.dik ? t.oy : t.ox, uzak = t.dik ? k - t.x : t.y - k; // çizgi yazının altında (dik yazıda sağında) durur
    if (uzak < -t.h * 5 || uzak > t.h * Math.max(enUzak, 3.5) || boyunca < a - pay || boyunca > b + pay || b - a < t.h) return;
    aday.push({ yedek: uzak < -t.h * 1.5 || uzak > t.h * enUzak, puan: (uzak < 0 ? 3 : 1) * Math.abs(uzak) + 1e-3 * Math.abs(boyunca - (a + b) / 2), al }); // yazısı çizginin altına kaydırılmış olabilir: yalnız boy tutarsa
  };
  for (const q of t.dik ? s.dikey : s.yatay) dene(q.a, q.b, q.k, () => {
    const gez = new Set([q.c]), nk = [];
    for (const u of [[q.c.x1, q.c.y1], [q.c.x2, q.c.y2]]) { let [x, y] = u; for (let i = 0; i < 4; i++) { nk.push([x, y]);
      const s2 = [...s.komsu(x, y)].filter((c) => !gez.has(c) && c.u > 0.15); if (s2.length !== 1) break;
      const c = s2[0]; gez.add(c); [x, y] = Math.hypot(c.x1 - x, c.y1 - y) < 0.002 ? [c.x2, c.y2] : [c.x1, c.y1]; } nk.push([x, y]); }
    let olcu = 0; const kenar = []; // her kenarın ortasında yazılı ölçü
    for (const c of gez) { const x = (c.x1 + c.x2) / 2, y = (c.y1 + c.y2) / 2; let en = null; for (const z of s.sayi) { const v = Math.hypot(z.ox - x, z.oy - y); if (v < 4 * z.h && (!en || v < en[0])) en = [v, Number(z.s)]; } if (!en) { olcu = null; break; } olcu += en[1]; kenar.push([c.u, en[1]]); }
    return { u: topla([...gez].map((c) => c.u)), kanca: 0, olcu, kenar, cizgiler: gez, noktalar: nk, a: q.a, b: q.b, k: q.k };
  });
  for (const p of s.poli) for (let i = 1; i < p.pts.length; i++) {
    const [x1, y1] = p.pts[i - 1], [x2, y2] = p.pts[i];
    if (t.dik ? Math.abs(x1 - x2) < 1e-3 : Math.abs(y1 - y2) < 1e-3) dene(...(t.dik ? [Math.min(y1, y2), Math.max(y1, y2), x1] : [Math.min(x1, x2), Math.max(x1, x2), y1]), () => {
      const xs = p.pts.map((q) => q[t.dik ? 1 : 0]), dikUc = (q, r) => { const d = Math.hypot(q[0] - r[0], q[1] - r[1]); return Math.abs(q[t.dik ? 1 : 0] - r[t.dik ? 1 : 0]) < 1e-3 ? d : 0; };
      // Plan çiziminde uç kancası simgesel boydadır: boyun içindeki payı yazıdan gelir
      let kanca = 0; const P = p.pts, n = P.length; if (n > 2) for (const [q, r, z] of [[P[0], P[1], P[2]], [P[n - 1], P[n - 2], P[n - 3]]]) { const d = dikUc(q, r); if (d) kanca += d; else if (n > 3 && Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.35) { const e = dikUc(r, z); if (e) kanca += e + Math.hypot(q[0] - r[0], q[1] - r[1]); } }
      const eksen = topla(P.slice(1).map((q, j) => { const dx = Math.abs(q[0] - P[j][0]), dy = Math.abs(q[1] - P[j][1]); return Math.min(dx, dy) > 1e-3 && Math.max(dx, dy) < 0.35 ? Math.max(dx, dy) : Math.hypot(dx, dy); })); // pilye kırığının eğimi de simgeseldir
      return { u: p.u, kanca: kanca + p.u - eksen, olcu: null, noktalar: P, a: Math.min(...xs), b: Math.max(...xs), k: t.dik ? x1 : y1 };
    });
  }
  aday.sort((p, q) => p.puan - q.puan); let ilk = null;
  for (const a of aday.slice(0, 8)) { const c = a.al(); if (olcek && tutuyor(c, t.don.boy, olcek)) { c.tutar = true; return c; } if (!a.yedek) ilk ??= c; if (!olcek) break; }
  return ilk;
}
const tutuyor = (c, boy, olcek) => { const pay = Math.max(6, boy * 0.015); return (c.olcu !== null && Math.abs(c.olcu - boy) <= 6) || (boy >= (c.u - c.kanca) / olcek * 100 - pay && boy <= c.u / olcek * 100 + pay); };
/** Etriye yazısının hemen yanındaki ölçü (çizginin öbür tarafı): etriye bölgesinin boyu, cm */
function bolgeBoyu(s, t, olcek) {
  let en = null;
  for (const q of s.yazi) if (q !== t && q.dik === t.dik && /^\d+$/.test(q.s)) {
    const yan = t.dik ? q.x - t.x : t.y - q.y, boyunca = t.dik ? Math.abs(q.oy - t.oy) : Math.abs(q.ox - t.ox);
    if (yan > 0.3 * t.h && yan < 3.2 * t.h && boyunca < t.w / 2 + t.h) { const p = yan + boyunca; if (!en || p < en.p) en = { p, v: Number(q.s) }; }
  }
  if (en) return en.v;
  if (!olcek) return null; // ölçü yazılmamışsa yazının hemen yanındaki dağılım okunun boyu
  const o = (t.dik ? s.dikey : s.yatay).filter((q) => { const u = t.dik ? q.k - t.x : t.y - q.k, m = t.dik ? t.oy : t.ox; return u > 0 && u < t.h && q.a < m && q.b > m; })[0];
  return o ? Math.round((o.b - o.a) / olcek * 100) : null;
}

/** Aynı dosyada birden çok yapı: aynı tür ve kattaki farklı paftalar çizim sırasına göre ayrı bloklara dağıtılır */
function bloklaraAyir(paftalar, kopyalar) {
  const m = new Map(); for (const p of paftalar) { const k = p.tur + '|' + p.kat; if (!m.has(k)) m.set(k, []); m.get(k).push(p); }
  const n = Math.max(1, ...[...m.values()].map((l) => l.length)); if (n === 1) return [{ blok: null, paftalar }];
  // iki yapının birebir aynı paftası (ör. aynı kolon açılımı) kopya sayılıp ayıklanmıştır: eksik kalan takıma geri verilir
  for (const p of kopyalar) { const l = m.get(p.tur + '|' + p.kat); if (l && l.length < n) l.push(p); }
  const set = Array.from({ length: n }, () => ({ blok: null, paftalar: [] }));
  for (const l of m.values()) l.sort((p, q) => { const h = p.kutu[3] - p.kutu[1], d = q.kutu[1] - p.kutu[1]; return Math.abs(d) > 0.5 * h ? d : p.kutu[0] - q.kutu[0]; }).forEach((p, i) => set[i].paftalar.push(p));
  for (const b of set) { // başlıkta blok adı yazıyorsa o kullanılır
    const ad = new Set(b.paftalar.map((p) => TR(p.baslik).match(/(?:^|[^A-ZÇĞİÖŞÜ0-9])([A-ZÇĞİÖŞÜ]\d?|\d{1,2})\s*[-.]?\s*BLOK/)?.[1]).filter(Boolean)); if (ad.size === 1) b.blok = [...ad][0] + ' BLOK';
  }
  if (set.some((b) => !b.blok) || new Set(set.map((b) => b.blok)).size < n) set.forEach((b, i) => { b.blok = `Blok ${i + 1}`; });
  return set;
}
const IKI = ['demir.ince', 'demir.kalin'];
/** Kat sırası: bodrumlar (en alttaki en önde), zemin, normal katlar */
const katNo = (k) => { const n = Number(String(k || '').match(/\d+/)?.[0] || 1); return /BODRUM/.test(k || '') ? -n : /ZEM/.test(k || '') ? 0 : /NORMAL/.test(k || '') ? n : 500; };

export function demirOku(flat) {
  const O = { satirlar: [], uyarilar: [], eksikler: [], kimlik: new Map(), saglama: { cizgiTutan: 0, cizgiYok: 0 }, sayim: {}, katlar: [], okunan: new Set() }, tek = new Map();
  const bulunan = paftaBul(flat); for (const p of bulunan) { const k = [p.tur, p.kat, ...p.kutu].join('|'); if (!tek.has(k)) tek.set(k, p); }
  const { satirlar, uyarilar, eksikler, okunan } = O, uyar = (seviye, mesaj, kutu) => uyarilar.push(kutu ? { seviye, mesaj, kutu } : { seviye, mesaj });
  const bloklar = bloklaraAyir([...tek.values()], bulunan.kopyalar || []); for (const b of bloklar) blokOku(flat, b.paftalar, b.blok, O);
  if (bloklar.length > 1) uyar('uyari', `Aynı kat adında birbirinden farklı ${bloklar.length} pafta takımı var; ayrı bloklar sayıldı (${bloklar.map((b) => b.blok).join(', ')})`);
  // Paftaların dışında ya da tanınmadan kalan donatı yazıları sessizce geçilmez
  const kalan = flat.prims.filter((p) => p.t === 'T' && !okunan.has(p) && /Ø\s*\d/.test(p.s)).filter((p) => { const d = donatiCoz(p.s); return d && d.parca[0].n && (d.boy !== null || d.aralik); });
  for (const p of kalan.slice(0, 20)) uyar('hata', `"${p.s}" donatı yazısı hiçbir elemana bağlanamadı ve sayılmadı`, [p.x, p.y, p.x + p.s.length * p.h * 0.7, p.y + p.h]);
  if (kalan.length) for (const kalem of IKI) eksikler.push({ kalem, neden: `${kalan.length} donatı yazısı hiçbir elemana bağlanamadı (ilki: "${kalan[0].s}")` });
  // Projede tek bir yazıda geçen çap yazım hatası olabilir: satır kesin kalır, kullanıcı uyarılır
  const capYazi = new Map(); for (const r of satirlar) { const k = r.kutu.join() + r.yazi; if (!capYazi.has(r.cap)) capYazi.set(r.cap, new Map()); capYazi.get(r.cap).set(k, r); }
  if (capYazi.size > 1) for (const [d, l] of capYazi) if (l.size === 1) { const [r] = l.values(); uyar('uyari', `Ø${d} çapı projede yalnız bir yazıda geçiyor: ${r.kat || ''} ${r.ad} "${r.yazi}"; kontrol edin`, r.kutu); }
  const ozet = {}; for (const r of satirlar) if (r.miktar) { const o = ozet[r.tur] ??= { kesin: 0, uyarili: 0 }; o[r.durum] += r.miktar; }
  for (const [t, o] of Object.entries(ozet)) uyar('bilgi', `Demir özeti ${t}: kesin ${Math.round(o.kesin)} kg, uyarılı ${Math.round(o.uyarili)} kg`);
  return { satirlar, uyarilar, eksikler, sayim: O.sayim, katlar: [...new Set(O.katlar)], bloklar: bloklar.map((b) => b.blok).filter(Boolean), saglama: O.saglama };
}

function blokOku(flat, paftalar, blok, O) {
  const { satirlar, uyarilar, kimlik, saglama, sayim, katlar, okunan } = O; // okunan: çizelge ya da tekrar olduğu anlaşılan yazılar; kalan her donatı yazısı bildirilir
  const eksikler = { push: (e) => O.eksikler.push(blok ? { ...e, neden: `${blok} ${e.neden}`, blok } : e) }, eksikIki = (neden) => IKI.forEach((kalem) => eksikler.push({ kalem, neden }));
  const uyar = (seviye, mesaj, kutu) => uyarilar.push(kutu ? { seviye, mesaj, kutu } : { seviye, mesaj });
  /**
   * neden: metin | {m, okuma, engel} | bunların dizisi. okuma: [{etiket, carpanlar?, boy?, d?}], ilki satırda kullanılan (yazılmayan alan satırınkidir).
   * engel: değer okunmuş sayılamaz (satır belirsiz kalır). secenekler: kullanılan okuma + her sorunun öbür okumaları.
   */
  const sahip = O.sahip ??= new Map();
  const planSay = new Map(); // kat|ad -> kalıp planında ölçüsüyle birlikte kaç yerde yazıyor
  /** Eleman adedi: detaydaki 'n ADET' ile planda aynı adı taşıyan eleman sayısı. liste: detayın kapsadığı ad sayısı */
  const tekrarBul = (kat, ad, adet, liste = 1) => {
    const p = planSay.get(kat + '|' + ad) || 1; if (adet && liste > 1) return { n: p, neden: adet === liste * p ? null : `${ad} detayında ${adet} adet yazıyor, listede ve planda ${liste * p} eleman var; plandaki sayı kullanıldı` };
    if (adet) return { n: adet, neden: adet === p ? null : `${ad} detayında ${adet} adet yazıyor, planda ${p} adet var; detaydaki ${adet} adet kullanıldı` };
    return { n: p, neden: p > 1 ? `${ad} adı planda ${p} yerde yazıyor; detay ${p} adet için kullanıldı` : null };
  };
  const ekle = ({ ad, tur, kat, rol, carpanlar, d, boy, kutu, neden, yazi, tekrar, et, ortak }) => {
    // Bir donatı yazısı yalnız bir elemanda sayılır (ortak: aynı detayı paylaşan benzer elemanlar)
    if (et) { const k = `${blok || ''}|${tur}|${ad}`, o = sahip.get(et.ham); if (!o) sahip.set(et.ham, { k, ad, ortak }); else if (o.k !== k && !(ortak && o.ortak === ortak)) { uyar('uyari', `"${et.s}" hem ${o.ad} hem ${ad} için okundu; yalnız ${o.ad} için sayıldı`, kutu); return; } }
    const sorun = [], kg = demirKgM(d);
    for (const n of [neden, tekrar?.neden].flat()) if (n) { const o = n.m ? n : { m: n }; if (!sorun.some((q) => q.m === o.m)) sorun.push(o); }
    if (kg === null) sorun.push({ m: `Ø${d} donatı çizelgesinde olmayan bir çap; yazıyı kontrol edin` });
    const hesap = (cr, b, kgm = kg) => { // çarpan sayı ya da {v, y}: değer ve yazılışı
      const l = [tekrar?.n || 1, ...cr].map((v) => (typeof v === 'object' ? v : { v, y: String(v) })).filter((q) => q.v !== 1); if (!l.length) l.push({ v: 1, y: '1' });
      if (kgm === null || !(b > 0) || !l.every((q) => q.v > 0)) return null;
      return { miktar: Math.round(l.reduce((x, q) => x * q.v, 1) * b / 100 * kgm * 1e6) / 1e6, formul: `${l.map((q) => q.y).join('×')}×${m2(b)}×${virgul(kgm)}` };
    };
    const h = sorun.some((q) => q.engel) ? null : hesap(carpanlar, boy); if (!h && !sorun.length) sorun.push({ m: `"${yazi}" yazısında adet veya boy okunamadı` });
    let secenekler = null; const okumali = h ? sorun.filter((q) => q.okuma) : [];
    if (okumali.length) {
      secenekler = [{ etiket: okumali.map((q) => q.okuma[0].etiket).join(', '), ...h }];
      for (const q of okumali) for (const o of q.okuma.slice(1)) { if (o.yok) { secenekler.push({ etiket: o.etiket, miktar: 0, formul: 'hesaba katılmaz', yok: true }); continue; } const r = hesap(o.carpanlar || carpanlar, o.boy ?? boy, o.d ? demirKgM(o.d) : kg); if (r && !secenekler.some((z) => z.miktar === r.miktar)) secenekler.push({ etiket: o.etiket, ...r }); }
      if (secenekler.length < 2) secenekler = null;
    }
    const temel = `demir|${blok ? blok + '|' : ''}${kat}|${ad}|${rol}|${d}|${boy}`, sira = (kimlik.get(temel) || 0) + 1; kimlik.set(temel, sira);
    satirlar.push({ id: `${temel}|${sira}`, kalem: tur === 'merdiven' ? 'demir.merdiven' : d >= 14 ? 'demir.kalin' : 'demir.ince', ad, tur, kat, blok, rol, yazi, miktar: h ? h.miktar : null, birim: 'kg', formul: h ? h.formul : yazi || '', cap: d,
      durum: !h ? 'belirsiz' : sorun.length ? 'uyarili' : 'kesin', ...(sorun.length ? { neden: sorun.map((q) => q.m).join('; ') + (h && !sorun.some((q) => /kullanıldı|ölçüldü|yazılmamış/.test(q.m)) ? `; ${secenekler ? secenekler[0].etiket : 'çizimde yazan değer'} kullanıldı` : ''), sorunGrubu: [...new Set(sorun.map((q) => grupBul(q.m)))].join('+') + (secenekler && (secenekler.length > 2 || okumali.length > 1) ? '-' + secenekler.length : ''), ...(secenekler ? { secenekler } : {}) } : {}), kutu });
  };
  const sayfa = new Map(), al = (tur) => paftalar.filter((p) => p.tur === tur).map((p) => { if (!sayfa.has(p)) sayfa.set(p, sayfaKur(flat, p)); return sayfa.get(p); });
  /** Bir paftadaki çizim ölçeği (çizim birimi / m): boyu yazılı donatıların çizgisinden */
  const olcekBul = (s, liste) => { const v = med(liste.map(([t, c]) => c && t.don.boy > 40 && c.kanca < 1e-3 ? c.u / (t.don.boy / 100) : null).filter((q) => q)); if (!v) return null; const y = v >= 1 ? Math.round(v) : 1 / Math.round(1 / v); return Math.abs(v - y) < 0.04 * y ? y : v; };
  const cizgiler = (s, liste, enUzak) => { const o = olcekBul(s, liste.map((t) => [t, donatiCizgisi(s, t, enUzak)])); return [liste.map((t) => [t, donatiCizgisi(s, t, enUzak, o)]), o]; };
  const boyDenetle = (t, c, olcek) => {
    if (t.don.boy !== null && t.don.boy <= 0) return `"${t.s}": boy ${t.don.boy} cm yazılmış, olanaksız; doğru boyu projeciye sorun`;
    if (!c || !olcek) { saglama.cizgiYok++; return null; }
    if (c.tutar) { saglama.cizgiTutan++; return null; }
    const g = Math.round(c.olcu ?? c.u / olcek * 100), m = `yazıda boy ${t.don.boy} cm, çizilen çubuk ${g} cm; yazılan ${t.don.boy} cm kullanıldı`;
    // fark büyükse çizginin bu yazıya ait olduğu kesin değildir; simgesel kancalı çizgiden boy okunmaz: seçenek verilmez
    return c.kanca > 1e-3 || Math.abs(g - t.don.boy) > 0.1 * t.don.boy ? m : { m, okuma: [{ etiket: `${t.don.boy} cm (yazı)`, boy: t.don.boy }, { etiket: `${g} cm (çizilen çubuk)`, boy: g }] };
  };
  /** Yazılı boy olanaksızsa (l ≤ 0) kenar ölçülerinden ya da çizilen çubuktan ölçülür */
  const boyAl = (t, c, olcek) => {
    const y = t.don.boy, g = !(y > 0) && c && olcek && !(c.kanca > 1e-3) ? Math.round(c.olcu ?? c.u / olcek * 100) : 0;
    if (!(g > 0)) return { boy: y, neden: boyDenetle(t, c, olcek) };
    return { boy: g, neden: `"${t.s}": boy ${y} cm yazılmış, olanaksız; ${c.olcu !== null ? 'çizimdeki kenar ölçülerinden' : 'çizilen çubuktan'} ölçülen ${g} cm kullanıldı` };
  };
  const adetDenetle = (t, L, kat = 1) => {
    const { aralik: a } = t.don, n = topla(t.don.parca.map((p) => p.n || 0)); if (!a || !L || !n) return null;
    const fark = n / kat - L / a; if (fark >= -1.5 && fark <= 2) return null; // aralık sayısı + 1'den en çok 1 fark yuvarlamadır
    const v = kat * (Math.floor(L / a) + 1); return { m: `yazıda ${n} adet, ama ${L} cm / ${a} cm aralıktan ${kat > 1 ? kat + ' kollu ' : ''}yaklaşık ${v} adet çıkıyor; yazılan ${n} adet kullanıldı`, n, v };
  };

  for (const s of al('kalip')) for (const t of s.yazi) { const m = t.s.match(AD); if (!m || !/[SK]/.test(m[1][0]) || t.s[0] === '.') continue;
    if (m[2] || m[4] || s.yazi.some((q) => q !== t && q.dik === t.dik && /^\(\s*\d+\s*\/\s*\d+\s*\)$/.test(q.s) && Math.hypot(q.x - t.x, q.y - t.y) < 2.5 * t.h)) { const k = s.pf.kat + '|' + m[1]; planSay.set(k, (planSay.get(k) || 0) + 1); } }

  // ------------------------------------------------------------------ KİRİŞLER
  const kirisDonatili = new Map(); // kat -> Set(ad)
  for (const s of al('kirisAcilim')) {
    const temelde = s.pf.kat === null && /TEMEL|BA[ĞG]/.test(TR(s.pf.baslik)), kat = temelde ? 'TEMEL' : s.pf.kat, turK = temelde ? 'temel' : 'kiris', B = [], ks = kirisDonatili.get(kat) || new Set(); kirisDonatili.set(kat, ks);
    for (const t of s.yazi) { const m = t.s.match(AD) || bagAd(t.s); if (m && (m[1][0] === 'K' || m.bag) && !t.dik) B.push({ ad: m[1], adet: adetYazisi(s, t), x: t.x, y: t.y, h: t.h, t }); }
    for (const b of B) { const o = s.yazi.filter((t) => /^\(\d+\/\d+\)$/.test(t.s) && t.x > b.x - 2 * t.h && Math.abs(t.y - b.y) < 2 * t.h && Math.abs(t.h - b.h) < 0.5 * b.h).sort((p, q) => p.x - q.x)[0]; b.x2 = o ? o.x + o.w : b.x + 4 * b.h; b.olcu = o && o.s; }
    // başlık satırları: aynı yükseklikteki adlar
    const satir = []; for (const b of [...B].sort((p, q) => q.y - p.y)) { let r = satir.find((q) => Math.abs(q.y - b.y) < 4 * b.h); if (!r) satir.push(r = { y: b.y, b: [] }); r.b.push(b); }
    satir.forEach((r) => r.b.sort((p, q) => p.x - q.x));
    const satirBul = (y) => satir.filter((r) => r.y > y - 0.5 * r.b[0].h).sort((p, q) => p.y - q.y)[0];
    const kirisi = (x, y) => { const r = satirBul(y); if (!r) return null; let en = null; for (const b of r.b) if (b.x - b.h * 3 <= x) en = b; return en || r.b[0]; };
    const D = s.yazi.filter((t) => t.don);
    const acik = D.filter((t) => (t.don.boy !== null || t.don.degisken) && !t.don.etr && !t.don.aralik && t.don.parca[0].n);
    const sekil = D.filter((t) => t.don.boy !== null && !t.don.parca[0].n && !t.don.aralik);
    const etr = D.filter((t) => t.don.boy !== null && t.don.aralik && t.don.parca[0].n);
    const [cz, olcek] = cizgiler(s, acik);
    const ic = D.filter((t) => t.don.boy === null && t.don.parca[0].n);
    [...acik, ...sekil, ...etr, ...ic].forEach((t) => okunan.add(t.ham));
    const satirIla = new Map(); // satır -> görünüşteki / açılımdaki ilaveler (birebir tutmalı)
    const say = (r, t, i) => { let o = satirIla.get(r); if (!o) satirIla.set(r, o = [[], []]); o[i].push(...t.don.parca.map((p) => p.n + 'Ø' + p.d)); };
    for (const t of ic) if (/^ila/i.test(t.don.ek)) say(satirBul(t.y), t, 0);
    for (const t of acik) if (/^ila/i.test(t.don.ek)) say(satirBul(t.y), t, 1);
    const hataSatir = new Map(); for (const [r, [a, b]] of satirIla) { const f = [...new Set([...a, ...b])].filter((k) => a.filter((v) => v === k).length !== b.filter((v) => v === k).length); if (f.length) hataSatir.set(r, f); }
    const icinde = new Map(); // satır -> görünüş ve kesitlerdeki adet+çap yazıları
    for (const t of ic) { const r = satirBul(t.y); if (!icinde.has(r)) icinde.set(r, []); icinde.get(r).push(t); }
    for (const [t, c] of cz) {
      const r = satirBul(t.y), a = c ? c.a : t.x, b = c ? c.b : t.x + t.w; if (!r) { uyar('hata', `"${t.s}" hangi kirişe ait, bulunamadı`, kutusu(t)); continue; }
      let ort = r.b.map((q) => [q, (Math.min(b, q.x2) - Math.max(a, q.x)) / (q.x2 - q.x)]).filter(([, o]) => o > 0.3).map(([q]) => q);
      if (!ort.length) ort = [r.b.map((q) => [q, Math.max(q.x - b, a - q.x2)]).sort((p, q) => p[1] - q[1])[0][0]];
      ort.forEach((q) => ks.add(q.ad));
      const p0 = t.don.parca[0], ek = /^ila/i.test(t.don.ek) ? 'ilave' : /^mon/i.test(t.don.ek) ? 'montaj' : /^g[oö]v/i.test(t.don.ek) ? 'gövde' : 'alt/düz';
      const ned = []; const ol = boyAl(t, c, olcek); if (ol.neden) ned.push(ol.neden);
      if (ek === 'ilave' && (hataSatir.get(r) || []).includes(p0.n + 'Ø' + p0.d)) ned.push(`${p0.n}Ø${p0.d} ilave sayısı görünüşte ve açılımda farklı`);
      if (ek !== 'ilave' && !(icinde.get(r) || []).some((q) => q.don.parca.some((v) => v.d === p0.d))) ned.push(`Ø${p0.d} donatı görünüşte ve kesitte hiç yazmıyor`);
      for (const p of t.don.parca) ekle({ et: t, tekrar: ort.every((q) => tekrarBul(kat, q.ad, q.adet).n === tekrarBul(kat, ort[0].ad, ort[0].adet).n) ? tekrarBul(kat, ort[0].ad, ort[0].adet) : { n: 1, neden: `${ort.map((q) => q.ad).join(', ')} kirişlerinin adetleri farklı yazılmış; çubuk bir kez sayıldı` }, ad: ort.length > 1 ? `${ort[0].ad}–${ort.at(-1).ad}` : ort[0].ad, tur: turK, kat, rol: ek, carpanlar: [t.don.carpan, p.n], d: p.d, boy: ol.boy, kutu: kutusu(t, ...(c ? c.noktalar : [])), neden: ned, yazi: t.s });
    }
    for (const t of etr) {
      const b = kirisi(t.ox, t.y), L = bolgeBoyu(s, t); if (!b) { uyar('hata', `"${t.s}" hangi kirişe ait, bulunamadı`, kutusu(t)); continue; }
      const d = t.don, n = d.parca[0].n, r = satirBul(t.y), ned = []; if (d.etr) (b.etr ??= []).push(t);
      const bn = d.boy <= 0 ? boyDenetle(t) : null; if (bn) ned.push(bn);
      const kol = L ? [1, 2, 3, 4].find((k) => Math.abs(n / k - L / d.aralik) <= 1.5) || 1 : 1, sk = sekil.filter((q) => satirBul(q.y) === r && q.don.parca[0].d === d.parca[0].d && q.don.boy === d.boy);
      if (d.etr) {
        if (!sk.length) ned.push(`etriye boyu ${d.boy} cm için etriye şekli bulunamadı`);
        const an = adetDenetle(t, L, kol > 1 && sk.length >= kol ? kol : 1); if (an) ned.push({ m: an.m, okuma: [{ etiket: `${an.n} adet (yazı)` }, { etiket: `${an.v} adet (aralıktan)`, carpanlar: [d.carpan, an.v] }] }); if (!L) ned.push('etriye bölgesinin boyu okunamadı');
      }
      ekle({ et: t, tekrar: tekrarBul(kat, b.ad, b.adet), ad: b.ad, tur: turK, kat, rol: d.etr ? 'etriye' : 'askı etriyesi', carpanlar: [d.carpan, n], d: d.parca[0].d, boy: d.boy, kutu: kutusu(t), neden: ned, yazi: t.s });
    }
    for (const t of D.filter((q) => !okunan.has(q.ham))) { okunan.add(t.ham); ekle({ ad: kirisi(t.ox, t.y)?.ad || 'Kiriş', tur: turK, kat, rol: 'okunamayan', carpanlar: [0], d: t.don.parca[0].d, boy: t.don.boy, kutu: kutusu(t), neden: `"${t.s}" yazısında adet veya boy yok; çizimden tamamlanamadı`, yazi: t.s }); }
    for (const b of B) if (!b.etr) eksikler.push({ kalem: 'demir.ince', neden: `${kat} ${b.ad}: kiriş açılımında etriye yazısı bulunamadı` });
  }

  // ------------------------------------------------------------------ KOLON APLİKASYON (adlar, etriye şekilleri, çiroz, kesit kutuları)
  const E = new Map(); // ad -> eleman
  for (const s of al('kolonAplikasyon')) {
    const kat = s.pf.kat, D = s.yazi.filter((t) => t.don), eleman = (ad) => { let e = E.get(kat + '|' + ad); if (!e) E.set(kat + '|' + ad, e = { ad, kat, ortak: !!s.pf.ortakKatlar, b: null, h: null, sekil: [], ciroz: [], plan: [], det: [], gor: [] }); return e; };
    const adYazi = [];
    for (const t of s.yazi) { const m = t.s.match(AD); if (!m || !/[SP]/.test(m[1][0])) continue; if (t.s[0] === '.') continue; adYazi.push({ ad: m[1], t }); const e = eleman(m[1]); if (m[2] || m[4]) { e.b = +(m[2] || m[4]); e.h = +(m[3] || m[5]); } else { const o = s.yazi.find((q) => /^\(\d+\/\d+\)$/.test(q.s) && (t.dik === q.dik) && Math.abs(q.x - t.x) < 3 * t.h && Math.abs(q.y - t.y) < 3 * t.h); if (o && !e.b) [e.b, e.h] = o.s.match(/\d+/g).map(Number); } e.kutu ??= kutusu(t); }
    // Çiroz tablosu: aynı satırda ad | b | nØd l=
    const ciroz = s.yazi.some((t) => /[ÇC][İI]ROZ DONAT/.test(TR(t.s))), adayC = [], tabloX = [];
    for (const t of D) if (t.don.boy !== null && !t.don.aralik && !t.don.etr && t.don.parca[0].n) {
      const sat = s.yazi.filter((q) => q !== t && !q.dik && !t.dik && Math.abs(q.y - t.y) < 0.4 * t.h && q.x < t.x && t.x - q.x < 40 * t.h), a = sat.map((q) => [q, q.s.match(AD)]).filter(([, m]) => m).sort((p, q) => q[0].x - p[0].x)[0];
      if (!a || !ciroz) continue;
      // aynı hizaya rastlayan plan yazısı çiroz değildir: ad ile donatı arasında b sütunu bulunmalı ve boy b + kancalar kadar olmalı
      const w = sat.find((q) => /^\d+$/.test(q.s) && q.x > a[0].x), b = w ? Number(w.s) : null; if (b === null || t.don.boy < b || t.don.boy > b + 40) { adayC.push({ t, ad: a[1][1], b }); continue; }
      okunan.add(t.ham); t.tablo = true; tabloX.push(t.x); eleman(a[1][1]).ciroz.push({ t, b });
    }
    for (const { t, ad, b } of adayC) if (b !== null && tabloX.some((x) => Math.abs(x - t.x) < 0.5 * t.h)) { okunan.add(t.ham); t.tablo = true; eleman(ad).ciroz.push({ t, b }); } // tablo sütununda ama ölçüsü tutmuyor: uyarılı
    // Etriye açılımları: '.AD' listeleri; şekil, solu en yakın olan ve altında listesi bulunan gruba aittir
    const nok = s.yazi.filter((t) => t.s[0] === '.' && AD.test(t.s)).sort((p, q) => q.y - p.y), G = [];
    for (const t of nok) { const g = G.find((q) => Math.abs(q.x - t.x) < 0.5 * t.h && q.alt - t.y < 3 * t.h && q.alt > t.y); if (g) { g.alt = t.y; g.ad.push(t.s.slice(1)); } else G.push({ x: t.x, ust: t.y, alt: t.y, h: t.h, ad: [t.s.slice(1)] }); }
    G.sort((p, q) => p.x - q.x); for (let i = G.length - 1; i > 0; i--) { const j = G.findIndex((q, k) => k < i && Math.abs(q.ust - G[i].ust) < G[i].h && G[i].x - q.x < 5 * G[i].h && G[i].x > q.x); if (j >= 0) { G[j].ad.push(...G[i].ad); G.splice(i, 1); } }
    const sek = D.filter((t) => t.don.etr && t.don.boy !== null && !t.don.aralik && !t.don.parca[0].n);
    for (const t of sek) { okunan.add(t.ham); t.grup = G.filter((g) => g.x - 0.8 * g.h <= t.x && g.ust < t.y + g.h).filter((g, i, l) => !l.some((q) => q !== g && q.ust > g.ust && t.x - q.x < 8 * g.h)) // arada başka liste varsa şekil ona aittir
        .sort((p, q) => q.x - p.x || q.ust - p.ust)[0]; if (t.grup) (t.grup.sek ??= []).push(t); else uyar('hata', `${kat}: "${t.s}" etriye şeklinin hangi kolona ait olduğu bulunamadı`, kutusu(t)); }
    for (const g of G) {
      if (!g.sek) continue;
      // şekil parçaları: bağlı çizgi kümeleri; grubun üstündeki alanda
      const sag = Math.min(...G.filter((q) => q.x > g.x + 3 * g.h && q !== g && Math.abs(q.ust - g.ust) < 25 * g.h).map((q) => q.x), g.x + 14 * g.h) - 1.5 * g.h, ust = Math.max(...g.sek.map((t) => t.oy)) + 40 * g.h, gez = new Set(), kume = [];
      for (const c of s.cizgi) {
        if (gez.has(c) || c.x1 < g.x - g.h || c.x1 > sag || c.y1 < g.ust || c.y1 > ust) continue;
        const k = [], yig = [c]; gez.add(c); while (yig.length) { const q = yig.pop(); k.push(q); for (const [x, y] of [[q.x1, q.y1], [q.x2, q.y2]]) for (const z of s.komsu(x, y)) if (!gez.has(z)) { gez.add(z); yig.push(z); } }
        const xs = k.flatMap((q) => [q.x1, q.x2]), ys = k.flatMap((q) => [q.y1, q.y2]), o = { u: topla(k.map((q) => q.u)), k: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], n: k.length };
        // kapalı etriyede iki uç (kancalar) aynı köşede buluşur, yarım parçada uzak kalır
        const uclar = k.flatMap((q) => [[q.x1, q.y1], [q.x2, q.y2]]).filter(([x, y]) => s.komsu(x, y).size === 1);
        o.kapali = uclar.length < 2 || Math.hypot(uclar[0][0] - uclar[1][0], uclar[0][1] - uclar[1][1]) < 0.35 * Math.max(o.k[2] - o.k[0], o.k[3] - o.k[1]);
        if (o.n >= 3 && o.n <= 8) kume.push(o);
      }
      for (const t of g.sek) { let en = null; for (const k of kume) { const dx = Math.max(k.k[0] - t.ox, 0, t.ox - k.k[2]), dy = Math.max(k.k[1] - t.oy, 0, t.oy - k.k[3]), u = Math.hypot(dx, dy); if (u < 4 * t.h && (!en || Math.min(Math.abs(t.ox - k.k[0]), Math.abs(t.ox - k.k[2]), t.dik ? 9 : Math.abs(t.oy - k.k[3])) < en.p) && !(k.sahip)) en = { p: Math.min(Math.abs(t.ox - k.k[0]), Math.abs(t.ox - k.k[2]), t.dik ? 9 : Math.abs(t.oy - k.k[3])), k }; } if (en) { t.kume = en.k; en.k.sahip = t; } }
      for (const t of g.sek) if (t.kume) { // aynı ölçüdeki yazısız parçalar bu etriyenin eşidir (iki uç / iki yarım)
        const w = t.kume.k[2] - t.kume.k[0], h = t.kume.k[3] - t.kume.k[1]; t.es = [t.kume, ...kume.filter((k) => !k.sahip && Math.abs(k.k[2] - k.k[0] - w) < 0.01 * w + 0.01 && Math.abs(k.k[3] - k.k[1] - h) < 0.01 * h + 0.01)];
        t.es.forEach((k) => { k.sahip ??= t; }); t.kapali = t.kume.kapali;
      }
      for (const a of new Set(g.ad)) eleman(a).sekil.push(...g.sek);
    }
    // Kesit kutuları: başlık + çerçeve + 'Etr. Ø..'
    for (const { ad, t } of adYazi) if (!t.dik) {
      const v = s.dikey.filter((q) => q.k < t.x && t.x - q.k < 4 * t.h && q.a < t.y && q.b > t.y && q.b - t.y < 5 * t.h && q.b - q.a > 6 * t.h).sort((p, q) => q.k - p.k)[0]; if (!v) continue;
      const y = s.yatay.find((q) => Math.abs(q.a - v.k) < 0.01 && Math.abs(q.k - v.b) < 0.01 && q.b > t.x); if (!y) continue;
      const ic = D.filter((q) => q.x > v.k && q.x < y.b && q.y > v.a && q.y < v.b && !q.tablo), et = ic.find((q) => q.don.etr && q.don.aralik); if (!et) continue;
      ic.forEach((q) => okunan.add(q.ham)); const e = eleman(ad); e.kesit = { bar: parcaTop(ic.filter((q) => !q.don.etr && q.don.boy === null).flatMap((q) => q.don.parca)), etr: et.don, kutu: [v.k, v.a, y.b, v.b] };
    }
    // Plandaki perde yazıları (sağlama): en yakın perde adı
    for (const t of D) if (t.don.boy !== null && !okunan.has(t.ham) && t.don.parca[0].n) {
      const a = adYazi.filter((q) => q.t.dik === t.dik && q.ad[0] === 'P').map((q) => [q.ad, Math.hypot(q.t.ox - t.ox, q.t.oy - t.oy)]).sort((p, q) => p[1] - q[1])[0];
      if (a && a[1] < 25 * t.h) { okunan.add(t.ham); eleman(a[0]).plan.push(t); }
    }
    katlar.push(kat);
  }
  const bekleyen = new Map(); // ad -> { det, gor }: düşey açılımlar okunduktan sonra katlara dağıtılır
  const elemanAl = (ad) => { if (!bekleyen.has(ad)) bekleyen.set(ad, { det: [], gor: [] }); return bekleyen.get(ad); };

  // ------------------------------------------------------------------ KOLON DÜŞEY AÇILIMLARI
  for (const s of al('kolonDusey')) {
    const D = s.yazi.filter((t) => t.don), baslik = [];
    for (const t of s.yazi) { const m = t.s.match(/^([SP][A-Z]{0,2}\d{2,3})(?:\s*\((\d+)\s*\/\s*(\d+)\))?\s*(?:(KOLON|PERDE)\s+DETAYI)?(?:\s*[-,(]?\s*\d+\s*ADET\)?)?$/); if (m && !t.dik && (m[2] || m[4])) baslik.push({ ad: m[1], t, bh: m[2] ? [+m[2], +m[3]] : null, tip: m[4] || null, perde: m[1][0] === 'P', x: t.ox, y: t.y }); }
    s.olcek = cizgiler(s, D.filter((t) => t.dik && t.don.boy > 200 && t.don.carpan === 1 && t.don.parca[0].n), 3)[1];
    const TEM = s.yazi.filter((t) => /^TEMEL$/i.test(t.s));
    // Başlığın altındaki eleman çerçevesi: başlığa en yakın, onu ortalayan üst çizgi
    for (const b of baslik) { b.adet = b.tip ? adetYazisi(s, b.t) : null;
     if (!b.perde) {
      const dx = (q) => Math.max(q.a - b.t.x - b.t.w, 0, b.t.x - q.b), dy = (q) => Math.abs(b.t.y - q.k);
      const u = s.yatay.filter((q) => q.k < b.t.y + 5 * b.t.h && b.t.y - q.k < 10 * b.t.h && dx(q) < 5 * b.t.h && [q.a, q.b].every((x) => s.dikey.some((v) => Math.abs(v.k - x) < 0.01 && Math.abs(v.b - q.k) < 0.01 && v.b - v.a > 3 * b.t.h))).sort((p, q) => dx(p) + dy(p) - dx(q) - dy(q))[0];
      // Üst katta çerçevenin üstü kirişle birleşir: tabana oturan en dış iki düşey kenar
      // Perde boyunca çizilen, üstü döşemede biten kolon: genişliği b veya h olan düşey kenar çifti
      let cift = null; if (!u && !b.tip && b.bh && s.olcek) {
        const dv = s.dikey.filter((v) => Math.abs(v.k - b.x) < 12 * b.t.h && v.b < b.t.y && b.t.y - v.b < 30 * b.t.h && v.b - v.a > 12 * b.t.h);
        for (const p of dv) for (const q of dv) if (q.k > p.k && Math.abs(p.a - q.a) < 0.01 && Math.abs(p.b - q.b) < 0.01 && b.bh.some((w) => Math.abs(q.k - p.k - w * s.olcek / 100) < 0.01)) { const o = Math.abs((p.k + q.k) / 2 - b.x); if (!cift || o < cift[0]) cift = [o, p.k, q.k]; }
      }
      const tb = u || cift ? null : s.yatay.filter((q) => q.k < b.t.y && dx(q) < 10 * b.t.h).map((q) => [q, s.dikey.filter((v) => Math.abs(v.a - q.k) < 0.005 && v.k > q.a - 0.01 && v.k < q.b + 0.01 && v.b - v.a > 12 * b.t.h && v.b < b.t.y + b.t.h).map((v) => v.k)]).filter(([, v]) => Math.max(...v) - Math.min(...v) > 2 * b.t.h).sort((p, q) => dx(p[0]) + dy(p[0]) - dx(q[0]) - dy(q[0]))[0];
      b.cerceve = u ? [u.a, u.b, u.k] : cift ? [cift[1], cift[2], b.t.y] : tb ? [Math.min(...tb[1]), Math.max(...tb[1]), b.t.y] : [b.t.x, b.t.x + b.t.w, b.t.y]; b.etiket = [];
     } else { b.etiket = []; // perde görünüşünün çerçevesi: başlığın altındaki köşeli üst çizgi
      const dx = (q) => Math.max(q.a - b.t.x - b.t.w, 0, b.t.x - q.b), u = s.yatay.filter((q) => q.k < b.t.y && b.t.y - q.k < 8 * b.t.h && dx(q) < b.t.h && [q.a, q.b].every((x) => s.dikey.some((v) => Math.abs(v.k - x) < 0.01 && Math.abs(v.b - q.k) < 0.01 && v.b - v.a > 3 * b.t.h))).sort((p, q) => q.k - p.k)[0];
      b.cerceve = u ? [u.a, u.b, u.k] : [b.t.x, b.t.x + b.t.w, b.t.y]; } }
    const det = baslik.filter((b) => b.tip && !b.perde), gor = baslik.filter((b) => !b.tip), per = baslik.filter((b) => b.perde);
    for (const b of det) { // 'S902,S903' benzer eleman listesi başlığın hemen yanında
      b.adlar = [b.ad];
      for (const t of s.yazi) if (!t.dik && /^([SP][A-Z]{0,2}\d{2,3})(\s*,\s*[SP][A-Z]{0,2}\d{2,3})*,?$/.test(t.s) && Math.abs(t.y - b.t.y) < 5 * b.t.h && t.ox > b.cerceve[0] - 2 * b.t.w && t.ox < b.cerceve[1] + 2 * b.t.w) {
        const en = det.filter((q) => Math.abs(q.t.y - t.y) < 5 * b.t.h).sort((p, q) => Math.abs((p.cerceve[0] + p.cerceve[1]) / 2 - t.ox) - Math.abs((q.cerceve[0] + q.cerceve[1]) / 2 - t.ox))[0]; if (en === b) b.adlar.push(...t.s.split(',').map((v) => v.trim()).filter(Boolean));
      }
    }
    const uzak = (c, x) => Math.max(c[0] - x, 0, x - c[1]);
    const satirda = (l, y) => { const u = l.filter((b) => b.y > y); return u.filter((b) => !u.some((q) => q !== b && q.y < b.y - 3 * b.t.h && uzak(q.cerceve, (b.cerceve[0] + b.cerceve[1]) / 2) < 1.5)); };
    for (const t of D) {
      okunan.add(t.ham); let hedef = null;
      const yakinK = satirda([...det, ...gor], t.oy).sort((p, q) => uzak(p.cerceve, t.x) - uzak(q.cerceve, t.x))[0];
      // perde görünüşünde boyu yazılı dik yazılar perdenindir, boysuz 'nØd/s' ise yanındaki kolonun etriyesidir
      if (t.dik) {
        const pd = t.don.boy === null ? null : satirda(per, t.oy).map((b) => uzak(b.cerceve, t.x)).sort((p, q) => p - q)[0]; // boyu yazılı dik çubuk: kolon detayı ile perdeden yakın olanına
        if (yakinK && (t.don.boy === null || (yakinK.tip && !(pd < uzak(yakinK.cerceve, t.x))))) hedef = yakinK;
      }
      else if (!t.dik && t.don.boy !== null) { // kılavuz çizgisi solda bir kolona gidiyor mu
        const k = s.yatay.filter((q) => Math.abs(q.k - (t.y + t.h / 2)) < 0.8 * t.h && t.x - q.b > -0.5 * t.h && t.x - q.b < 1.2 * t.h && q.b - q.a > t.h);
        let x = null; for (const q of k) { let a = q.a; for (let i = 0; i < 30; i++) { const z = s.yatay.find((w) => Math.abs(w.k - q.k) < 2e-3 && w.a < a - 1e-3 && w.b >= a - 2e-3); if (!z) break; a = z.a; } x = Math.min(x ?? Infinity, a); }
        if (x !== null) hedef = gor.concat(det).filter((b) => b.y > t.y && x > b.cerceve[0] - 0.1 && x < b.cerceve[1] + 0.1).sort((p, q) => p.y - q.y)[0] || null;
      }
      if (hedef) { hedef.etiket.push(t); continue; }
      // perde görünüşü: iki yan kolon arasındaki alan
      const p = per.filter((b) => b.y > t.y - 1).map((b) => [b, uzak(b.cerceve, t.ox), Math.abs(b.x - t.ox)]).sort((a, b) => a[1] - b[1] || a[2] - b[2]);
      const ic = p.find(([b]) => { const sol = gor.filter((g) => g.cerceve[1] <= b.x && Math.abs(g.y - b.y) < 6).sort((x, y) => y.cerceve[1] - x.cerceve[1])[0], sag = gor.filter((g) => g.cerceve[0] >= b.x && Math.abs(g.y - b.y) < 6).sort((x, y) => x.cerceve[0] - y.cerceve[0])[0]; return sol && sag && t.x > sol.cerceve[1] - 0.05 && t.x < sag.cerceve[0] + 0.05; }) || (p[0] && p[0][1] < 6 ? p[0] : null);
      if (ic) ic[0].etiket.push(t); else ekle({ ad: 'Kolon açılımı', tur: 'kolon', kat: null, rol: 'okunamayan', carpanlar: [0], d: t.don.parca[0].d, boy: t.don.boy, kutu: kutusu(t), neden: `"${t.s}" yazısının hangi elemana ait olduğu bulunamadı`, yazi: t.s });
    }
    const temelde = (t) => TEM.some((q) => Math.abs(q.x - t.x) < 12 && Math.abs(q.y - t.y) < 3 && (t.dik ? t.y : t.y) < q.y + (t.dik ? 0 : q.h) && t.y > q.y - 3);
    for (const b of baslik) {
      const ks = { b, s, liste: (b.adlar || [b.ad]).length, boyuna: b.etiket.filter((t) => t.don.boy !== null && t.don.parca[0].n && !temelde(t)), filiz: b.etiket.filter((t) => t.don.boy !== null && t.don.parca[0].n && temelde(t)),
        etr: b.etiket.filter((t) => t.don.boy === null && t.don.aralik && !temelde(t)), tEtr: b.etiket.filter((t) => t.don.boy === null && t.don.aralik && temelde(t)), hepsi: b.etiket };
      for (const a of b.adlar || [b.ad]) (b.tip ? elemanAl(a).det : elemanAl(a).gor).push(ks);
    }
  }

  for (const [ad, g] of bekleyen) {
    const l = [...E.values()].filter((e) => e.ad === ad).sort((p, q) => katNo(p.kat) - katNo(q.kat));
    if (!l.length) { E.set('?|' + ad, { ad, kat: null, b: null, h: null, sekil: [], ciroz: [], plan: [], ...g }); continue; }
    // Ad birden çok katta geçiyorsa (ortak pafta ya da her katta yinelenen ad): açılım sayısı kat sayısına eşitse sırayla, değilse hepsine
    if (l.length > 1 && g.det.length === l.length) l.forEach((e, i) => { e.det.push(g.det[i]); e.gor.push(...g.gor); });
    else { l.forEach((e) => { e.det.push(...g.det); e.gor.push(...g.gor); });
      if (l.length > 1 && !l.every((e) => e.ortak)) uyar('uyari', `${ad}: aynı ad ${l.length} katta geçiyor (${l.map((e) => e.kat).join(', ')}), düşey açılım hepsi için kullanıldı`, kutusu((g.det[0] || g.gor[0]).b.t)); }
  }

  // ------------------------------------------------------------------ TEKİL / SÜREKLİ TEMEL, BAĞ KİRİŞİ
  const cmYap = (y) => { const v = Number(y.replace(',', '.')); return /[.,]/.test(y) ? v * 100 : v; };
  /** Yazının ait olduğu temel: { tip, ad|null (tip detayı), olcu, detay } */
  const temelAdi = (y) => {
    const Y = TR(y).trim(), detay = /DETAY|AÇILIM|KES[İI]T/.test(Y), say = (r) => (r.match(/\d+(?:[.,]\d+)?/g) || []).map(cmYap); let m;
    if ((m = Y.match(/^(T|TB|TT|TM)\s*-?\s*0*(\d+[A-Z]?)(?![A-ZÇĞİÖŞÜ0-9])(.*)$/))) return { tip: 'tekil', ad: m[1] + m[2], olcu: say(m[3].replace(/\d+\s*ADET/, '')), detay };
    if ((m = bagAd(y))) return { tip: 'bag', ad: m[1], olcu: say(Y.slice(m[0].length)), detay };
    if ((m = Y.match(/^(ST|SRT|SL|TL)\s*-?\s*0*(\d+[A-Z]?)(?![A-ZÇĞİÖŞÜ0-9])(.*)$/))) return { tip: 'surekli', ad: m[1] + m[2], olcu: say(m[3].replace(/\d+\s*ADET/, '')), detay };
    if (/^TEK[İI]L TEMEL/.test(Y) && detay) return { tip: 'tekil', ad: null, olcu: [], detay };
    if (/^BA[ĞG] K[İI]R[İI][ŞS]/.test(Y) && detay) return { tip: 'bag', ad: null, olcu: [], detay };
    if (/^S[ÜU]REKL[İI] TEMEL/.test(Y) && !/PLANI/.test(Y) && (detay || /\d/.test(Y))) return { tip: 'surekli', ad: detay ? null : 'Sürekli temel', olcu: detay ? [] : say(Y), detay };
    return null;
  };
  const TIPAD = { tekil: 'Tekil temel', bag: 'Bağ kirişi', surekli: 'Sürekli temel' };
  const temelSistem = (s, D) => {
    const plan = new Map(), detay = [], yer = [], radye = s.yazi.some((t) => /^RADYE\b/.test(TR(t.s)));
    for (const t of s.yazi) { if (t.don || !t.h) continue; const a = temelAdi(t.s); if (!a) continue;
      if (a.detay) { detay.push({ ...a, t, adet: adetYazisi(s, t), etiket: [] }); continue; }
      if (!a.olcu.length) { const o = s.yazi.find((q) => q !== t && q.dik === t.dik && /^\(?\s*\d+([.,]\d+)?\s*[x×*\/]\s*\d+/.test(q.s) && Math.hypot(q.x - t.x, q.y - t.y) < 3 * t.h); if (o) a.olcu = (o.s.match(/\d+(?:[.,]\d+)?/g) || []).map(cmYap); }
      const k = a.tip + '|' + a.ad; if (!plan.has(k)) plan.set(k, { tip: a.tip, ad: a.ad, olcu: a.olcu, n: 0, etiket: [], kutu: kutusu(t) }); const p = plan.get(k); p.n++; if (!p.olcu.length) p.olcu = a.olcu; yer.push({ t, p, no: p.n }); }
    if (!plan.size && !detay.length) return { var_: false, radye };
    const pp = Number(s.yazi.map((t) => TR(t.s).match(/PAS\s*P(?:AYI|\.)?\s*[:=]?\s*(\d+(?:[.,]\d+)?)\s*CM/)?.[1]).find(Boolean)?.replace(',', '.')) || null;
    // Her donatı yazısı üstündeki en yakın detaya, detay yoksa planda en yakın temele bağlanır (radyeli paftada yalnız detaylar)
    const uzaklik = (a, t) => Math.max(a.t.x - t.ox, 0, t.ox - a.t.x - (a.t.dik ? 0 : a.t.w)) + Math.abs(a.t.y - t.oy), bagli = [];
    for (const t of D) { if (okunan.has(t.ham) || /sehpa/i.test(t.s)) continue;
      const d = detay.filter((a) => a.t.y > t.oy - a.t.h).map((a) => [a, uzaklik(a, t)]).sort((p, q) => p[1] - q[1])[0], y = radye ? null : yer.map((a) => [a, uzaklik(a, t)]).sort((p, q) => p[1] - q[1])[0];
      if (d && d[1] < 45 * d[0].t.h && !(y && y[1] < d[1])) { d[0].etiket.push(t); bagli.push(t); } else if (y && y[1] < 40 * y[0].t.h) { y[0].p.etiket.push([t, y[0].no]); bagli.push(t); } }
    const [cz, olcek] = cizgiler(s, bagli, 2.2), cizgi = new Map(cz), donatili = new Set(), ayniOlcu = (a, b) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) < 0.6);
    const yazdir = (tip, ad, l, tekrar, olcu, ekNeden) => { let oldu = false;
      const boylar = l.filter((t) => t.don.boy > 0).map((t) => t.don.boy);
      for (const t of l) {
        okunan.add(t.ham); const d = t.don, c = cizgi.get(t), p0 = d.parca[0], ned = ekNeden ? [ekNeden] : []; let boy = d.boy, adet = null;
        if (d.boy !== null) { const ol = boyAl(t, c, olcek); boy = ol.boy; if (ol.neden) ned.push(ol.neden); }
        else if (c && olcek && !c.yedek && !(c.kanca > 1e-3)) { boy = Math.round(c.olcu ?? c.u / olcek * 100); ned.push(`"${t.s}": boy yazılmamış; çizilen çubuktan ölçülen ${boy} cm kullanıldı`); }
        else ned.push(`"${t.s}": ${TIPAD[tip].toLocaleLowerCase('tr')} ${ad} donatısının boyu yazılmamış, çizimden de ölçülemedi`);
        if (!p0.n) { // adet = (dağıldığı kenar − 2 paspayı) / aralık + 1
          const [a, b] = olcu, yatik = a && b && boy > 0 ? (Math.abs(boy - a) <= Math.abs(boy - b) ? [a, b] : [b, a]) : null, ortu = pp ?? (yatik && boylar.length && [a, b].some((k) => boylar.some((v) => v < k && k - v <= 20)) ? Math.min(...[a, b].flatMap((k) => boylar.filter((v) => v < k && k - v <= 20).map((v) => (k - v) / 2))) : null);
          if (tip === 'tekil' && yatik && ortu !== null && d.aralik) { adet = Math.floor((yatik[1] - 2 * ortu) / d.aralik + 1e-6) + 1; ned.push(`"${t.s}": adet yazılmamış; (${yatik[1]} − 2×${virgul(ortu)}) / ${d.aralik} + 1 = ${adet} adet${pp === null ? ' (paspayı çubuk boyundan)' : ''}`); }
          else ned.push(`"${t.s}": ${TIPAD[tip].toLocaleLowerCase('tr')} ${ad} donatısının adedi yazılmamış, ${tip === 'tekil' ? 'temel kenarı veya paspayı okunamadı' : 'dağıldığı boy ölçülemedi'}`);
        }
        for (const q of d.parca) { ekle({ et: t, ad: `${TIPAD[tip]} ${ad}`.replace('Sürekli temel Sürekli temel', 'Sürekli temel').replace(/Bağ kirişi BA[ĞG] K[İI]R[İI][ŞS][İI]/, 'Bağ kirişi'), tur: 'temel', kat: 'TEMEL', rol: d.etr ? 'etriye' : /[üu]st/i.test(d.ek) ? 'üst' : tip === 'tekil' ? 'taban' : 'boyuna/enine', carpanlar: [d.carpan, q.n ?? adet ?? 0], d: q.d, boy, kutu: kutusu(t, ...(c ? c.noktalar : [])), neden: ned, yazi: t.s, tekrar }); oldu = true; }
      } return oldu; };
    for (const a of detay) {
      if (!a.etiket.length) continue; let hedef = [...plan.values()].filter((p) => p.tip === a.tip && (a.ad ? p.ad === a.ad : true));
      const top = topla(hedef.map((p) => p.n)), ad = a.ad || 'tip', farkli = !a.ad && hedef.some((p) => !ayniOlcu(p.olcu, hedef[0].olcu)), ic = `${TIPAD[a.tip]} ${ad}`, n = a.adet || top || 1;
      const neden = a.adet && top && a.adet !== top ? `${ic} detayında ${a.adet} adet yazıyor, planda ${top} adet var; detaydaki ${a.adet} adet kullanıldı` : !a.adet && !top ? `${ic} detayı var, planda bu adda temel bulunamadı; 1 adet kullanıldı` : farkli ? `${ic} detayı tek, plandaki ölçüler farklı; detaydaki boylar ${n} adet için kullanıldı` : null;
      if (yazdir(a.tip, ad, a.etiket, { n, neden }, a.olcu.length >= 2 ? a.olcu : hedef[0]?.olcu || [], null)) hedef.forEach((p) => donatili.add(p));
    }
    for (const p of plan.values()) if (p.etiket.length) { // planda yanına yazılmış: tek örnekte yazılıysa aynı adlı hepsi için geçerlidir
      const ornek = new Set(p.etiket.map(([, no]) => no)), hepsinde = ornek.size === 1 && p.n > 1; yazdir(p.tip, p.ad, p.etiket.map(([t]) => t), hepsinde ? { n: p.n, neden: null } : null, p.olcu, ornek.size > 1 && ornek.size < p.n ? `${TIPAD[p.tip]} ${p.ad} planda ${p.n} adet, donatısı ${ornek.size} tanesinde yazıyor; yalnız yazılanlar kullanıldı` : null); donatili.add(p); }
    const bk = kirisDonatili.get('TEMEL'); // bağ kirişi açılımları ayrı paftada olabilir
    for (const tip of ['tekil', 'surekli', 'bag']) { const l = [...plan.values()].filter((p) => p.tip === tip && !donatili.has(p) && !(tip === 'bag' && bk?.has(p.ad))); if (l.length) eksikIki(`${TIPAD[tip]} (${topla(l.map((p) => p.n))} adet: ${l.slice(0, 8).map((p) => p.ad).join(', ')}${l.length > 8 ? ' …' : ''}): donatısı temel paftasında bulunamadı`); }
    sayim.temel = topla([...plan.values()].filter((p) => p.tip !== 'bag').map((p) => p.n));
    return { var_: true, radye };
  };

  // ------------------------------------------------------------------ TEMEL
  const filizT = new Map(), etrT = new Map(), temelS = [...new Set([...al('temel'), ...al('temelDonati')].map((s) => s.pf.kutu.join()))].map((k) => [...al('temel'), ...al('temelDonati')].find((s) => s.pf.kutu.join() === k));
  for (const s of temelS) {
    const D = s.yazi.filter((t) => t.don), sat = (t) => s.yazi.filter((q) => q !== t && !q.dik && Math.abs(q.y - t.y) < 0.4 * t.h);
    for (const t of D) if (!t.dik) {
      const r = sat(t), a = r.filter((q) => q.x < t.x && t.x - q.x < 30 * t.h && AD.test(q.s)).sort((p, q) => q.x - p.x)[0]; if (!a) continue;
      const say = r.filter((q) => q.x > t.x && q.x - t.x < 60 * t.h && /^\d+$/.test(q.s)).sort((p, q) => p.x - q.x).map((q) => Number(q.s));
      if (t.don.boy === null && !t.don.aralik && say.length) { filizT.set(a.s, { t, parca: t.don.parca, boy: say[0], s }); okunan.add(t.ham); }
      else if (t.don.boy !== null && t.don.aralik && say.length >= 2) { etrT.set(a.s, { t, a: say[0], b: say[1], s }); okunan.add(t.ham); }
    }
    const ozel = temelSistem(s, D); // tekil/sürekli temel ve bağ kirişi
    const L = D.filter((t) => !okunan.has(t.ham) && t.don.boy !== null && !/sehpa/i.test(t.s)), kes = s.yazi.filter((t) => /KES[İI]T/.test(TR(t.s)) && /TEMEL/.test(TR(t.s)));
    const [cz, olcek] = cizgiler(s, L.filter((t) => t.don.aralik), 2.2);
    const ana = [];
    // Kesitlerde derinlik yönü çoğu kez büyütülür (ör. 2 kat); büyütme, ölçüsü yazılı kenarlardan bulunur
    const bz = cz.flatMap(([, c]) => c?.kenar || []).filter(([, v]) => v >= 100).map(([u, v]) => u / (olcek || 1) * 100 / v).filter((r) => r > 1.3), abarti = bz.length ? Math.round(med(bz)) : 1;
    for (const [t, c] of cz) {
      okunan.add(t.ham); const d = t.don, planda = /alt|[uü]st/i.test(d.ek);
      const cizili = c?.tutar; let kk = null; if (!planda) { kk = cizili ? kes.filter((q) => q.dik === t.dik).map((q) => [q, t.dik ? (q.x <= t.x ? t.x - q.x : 1e3) : Math.hypot(q.ox - t.ox, q.y - t.y)]).sort((p, q) => p[1] - q[1])[0] : kes.map((q) => [q, Math.hypot(q.ox - t.ox, q.oy - t.oy)]).sort((p, q) => p[1] - q[1])[0]; kk = kk && kk[1] < 1e3 ? kk[0].s.replace(/\s*\(.*/, '').replace(/\s*TEMEL.*/i, '') : null; }
      let neden = null;
      // Kuyu yan yüzünde: yazı çubuk değil dağılım okunun yanındadır; o zaman adet okun boyuyla sağlanır
      const ok = c && olcek && !cizili ? c.u / olcek * 100 : null, okTutar = ok && [1, abarti].some((f) => Math.abs(d.parca[0].n - ok / f / d.aralik) <= 1.5);
      const ol = d.boy <= 0 || (c && !cizili && !okTutar) ? boyAl(t, c, olcek) : { boy: d.boy, neden: null }; if (ol.neden) neden = ol.neden; else if (cizili) saglama.cizgiTutan++; else if (!c) saglama.cizgiYok++;
      if (cizili && !planda && d.boy > 40) ana.push({ t, c, dik: t.dik, kk });
      t.satir = { ad: planda ? 'Radye ilave' : `Radye ${kk || 'kesit'}`, tur: 'temel', kat: 'TEMEL', rol: planda ? (/alt/i.test(d.ek) ? 'ilave alt' : 'ilave üst') : 'hasır', carpanlar: [d.carpan, d.parca[0].n], d: d.parca[0].d, boy: ol.boy, kutu: kutusu(t, ...(c ? c.noktalar : [])), neden, yazi: t.s };
    }
    // Hasır sağlaması: aynı aralıktaki şeritlerin toplamı (n×s) radyenin dik boyutunu örtmeli
    const rad = s.yazi.find((t) => /^RADYE$/i.test(t.s)); let boyut = null;
    if (rad) { const uzunY = s.yatay.filter((q) => q.a < rad.x && q.b > rad.x && q.b - q.a > 1.5), dv = s.dikey.filter((q) => q.a < rad.y - 0.3 && q.b > rad.y + 0.3 && q.b - q.a > 1.5);
      // RADYE yazısını saran en büyük dikdörtgen; pafta çerçevesi (başlık ya da kesit başlığını da sarar) hariç
      const dis = s.yazi.filter((t) => /KES[İI]T|PLANI|L[İI]STES[İI]/.test(TR(t.s))), kose = [];
      for (const v of dv) if (v.k < rad.x) for (const w of dv) if (w.k > rad.x && Math.abs(v.a - w.a) < 0.02 && Math.abs(v.b - w.b) < 0.02 && [v.a, v.b].every((k) => uzunY.some((q) => Math.abs(q.k - k) < 0.02 && q.a < v.k + 0.02 && q.b > w.k - 0.02)) && !dis.some((t) => t.x > v.k && t.x < w.k && t.y > v.a && t.y < v.b)) kose.push([w.k - v.k, v.b - v.a]);
      boyut = kose.sort((p, q) => q[0] * q[1] - p[0] * p[1])[0]; }
    if (boyut && ana.length) for (const dik of [false, true]) {
      const hedef = (dik ? boyut[0] : boyut[1]) * 100 / (olcek || 1); // çizim birimi m varsayılmaz: ölçek donatı boylarından
      for (const a of new Set(ana.filter((q) => q.dik === dik && q.kk).map((q) => q.t.don.aralik))) {
        const l = ana.filter((q) => q.dik === dik && q.kk && q.t.don.aralik === a), ser = new Map(); for (const q of l) ser.set(q.kk, Math.max(ser.get(q.kk) || 0, q.t.don.parca[0].n));
        const top = topla([...ser.values()]) * a, tutar = Math.abs(top - hedef) <= a * ser.size + 6;
        if (tutar) uyar('bilgi', `Radye ${dik ? 'düşey' : 'yatay'} Ø/${a} hasır: ${[...ser].map(([k, n]) => `${k} ${n} adet`).join(' + ')} × ${a} cm = ${top} cm, radye boyutu ${Math.round(hedef)} cm; tutuyor`);
        else for (const q of l) q.t.satir.neden = `kesitlerdeki adetler × aralık ${top} cm tutuyor, radye boyutu ${Math.round(hedef)} cm; hasırın bir bölümü eksik ya da fazla gösterilmiş olabilir`;
      }
    } else if (ana.length) uyar('uyari', 'Radye dış ölçüsü bulunamadı; hasır adetleri radye boyutuyla sağlanamadı');
    for (const [t] of cz) ekle({ et: t, ...t.satir });
    for (const t of L) if (!t.don.aralik) { okunan.add(t.ham);
      if (t.don.parca[0].n) ekle({ et: t, ad: 'Radye', tur: 'temel', kat: 'TEMEL', rol: 'diğer', carpanlar: [t.don.carpan, t.don.parca[0].n], d: t.don.parca[0].d, boy: t.don.boy, kutu: kutusu(t), neden: `"${t.s}": radyedeki yeri ve tekrar olup olmadığı çizimden anlaşılamadı`, yazi: t.s }); }
    for (const t of D) if (!okunan.has(t.ham) && /sehpa/i.test(t.s)) { okunan.add(t.ham); const d = t.don, n = d.carpan * (d.parca[0].n || 0);
      if (n > 0 && d.boy > 0) for (const p of d.parca) ekle({ et: t, ad: 'Sehpa', tur: 'temel', kat: 'TEMEL', rol: 'sehpa', carpanlar: [d.carpan, p.n], d: p.d, boy: d.boy, kutu: kutusu(t), yazi: t.s,
        neden: { m: `sehpa donatısı projede adet ve boyuyla yazılı (${t.s}); yazılan değer kullanıldı, resmî hakedişte ayrıca ödenmeyebilir`, okuma: [{ etiket: `${n} adet sehpa` }, { etiket: 'Sayma', yok: true }] } });
      else uyar('uyari', `"${t.s}": sehpa donatısının adedi veya boyu yazılmamış; eklenmedi`, kutusu(t)); }
    if (!ana.length && !(ozel.var_ && !ozel.radye)) eksikIki('Temel paftasında radye/temel donatısının adet ve boyu bulunamadı; donatı listesi tek başına metraj için yeterli değil');
  }
  if (!temelS.length) eksikIki('Temel donatı paftası bulunamadı');

  // ------------------------------------------------------------------ KOLON/PERDE SATIRLARI
  const temelSayilan = new Set();
  for (const e of [...E.values()].sort((p, q) => katNo(p.kat) - katNo(q.kat) || (p.kat || '').localeCompare(q.kat || '') || p.ad.localeCompare(q.ad))) {
    const kaynak = e.det[0] || e.gor[0], perde = e.ad[0] === 'P';
    const tip = e.det[0]?.b.tip, oran = e.b ? Math.max(e.b, e.h) / Math.min(e.b, e.h) : null;
    const tur = perde ? 'bodrumPerde' : tip ? (tip === 'PERDE' ? 'perde' : 'kolon') : oran !== null ? (oran >= 6 ? 'perde' : 'kolon') : 'kolon';
    e.tur = tur; sayim[tur] = (sayim[tur] || 0) + 1;
    const tekrar = tekrarBul(e.kat, e.ad, e.det[0]?.b.adet, e.det[0]?.liste);
    const yaz = (o) => { if (o.temel && !ilkKat) return; ekle({ tekrar: o.rol === 'çiroz' ? null : tekrar, ad: e.ad, tur, kat: o.temel ? 'TEMEL' : e.kat, ...o }); e.var = true; };
    if (!e.kat) eksikIki(`${e.ad}: düşey açılımı var, bulunduğu katın kolon aplikasyon planı yok`);
    const ilkKat = !temelSayilan.has(e.ad); temelSayilan.add(e.ad); // aynı ad birkaç kattaysa filiz ve temel etriyesi yalnız en alt katta sayılır
    if (e.det.length > 1) uyar('uyari', `${e.ad}: birden fazla düşey açılımı var, ilki sayıldı`, kutusu(e.det[1].b.t));
    if (!kaynak) { eksikIki(`${e.kat ? e.kat + ' ' : ''}${e.ad}: planda var, düşey donatı açılımı bulunamadı`); }
    const ky = kaynak && kutusu(kaynak.b.t);
    if (kaynak?.b.tip) { const artik = [...kaynak.filiz.slice(1), ...kaynak.tEtr.slice(1), ...(perde ? [] : kaynak.hepsi.filter((t) => (t.don.boy === null ? !t.don.aralik : !t.don.parca[0].n)))]; if (artik.length) uyar('uyari', `${e.kat ? e.kat + ' ' : ''}${e.ad} detayındaki ${artik.map((t) => `"${t.s}"`).join(', ')} yazısı sayılmadı (boyu/adedi yok ya da ikinci kez yazılmış); kontrol edin`, kutusu(artik[0])); }
    if (kaynak && !perde) {
      // Boyuna donatı
      const mb = kaynak.boyuna[0]; if (!mb) eksikler.push({ kalem: 'demir.kalin', neden: `${e.kat ? e.kat + ' ' : ''}${e.ad}: boyuna donatı yazısı bulunamadı` });
      else {
        // Aynı detayda birden çok boyuna yazısı: hepsi sayılır; ilki tek başına kesitle tutuyorsa öbürleri tekrar olabilir, uyarılır
        const tumu = kaynak.boyuna, ilkTutar = tumu.length > 1 && e.kesit && ayniTop(parcaTop(mb.don.parca), e.kesit.bar), sayilan = ilkTutar ? [mb] : tumu, parcalar = sayilan.flatMap((t) => t.don.parca.map((p) => ({ ...p, t })));
        const ned = [], top = parcaTop(parcalar);
        if (ilkTutar) ned.push(`görünüşte ${tumu.slice(1).map((t) => t.s).join(' ; ')} de yazıyor; kolon kesiti yalnız ${mb.s} ile tuttuğundan o sayılmadı, ${mb.s} kullanıldı`);
        else if (tumu.length > 1 && !(e.kesit && ayniTop(top, e.kesit.bar))) ned.push(`görünüşte birden fazla boyuna donatı yazısı var (${tumu.map((t) => t.s).join(' ; ')}); hepsi kullanıldı`);
        const capNed = new Map(parcalar.map((p) => [p.d, []])), tekCap = capNed.size === parcalar.length;
        // karşılaştırma çap çap yapılır: yalnız uyuşmayan çapın satırı belirsiz olur; bir kaynakta hiç olmayan çap varsa hepsi
        const karsi = (diger, m, et1, et2) => { const ayniCap = diger.size === top.size && [...top.keys()].every((d) => diger.has(d));
          for (const [d, l] of capNed) if (!ayniCap) l.push(m); else if (diger.get(d) !== top.get(d)) l.push(tekCap ? { m, okuma: [{ etiket: `${top.get(d)} adet (${et1})`, carpanlar: [top.get(d)] }, { etiket: `${diger.get(d)} adet (${et2})`, carpanlar: [diger.get(d)] }] } : m); };
        if (e.kesit) karsi(e.kesit.bar, `düşey açılımda ${topYaz(top)}, kolon kesitinde ${topYaz(e.kesit.bar)} yazıyor`, 'düşey açılım', 'kolon kesiti'); else uyar('uyari', `${e.kat ? e.kat + ' ' : ''}${e.ad}: kolon kesiti bulunamadı, boyuna donatı ikinci kaynakla sağlanamadı`, ky);
        for (const g of [...e.det.slice(1), ...e.gor]) { const t = g.boyuna[0]; if (g === kaynak || !t) continue; const o = parcaTop(t.don.parca); if (!ayniTop(o, top)) karsi(o, `başka görünüşte ${t.s}`, 'kendi detayı', 'komşu görünüş');
          else if (Math.abs(t.don.boy - mb.don.boy) > 2.5) ned.push({ m: `boy bir görünüşte ${mb.don.boy}, diğerinde ${t.don.boy} cm`, okuma: [{ etiket: `${mb.don.boy} cm (kendi detayı)`, boy: mb.don.boy }, { etiket: `${t.don.boy} cm (komşu görünüş)`, boy: t.don.boy }] }); } // görünüşler 5 cm'ye yuvarlı yazar
        // çizilen çubuk boyu
        for (const t of sayilan) {
          let mboy = t.don.boy; const nb = []; if (kaynak.b.tip || mboy <= 0) { const ol = boyAl(t, donatiCizgisi(kaynak.s, t, 3, kaynak.s.olcek), kaynak.s.olcek); mboy = ol.boy; if (ol.neden) nb.push(ol.neden); }
          for (const p of t.don.parca) yaz({ et: t, ortak: kaynak.b, rol: 'boyuna', carpanlar: [p.n], d: p.d, boy: mboy, kutu: kutusu(t), neden: [...ned, ...nb, ...capNed.get(p.d)], yazi: t.s });
        }
      }
      // Etriye
      const kap = e.sekil.filter((t) => t.kapali), ac = e.sekil.filter((t) => t.es && !t.kapali), belirsizSekil = e.sekil.some((t) => !t.es);
      if (!e.sekil.length) eksikler.push({ kalem: 'demir.ince', neden: `${e.kat ? e.kat + ' ' : ''}${e.ad}: etriye şekli (boyu) bulunamadı` });
      const ke = e.kesit?.etr, sinif = (g) => { const uc = [], gv = [], duz = []; for (const t of g.etr) { const k = t.don.ek; (/gövde/i.test(k) ? gv : /uç/i.test(k) ? uc : ac.length && ke?.ucAralik && ke.ucAralik !== ke.aralik ? (t.don.aralik === ke.ucAralik ? uc : t.don.aralik === ke.aralik ? gv : duz) : duz).push(t); } return { uc, gv, duz }; };
      const S = sinif(kaynak), n = (l) => topla(l.map((t) => t.don.parca[0].n));
      const denet = (l) => l.map((t) => adetDenetle(t, bolgeBoyu(kaynak.s, t, kaynak.s.olcek)) || (bolgeBoyu(kaynak.s, t, kaynak.s.olcek) ? null : 'etriye bölgesinin boyu okunamadı')).filter(Boolean);
      const digerUc = [...e.det.slice(1), ...e.gor].filter((g) => g !== kaynak).map((g) => [g, sinif(g)]);
      const etrYaz = (sek, l, rol, digerAd) => {
        for (const t of sek) {
          const ad = n(l), dl = [...new Set(l.map((q) => q.don.parca[0].d))], cap = dl.length === 1 ? dl[0] : t.don.parca[0].d, ned = denet(l).map((q) => (q.m && l.length === 1 ? { m: q.m, okuma: [{ etiket: `${q.n} adet (yazı)` }, { etiket: `${q.v} adet (aralıktan)`, carpanlar: [q.v, t.es ? t.es.length : 1] }] } : q.m || q));
          if (!l.length) ned.push(`${rol} adedi düşey açılımda yazmıyor`);
          if (belirsizSekil || !t.es) ned.push({ m: 'etriye şeklinin kaç parça olduğu çizimden okunamadı', engel: true });
          if (ke && !l.some((q) => q.don.aralik === (rol === 'uç etriye' && ke.ucAralik ? ke.ucAralik : ke.aralik))) ned.push(`açılımda aralık ${l.map((q) => q.don.aralik).join('/')} cm, kolon kesitinde ${ke.aralik}${ke.ucAralik ? '/[' + ke.ucAralik + ']' : ''} cm; düşey açılımdaki adet kullanıldı`);
          if (l.some((q) => q.don.parca[0].d !== t.don.parca[0].d)) ned.push({ m: `açılımda Ø${dl.join('/')}, etriye şeklinde Ø${t.don.parca[0].d}; Ø${cap} kullanıldı`, okuma: [{ etiket: `Ø${cap} (düşey açılım)` }, { etiket: `Ø${t.don.parca[0].d} (etriye şekli)`, d: t.don.parca[0].d }] });
          const parcaN = t.es ? t.es.length : 1, baska = [...new Set(digerUc.map(([, o]) => n(digerAd(o))).filter((v) => v && v !== ad))];
          if (baska.length && ad) ned.push({ m: `etriye adedi kendi detayında ${ad}, komşu görünüşte ${baska.join(' / ')}; kendi detayı kullanıldı`, okuma: [{ etiket: `${ad} adet (kendi detayı)`, carpanlar: [ad, parcaN] }, ...baska.map((v) => ({ etiket: `${v} adet (komşu görünüş)`, carpanlar: [v, parcaN] }))] });
          yaz({ et: l[0], ortak: kaynak.b, rol, carpanlar: [ad, t.es ? t.es.length : 1], d: cap, boy: t.don.boy, kutu: l[0] ? kutusu(l[0]) : ky, neden: ned, yazi: `${l.map((q) => q.s).join(' + ')} | ${t.s}` });
        }
      };
      if (ac.length) { // perde tipi: kapalı etriye uçlarda, açık (yarım) parçalar gövdede
        etrYaz(kap, S.uc.length ? S.uc : S.duz, 'uç etriye', (o) => o.uc.length ? o.uc : o.duz); etrYaz(ac, S.gv, 'gövde etriyesi', (o) => o.gv);
      } else etrYaz(e.sekil, [...S.duz, ...S.uc, ...S.gv], 'etriye', (o) => [...o.duz, ...o.uc, ...o.gv]);
      // Filiz
      const ft = filizT.get(e.ad), fg = [...e.det, ...e.gor].map((g) => g.filiz[0]).filter(Boolean);
      const temelli = ft || fg.length;
      if (temelli) {
        const kf = e.det[0]?.filiz[0] || null, ned = [], parca = kf ? kf.don.parca : ft ? ft.parca : fg[0].don.parca, boy = kf ? kf.don.boy : ft ? ft.boy : fg[0].don.boy, tabloF = kf && ft ? parcaTop(ft.parca) : null, top = parcaTop(parca), a = parcaTop(mb?.don.parca || []);
        const boylar = [...new Set([...(tabloF ? [ft.boy] : []), ...fg.map((t) => t.don.boy)].filter((v) => v !== boy))], et0 = kf ? 'kendi detayı' : ft ? 'filiz tablosu' : 'görünüş', ik = (v) => (tabloF && tabloF.get(v[0]) === v[1] ? 'filiz tablosu' : 'düşey açılım');
        if (boylar.length) ned.push({ m: `filiz boyu ${boy} cm (${et0}), başka yerde ${boylar.join(' / ')} cm; ${boy} kullanıldı`, okuma: [{ etiket: `${boy} cm (${et0})` }, ...boylar.map((v) => ({ etiket: `${v} cm (${tabloF && v === ft.boy ? 'filiz tablosu' : 'düşey açılım'})`, boy: v }))] });
        const acilim = [...(tabloF ? [tabloF] : []), ...fg.map((t) => parcaTop(t.don.parca))]; // dar görünüş yalnız ana çapı yazar: yazdığı çaplar tutmalı
        for (const p of parca) {
          const l = [...ned], n = top.get(p.d), diger = [...new Set(acilim.map((o) => o.get(p.d)).filter((v) => v && v !== n))], ana = mb ? a.get(p.d) : n;
          if (diger.length || ana !== n) l.push({ m: `filiz Ø${p.d}: ${et0} ${n} adet${diger.map((v) => `, ${ik([p.d, v])} ${v} adet`).join('')}${ana !== n ? `, kolon boyuna donatısı ${ana || 0} adet` : ''}; ${n} kullanıldı`,
            okuma: [{ etiket: `${n} adet (${et0})` }, ...diger.map((v) => ({ etiket: `${v} adet (${ik([p.d, v])})`, carpanlar: [v] })), ...(ana && ana !== n && !diger.includes(ana) ? [{ etiket: `${ana} adet (kolon boyuna donatısı kadar)`, carpanlar: [ana] }] : [])] });
          const yok = acilim.some((o) => [...o.keys()].some((d) => !top.has(d))) || [...a.keys()].some((d) => !top.has(d)); if (yok) l.push(`filiz ${topYaz(top)}, ama kolonda veya açılımda bu listede olmayan bir çap var`);
          yaz({ et: kf || (ft ? ft.t : fg[0]), ortak: kf ? kaynak.b : undefined, temel: true, rol: 'filiz', carpanlar: [p.n], d: p.d, boy, kutu: kutusu(kf || (ft ? ft.t : fg[0])), neden: l, yazi: kf ? kf.s : ft ? `${ft.t.s} l=${boy}` : fg[0].s });
        }
      }
      // Temel içindeki etriye
      const et = etrT.get(e.ad), eg = [...e.det, ...e.gor].map((g) => g.tEtr[0]).filter(Boolean);
      if (et) {
        const ned = [], d = et.t.don, h = 2 * (et.a + et.b) + 16, uzun = Math.max(e.b || 0, e.h || 0), kapN = topla(kap.map((t) => t.es.length)) || 1;
        if (uzun && Math.max(et.a, et.b) > uzun) ned.push(`temel etriyesi ${et.a}×${et.b} cm yazıyor, eleman ${e.b}/${e.h} cm; ${Math.abs(Math.max(et.a, et.b) - 2 * uzun) <= 10 ? 'iki etriyenin toplam boyu olabilir' : 'etriye elemana sığmaz'}; tablodaki boy ${d.boy} cm kullanıldı`);
        else if (Math.abs(h - d.boy) > 6) ned.push(`tabloda ${et.a}×${et.b} etriye için boy ${d.boy} cm yazıyor, kenarlardan ${h} cm çıkıyor`);
        for (const t of eg) if (d.parca[0].n % t.don.parca[0].n || (d.parca[0].n / t.don.parca[0].n !== 1 && d.parca[0].n / t.don.parca[0].n !== kapN)) ned.push(`tabloda ${d.parca[0].n} adet, açılımda ${t.don.parca[0].n} adet`);
        yaz({ et: et.t, temel: true, rol: 'temel içi etriye', carpanlar: [d.parca[0].n], d: d.parca[0].d, boy: d.boy, kutu: kutusu(et.t), neden: ned, yazi: et.t.s });
      } else if (eg.length) {
        const t = eg[0]; if (kap.length) for (const q of kap) yaz({ temel: true, rol: 'temel içi etriye', carpanlar: [t.don.parca[0].n, q.es.length], d: t.don.parca[0].d, boy: q.don.boy, kutu: kutusu(t), neden: `temel içinde ${t.s} yazıyor ama ${etrT.size ? 'kolon etriye tablosunda bu eleman yok' : 'boyu yazmıyor'}; hangi etriyelerin temele indiğini kontrol edin`, yazi: t.s });
        else yaz({ temel: true, rol: 'temel içi etriye', carpanlar: [0], d: t.don.parca[0].d, boy: null, kutu: kutusu(t), neden: `temel içinde ${t.s} yazıyor, boyu bulunamadı`, yazi: t.s });
      }
    }
    if (kaynak && perde) {
      const ft = filizT.get(e.ad), say = kaynak.hepsi.filter((t) => t.don.boy !== null && t.don.parca[0].n), top = (l) => { const o = new Map(); for (const t of l) { const k = t.don.parca[0].d + '|' + t.don.boy; o.set(k, (o.get(k) || 0) + t.don.carpan * t.don.parca[0].n); } return o; };
      const G = top(say), P = top(e.plan), sorun = new Map(); let filizVar = false;
      if (ft) { const k = ft.parca[0].d + '|' + ft.boy; filizVar = G.has(k); if (filizVar && G.get(k) !== ft.parca[0].n) sorun.set(k, { m: `filiz tabloda ${ft.parca[0].n} adet, görünüşte ${G.get(k)} adet`, adet: [[G.get(k), 'perde görünüşü'], [ft.parca[0].n, 'filiz tablosu']] }); }
      for (const [k, v] of P) { const [d, boy] = k.split('|'); if (G.has(k)) { if (G.get(k) !== v) sorun.set(k, { m: `perde adedi: düşey görünüşte toplam ${G.get(k)}Ø${d} l=${boy}, kolon aplikasyon planında ${v}Ø${d} l=${boy}`, adet: [[G.get(k), 'düşey görünüş'], [v, 'kolon aplikasyon planı']] }); continue; }
        const adaylar = [...G].filter(([q, w]) => q.split('|')[0] === d && w === v && !P.has(q) && Math.abs(q.split('|')[1] - boy) <= Math.max(15, 0.1 * boy)), yakin = adaylar.length === 1 ? adaylar[0] : null, gb = yakin && +yakin[0].split('|')[1];
        if (yakin) sorun.set(yakin[0], { m: `perde boyu görünüşte ${gb}, kolon aplikasyon planında ${boy} cm`, okuma: [{ etiket: `${gb} cm (düşey görünüş)`, boy: gb }, { etiket: `${boy} cm (kolon aplikasyon planı)`, boy: +boy }] }); else { const m = `kolon aplikasyon planındaki ${v}Ø${d} l=${boy} düşey görünüşte bulunamadı`; uyar('uyari', `${e.ad}: ${m}`, ky); for (const q of G.keys()) if (q.split('|')[0] === d && Math.abs(q.split('|')[1] - boy) <= 60) sorun.set(q, { m }); } }
      const birlesen = new Set(); // toplamı çelişen yazılar tek satırda toplanır: hangi yazının yanlış olduğu bilinemez
      for (const t of say) {
        const d = t.don, k = d.parca[0].d + '|' + d.boy, filiz = ft && k === ft.parca[0].d + '|' + ft.boy, ned = [], sr = sorun.get(k); if (birlesen.has(k)) continue;
        let car = [d.carpan, d.parca[0].n], kt = kutusu(t), yz = t.s;
        if (sr?.adet) { const l = say.filter((q) => q.don.parca[0].d + '|' + q.don.boy === k); birlesen.add(k);
          if (l.length > 1) { car = [{ v: G.get(k), y: `(${l.map((q) => (q.don.carpan > 1 ? q.don.carpan + '×' : '') + q.don.parca[0].n).join('+')})` }]; yz = l.map((q) => q.s).join(' + '); for (const q of l) { const z = kutusu(q); kt = [Math.min(kt[0], z[0]), Math.min(kt[1], z[1]), Math.max(kt[2], z[2]), Math.max(kt[3], z[3])]; } }
          ned.push({ m: sr.m, okuma: sr.adet.map(([v, y], i) => ({ etiket: `${v} adet (${y})`, carpanlar: i ? [v] : car })) });
        } else if (sr) ned.push(sr);
        let boy = d.boy; if (boy <= 0) { // aynı boşluğun öbür yanındaki eş etriye: adet, çap ve aralığı aynı
          const es = say.filter((q) => q !== t && q.don.boy > 0 && q.don.etr === d.etr && q.don.aralik === d.aralik && q.don.parca[0].n === d.parca[0].n && q.don.parca[0].d === d.parca[0].d), eb = new Set(es.map((q) => q.don.boy));
          if (eb.size === 1) { boy = es[0].don.boy; ned.push(`"${t.s}": boy ${d.boy} cm yazılmış, olanaksız; aynı boşluğun öbür yanındaki eş etiketin (${es[0].s}) boyu ${boy} cm kullanıldı`); } else ned.push(boyDenetle(t)); }
        yaz({ et: t, temel: filiz, rol: filiz ? 'filiz' : d.etr ? 'boşluk etriyesi' : 'perde donatısı', carpanlar: car, d: d.parca[0].d, boy, kutu: kt, neden: ned, yazi: yz });
      }
      for (const t of kaynak.hepsi) if (t.don.boy === null && t.don.parca[0].n) yaz({ rol: 'okunamayan', carpanlar: [0], d: t.don.parca[0].d, boy: null, kutu: kutusu(t), neden: `"${t.s}" perde görünüşünde boyu yazılmadan verilmiş; boyunu kontrol edin`, yazi: t.s });
      if (ft && !filizVar) for (const p of ft.parca) yaz({ temel: true, rol: 'filiz', carpanlar: [p.n], d: p.d, boy: ft.boy, kutu: kutusu(ft.t), neden: 'filiz tabloda var, perde görünüşünde yok', yazi: ft.t.s });
      if (!say.length) eksikler.push({ kalem: 'demir.ince', neden: `${e.kat ? e.kat + ' ' : ''}${e.ad}: perde donatısı görünüşte bulunamadı` });
    }
    // Çiroz
    for (const c of e.ciroz) { const d = c.t.don; yaz({ et: c.t, rol: 'çiroz', carpanlar: [d.parca[0].n], d: d.parca[0].d, boy: d.boy, kutu: kutusu(c.t), neden: c.b && (d.boy < c.b || d.boy > c.b + 40) ? `çiroz boyu ${d.boy} cm, b=${c.b} cm ile uyuşmuyor` : '', yazi: c.t.s }); }
  }

  // ------------------------------------------------------------------ MERDİVEN ÖLÇÜMÜ (kalıp planındaki merdiven çizimi)
  const blokAdi = (src) => src.split('/').at(-1), rihtBul = (y) => { const m = y.match(/^R\s*[:=]?\s*(\d+)\s*[*x×]\s*(\d+(?:[.,]\d+)?)\s*\/\s*(\d+(?:[.,]\d+)?)/); return m && { n: +m[1], h: +m[2].replace(',', '.'), t: +m[3].replace(',', '.') }; };
  const merAlan = (s, src) => { const l = s.cizgi.filter((c) => c.src === src), xs = l.flatMap((c) => [c.x1, c.x2]), ys = l.flatMap((c) => [c.y1, c.y2]); return l.length ? { l, k: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] } : null; };
  const rihtlar = new Map(); // merdiven bloğu -> yazılı rıht/basamak; aynı blok yazısız katta da kullanılmış olabilir
  for (const s of al('kalip')) for (const src of new Set(s.yazi.filter((t) => t.don?.degisken && t.src.includes('/')).map((t) => t.src))) {
    const a = merAlan(s, src); if (!a) continue;
    for (const t of s.yazi) { const r = rihtBul(t.s); if (r && t.ox > a.k[0] && t.ox < a.k[2] && t.oy > a.k[1] && t.oy < a.k[3] && !rihtlar.has(blokAdi(src))) rihtlar.set(blokAdi(src), r); }
  }
  /** Yazının çubuğu: aynı bloktaki en yakın, yazıya koşut kırık çizgi; ucuna eklenen parçalarla birlikte */
  const merCubuk = (s, t) => {
    let en = null; for (const p of s.poli) if (p.src === t.src) for (let i = 1; i < p.pts.length; i++) { const [a, b] = [p.pts[i - 1], p.pts[i]], e = t.dik ? 1 : 0, o = 1 - e; if (Math.abs(a[o] - b[o]) > 1e-3) continue;
      const m = t.dik ? t.oy : t.ox, u = Math.abs((t.dik ? t.x : t.y) - a[o]); if (m > Math.min(a[e], b[e]) - t.w / 2 && m < Math.max(a[e], b[e]) + t.w / 2 && u < 3.5 * t.h && (!en || u < en.u)) en = { u, p, seg: [a, b], eksen: o }; }
    if (!en) return null; let y = en.p.pts.slice(); const kul = new Set([en.p]);
    for (let dev = true; dev;) { dev = false; for (const q of s.poli) if (q.src === t.src && !kul.has(q)) for (const r of [q.pts, [...q.pts].reverse()]) {
      if (Math.hypot(r[0][0] - y.at(-1)[0], r[0][1] - y.at(-1)[1]) < 0.005) y = [...y, ...r.slice(1)]; else if (Math.hypot(r.at(-1)[0] - y[0][0], r.at(-1)[1] - y[0][1]) < 0.005) y = [...r.slice(0, -1), ...y]; else continue; kul.add(q); dev = true; break; } }
    return { yol: y, seg: en.seg, eksen: en.eksen };
  };
  /** Yol boyunca basamak kesişimleri ve eğim payı: iki rıht arasındaki g yatay boyu √(g²+h²) olur (g > 2 basamak: sahanlık, düz) */
  const merEgim = (yol, cizgiler, r, olcek) => {
    const kes = []; let s0 = 0; for (let i = 1; i < yol.length; i++) { const [a, b] = [yol[i - 1], yol[i]], dx = b[0] - a[0], dy = b[1] - a[1], u = Math.hypot(dx, dy); if (u < 1e-6) continue;
      for (const c of cizgiler) { const ex = c.x2 - c.x1, ey = c.y2 - c.y1, det = dx * ey - dy * ex; if (Math.abs(det) < 0.35 * u * c.u) continue; const v = ((c.x1 - a[0]) * ey - (c.y1 - a[1]) * ex) / det, w = ((c.x1 - a[0]) * dy - (c.y1 - a[1]) * dx) / det; if (v >= -1e-6 && v <= 1 + 1e-6 && w >= -0.01 && w <= 1.01) kes.push(s0 + v * u); } s0 += u; }
    kes.sort((p, q) => p - q); const riht = []; for (const k of kes) if (!riht.length || k - riht.at(-1) > 0.1 * olcek) riht.push(k);
    const ara = r ? riht.slice(1).map((k, i) => { const g = (k - riht[i]) / olcek * 100; return g <= 2 * r.t ? [riht[i], k, Math.hypot(g, r.h) / g] : null; }).filter(Boolean) : [];
    return { riht: riht.length, u: s0, kat: (z) => { const q = ara.find(([p, k]) => z >= p && z < k); return q ? q[2] : 1; }, toplam: s0 + topla(ara.map(([p, k, o]) => (k - p) * (o - 1))) };
  };
  const merdivenOlc = (s, D, src, olcek) => {
    const alan = merAlan(s, src), sonuc = new Map(); if (!alan) return sonuc; const r = rihtlar.get(blokAdi(src)) || null, o = olcek || 1;
    const ana = D.filter((t) => t.src === src && t.don.parca[0].n).map((t) => { const c = merCubuk(s, t); return c && { t, ...c, e: merEgim(c.yol, alan.l, r, o) }; }).filter(Boolean);
    for (const a of ana) sonuc.set(a.t, { plan: Math.round(a.e.u / o * 100), boy: Math.round(a.e.toplam / o * 100), riht: a.e.riht, r, noktalar: a.yol });
    // Dağıtma demiri: dik kestiği ana çubuk boyunca dağılır
    const dag = D.filter((t) => t.src === src && !t.don.parca[0].n && t.don.aralik).map((t) => { const c = merCubuk(s, t); if (!c) return null; const e = c.eksen, en = [c.seg[0][1 - e], c.seg[1][1 - e]].sort((p, q) => p - q), k = c.seg[0][e];
      const a = ana.find((q) => q.yol.some((p, i) => i && (q.yol[i - 1][e] - k) * (p[e] - k) <= 0 && Math.abs(q.yol[i - 1][e] - p[e]) > 1e-6 && (() => { const v = (k - q.yol[i - 1][e]) / (p[e] - q.yol[i - 1][e]), z = q.yol[i - 1][1 - e] + v * (p[1 - e] - q.yol[i - 1][1 - e]); return z > en[0] && z < en[1]; })())); return a && { t, e, en, a, noktalar: c.yol }; }).filter(Boolean);
    const adim = (g, engel) => { // ana çubukta 1 cm'lik adımlar: bu demirin eksenine koşut giden bölümler; köşe kırığı iki yön arasında yarıya bölünür
      let top = 0, lo = Infinity, hi = -Infinity, s0 = 0; const Y = g.a.yol, kose = dag.some((q) => q !== g && q.a === g.a && q.e !== g.e);
      for (let i = 1; i < Y.length; i++) { const [p, q] = [Y[i - 1], Y[i]], u = Math.hypot(q[0] - p[0], q[1] - p[1]); if (u < 1e-6) continue; const da = Math.abs(q[g.e] - p[g.e]) / u, N = Math.ceil(u / (0.01 * o)), onceki = i > 1 && Math.abs(Y[i - 1][g.e] - Y[i - 2][g.e]) > 1e-3;
        for (let j = 0; j < N && da > 0.3; j++) { const v = (j + 0.5) / N; if (da < 0.95 && kose && (onceki ? v > 0.5 : v < 0.5)) continue;
          const x = p[0] + v * (q[0] - p[0]), y = p[1] + v * (q[1] - p[1]), z = [x, y]; if (x < alan.k[0] || x > alan.k[2] || y < alan.k[1] || y > alan.k[3] || z[1 - g.e] < g.en[0] - 0.05 * o || z[1 - g.e] > g.en[1] + 0.1 * o) continue;
          if (engel.some((w) => z[w.e] > w.lo && z[w.e] < w.hi && z[1 - w.e] > w.en[0] - 0.05 * o && z[1 - w.e] < w.en[1] + 0.05 * o)) continue;
          top += u / N * da * g.a.e.kat(s0 + v * u); lo = Math.min(lo, z[g.e]); hi = Math.max(hi, z[g.e]); } s0 += u; }
      return { ...g, top, lo, hi, alan: (hi - lo) * (g.en[1] - g.en[0]) };
    };
    const ilk = dag.map((g) => adim(g, [])); // başka kolun (ör. sahanlık) alanına giren bölüm iki kez sayılmaz
    for (const g of ilk) { const z = adim(g, ilk.filter((w) => w.a !== g.a && w.alan < g.alan)), cm = z.top / o * 100; if (cm > 0) sonuc.set(g.t, { bolge: Math.round(cm), n: Math.floor(cm / g.t.don.aralik + 1e-6) + 1, r, noktalar: g.noktalar }); }
    return sonuc;
  };

  // ------------------------------------------------------------------ DÖŞEME (kalıp planı)
  for (const s of al('kalip')) {
    const kat = s.pf.kat, D = s.yazi.filter((t) => t.don), [cl, olcek] = cizgiler(s, D, 1.2), cz = new Map(cl);
    const dos = [...new Map(s.yazi.map((t) => [t, t.s.match(/^(D[A-Z]{0,2}\d{2,3})(\s|$)/)]).filter(([, m]) => m).map(([t, m]) => [m[1], { ad: m[1], x: t.ox, y: t.oy, n: 0 }])).values()];
    const kir = new Set(s.yazi.map((t) => t.s.match(AD)).filter((m) => m && m[1][0] === 'K').map((m) => m[1]));
    sayim.kiris = (sayim.kiris || 0) + kir.size; sayim.doseme = (sayim.doseme || 0) + dos.length;
    if (kirisDonatili.has(kat)) { const y = [...kir].filter((k) => !kirisDonatili.get(kat).has(k)); if (y.length) eksikIki(`${kat}: ${y.join(', ')} kalıp planında var, kiriş açılımında donatısı bulunamadı`); }
    // elemanı sınırlayan çizgiler (donatı ve ince işaretler hariç)
    const cubuk = new Set(cl.flatMap(([, c]) => (c?.cizgiler ? [...c.cizgiler] : []))), sd = s.dikey.filter((q) => q.b - q.a > 0.6 && !cubuk.has(q.c)), sy = s.yatay.filter((q) => q.b - q.a > 0.6 && !cubuk.has(q.c));
    // Asmolen (dişli) döşeme: birbirine 8–20 cm uzak koşut uzun çizgi çiftleri dişlerdir
    const birim = olcek || 1, dis = { y: [], d: [] }, asm = s.yazi.some((t) => !t.don && (/ASMOLEN|NERV|D[İI][ŞS]L[İI] D|KASET/.test(TR(t.s)) || /^N\s?\d{1,2}\/\d{2}\b|(?:^|[=(\s])\d{1,2}\s*\+\s*[1-4]\d(?!\d)/.test(t.s)));
    if (asm) {
      for (const [k, l] of [['y', sy], ['d', sd]]) { const u = l.filter((q) => q.b - q.a > birim).sort((p, q) => p.k - q.k); for (let i = 1; i < u.length; i++) for (let j = i - 1; j >= 0 && u[i].k - u[j].k < 0.21 * birim; j--) if (u[i].k - u[j].k > 0.075 * birim && Math.abs(u[i].a - u[j].a) < 0.05 && Math.abs(u[i].b - u[j].b) < 0.05) { dis[k].push({ a: u[i].a, b: u[i].b, k0: u[j].k, k1: u[i].k, c: [u[i].c, u[j].c] }); break; } }
      const dc = new Set([...dis.y, ...dis.d].flatMap((q) => q.c)); for (const l of [sd, sy]) for (let i = l.length - 1; i >= 0; i--) if (dc.has(l[i].c)) l.splice(i, 1);
    }
    // Merdiven kolu: eşit aralıklı (22–36 cm) en az 5 kısa koşut rıht çizgisi
    const kollar = []; for (const [k, l] of [['d', s.dikey], ['y', s.yatay]]) {
      const g = new Map(); for (const q of l) { const u = (q.b - q.a) / birim; if (u < 0.7 || u > 3) continue; const a = `${Math.round(q.a / birim * 50)}|${Math.round(q.b / birim * 50)}`; if (!g.has(a)) g.set(a, new Set()); g.get(a).add(Math.round(q.k / birim * 1000) / 1000); }
      for (const [a, ks] of g) { const v = [...ks].sort((p, q) => p - q), [a0, b0] = a.split('|').map((z) => z / 50); if (v.length < 5) continue;
        for (const p of v) for (const ad of new Set(v.map((q) => Math.round((q - p) * 1000) / 1000).filter((q) => q >= 0.22 && q <= 0.36))) { let n = 1; while (v.some((q) => Math.abs(q - p - n * ad) < 0.012)) n++; if (n >= 5 && !v.some((q) => Math.abs(p - q - ad) < 0.012)) { const z = [p, p + (n - 1) * ad]; kollar.push({ k, box: (k === 'd' ? [z[0], a0, z[1], b0] : [a0, z[0], b0, z[1]]).map((q) => q * birim) }); } } }
    }
    const kutu = (x, y) => { const b = [-Infinity, -Infinity, Infinity, Infinity]; for (const q of sd) if (q.a < y && q.b > y) { if (q.k < x) b[0] = Math.max(b[0], q.k); else b[2] = Math.min(b[2], q.k); } for (const q of sy) if (q.a < x && q.b > x) { if (q.k < y) b[1] = Math.max(b[1], q.k); else b[3] = Math.min(b[3], q.k); } return b; };
    const merdivenSrc = new Set(D.filter((t) => t.don.degisken).map((t) => t.src)), mer = s.yazi.find((t) => /^MERD[İI]VEN/.test(TR(t.s)));
    const kolBul = (t, c) => { const x = c ? (t.dik ? c.k : (c.a + c.b) / 2) : t.ox, y = c ? (t.dik ? (c.a + c.b) / 2 : c.k) : t.oy; return kollar.find(({ box: q }) => x > q[0] - 0.3 * birim && x < q[2] + 0.3 * birim && y > q[1] - 0.1 * birim && y < q[3] + 0.1 * birim); };
    const mOlcu = new Map(); let merSatir = false, disDonati = false; for (const src of merdivenSrc) if (src.includes('/')) for (const [t, v] of merdivenOlc(s, D, src, olcek)) mOlcu.set(t, v);
    for (const t of D) {
      okunan.add(t.ham); const d = t.don, c = cz.get(t), merdiven = d.degisken || (merdivenSrc.has(t.src) && t.src.includes('/')) || (!merdivenSrc.size && !!kolBul(t, c)), ned = [], p = d.parca[0];
      let ad = merdiven ? (mer ? mer.s : 'Merdiven') : null, mx = t.ox, my = t.oy; if (c) { if (t.dik) { mx = c.k; my = (c.a + c.b) / 2; } else { my = c.k; mx = (c.a + c.b) / 2; } }
      const en = dos.map((q) => [q, Math.hypot(q.x - mx, q.y - my)]).sort((a, b) => a[1] - b[1])[0];
      if (!ad) { const k = kutu(mx, my), ic = dos.find((q) => q.x > k[0] && q.x < k[2] && q.y > k[1] && q.y < k[3]); ad = ic ? ic.ad : en ? `${en[0].ad} yakını` : 'Döşeme'; }
      if (merdiven) merSatir = true; if (asm && !merdiven && !d.aralik && p.n) disDonati = true;
      if (!merdiven && d.aralik && !p.n && d.boy === null && /[ÇC][İI]FT|HER [İI]K[İI]|[İI]K[İI] Y[ÖO]N|X\s*VE\s*Y/.test(TR(d.ek))) { // çift yönlü hasır: gözün çizilen net ölçüsünden
        const k = kutu(t.ox, t.oy), w = Math.round((k[2] - k[0]) / birim * 100), h = Math.round((k[3] - k[1]) / birim * 100);
        if (Number.isFinite(w) && Number.isFinite(h)) { for (const [yon, u, en] of [['x', w, h], ['y', h, w]]) ekle({ et: t, ad, tur: 'doseme', kat, rol: `çift yönlü hasır (${yon})`, carpanlar: [Math.floor(en / d.aralik) + 1], d: p.d, boy: u, kutu: kutusu(t), neden: `"${t.s}": boy ve adet yazılmamış; gözün çizilen net ölçüsünden (${w}×${h} cm) ölçüldü, kiriş içi ankraj eklenmedi`, yazi: t.s }); continue; } }
      let boy = d.boy, adet = null, disN = 1; const mo = mOlcu.get(t), es = (v) => String(v).replace('.', ',');
      if (d.degisken) {
        if (p.n && mo?.boy > 0) { boy = mo.boy; const egim = mo.r && mo.boy !== mo.plan;
          ned.push({ m: `"${t.s}": çubuk boyları değişken yazılmış; planda çizilen temsilî çubuk ${m2(mo.plan)} m ölçüldü, ${egim ? `basamak eğimiyle (rıht/basamak ${es(mo.r.h)}/${es(mo.r.t)}, ${mo.riht} rıht) ${m2(mo.boy)} m alındı` : 'eğim payı eklenmedi (rıht/basamak yazısı bulunamadı)'}`, okuma: egim ? [{ etiket: `${mo.boy} cm (eğimli boy)` }, { etiket: `${mo.plan} cm (plandaki izdüşüm)`, boy: mo.plan }] : null });
        } else ned.push(`"${t.s}": çubuk boyları değişken yazılmış, çizimden de ölçülemedi; merdiven donatı açılımını projeciden isteyin`);
      } else if (!p.n) {
        if (mo?.n) { adet = mo.n; ned.push(`"${t.s}": adet yazılmamış; ölçülen bölge / aralık + 1 ile bulundu: ${m2(mo.bolge)} m${mo.r ? ' (basamak eğimiyle)' : ''} / ${d.aralik} cm + 1 = ${mo.n} adet`); }
        else if (!merdiven && c && d.aralik) { // çubuğun bütün boyunca sığdığı şerit: iki yandaki eleman kenarları arasındaki en dar açıklık
          const w = [0.05, 0.25, 0.5, 0.75, 0.95].map((q) => { const z = c.a + q * (c.b - c.a), k = t.dik ? kutu(c.k, z) : kutu(z, c.k); return (t.dik ? k[2] - k[0] : k[3] - k[1]) / (olcek || 1) * 100; }).filter(Number.isFinite), en1 = Math.round(Math.min(...w)), en2 = Math.round(Math.max(...w)), say = (v) => Math.floor(v / d.aralik) + 1;
          if (w.length) { adet = say(en1); ned.push({ m: `"${t.s}": adet yazılmamış; çubuğun bulunduğu şeridin çizilen eni ${en1} cm / ${d.aralik} cm + 1 = ${adet} adet`, okuma: say(en2) !== adet ? [{ etiket: `${adet} adet (${en1} cm şerit)` }, { etiket: `${say(en2)} adet (${en2} cm, bütün göz)`, carpanlar: [d.carpan, say(en2)] }] : null }); }
        }
        else if (merdiven && c && d.aralik && !merdivenSrc.size) { // kol boyunca dağılan enine demir
          const q = kolBul(t, c), r = s.yazi.map((v) => rihtBul(v.s)).find(Boolean); if (q && (q.k === 'd') === t.dik) { const L = (t.dik ? q.box[2] - q.box[0] : q.box[3] - q.box[1]) / birim * 100 * (r ? Math.hypot(r.h, r.t) / r.t : 1); adet = Math.floor(L / d.aralik) + 1; ned.push(`"${t.s}": adet yazılmamış; ölçülen bölge / aralık + 1 ile bulundu: ${m2(Math.round(L))} m${r ? ' (basamak eğimiyle)' : ''} / ${d.aralik} cm + 1 = ${adet} adet`); }
        }
        if (!adet) ned.push(`"${t.s}": adet yazılmamış (yalnız Ø${p.d}/${d.aralik} aralık var); dağılım boyu çizimden ölçülemedi`);
      } else {
        const ol = boyAl(t, c, olcek); boy = ol.boy; if (ol.neden) ned.push(ol.neden);
        // Adet × aralık, çubuğun geçtiği gözün enine (iki yandaki kirişe taşma payıyla) sığmalı
        if (!merdiven && c && d.aralik && olcek) {
          const w = [0.1, 0.3, 0.5, 0.7, 0.9].map((q) => { const z = c.a + q * (c.b - c.a), k = t.dik ? kutu(c.k, z) : kutu(z, c.k); return (t.dik ? k[2] - k[0] : k[3] - k[1]) / olcek * 100; }), en = Math.round(Math.max(...w));
          if (Number.isFinite(en) && (p.n - 1) * d.aralik > en + 60 + d.aralik) { const v = Math.floor(en / d.aralik) + 1; ned.push({ m: `"${t.s}": ${p.n} adet × ${d.aralik} cm = ${(p.n - 1) * d.aralik} cm, döşemenin çizilen eni ${en} cm; sığmıyor, yazılan ${p.n} adet kullanıldı`, okuma: [{ etiket: `${p.n} adet (yazı)` }, { etiket: `${v} adet (${en} cm ene göre)`, carpanlar: [d.carpan, v] }] }); }
        }
      }
      if (asm && !merdiven && !d.aralik && p.n && c) { // çubuk bir dişin içine çizilmişse her diş için geçerlidir
        const l = t.dik ? dis.d : dis.y, m = (c.a + c.b) / 2; if (l.some((q) => q.k0 < c.k && q.k1 > c.k && q.a < m && q.b > m)) { const k = t.dik ? kutu(c.k, m) : kutu(m, c.k), [lo, hi] = t.dik ? [k[0], k[2]] : [k[1], k[3]]; disN = l.filter((q) => q.k0 > lo && q.k1 < hi && q.a < m && q.b > m).length || 1;
          if (disN > 1) ned.push({ m: `"${t.s}": asmolen dişinin içine çizilmiş; gözdeki ${disN} dişin her birinde ${p.n} adet kullanıldı`, okuma: [{ etiket: `${disN} diş × ${p.n} adet` }, { etiket: `${p.n} adet (yazılan toplam)`, carpanlar: [d.carpan, p.n] }] }); } }
      const cift = /ALT\s*\/\s*[ÜU]ST/i.test(d.ek); if (cift) ned.push({ m: `"${t.s}": ${p.n} adet toplam mı, altta ${p.n} + üstte ${p.n} mi belli değil; altta ve üstte ${p.n}'şer (${2 * p.n}) adet kullanıldı`, okuma: [{ etiket: `${p.n} + ${p.n} adet (altta ve üstte ayrı ayrı)` }, { etiket: `${p.n} adet (alt ve üst toplamı)`, carpanlar: [d.carpan, p.n] }] });
      if (d.boy === null && !d.degisken) ned.push(`"${t.s}": boy yazılmamış`);
      for (const q of d.parca) ekle({ et: t, ad, tur: merdiven ? 'merdiven' : 'doseme', kat, rol: merdiven ? 'merdiven' : cift ? 'boşluk çevresi' : c && c.noktalar.length > 5 ? 'pilye/kancalı' : 'düz', carpanlar: [d.carpan * (cift ? 2 : 1), disN, q.n ?? adet ?? 0], d: q.d, boy, kutu: kutusu(t, ...(mo?.noktalar || c?.noktalar || [])), neden: ned, yazi: t.s });
      if (c && !merdiven) for (const q of dos) { const k = q.kutu ??= kutu(q.x, q.y); if (t.dik ? c.k > k[0] && c.k < k[2] && c.a < k[3] && c.b > k[1] : c.k > k[1] && c.k < k[3] && c.a < k[2] && c.b > k[0]) q.n++; }
    }
    const hc = s.yazi.find((t) => /^[QR]\s?\d{3}\s*\/\s*\d{3}\b|HASIR [ÇC]EL[İI]K|[ÇC]EL[İI]K HASIR/.test(TR(t.s))); if (hc) eksikler.push({ kalem: 'demir.ince', neden: `${kat}: "${hc.s}" çelik hasır; ağırlığı donatı cetvelinde olmadığından hesaplanamadı` });
    if (asm && !disDonati) eksikIki(`${kat} asmolen döşeme (${dos.slice(0, 8).map((q) => q.ad).join(', ')}${dos.length > 8 ? ' …' : ''}): diş (nervür) donatısı bulunamadı`);
    if (!merSatir && (mer || kollar.length)) eksikler.push({ kalem: 'demir.merdiven', neden: `${kat} merdiven: donatısı bulunamadı` });
    const bos = dos.filter((q) => !q.n); if (bos.length) uyar('uyari', `${kat}: ${bos.map((q) => q.ad).join(', ')} döşemesinden geçen donatı yazısı bulunamadı; planı kontrol edin`);
    if (!D.length) eksikler.push({ kalem: 'demir.ince', neden: `${kat}: kalıp planında döşeme donatısı bulunamadı` });
    if (!katlar.includes(kat)) katlar.push(kat);
  }
  const enAlt = [...E.values()].filter((e) => e.kat && e.ad[0] === 'S').sort((p, q) => katNo(p.kat) - katNo(q.kat)), filizsiz = enAlt.filter((e) => e.kat === enAlt[0].kat && !filizT.has(e.ad) && ![...e.det, ...e.gor].some((g) => g.filiz.length));
  if (temelS.length && filizsiz.length) uyar('uyari', `${filizsiz.length} kolonun temel filizi projede gösterilmemiş (${filizsiz.slice(0, 6).map((e) => e.ad).join(', ')}${filizsiz.length > 6 ? ' …' : ''}); eklenmedi`);
  // Eksik pafta: iki demir kalemi de kapanır
  const kd = [...new Set(paftalar.filter((p) => ['kalip', 'kirisAcilim', 'kolonAplikasyon'].includes(p.tur) && !(p.tur === 'kirisAcilim' && p.kat === null && /TEMEL|BA[ĞG]/.test(TR(p.baslik)))).map((p) => p.kat))];
  for (const [tur, ad] of [['kalip', 'kalıp planı (döşeme donatısı)'], ['kirisAcilim', 'kiriş açılımları'], ['kolonAplikasyon', 'kolon aplikasyon planı']]) {
    const olan = new Set(paftalar.filter((p) => p.tur === tur).map((p) => p.kat));
    if (!olan.size) eksikIki(`${ad} paftası bulunamadı`); else for (const k of kd) if (!olan.has(k)) eksikIki(`${k || 'Katı okunamayan pafta'}: ${ad} paftası bulunamadı`);
  }
  if (!paftalar.some((p) => p.tur === 'kolonDusey')) eksikIki('kolon düşey açılımları paftası bulunamadı');
  // Kat sırasındaki boşluk: hiçbir paftası olmayan ara kat
  const nk = kd.filter((k) => /NORMAL/.test(k || '')).map(katNo), ust = Math.max(0, ...nk); for (let i = 1; i < ust; i++) if (!nk.includes(i)) eksikIki(`${i}.NORMAL KAT: hiçbir paftası bulunamadı (üstünde ${ust}.NORMAL KAT var)`);
  if (nk.length && kd.some((k) => /BODRUM/.test(k || '')) && !kd.some((k) => /ZEM/.test(k || ''))) eksikIki('ZEMİN KAT: hiçbir paftası bulunamadı');
}
