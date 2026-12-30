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
