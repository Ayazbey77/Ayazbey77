/** ekOku birim testleri: elle kurulmuş düz çizim (birim cm), beklenen değerler elle hesaplanmıştır. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { ekOku } from '../js/mimari/ek.js';
import { formulHesapla } from '../js/mimari/ortak.js';

const L = (x1, y1, x2, y2, layer = 'DUVAR') => ({ t: 'L', layer, x1, y1, x2, y2 });
const R = (x0, y0, x1, y1, layer = 'DUVAR') => ({ t: 'P', layer, closed: true, pts: [[x0, y0], [x1, y0], [x1, y1], [x0, y1]] });
const T = (s, x, y, h = 12) => ({ t: 'T', layer: 'YAZI', s, x, y, h, rot: 0 });
const cerceve = (x, baslik, dolgu = 12) => [R(x, 0, x + 2000, 1500, 'CERCEVE'), T(baslik + ' Ölçek:1/50', x + 800, 60, 30), ...Array.from({ length: dolgu }, (_, i) => T('NOT ' + i, x + 100 + 60 * i, 1450))];

/** 10 m × 6 m dış ölçülü kat: bir pencere (parapetli), bir kapı */
const plan = (x, baslik) => [...cerceve(x, baslik), R(x + 500, 400, x + 1500, 1000), R(x + 520, 420, x + 1480, 980),
  T('SALON', x + 900, 720), T('A:53.76 m²', x + 900, 690), T('P=120/140', x + 700, 970), T('h=0.90', x + 700, 940),
  T('K1-90/210', x + 1000, 450), { t: 'A', layer: 'KAPI', x: x + 1000, y: 420, r: 90, a0: 0, a1: 90 }];

/** Kesit: kot 0 y=800; radye 11 m (her yanda 50 cm taşma), bodrum dış yüzleri 10 m */
function kesit(x, { hafriyat = true, notlar = ['grobeton (10cm)', 'blokaj', 'su yalıtımı', 'ısı yalıtımı'] } = {}) {
  const y0 = 800, kot = (ad, k) => [T(`${k < 0 ? '-' : '+'}${Math.abs(k).toFixed(2)}`, x + 100, y0 + k * 100 + 26), T(ad, x + 160, y0 + k * 100)];
  return [...cerceve(x, 'A-A KESİTİ'), ...kot('Temel Üstü Kotu', -3), ...kot('Temel Altı Kotu', -3.5), ...(hafriyat ? kot('Hafriyat Kotu', -4.3) : []), ...kot('Tesviye Üstü Kotu', 0),
    L(x + 450, y0 - 300, x + 1550, y0 - 300, 'KESME'), L(x + 450, y0 - 350, x + 1550, y0 - 350, 'KESME'), L(x + 500, y0 - 300, x + 500, y0, 'KESME'), L(x + 1500, y0 - 300, x + 1500, y0, 'KESME'),
    ...notlar.map((s, i) => T(s, x + 900, 200 + 25 * i))];
}
const cati = (x, dolgu) => [...cerceve(x, 'ÇATI PLANI', dolgu), R(x + 450, 350, x + 1550, 1050, 'CATI'), T('%33 EĞİMLİ AHŞAP ÇATI', x + 700, 800), T('ALATURKA KİREMİT', x + 1000, 600),
  ...[[900, 370], [900, 1030], [470, 700], [1420, 700]].map(([a, b]) => T('Yağmur Oluğu', x + a, b))];
const flat = (...p) => ({ prims: p.flat(), inserts: [] });
const oku = (o = {}, kat = {}) => ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), kesit(5000, kat), cati(7500, o.dolgu)), o);
const top = (s, id) => s.satirlar.filter((q) => q.kalem === id).reduce((t, q) => t + q.miktar, 0);
const yakin = (s, id, v, pay = 0.01) => assert.ok(Math.abs(top(s, id) - v) <= v * pay, `${id}: ${top(s, id)} ≠ ${v}`);

test('temel altı: radye taşması kesitten, alan alt kat dış sınırından', () => {
  const s = oku();
  yakin(s, 'hafriyat.kazi', 77 * 4.3); yakin(s, 'beton.grobeton', 7.7); yakin(s, 'hafriyat.blokaj', 77 * 0.7);
  yakin(s, 'hafriyat.dolgu', (77 - 60) * 3, 0.04); yakin(s, 'yalitim.suTemel', 77); yakin(s, 'yalitim.isiTemel', 77);
});
test('statik temel planı verilirse radye alanı oradan alınır', () => {
  const beton = { satirlar: [{ kalem: 'beton.temel', formul: '80×0,50', blok: null }, { kalem: 'kalip.temel', formul: '36×0,50' }] };
  const s = oku({ beton });
  yakin(s, 'beton.grobeton', 8, 0); yakin(s, 'hafriyat.kazi', 344, 0);
});
test('çatı, oluk, denizlik, eşik', () => {
  const s = oku();
  yakin(s, 'cati.ortu', 77 * Math.hypot(1, 0.33)); yakin(s, 'cati.oluk', 36);
  yakin(s, 'denizlik', 2.4, 0); yakin(s, 'esik', 1.8, 0);
});
test('her formül miktarı verir, uyarılı ve belirsiz satır gerekçelidir', () => {
  for (const q of oku().satirlar) { if (q.miktar !== null) assert.ok(Math.abs(formulHesapla(q.formul) - q.miktar) <= 0.006, q.id); if (q.durum !== 'kesin') assert.ok(q.neden, q.id); }
});
test('projede olmayan iş toplamı kapatmaz: eksik değil bilgi uyarısı', () => {
  const s = oku({}, { hafriyat: false, notlar: [] });
  assert.deepEqual(s.eksikler, []);
  assert.ok(!s.satirlar.some((q) => /hafriyat|grobeton|yalitim|tavan/.test(q.kalem)));
  for (const re of [/hafriyat kotu/, /asma tavan/, /ıslak hacim/]) assert.ok(s.uyarilar.some((u) => u.seviye === 'bilgi' && re.test(u.mesaj)), String(re));
});
test('az yazılı çatı planı sessizce atlanmaz', () => {
  const s = oku({ dolgu: 1 });
  yakin(s, 'cati.ortu', 77 * Math.hypot(1, 0.33));
});

test('dış sınır ızgara hücresinden bağımsız: aks çizgileri ve dar derz sayılmaz (<%1)', () => {
  const f = () => flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), [L(2500 + 900, 1000, 2500 + 900, 1200), L(2500 + 920, 1000, 2500 + 920, 1200), L(500, 700, 350, 700)], kesit(5000, { notlar: ['grobeton (10cm)', 'b.a. perde su yalıtımı ısı yalıtımı'] }), cati(7500));
  const R = [2, 4, 8].map((hucre) => ekOku(f(), { hucre }));
  for (const id of ['hafriyat.kazi', 'yalitim.suPerde', 'cephe.boya', 'cati.ortu', 'cati.oluk']) for (const s of R) assert.ok(Math.abs(top(s, id) - top(R[1], id)) <= 0.01 * top(R[1], id), `${id}: ${R.map((q) => top(q, id).toFixed(2))}`);
  yakin(R[1], 'yalitim.suPerde', 32 * 3, 0.005);
});
test('yazılı brüt alan çizimden %2den fazla farklıysa iki değer de gerekçede', () => {
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), [T('Brüt Alan(Balkon Dahil):66.00 m²', 2600, 200)], kesit(5000, { notlar: ['b.a. perde su yalıtımı'] }), cati(7500)));
  const q = s.satirlar.find((r) => r.kalem === 'yalitim.suPerde');
  assert.equal(q.durum, 'uyarili'); assert.match(q.neden, /60,00 m², planda yazan brüt alan 66,00/);
});
test('çatı arası ısı ve örtü altı su yalıtımı kesit katmanlarından, kalınlık yazılıysa adda', () => {
  const dizi = (x, l) => l.map((s, i) => T(s, x, 700 - 20 * i));
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), kesit(5000), dizi(5200, ['2 cm. şap', '8 cm. ısı yalıtımı', '15 cm. b.a. döşeme']), dizi(6700, ['kiremit', 'su yalıtımı', 'çatı altı tahtası']), cati(7500)));
  const isi = s.satirlar.find((q) => q.kalem === 'cati.isi'), su = s.satirlar.find((q) => q.kalem === 'cati.su');
  assert.match(isi.ad, /8 cm/); assert.ok(Math.abs(isi.miktar - 60) < 0.6); assert.ok(Math.abs(su.miktar - 77 * Math.hypot(1, 0.33)) < 0.8); assert.ok(su.neden.includes('kalınlık yazılı değil'));
});
test('çerçevesiz havuz çizimi tek uyarıyla bildirilir', () => {
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), kesit(5000), [T('A-A KESİTİ Ölçek:1/50', 20000, 200, 30), T('YÜZME HAVUZU', 20100, 300), T('B-B KESİTİ Ölçek:1/50', 20000, 900, 30)]));
  assert.equal(s.uyarilar.filter((u) => /Havuz projesi metraja katılmadı/.test(u.mesaj)).length, 1);
});

test('şevli hafriyat: çizilen alt/üst ölçülerden kesik prizma, dolgu çukur eksi yapı', () => {
  // radye 11×7, alt çukur 12×8, üst 16×12, derinlik 4,30
  const sev = (x, alt) => { const y = 800, x0 = x + 1000 - alt * 50, x1 = x + 1000 + alt * 50; return [L(x0, y - 430, x0 - 200, y, 'KAZI'), L(x1, y - 430, x1 + 200, y, 'KAZI')]; };
  const B = kesit(9500).map((q) => (q.s && /KESİTİ/.test(q.s) ? { ...q, s: 'B-B KESİTİ Ölçek:1/50' } : q));
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), kesit(5000), sev(5000, 12), B, sev(9500, 8), cati(7500)));
  const V = (4.3 / 6) * (12 * 8 + 16 * 12 + (12 + 16) * (8 + 12));
  yakin(s, 'hafriyat.kazi', V, 0.01); yakin(s, 'hafriyat.dolgu', V - 77 * (-3 - -4.3) - 60 * 3, 0.02);
});
test('parapet, söve, rıht, şeffaf örtü, baca, güneş paneli, bahçe duvarı', () => {
  const ek = [T('15 cm söve', 700, 1000), T('R:15*20/30', 1200, 700), L(1100, 500, 1220, 500, 'MERDİVEN'), L(1100, 530, 1220, 530, 'MERDİVEN'), L(1100, 560, 1220, 560, 'MERDİVEN'), L(1100, 590, 1220, 590, 'MERDİVEN'), L(1100, 620, 1220, 620, 'MERDİVEN')];
  const ust = [R(7500 + 700, 700, 7500 + 900, 800, 'CATI'), T('Şeffaf örtü', 7500 + 760, 750), T('H.B.', 7500 + 1200, 700), T('H.B.', 7500 + 1250, 700), T('GÜNEŞ PANELİ', 7500 + 1100, 900), T('PARAPET DUVAR H:80cm', 7500 + 800, 365)];
  const bahce = [L(0, 3000, 1000, 3000, 'PARSEL'), T('Bahçe Duvarı h:100cm', 300, 3040), L(20000, 3000, 21000, 3000, 'PARSEL'), T('Bahçe Duvarı h:100cm', 20300, 3040)];
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), ek, plan(2500, 'BODRUM KAT PLANI'), kesit(5000), cati(7500), ust, bahce));
  yakin(s, 'cephe.sove', 2 * (1.2 + 1.4), 0.001); yakin(s, 'riht', 15 * 1.2, 0.01); yakin(s, 'cati.seffaf', 2, 0); yakin(s, 'cati.ortu', (77 - 2) * Math.hypot(1, 0.33));
  yakin(s, 'cati.baca', 1, 0); yakin(s, 'duvar.parapet', 11 * 0.8, 0.01); yakin(s, 'duvar.bahce', 10, 0.01);
  assert.ok(s.uyarilar.some((u) => /1 güneş paneli/.test(u.mesaj)));
});
test('blokaj kalınlığı kesitteki ölçüyle okunur; cepheHesapla kat başına çevre ve boşluk verir', async () => {
  const { cepheHesapla } = await import('../js/mimari/ek.js');
  const olcu = { t: 'D', layer: 'OLCU', val: 70, x1: 5300, y1: 370, x2: 5300, y2: 440, rot: 90 };
  const f = flat(plan(0, 'ZEMİN KAT PLANI'), plan(2500, 'BODRUM KAT PLANI'), kesit(5000), [olcu, T('+3.00', 5100, 1126), T('1. Kat Döşeme Üstü Kotu', 5160, 1100)], cati(7500));
  const beton = { satirlar: [{ kalem: 'beton.temel', formul: '77×0,50', blok: null }, { kalem: 'kalip.temel', formul: '36×0,50' }] };
  assert.equal(ekOku(f, { beton }).satirlar.find((q) => q.kalem === 'hafriyat.blokaj').durum, 'kesin');
  const c = cepheHesapla(f); assert.ok(c.length && c[0].bosluklar.some((q) => q.w === 1.2 && q.h === 1.4) && Math.abs(c[0].cevre - 32) < 0.2);
});

test('bacalar çizili köşegenli kutulardan (yazısız olan dahil, iki paftada ikiye katlanmaz), kapak ve güneş paneli sayılır', () => {
  const kutu = (x, y, n) => Array.from({ length: n }, (_, i) => [R(x + 20 * i, y, x + 20 * i + 20, y + 20, 'CATI'), L(x + 20 * i + 5, y + 5, x + 20 * i + 15, y + 15, 'CATI')]).flat();
  const nesne = (o) => [...kutu(o + 700, 700, 3), ...kutu(o + 1000, 700, 2), ...kutu(o + 1300, 700, 1), T('H.B.', o + 1000, 730), T('ÇATI ÇIKIŞ KAPAĞI', o + 1300, 725), R(o + 700, 850, o + 810, 1000, 'CATI'), R(o + 830, 850, o + 940, 1000, 'CATI'), T('GÜNEŞ PANELİ 110 CM*150 CM', o + 700, 830)];
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), kesit(5000), [T('+3.50', 5100, 1176), T('Parapet Üstü Kotu', 5160, 1150), T('+3.00', 5100, 1126), T('Çatı Döşeme Üstü Kotu', 5160, 1100)], cati(7500), nesne(7500), cati(10000), nesne(10000)));
  assert.equal(top(s, 'cati.baca'), 2);
  for (const re of [/1 çatı çıkış kapağı/, /2 güneş paneli çizili/, /50 cm parapet yazıyor/]) assert.ok(s.uyarilar.some((u) => re.test(u.mesaj)), String(re));
});
test('parapet boyundan şeffaf örtünün kestiği kısım düşülür', () => {
  const dis = [R(7500 + 450, 350, 7500 + 1550, 1050, 'PARAPET')], ortu = [R(7500 + 900, 850, 7500 + 1200, 1050, 'CAM'), T('Şeffaf örtü', 7500 + 1000, 950)];
  const ad = [[800, 1040, 0], [800, 360, 0], [460, 700, 90], [1540, 700, 90]].map(([x, y, rot]) => ({ ...T('PARAPET DUVAR H:80cm', 7500 + x, y), rot }));
  const s = ekOku(flat(plan(0, 'ZEMİN KAT PLANI'), kesit(5000), cati(7500), dis, ortu, ad));
  yakin(s, 'duvar.parapet', (2 * (11 + 7) - 3) * 0.8, 0.01);
});
