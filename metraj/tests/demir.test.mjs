import test from 'node:test';
import assert from 'node:assert/strict';
import { demirOku, donatiCoz } from '../js/statik/demir.js';
import { demirKgM } from '../js/core/kalemler.js';
import { parseDxf, flatten } from '../js/core/dxf.js';
import { yapi, diz, dxfYaz } from './yardim/uretec.mjs';

// ---- Uydurma küçük çizim kurucusu (gerçek projeden değer içermez)
const L = (x1, y1, x2, y2) => ({ t: 'L', layer: 'c', x1, y1, x2, y2, src: '' });
const T = (x, y, s, { h = 0.1, rot = 0, src = '' } = {}) => ({ t: 'T', layer: 'y', x, y, s, h, rot, src });
const P = (...pts) => ({ t: 'P', layer: 'd', pts, bulges: null, closed: false, src: '' });
const pafta = (x, w, baslik) => [{ t: 'P', layer: 'p', pts: [[x, 0], [x + w, 0], [x + w, 40], [x, 40]], bulges: null, closed: true, src: '' }, T(x + 0.8, 5, baslik, { h: 0.5, rot: 90 })];
const flat = (...p) => ({ prims: p.flat(), inserts: [], duplicates: [], insunits: 0 });
const hesapla = (f) => { assert.match(f, /^[\d,×+()]+$/); return Function('return ' + f.replaceAll(',', '.').replaceAll('×', '*'))(); };
const bul = (S, ad, rol) => S.satirlar.filter((r) => r.ad === ad && r.rol === rol);
/** Her satırda sözleşme: kimlik tekil, formül = miktar, belirsizse neden */
const denetle = (S) => {
  assert.equal(new Set(S.satirlar.map((r) => r.id)).size, S.satirlar.length);
  for (const r of S.satirlar) {
    assert.equal(r.birim, 'kg'); assert.equal(r.kutu.length, 4); assert.ok(r.kutu.every(Number.isFinite));
    assert.equal(r.kalem, r.tur === 'merdiven' ? 'demir.merdiven' : r.cap >= 14 ? 'demir.kalin' : 'demir.ince');
    if (r.miktar === null) assert.equal(r.durum, 'belirsiz'); else assert.ok(Math.abs(hesapla(r.formul) - r.miktar) < 1e-5, r.formul + ' = ' + r.miktar);
    if (r.durum !== 'kesin') assert.ok(r.neden.length > 10); if (r.durum === 'belirsiz') assert.equal(r.miktar, null); if (r.durum === 'uyarili') assert.match(r.neden, /kullanıldı|ölçüldü|yazılmamış/);
    assert.equal(!!r.sorunGrubu, r.durum !== 'kesin');
    if (r.secenekler) { // bütün okumalar hesaplı, birbirinden farklı ve satırdaki değer onlardan biri
      assert.ok(r.durum === 'uyarili' && r.secenekler.length > 1); assert.equal(r.secenekler[0].miktar, r.miktar); assert.equal(new Set(r.secenekler.map((q) => q.miktar)).size, r.secenekler.length);
      for (const q of r.secenekler) { if (q.yok) { assert.equal(q.miktar, 0); continue; } assert.ok(q.etiket && Math.abs(hesapla(q.formul) - q.miktar) < 1e-5); }
    }
  }
  return S;
};

test('donatı yazısı çözümü', () => {
  assert.deepEqual(donatiCoz('2×21Ø8/20 l= 300').parca, [{ n: 21, d: 8 }]);
  assert.equal(donatiCoz('2x21Ø8/20 l= 300').carpan, 2);
  assert.deepEqual(donatiCoz('6Ø16+4Ø12 l=410').parca, [{ n: 6, d: 16 }, { n: 4, d: 12 }]);
  assert.equal(donatiCoz('3Ø12 mon. l= 4.50').boy, 450);
  assert.equal(donatiCoz('9Ø8/20 Etr. l=-7').boy, -7);
  assert.equal(donatiCoz('Ø8/20 l=150').parca[0].n, null);
  const e = donatiCoz('Etr. Ø8/16/[8]'); assert.equal(e.aralik, 16); assert.equal(e.ucAralik, 8); assert.ok(e.etr);
  assert.ok(donatiCoz('12Ø12/10 l=DEĞİŞKEN').degisken);
  assert.equal(donatiCoz('K901 (25/50)'), null);
  assert.equal(donatiCoz('Lb=40Ø Kolon'), null);
});

const kiris = (etriyeAdet = 11, boyYazi = 420) => [...pafta(0, 40, 'ZEMİN KAT KİRİŞ AÇILIMLARI 1/25'),
  T(5, 30, 'K901', { h: 0.25 }), T(12, 30, '(25/50)', { h: 0.25 }),
  T(7, 29, '3Ø12'), T(9, 29, '1Ø14 ila.'), T(7, 28.2, '3Ø12'), // görünüş içi: tekrar
  T(7, 27, `${etriyeAdet}Ø8/20 etr. l=150`), T(7.8, 26.8, '200'),
  T(8, 25.05, `3Ø12 l= ${boyYazi}`), L(5, 25, 13, 25), L(5, 25, 5, 25.4), // 400 + 20 cm, ölçek 2
  T(8, 24.05, '1Ø14 ila. l= 150'), L(7.2, 24, 10.2, 24),
  T(20, 24, 'Ø8 l=150', { rot: 90 }), T(20, 29, '3Ø12')]; // etriye şekli ve kesit: tekrar

test('kiriş: yalnız açılım ve açıklık etriyesi sayılır', () => {
  const S = denetle(demirOku(flat(kiris())));
  const k = S.satirlar.filter((r) => r.tur === 'kiris');
  assert.equal(k.length, 3);
  assert.ok(k.every((r) => r.durum === 'kesin'), JSON.stringify(k.map((r) => r.neden)));
  assert.equal(bul(S, 'K901', 'etriye')[0].formul, `11×1,5×${String(demirKgM(8)).replace('.', ',')}`);
  assert.ok(Math.abs(bul(S, 'K901', 'alt/düz')[0].miktar - 3 * 4.2 * demirKgM(12)) < 1e-6);
  assert.equal(bul(S, 'K901', 'ilave')[0].kalem, 'demir.kalin');
});
test('kiriş: etriye adedi aralıkla, boy çizgiyle çelişirse yazılan değer uyarılı', () => {
  const S = denetle(demirOku(flat(kiris(20, 520))));
  assert.match(bul(S, 'K901', 'etriye')[0].neden, /20 adet.*200 cm/);
  assert.match(bul(S, 'K901', 'alt/düz')[0].neden, /520.*420/); assert.equal(bul(S, 'K901', 'etriye')[0].durum, 'uyarili');
  assert.deepEqual(bul(S, 'K901', 'etriye')[0].secenekler.map((q) => q.etiket), ['20 adet (yazı)', '11 adet (aralıktan)']); assert.match(bul(S, 'K901', 'etriye')[0].formul, /^20×/);
});

const kalip = [...pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(110, 20, 'D901', { h: 0.13 }), T(112, 30, 'K901 (25/50)', { h: 0.13 }),
  T(112, 21.04, '10Ø8/20 l=450'), P([111, 21], [115.5, 21]), T(112, 19.04, '8Ø8/20 l=300'), P([111, 19], [114, 19]),
  T(112, 17.04, '6Ø10/20 l=500'), P([111, 17], [114, 17]),
  T(125, 21, 'MERDİVEN TİP 1'), T(125, 18, '12Ø12/10 l=DEĞİŞKEN', { src: 'A/B' }), T(125, 16, 'Ø8/19 l=150', { src: 'A/B' }), T(130, 10, '2Ø12/10 l=180 (ALT/ÜST)')];
test('döşeme: düz çubuk kesin; çelişen yazı uyarılı; çizilmemiş merdiven demiri belirsiz ve ayrı kalemde', () => {
  const S = denetle(demirOku(flat(kalip)));
  assert.equal(S.satirlar.find((r) => r.yazi === '10Ø8/20 l=450').durum, 'kesin');
  assert.equal(S.satirlar.find((r) => r.yazi === '10Ø8/20 l=450').ad.slice(0, 4), 'D901');
  assert.match(S.satirlar.find((r) => r.yazi === '6Ø10/20 l=500').neden, /500 cm.*300 cm/);
  const m = S.satirlar.filter((r) => r.tur === 'merdiven'); assert.equal(m.length, 2); assert.ok(m.every((r) => r.miktar === null && r.durum === 'belirsiz' && r.kalem === 'demir.merdiven'));
  const c = S.satirlar.find((r) => /ALT/.test(r.yazi)); assert.equal(c.durum, 'uyarili'); assert.match(c.formul, /^2×2×/);
  assert.ok(S.eksikler.some((e) => /kiriş açılımları paftası bulunamadı/.test(e.neden)));
});
test('planda olup açılımı olmayan kiriş eksik yazılır', () => {
  const S = demirOku(flat(kiris(), kalip, T(112, 32, 'K902 (25/50)', { h: 0.13 })));
  const e = S.eksikler.filter((q) => /K902/.test(q.neden)); assert.deepEqual(e.map((q) => q.kalem), ['demir.ince', 'demir.kalin']); assert.ok(!/K901/.test(e[0].neden));
});

// Kolon: planda S901, S902 ve açılımı çizilmemiş S903; düşey açılım S901 için, S902 listede benzer
const kolonPlan = [...pafta(200, 60, 'ZEMİN KAT KOLON APLİKASYON PLANI 1/50'), T(240, 30, 'S901 (60/30)', { h: 0.15 }), T(245, 30, 'S902 (60/30)', { h: 0.15 }), T(250, 30, 'S903 (60/30)', { h: 0.15 }),
  T(204, 38, 'Çiroz Donatı Tablosu', { h: 0.2 }), T(204, 36, 'S901'), T(205, 36, '25'), T(206, 36, '40Ø8 l=47'),
  // tek kapalı etriye: 6 parça
  L(210, 10, 210.5, 10), L(210, 10, 210, 11.1), L(210.5, 10, 210.5, 11.1), L(210, 11.1, 210.45, 11.26), L(210.45, 11.26, 210.4, 11.14), L(210.5, 11.1, 210.4, 11),
  T(209.95, 10, 'Ø8 Etr. l= 176', { rot: 90 }), T(210, 9.6, '.S901', { h: 0.15 }), T(210, 9.35, '.S902', { h: 0.15 })];
const cubuk = (x) => [L(x, 5, x, 12.1)];
const kolonDusey = (n = 12) => [...pafta(300, 60, 'KOLON DÜŞEY AÇILIMLARI 1/25'), T(312, 14, 'S901 (60/30) KOLON DETAYI', { h: 0.15 }), T(310.3, 14.3, 'S902'),
  L(310, 14, 311.2, 14), L(310, 5, 310, 14), L(311.2, 5, 311.2, 14), L(309, 5, 314, 5),
  T(312, 8, '34Ø8/8', { rot: 90 }), T(312.2, 8, '272', { rot: 90 }), T(312.9, 8, `${n}Ø14 l=355`, { rot: 90 }), ...cubuk(312.95)];
test('kolon: benzer listesindeki her eleman bir kez, açılımsız eleman eksik', () => {
  const S = denetle(demirOku(flat(kolonPlan, kolonDusey())));
  for (const a of ['S901', 'S902']) {
    const b = bul(S, a, 'boyuna'), e = bul(S, a, 'etriye'); assert.equal(b.length, 1); assert.equal(e.length, 1);
    assert.equal(b[0].durum, 'kesin', b[0].neden); assert.equal(e[0].durum, 'kesin', e[0].neden); assert.equal(b[0].tur, 'kolon');
    assert.ok(Math.abs(b[0].miktar - 12 * 3.55 * demirKgM(14)) < 1e-6); assert.ok(Math.abs(e[0].miktar - 34 * 1.76 * demirKgM(8)) < 1e-6);
  }
  assert.equal(bul(S, 'S901', 'çiroz').length, 1);
  assert.ok(S.eksikler.some((e) => e.kalem === 'demir.kalin' && /S903/.test(e.neden)));
});

const temel = (n = 40) => [...pafta(400, 60, 'RADYE TEMEL UYGULAMA PLANI 1/50'),
  L(420, 20, 430, 20), L(420, 30, 430, 30), L(420, 20, 420, 30), L(430, 20, 430, 30), T(425, 25, 'RADYE', { h: 0.4 }),
  T(424, 12, 'A-A TEMEL KESITI (1/50)', { h: 0.25 }), T(425, 10.05, `${n}Ø12/25 l=990`), L(420, 10, 429.9, 10),
  T(424, 27.05, '7Ø12/33 l=400 (alt)'), L(423, 27, 427, 27), T(405, 3, '100Ø14 l=130 (sehpa 1 adet/m2)')];
test('temel: hasır radye boyutuyla sağlanır; adet ve boyuyla yazılı sehpa uyarılı sayılır', () => {
  const S = denetle(demirOku(flat(temel())));
  const sehpa = bul(S, 'Sehpa', 'sehpa'); assert.equal(sehpa.length, 1); assert.equal(S.satirlar.length, 3); assert.ok(S.satirlar.every((r) => r.durum === 'kesin' || r === sehpa[0]));
  assert.equal(sehpa[0].durum, 'uyarili'); assert.equal(sehpa[0].formul, '100×1,3×1,208'); assert.match(sehpa[0].neden, /resmî hakedişte ayrıca ödenmeyebilir/); assert.deepEqual(sehpa[0].secenekler[1], { etiket: 'Sayma', miktar: 0, formul: 'hesaba katılmaz', yok: true });
  const bos = demirOku(flat(temel().map((p) => (/sehpa/.test(p.s || '') ? { ...p, s: 'Ø14/100 (sehpa)' } : p)))); assert.equal(bul(bos, 'Sehpa', 'sehpa').length, 0); assert.ok(bos.uyarilar.some((u) => /sehpa/.test(u.mesaj)));
  const Y = denetle(demirOku(flat(temel(30)))); assert.match(bul(Y, 'Radye A-A', 'hasır')[0].neden, /750 cm.*1000 cm/);
});

test('çizelgede olmayan çap ve olanaksız boy belirsiz', () => {
  const S = denetle(demirOku(flat(pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(112, 21, '10Ø13/20 l=450'), T(112, 15, '10Ø8/15 l=-4'))));
  assert.equal(S.satirlar.length, 2); assert.ok(S.satirlar.every((r) => r.durum === 'belirsiz' && r.miktar === null));
  assert.match(S.satirlar.find((r) => r.cap === 8).neden, /olanaksız/);
});
test('boş çizim ve pafta dışında kalan donatı sessiz geçilmez', () => {
  const S = demirOku(flat()); assert.equal(S.satirlar.length, 0); assert.ok(S.eksikler.length >= 4);
  assert.ok(demirOku(flat(T(5, 5, '10Ø8/15 l=300'))).uyarilar.some((u) => u.seviye === 'hata'));
});
test('okuma kararlı: aynı çizim aynı kimlikleri verir', () => {
  const f = () => demirOku(flat(kiris(), kalip, kolonPlan, kolonDusey(), temel())).satirlar.map((r) => r.id); assert.deepEqual(f(), f());
});

const y4 = (v) => Math.round(v * 1e4) / 1e4;
test('seçenek: ALT/ÜST iki okuma, tek grup; ölçülemeyen merdivende seçenek yok', () => {
  const S = denetle(demirOku(flat(kalip, T(130, 8, '3Ø12/10 l=200 (ALT/ÜST)'))));
  const c = S.satirlar.filter((r) => r.sorunGrubu === 'alt-ust'); assert.equal(c.length, 2);
  assert.deepEqual(c.find((r) => /^2/.test(r.yazi)).secenekler.map((q) => y4(q.miktar)), [y4(4 * 1.8 * demirKgM(12)), y4(2 * 1.8 * demirKgM(12))]);
  assert.ok(S.satirlar.filter((r) => r.tur === 'merdiven').every((r) => !r.secenekler && r.sorunGrubu));
  assert.ok(!S.satirlar.find((r) => r.yazi === '6Ø10/20 l=500').secenekler); // çizgi yazıya ait olmayabilir
});
test('seçenek: yazı ile çizim arasındaki küçük boy farkı', () => {
  const S = denetle(demirOku(flat(kalip, T(112, 15.04, '5Ø8/20 l=300'), P([111, 15], [113.8, 15]))));
  const r = S.satirlar.find((q) => q.yazi === '5Ø8/20 l=300'); assert.equal(r.sorunGrubu, 'boy-cizim');
  assert.deepEqual(r.secenekler.map((q) => q.etiket), ['300 cm (yazı)', '280 cm (çizilen çubuk)']);
});
test('seçenek: etriye adedi kendi detayı / komşu görünüş; iki sorunda ikisinin okumaları da listede', () => {
  const komsu = [T(340.1, 14.3, 'S901 (60/30)', { h: 0.15 }), L(340, 14, 341.2, 14), L(340, 5, 340, 14), L(341.2, 5, 341.2, 14), T(341.5, 8, '33Ø8/8', { rot: 90 })];
  const S = denetle(demirOku(flat(kolonPlan, kolonDusey(), komsu))), r = bul(S, 'S901', 'etriye')[0];
  assert.equal(r.durum, 'uyarili'); assert.equal(r.sorunGrubu, 'etriye-adet-gorunus'); assert.match(r.formul, /^34×/);
  assert.deepEqual(r.secenekler.map((q) => q.etiket), ['34 adet (kendi detayı)', '33 adet (komşu görünüş)']);
  assert.equal(bul(S, 'S902', 'etriye')[0].durum, 'kesin');
  const dar = kolonDusey().map((p) => (p.s === '272' ? { ...p, s: '400' } : p)), Y = denetle(demirOku(flat(kolonPlan, dar, komsu))), q = bul(Y, 'S901', 'etriye')[0];
  assert.equal(q.sorunGrubu, 'adet-aralik+etriye-adet-gorunus-3'); assert.equal(q.secenekler.length, 3); assert.match(q.formul, /^34×/);
});
test('kolon kesitiyle yalnız uyuşmayan çap uyarılı olur', () => {
  const kesit = [L(230, 20, 230, 26), L(230, 26, 234, 26), T(230.3, 25.7, 'S901 (60/30)', { h: 0.15 }), T(231, 23, '6Ø14'), T(232, 23, '4Ø12'), T(232, 20.3, 'Etr. Ø8/8')];
  const d = kolonDusey().map((p) => (p.s === '12Ø14 l=355' ? { ...p, s: '6Ø14+6Ø12 l=355' } : p));
  const S = denetle(demirOku(flat(kolonPlan, kesit, d))), b = bul(S, 'S901', 'boyuna');
  assert.equal(b.find((r) => r.cap === 14).durum, 'kesin');
  const r = b.find((q) => q.cap === 12); assert.equal(r.sorunGrubu, 'boyuna-kesit'); assert.deepEqual(r.secenekler.map((q) => q.etiket), ['6 adet (düşey açılım)', '4 adet (kolon kesiti)']);
});
test('projede tek yazıda geçen çap uyarılır, satır kesin kalır', () => {
  const S = denetle(demirOku(flat(kalip, T(112, 15.04, '5Ø20/20 l=300'), P([111, 15], [114, 15]))));
  assert.equal(S.satirlar.find((r) => r.cap === 20).durum, 'kesin');
  assert.ok(S.uyarilar.some((u) => u.seviye === 'uyari' && /^Ø20 .*kontrol edin/.test(u.mesaj))); assert.ok(!S.uyarilar.some((u) => /^Ø8 çapı/.test(u.mesaj)));
});

test('merdiven: değişken boy ve dağıtma adedi çizimden ölçülür', () => {
  const B = 'A/M1', C = (...a) => ({ ...L(...a), src: B }), Q = (...p) => ({ ...P(...p), src: B });
  // 5 rıht, 27 cm basamak, 120 cm genişlik; ana çubuk kolun ortasında, iki yana 50 cm taşar
  const kol = [0, 1, 2, 3, 4].map((i) => C(125 + i * 0.27, 10, 125 + i * 0.27, 11.2));
  const cizim = [...kol, C(125, 10, 126.08, 10), C(125, 11.2, 126.08, 11.2), Q([124.5, 10.6], [126.58, 10.6]), T(125.2, 10.64, '12Ø12/10 l=DEĞİŞKEN', { src: B }), Q([125.6, 10.05], [125.6, 11.15]), T(125.56, 10.2, 'Ø8/19 l=150', { rot: 90, src: B })];
  const taban = [...pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(112, 21.04, '10Ø8/20 l=450'), P([111, 21], [115.5, 21])];
  const S = denetle(demirOku(flat(taban, cizim, T(125.4, 10.9, 'R:5*18/27')))), m = S.satirlar.filter((r) => r.tur === 'merdiven'); assert.equal(m.length, 2);
  const egim = Math.hypot(27, 18) / 27, boy = Math.round(100 + 108 * egim), a = m.find((r) => r.cap === 12), d = m.find((r) => r.cap === 8);
  assert.equal(a.durum, 'uyarili'); assert.deepEqual(a.secenekler.map((q) => q.etiket), [`${boy} cm (eğimli boy)`, '208 cm (plandaki izdüşüm)']);
  assert.equal(d.durum, 'uyarili'); assert.match(d.formul, new RegExp(`^${Math.floor(108 * egim / 19) + 1}×1,5×`));
  const Y = denetle(demirOku(flat(taban, cizim))).satirlar.find((r) => r.tur === 'merdiven' && r.cap === 12); assert.match(Y.neden, /eğim payı eklenmedi/); assert.match(Y.formul, /^12×2,08×/);
});
test('döşeme: adetsiz çubuk, çizilen şerit eninden sayılır', () => {
  const S = denetle(demirOku(flat(pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(112, 21.04, '10Ø8/20 l=450'), P([111, 21], [115.5, 21]), L(110, 8, 110, 12), L(112.4, 8, 112.4, 12), P([111, 9], [111, 10.5]), T(110.95, 9.4, 'Ø12/10 l=150', { rot: 90 }))));
  const r = S.satirlar.find((q) => q.cap === 12); assert.equal(r.durum, 'uyarili'); assert.match(r.formul, /^25×1,5×/);
});
test('perde: olanaksız boy yerine öbür yandaki eş etriye; eşi yoksa belirsiz', () => {
  const kol = (x, ad) => [T(x + 0.1, 14.3, `${ad} (25/60)`, { h: 0.15 }), L(x, 14, x + 0.5, 14), L(x, 5, x, 14), L(x + 0.5, 5, x + 0.5, 14)];
  const perde = (...e) => demirOku(flat(pafta(300, 60, 'KOLON DÜŞEY AÇILIMLARI 1/25'), kol(310, 'S901'), kol(318, 'S902'), T(313, 13, 'P901 PERDE DETAYI', { h: 0.2 }), T(313, 10, '2x20Ø8/15 l= 300'), e));
  const es = T(312, 7, '9Ø8/20 Etr. l=70', { rot: 90 }), kotu = T(316, 7, '9Ø8/20 Etr. l=-7', { rot: 90 });
  const r = denetle(perde(es, kotu)).satirlar.filter((q) => q.rol === 'boşluk etriyesi'); assert.deepEqual(r.map((q) => q.durum).sort(), ['kesin', 'uyarili']); assert.equal(r[0].miktar, r[1].miktar);
  assert.equal(denetle(perde(kotu)).satirlar.find((q) => q.rol === 'boşluk etriyesi').durum, 'belirsiz');
});

// ---- Elle çözümü bilinen uydurma yapılar (yardim/uretec.mjs)
const Z = { ad: 'ZEMİN KAT', on: 'Z', kot: 3 }, N1 = { ad: '1.NORMAL KAT', on: '1', kot: 6 }, N2 = { ad: '2.NORMAL KAT', on: '2', kot: 9 }, IKI = ['demir.ince', 'demir.kalin'];
const bina = (o = {}) => ({ X: [0, 5, 9.5], Y: [0, 4, 8.5], cx: 0.4, cy: 0.4, bw: 0.25, bh: 0.5, d: 0.12, kot0: 0, dR: 0.5, tas: 0.5, katlar: [Z], ...o });
const oku = (sayfalar, dizim, dxf) => denetle(demirOku(flatten(parseDxf(dxfYaz(diz(sayfalar, dizim), dxf)))));
const kgOf = (S, id) => S.satirlar.filter((r) => r.kalem === id).reduce((t, r) => t + (r.miktar || 0), 0);
const ayni = (S, g) => { for (const id of IKI) assert.ok(Math.abs(kgOf(S, id) - g[id]) < 1e-3 * g[id], `${id}: ${kgOf(S, id)} ≠ ${g[id]}`); };
test('dönük pafta hangi türden olursa olsun doğru okunur; kutu çizimdeki yerdedir', () => {
  const y = yapi(bina({ katlar: [Z, N1] }));
  for (const ad of ['kiris0', 'kalip0', 'kolon0', 'dusey', 'temel']) { const S = oku(y.sayfalar, { dik: [ad] }); ayni(S, y.gercek); assert.deepEqual(S.eksikler, [], ad); }
  const D = diz(y.sayfalar, { dik: ['kiris0'] }), i = y.sayfalar.findIndex((q) => q.ad === 'kiris0'), S = denetle(demirOku(flatten(parseDxf(dxfYaz(D)))));
  const x1 = D[i].x, w = y.sayfalar[i].sayfa.e[0].p[2]; for (const r of S.satirlar.filter((q) => q.tur === 'kiris' && q.kat === Z.ad)) assert.ok(r.kutu[0] >= x1 - w[1] - 0.01 && r.kutu[2] <= x1 + 0.01 && r.kutu[1] >= 49.99 && r.kutu[3] <= 50.01 + w[0], r.kutu.join());
});
test('doğru projede yanlış uyarı ve eksik yok (m, cm, mm)', () => { const y = yapi(bina()); for (const k of [1, 100, 1000]) { const S = oku(y.sayfalar, {}, { k }); ayni(S, y.gercek); assert.deepEqual(S.eksikler, []); assert.deepEqual(S.uyarilar.filter((u) => u.seviye !== 'bilgi'), []); assert.ok(S.satirlar.every((r) => r.durum === 'kesin')); } });
test('eksik pafta iki demir kalemini de kapatır', () => {
  for (const ad of ['kiris0', 'temel', 'kalip0', 'kolon0', 'dusey']) { const S = oku(yapi(bina()).sayfalar.filter((q) => q.ad !== ad)); for (const id of IKI) assert.ok(S.eksikler.some((e) => e.kalem === id), `${ad} ${id}`); }
  const S = oku(yapi(bina({ katlar: [Z, N1, N2] })).sayfalar.filter((q) => !/1$/.test(q.ad))); for (const id of IKI) assert.ok(S.eksikler.some((e) => e.kalem === id && /1\.NORMAL KAT: hiçbir paftası/.test(e.neden)));
});
test('ortak pafta her kat için bir kez, filiz yalnız en altta sayılır', () => {
  const ad = (kt) => (kt === N1.ad ? '1.2.3. NORMAL KAT' : kt), y = yapi(bina({ katlar: [Z, N1] }), { baslik: (kt, t) => ({ kalip: `${ad(kt)} KALIP PLANI`, kolon: `${ad(kt)} KOLON APLİKASYON PLANI`, kiris: `${ad(kt)} KİRİŞ AÇILIMLARI`, temel: 'RADYE TEMEL UYGULAMA PLANI', dusey: 'KOLON DÜŞEY AÇILIMLARI' })[t] }), z = yapi(bina()).gercek;
  ayni(oku(y.sayfalar), Object.fromEntries(IKI.map((id) => [id, z[id] + 3 * (y.gercek[id] - z[id])])));
});
test('aynı dosyada iki yapı: satırlar bloklara ayrılır, aynı çizilmiş açılım ikisinde de sayılır', () => {
  const a = yapi(bina()), b = yapi(bina({ X: [0, 6, 11] })), S = oku([...a.sayfalar, ...b.sayfalar]); assert.equal(S.bloklar.length, 2); assert.deepEqual(S.eksikler, []);
  for (const [i, y] of [a, b].entries()) ayni({ satirlar: S.satirlar.filter((r) => r.blok === S.bloklar[i]) }, y.gercek);
});
test('olanaksız boy çizimden ölçülür; göze sığmayan adet uyarılır', () => {
  const y = yapi(bina({ boyHata: { KZ02: -4 } })), e = y.sayfalar[0].sayfa.e.find((q) => q.t === 'T' && /8\/20 l=/.test(q.s)), n = Number(e.s.match(/^\d+/)[0]); ayni(oku(y.sayfalar), y.gercek);
  e.s = e.s.replace(/^\d+/, '99'); const S = oku(y.sayfalar), r = S.satirlar.find((q) => /^99/.test(q.yazi)), k = S.satirlar.find((q) => /-4/.test(q.neden || ''));
  assert.equal(k.durum, 'uyarili'); assert.match(k.neden, /ölçülen \d+ cm/); assert.equal(r.durum, 'uyarili'); assert.equal(r.sorunGrubu, 'adet-goz'); assert.match(r.formul, /^99×/); assert.ok(Math.abs(Number(r.secenekler[1].formul.split('×')[0]) - n) <= 2);
});

test('çiroz yalnız tablodan: aynı hizaya rastlayan kat boyu perde çubuğu kolona yazılmaz', () => {
  const plan = [...kolonPlan, T(228, 30.3, 'P901 (25/300)', { h: 0.15 }), T(228, 30, '26Ø12 l=365'), T(228, 30.9, '13Ø12 l=365')]; // S901 ile aynı satırda, solunda ad yok
  const S1 = denetle(demirOku(flat(plan, T(224, 30, 'S901'), kolonDusey()))); // solunda kolon adı var, b sütunu yok
  assert.deepEqual(S1.satirlar.filter((r) => r.rol === 'çiroz').map((r) => r.yazi), ['40Ø8 l=47']); assert.ok(!S1.satirlar.some((r) => r.tur === 'kolon' && /l=365/.test(r.yazi)));
  const S2 = denetle(demirOku(flat(plan, T(224, 30, 'S901'), T(226, 30, '25'), kolonDusey()))); assert.ok(!S2.satirlar.some((r) => r.rol === 'çiroz' && /l=365/.test(r.yazi))); // arada sayı olsa da kat boyu çubuk çiroz değildir
});
test('bir donatı yazısı iki elemanda sayılmaz', () => {
  const S = demirOku(flat(kiris(), kalip, kolonPlan, kolonDusey(), temel())), m = new Map();
  for (const r of S.satirlar.filter((q) => q.tur !== 'kolon')) { const k = r.yazi + '|' + r.kutu.slice(0, 2).join(), o = m.get(k); assert.ok(!o || o === r.ad, `${k}: ${o} ve ${r.ad}`); m.set(k, r.ad); }
  assert.ok(!S.uyarilar.some((u) => /hem .* için okundu/.test(u.mesaj)));
});
test('etriye adedinde 1 fark yuvarlamadır; tablo boyu iki etriye toplamıysa öyle yazılır', () => {
  assert.equal(bul(denetle(demirOku(flat(kiris(12)))), 'K901', 'etriye')[0].durum, 'kesin'); assert.equal(bul(denetle(demirOku(flat(kiris(13)))), 'K901', 'etriye')[0].durum, 'uyarili');
  const tablo = (b, l) => [T(440, 35, 'S901'), T(442, 35, `4Ø8/8 l=${l}`), T(444, 35, '25'), T(445, 35, String(b))], ned = (b, l) => bul(denetle(demirOku(flat(kolonPlan, kolonDusey(), temel(), tablo(b, l)))), 'S901', 'temel içi etriye')[0];
  assert.match(ned(120, 306).neden, /iki etriyenin toplam boyu olabilir/); assert.match(ned(90, 246).neden, /sığmaz/); assert.equal(ned(55, 176).durum, 'kesin');
});
test('tekil temel: adet × detay, adetsiz yazı kenardan; donatısız bağ kirişi adıyla kapanır', () => {
  const temelPl = (detay, plan = ['T1 150/180/50', 'T1 150/180/50', 'T1 150/180/50']) => [...pafta(400, 60, 'TEMEL PLANI 1/50'), ...plan.map((y, i) => T(410 + i * 5, 30, y, { h: 0.13 })), T(445, 9, 'T1 TEMEL DETAYI', { h: 0.2 }), ...detay];
  const d = [T(445, 6.05, '12Ø14/15 l=140'), L(445, 6, 446.4, 6), T(445, 5.05, 'Ø14/15 l=170'), L(445, 5, 446.7, 5)], R = (...a) => denetle(demirOku(flat(temelPl(...a)))).satirlar.filter((r) => r.tur === 'temel');
  const r = R(d); assert.deepEqual(r.map((q) => [q.ad, q.formul, q.durum]), [['Tekil temel T1', '3×12×1,4×1,208', 'kesin'], ['Tekil temel T1', '3×10×1,7×1,208', 'uyarili']]); assert.match(r[1].neden, /\(150 − 2×5\) \/ 15 \+ 1 = 10 adet/);
  const f = R([...d, T(445, 8.6, '4 ADET', { h: 0.15 })]); assert.match(f[0].formul, /^4×12×/); assert.equal(f[0].durum, 'uyarili'); assert.match(f[0].neden, /detayında 4 adet yazıyor, planda 3 adet/);
  assert.equal(R([...d, T(445, 8.6, '3 ADET', { h: 0.15 })])[0].durum, 'kesin');
  const S = demirOku(flat(temelPl(d), T(412, 25, 'BK01 (25/50)', { h: 0.1 }), T(420, 20, 'T2 200/200/50', { h: 0.13 }))); for (const id of IKI) assert.ok(S.eksikler.some((e) => e.kalem === id && /Bağ kirişi .*BK01/.test(e.neden)) && S.eksikler.some((e) => e.kalem === id && /Tekil temel \(1 adet: T2\)/.test(e.neden)));
});
test('asmolen: diş çubuğu her diş için; diş donatısı yoksa kapanır; çift yönlü hasır gözden ölçülür', () => {
  const goz = [...pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(110.5, 24.5, 'D901', { h: 0.13 }), T(110.5, 24.2, 'ASMOLEN 12/32'), L(110, 20, 110, 25), L(116, 20, 116, 25), L(110, 20, 116, 20), L(110, 25, 116, 25), ...[21, 22, 23].flatMap((y) => [L(110, y, 116, y), L(110, y + 0.12, 116, y + 0.12)])];
  const cb = [T(112, 22.1, '2Ø12 l=500'), P([110.5, 22.06], [115.5, 22.06])], S = denetle(demirOku(flat(goz, cb, T(113, 24, 'Ø8/20 çift yön'))));
  const r = S.satirlar.find((q) => q.cap === 12); assert.match(r.formul, /^3×2×5×/); assert.equal(r.durum, 'uyarili'); assert.deepEqual(S.satirlar.filter((q) => q.cap === 8).map((q) => q.formul), ['26×6×0,395', '31×5×0,395']);
  assert.ok(demirOku(flat(goz)).eksikler.some((e) => e.kalem === 'demir.kalin' && /asmolen .*D901/.test(e.neden)));
});
test('merdiven: donatısı yoksa yalnız merdiven kalemi kapanır; blok olmadan çizilen kolun demiri merdivene yazılır', () => {
  const kol = Array.from({ length: 9 }, (_, i) => L(120 + i * 0.3, 10, 120 + i * 0.3, 11.2)), taban = [...pafta(100, 40, 'ZEMİN KAT KALIP PLANI 1/50'), T(121, 12, 'MERDİVEN'), ...kol];
  const e = demirOku(flat(taban)).eksikler.filter((q) => /merdiven/.test(q.neden)); assert.deepEqual(e.map((q) => q.kalem), ['demir.merdiven']);
  const S = denetle(demirOku(flat(taban, T(120.5, 10.64, '12Ø12/10 l=300'), P([119.7, 10.6], [122.7, 10.6])))); assert.equal(S.satirlar.find((r) => r.cap === 12).kalem, 'demir.merdiven'); assert.ok(!S.eksikler.some((q) => q.kalem === 'demir.merdiven'));
});
