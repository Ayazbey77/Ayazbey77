// Tamamen sentetik küçük bir yapı: 4 kolon, 4 kiriş, 1 döşeme, radye temel.
import test from 'node:test';
import assert from 'node:assert/strict';
import { betonKalipOku } from '../js/statik/beton.js';
import { formulKur, tr } from '../js/statik/geometri.js';

const T = (s, x, y, h = 0.125, rot = 0) => ({ t: 'T', layer: 'YAZI', s, x, y, h, rot, src: '' });
const L = (x1, y1, x2, y2, layer = 'KIRIS') => ({ t: 'L', layer, x1, y1, x2, y2, src: '' });
const KUTU = (x0, y0, x1, y1, layer = 'KOLON') => ({ t: 'P', layer, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]], bulges: null, closed: true, src: '' });

function ornek({ acilimBoy = ['460', '460', '360', '360'], doseme = 'd=12cm', merdiven = false, etiketsiz = false, ekPerde = false, olcuCizgisi = true, cukur = false, basamak = false } = {}) {
  const kolonlar = [[0, 0], [5, 0], [0, 4], [5, 4]];
  const p = [];
  // kat planı
  p.push(KUTU(-5, -5, 15, 10, 'CERCEVE'), T('ZEMİN KAT KALIP PLANI 1/50', -4, -3, 0.5), T('+3.00', -4, -3.8, 0.3));
  kolonlar.forEach(([x, y], i) => { p.push(KUTU(x, y, x + 0.4, y + 0.4), T(`S0${i + 1}`, x + 0.05, y > 1 ? 4.6 : -0.4), T('(40/40)', x + 0.05, y > 1 ? 4.45 : -0.6)); });
  p.push(L(0.4, 0, 5, 0), L(0.4, 0.25, 5, 0.25), L(0.4, 4.4, 5, 4.4), L(0.4, 4.15, 5, 4.15), L(0, 0.4, 0, 4), L(0.25, 0.4, 0.25, 4), L(5.4, 0.4, 5.4, 4), L(5.15, 0.4, 5.15, 4));
  p.push(T('KZ01 (25/50)', 2, 0.06), T('KZ02 (25/50)', 2, 4.21), T('KZ03 (25/50)', 0.19, 1.5, 0.125, 90), T('KZ04 (25/50)', 5.34, 1.5, 0.125, 90));
  if (!etiketsiz) p.push(T('DZ01', 2.5, 2.2), T(doseme, 2.5, 2.0));
  else p.push(L(-1, 0.4, 0, 0.4), L(-1, 4, 0, 4), L(-1, 0.4, -1, 4), T('DZ02', -0.8, 2.2), T('d=12cm', -0.8, 2.0));
  if (ekPerde) p.push(KUTU(2.1, 1.1, 3.6, 1.35), T('S05 (150/25)', 2.2, 1.45));
  if (merdiven) p.push(T('MERDİVEN', 9, 9));
  if (basamak) {
    p.push(KUTU(7, 0, 10, 3, 'KENAR'), T('MERDİVEN', 8, 2.5), T('R:10*30/28', 8, 2.2));
    for (let i = 0; i < 6; i++) p.push(L(7.3 + 0.28 * i, 0.4, 7.3 + 0.28 * i, 1.6, 'OLCU'));
  }
  // kiriş açılımı
  p.push(KUTU(20, -5, 60, 10, 'CERCEVE'), T('ZEMİN KAT KİRİŞ AÇILIMLARI 1/25', 21, -3, 0.5));
  acilimBoy.forEach((v, i) => {
    // açılım paftası: 1 m = 1 birim; çizilen boy gerçek, yazı hatalı olabilir; açıklık sayısı iki uç işaretli ölçü çizgisinin üzerinde
    const x = 22 + 9 * i, boy = [4.6, 4.6, 3.6, 3.6][i], xa = x + 0.2, xb = xa + boy;
    p.push(T(`KZ0${i + 1}`, x, 5, 0.25), T('(25/50)', x + 6, 5, 0.25), T(v, (xa + xb) / 2 - 0.09, 3, 0.1));
    if (olcuCizgisi) p.push(L(xa, 2.95, xb, 2.95, 'OLCU_X'), L(xa, 2.87, xa, 3.03, 'OLCU_X'), L(xb, 2.87, xb, 3.03, 'OLCU_X'));
  });
  // temel planı
  p.push(KUTU(70, -5, 90, 10, 'CERCEVE'), T('RADYE TEMEL UYGULAMA PLANI 1/50', 71, -3, 0.4), T('0.00', 71, -3.8, 0.3), KUTU(74.5, -0.5, 80.9, 4.9, 'TEMEL'), T('RADYE', 77, 2.3, 0.3), T('50cm', 77, 1.9, 0.3), T('-0.50', 85, 1, 0.1));
  for (const [x, y] of kolonlar) p.push(KUTU(75 + x, y, 75.4 + x, y + 0.4));
  if (cukur) {
    p.push({ t: 'P', layer: 'S', pts: [[76, 3], [77.8, 2.8], [78, 1], [78, 3]], bulges: null, closed: true, src: '' }, T('ASANSÖR', 76.5, 1.8), T('-1.50', 85, 0.5, 0.1));
    // kesit (düşey 2 kat ölçekli): iç 2,00 m, perde 0,50 m, taban 0,50 m, derinlik 1,50 m
    p.push(L(83, 2, 85, 2), L(83, 2, 83, 5), L(85, 2, 85, 5), L(82.5, 1, 85.5, 1), L(82.5, 1, 82.5, 4), L(85.5, 1, 85.5, 4));
  }
  return { prims: p, inserts: [], duplicates: [], insunits: 6 };
}
const bul = (r, kalem, ad) => r.satirlar.find((s) => s.kalem === kalem && s.ad === ad);
const hesapla = (f) => Function(`return ${f.replaceAll(',', '.').replaceAll('×', '*').replaceAll('−', '-')}`)();

test('miktarlar elle hesapla aynı', () => {
  const r = betonKalipOku(ornek());
  const bekle = {
    'beton.kolon|S01': 0.48, 'kalip.kolon|S01': 0.8 * 3 + 0.5 * 2.5 + 0.3 * 2.88,
    'beton.kiris|KZ01': 0.25 * 0.38 * 4.6, 'kalip.kiris|KZ01': 0.25 * 4.6 + 4.6 * 0.5 + 4.6 * 0.38,
    'beton.doseme|DZ01': (19.02 + 4.1) * 0.12, 'kalip.doseme|DZ01': 19.02,
    'beton.temel|Radye': 6.4 * 5.4 * 0.5, 'kalip.temel|Radye kenar': 2 * (6.4 + 5.4) * 0.5,
  };
  for (const [k, v] of Object.entries(bekle)) {
    const [kalem, ad] = k.split('|'), s = bul(r, kalem, ad);
    assert.ok(s, k);
    assert.equal(s.durum, 'kesin', `${k}: ${s.neden}`);
    assert.ok(Math.abs(s.miktar - v) < 0.002, `${k}: ${s.miktar} ≠ ${v}`);
  }
  assert.deepEqual(r.sayim, { kolon: 4, perde: 0, bodrumPerde: 0, kiris: 4, doseme: 1, temel: 1, merdiven: 0 });
  assert.equal(r.eksikler.length, 0);
});

test('formül değeri miktara eşit, kimlikler tekil, belirsizde neden var', () => {
  const r = betonKalipOku(ornek({ acilimBoy: ['460', '430', '360', '360'] }));
  for (const s of r.satirlar) {
    if (s.miktar !== null) assert.ok(Math.abs(hesapla(s.formul) - s.miktar) <= 0.0006, `${s.id}: ${s.formul}`);
    if (s.durum === 'belirsiz') assert.ok(s.neden);
    assert.equal(s.kutu.length, 4);
  }
  assert.equal(new Set(r.satirlar.map((s) => s.id)).size, r.satirlar.length);
});

test('plan–açılım boyu tutmayan kiriş uyarılıdır ve kendi açılımındaki değerle hesaplanır', () => {
  const s = bul(betonKalipOku(ornek({ acilimBoy: ['460', '430', '360', '360'] })), 'beton.kiris', 'KZ02');
  assert.equal(s.durum, 'uyarili');
  assert.match(s.neden, /4,60.*4,30/);
  assert.equal(s.miktar, 0.409);
  assert.deepEqual(s.secenekler.map((o) => o.miktar), [0.409, 0.437]);
});

test('kalınlığı yazmayan döşeme tahmin edilmez', () => {
  const r = betonKalipOku(ornek({ doseme: 'ASMOLEN' }));
  const s = bul(r, 'beton.doseme', 'DZ01');
  assert.equal(s.miktar, null);
  assert.equal(s.durum, 'belirsiz');
  assert.equal(bul(r, 'beton.kiris', 'KZ01').durum, 'belirsiz');
});

test('kalıp planı yoksa eksik bildirilir', () => {
  const r = betonKalipOku({ prims: [], inserts: [] });
  assert.equal(r.satirlar.length, 0);
  assert.ok(r.eksikler.length >= 6);
});

test('formül yazımı Türkçe ondalık ve eksi terim', () => {
  assert.equal(tr(3), '3,00');
  assert.deepEqual(formulKur([[2, 3.5], [-1, 1.2, 0.6]]), { formul: '2,00×3,50−1,20×0,60', deger: 6.28 });
});

test('150/25 eleman perdedir (oran tam 6)', () => {
  const r = betonKalipOku(ornek({ ekPerde: true }));
  assert.ok(bul(r, 'beton.perde', 'S05'));
  assert.equal(r.sayim.perde, 1);
  assert.equal(r.sayim.kolon, 4);
});

test('ölçü çizgisinde olmayan sayı ikinci kaynak sayılmaz', () => {
  assert.equal(bul(betonKalipOku(ornek({ olcuCizgisi: false })), 'beton.kiris', 'KZ01').durum, 'uyarili');
});

test('döşeme yazılmamış alan metraja katılmaz, hata uyarısı verilir, komşular uyarılı', () => {
  const r = betonKalipOku(ornek({ etiketsiz: true }));
  assert.ok(!r.satirlar.some((s) => /etiketsiz/.test(s.ad)));
  assert.ok(r.uyarilar.some((u) => u.seviye === 'hata' && /19,02 m².*metraja katılmadı/.test(u.mesaj)));
  const kiris = bul(r, 'beton.kiris', 'KZ01');
  assert.equal(kiris.durum, 'uyarili');
  assert.ok(Math.abs(kiris.miktar - 0.25 * 0.5 * 4.6) < 0.002);
  assert.ok(!r.satirlar.some((s) => s.durum === 'belirsiz'));
});

test('merdiven: kalıp çizimden, beton için yalnız plak kalınlığı istenir', () => {
  const r = betonKalipOku(ornek({ basamak: true }));
  const kalip = bul(r, 'kalip.merdiven', 'Merdiven'), beton = bul(r, 'beton.merdiven', 'Merdiven');
  const k = Math.hypot(0.3, 0.28) / 0.28;
  assert.equal(kalip.durum, 'uyarili');
  // 10 rıht: son basış sahanlıktır -> 9 basış yüzeyi, 10 rıht alnı
  assert.ok(Math.abs(kalip.miktar - (9 * 1.2 * 0.28 * k + 10 * 0.3 * 1.2)) < 0.01, kalip.formul);
  assert.equal(beton.durum, 'belirsiz');
  assert.ok(Math.abs(beton.girdi.sabit + beton.girdi.carpan * 15 - 9 * 1.2 * 0.28 * (0.15 * k + 0.15)) < 0.01);
});

test('asansör çukuru temel kesitinden ölçülür ve radyeyi kilitlemez', () => {
  const r = betonKalipOku(ornek({ cukur: true }));
  assert.ok(Math.abs(bul(r, 'beton.temel', 'Radye').miktar - (34.56 - 4) * 0.5) < 0.002);
  assert.ok(Math.abs(bul(r, 'beton.temel', 'Asansör çukuru').miktar - 9.5) < 0.002);
  assert.ok(Math.abs(bul(r, 'kalip.temel', 'Asansör çukuru').miktar - 30) < 0.002);
  assert.ok(!r.satirlar.some((s) => s.kalem.endsWith('temel') && s.durum === 'belirsiz'));
});

test('aynı adlı iki kolon: uyarı verilir, ikisi de ayrı kimlikle sayılır', () => {
  const f = ornek();
  for (const p of f.prims) if (p.t === 'T' && p.s === 'S02') p.s = 'S01';
  const r = betonKalipOku(f), k = r.satirlar.filter((s) => s.kalem === 'beton.kolon' && s.ad === 'S01');
  assert.equal(k.length, 2);
  assert.notEqual(k[0].id, k[1].id);
  assert.ok(r.uyarilar.some((u) => /S01 adı 2/.test(u.mesaj)));
});

test('kolon açılımındaki kotlar kat kotuyla çelişirse uyarılı ve seçenekli', () => {
  const f = ornek();
  f.prims.push(KUTU(100, -5, 120, 10, 'CERCEVE'), T('KOLON DÜŞEY AÇILIMLARI 1/50', 101, -3, 0.4), T('S01 (40/40) KOLON DETAYI', 105, 5, 0.13), T('0.00', 105, 0.5, 0.1), T('+3.20', 105, 3.8, 0.1));
  const s = bul(betonKalipOku(f), 'beton.kolon', 'S01');
  assert.equal(s.durum, 'uyarili');
  assert.equal(s.miktar, 0.512);
  assert.deepEqual(s.secenekler.map((o) => o.miktar), [0.512, 0.48]);
});

test('arada eksik kat: çift kat yüksekliği verilmez, kalemler eksik bildirilir', () => {
  const f = ornek();
  const kat = (ad, kot, dy) => ornek().prims.filter((p) => (p.t === 'P' ? p.pts[0][0] : p.x ?? p.x1) < 18)
    .map((p) => (p.t === 'P' ? { ...p, pts: p.pts.map(([x, y]) => [x, y + dy]) } : p.t === 'L' ? { ...p, y1: p.y1 + dy, y2: p.y2 + dy } : { ...p, y: p.y + dy, s: p.s.replace('ZEMİN', ad).replace('+3.00', kot) }));
  f.prims.push(...kat('2.NORMAL', '+9.00', 40));
  const r = betonKalipOku(f);
  assert.ok(r.eksikler.some((e) => e.kalem === 'beton.kiris' && /1\. NORMAL/.test(e.neden)));
  const ust = r.satirlar.find((s) => s.kalem === 'beton.kolon' && s.kat === '2.NORMAL KAT');
  assert.equal(ust.miktar, null);
});

test('başlığında blok adı olan iki pafta takımı ayrı bloklar olarak okunur', () => {
  const blok = (ad, dy) => ornek().prims.map((p) => (p.t === 'P' ? { ...p, pts: p.pts.map(([x, y]) => [x, y + dy]) } : p.t === 'L' ? { ...p, y1: p.y1 + dy, y2: p.y2 + dy } : { ...p, y: p.y + dy, s: /KAT|TEMEL/.test(p.s) ? `${ad} BLOK ${p.s}` : p.s }));
  const r = betonKalipOku({ prims: [...blok('A', 0), ...blok('B', 40)], inserts: [] });
  assert.deepEqual(r.bloklar, ['A', 'B']);
  assert.equal(r.sayim.kolon, 8);
  assert.equal(new Set(r.satirlar.map((s) => s.id)).size, r.satirlar.length);
  assert.ok(r.satirlar.every((s) => s.blok === 'A' || s.blok === 'B'));
});

// temel planını verilen çizimle değiştirir (sentetik: 4 kolon, x=75/80, y=0/4)
function temelli(baslik, ekler) {
  const f = ornek();
  f.prims = f.prims.filter((p) => (p.t === 'P' ? p.pts[0][0] : p.x ?? p.x1) < 70);
  f.prims.push(KUTU(70, -5, 90, 10, 'CERCEVE'), T(baslik, 71, -3, 0.4), T('0.00', 71, -3.8, 0.3));
  for (const [x, y] of [[75, 0], [80, 0], [75, 4], [80, 4]]) f.prims.push(KUTU(x, y, x + 0.4, y + 0.4));
  f.prims.push(...ekler);
  return f;
}
const AYAK = [[74.6, -0.4], [79.6, -0.4], [74.6, 3.6], [79.6, 3.6]];

test('tekil temel ve bağ kirişi okunur', () => {
  const ek = AYAK.flatMap(([x, y], i) => [KUTU(x, y, x + 1.2, y + 1.2, 'TEMEL'), T(`T${i + 1} (120/120/50)`, x + 0.1, y + 0.9)]);
  ek.push(L(75.8, 0.075, 79.6, 0.075), L(75.8, 0.325, 79.6, 0.325), T('BK1 (25/50)', 77, 0.14));
  const r = betonKalipOku(temelli('TEKİL TEMEL PLANI', ek));
  assert.equal(bul(r, 'beton.temel', 'T1').miktar, 0.72);
  assert.equal(bul(r, 'kalip.temel', 'T1').miktar, 2.4);
  assert.equal(bul(r, 'beton.temel', 'BK1').miktar, 0.475);
  assert.equal(bul(r, 'kalip.temel', 'BK1').miktar, 3.8);
  assert.ok(!r.eksikler.some((e) => e.kalem === 'beton.temel'));
});

test('tekil temel yüksekliği yazılı değilse tek sayı istenir, temelsiz kolon eksik bildirilir', () => {
  const ek = AYAK.slice(0, 3).flatMap(([x, y], i) => [KUTU(x, y, x + 1.2, y + 1.2, 'TEMEL'), T(`T${i + 1} (120/120)`, x + 0.1, y + 0.9)]);
  const r = betonKalipOku(temelli('TEKİL TEMEL PLANI', ek)), s = bul(r, 'beton.temel', 'T1');
  assert.equal(s.durum, 'belirsiz');
  assert.ok(Math.abs(s.girdi.carpan * 50 - 0.72) < 1e-6);
  assert.ok(r.eksikler.some((e) => e.kalem === 'beton.temel' && /1 kolonun/.test(e.neden)));
});

test('sürekli temel: kesişimler bir kez sayılır', () => {
  // dört şerit 0,60 genişlik, 0,50 yükseklik; dış 5,80×4,80
  const x0 = 74.9, x1 = 80.7, y0 = -0.1, y1 = 4.7, w = 0.6;
  const ek = [L(x0, y0, x1, y0), L(x0 + w, y0 + w, x1 - w, y0 + w), L(x0, y1, x1, y1), L(x0 + w, y1 - w, x1 - w, y1 - w), L(x0, y0, x0, y1), L(x0 + w, y0 + w, x0 + w, y1 - w), L(x1, y0, x1, y1), L(x1 - w, y0 + w, x1 - w, y1 - w),
    T('ST1 (60/50)', 77, y0 + 0.2), T('ST2 (60/50)', 77, y1 - 0.4), T('ST3 (60/50)', x0 + 0.4, 2, 0.125, 90), T('ST4 (60/50)', x1 - 0.2, 2, 0.125, 90)];
  const r = betonKalipOku(temelli('SÜREKLİ TEMEL KALIP PLANI', ek));
  const top = (kalem) => r.satirlar.filter((s) => s.kalem === kalem && s.kat === 'TEMEL').reduce((t, s) => t + s.miktar, 0);
  assert.ok(Math.abs(top('beton.temel') - (5.8 * 4.8 - 4.6 * 3.6) * 0.5) < 0.005, String(top('beton.temel')));
  assert.ok(Math.abs(top('kalip.temel') - (2 * (5.8 + 4.8) + 2 * (4.6 + 3.6)) * 0.5) < 0.005, String(top('kalip.temel')));
});

test('asmolen döşeme: ölçüler yazılıysa nervürlü hacim, değilse belirsiz (dolu döşeme sayılmaz)', () => {
  const not = (s) => { const f = ornek({ doseme: 'd=32cm' }); f.prims.push(T(s, 1.5, 3, 0.1)); return betonKalipOku(f); };
  const tam = bul(not('ASMOLEN t=7 nervür=10 aks=50'), 'beton.doseme', 'DZ01');
  assert.ok(Math.abs(tam.miktar - (19.02 * (0.07 + 0.2 * 0.25) + 4.1 * 0.32)) < 0.005, tam.formul);
  const eksik = bul(not('ASMOLEN DÖŞEME'), 'beton.doseme', 'DZ01');
  assert.equal(eksik.durum, 'belirsiz');
  assert.match(eksik.neden, /asmolen döşeme: nervür ölçüsü okunamadı/);
});

test('merdiven plak kalınlığı yazılıysa beton hesaplanır', () => {
  const f = ornek({ basamak: true });
  f.prims.push(T('MERDİVEN PLAK d=15cm', 8, 1.9));
  const s = bul(betonKalipOku(f), 'beton.merdiven', 'Merdiven'), k = Math.hypot(0.3, 0.28) / 0.28;
  assert.equal(s.durum, 'kesin');
  assert.ok(Math.abs(s.miktar - 9 * 1.2 * 0.28 * (k * 0.15 + 0.15)) < 0.01);
});

test('merdiven: basamak numaraları rıht sayısıyla bitiyorsa son numara döşemededir, çizilen basış sayılır', () => {
  const f = ornek({ basamak: true });
  // 10 rıht: 1..8 merdiven alanında, 10 döşeme üstünde -> çizilen 8 basış (rıht−1 değil)
  for (let i = 1; i <= 8; i++) f.prims.push(T(String(i), 7.2 + 0.28 * i, 0.6, 0.08));
  f.prims.push(T('10', 8.5, 3.2, 0.08));
  const s = bul(betonKalipOku(f), 'kalip.merdiven', 'Merdiven'), k = Math.hypot(0.3, 0.28) / 0.28;
  assert.ok(Math.abs(s.miktar - (8 * 1.2 * 0.28 * k + 10 * 0.3 * 1.2)) < 0.01, s.formul);
  assert.match(s.neden, /8 basış/);
});
