import test from 'node:test';
import assert from 'node:assert/strict';
import { blokAlanlari, referansMetraj } from '../js/core/referans.js';
const t = (x, y, s) => ({ t: 'T', x, y, s, h: 10, rot: 0, layer: 'a' });
const tablo = (b, x, v) => [t(x, 0, `${b} BLOK TOPLAM iNSAAT ALANI`), ...v.map((n, i) => t(x + 100, -15 * (i + 1), `${n} m²`))];
const satir = (kalem, miktar, birim, o = {}) => ({ id: kalem + miktar, kalem, ad: 'X', miktar, birim, durum: 'kesin', blok: 'X', ...o });

test('alan tablosu yalnız kat toplamı tutuyorsa kabul edilir', () => {
  const a = blokAlanlari({ prims: [...tablo('X', 0, [100, 100, 20.5, 220.5]), ...tablo('Y', 5000, [50, 50, 130])] });
  assert.equal(a[0].alan, 220.5); assert.equal(a[1].alan, null);
});
test('aynı blok için iki farklı alan varsa reddedilir', () => {
  assert.equal(blokAlanlari({ prims: [...tablo('X', 0, [10, 10, 20]), ...tablo('X', 5000, [10, 20, 30])] })[0].alan, null);
});
test('referans metraj alanla oranlanır, fiyat alanı taşımaz, belirsizlik ve büyük fark işaretlenir', () => {
  const r = referansMetraj([satir('kalip.kolon', 100, 'm²'), satir('beton.kiris', 10, 'm³'), satir('beton.kiris', null, 'm³', { durum: 'belirsiz' }), satir('sap', 9, 'm²')],
    [{ blok: 'X', alan: 100 }, { blok: 'Y', alan: 150 }, { blok: 'Z', alan: 10 }, { blok: 'W', alan: null }], 'X');
  assert.deepEqual(r.bloklar.map((b) => b.blok), ['Y', 'Z']);
  assert.equal(r.bloklar[0].kalemler.find((k) => k.id === 'kalip.kolon').miktar, 150);
  assert.equal(r.bloklar[0].kalemler.find((k) => k.id === 'beton.kiris').alt, true);
  assert.equal(r.bloklar[0].kalemler.some((k) => k.id === 'sap'), false);
  assert.equal(r.bloklar[0].uyari, null); assert.ok(r.bloklar[1].uyari);
  assert.ok(!JSON.stringify(r).match(/fiyat|tutar/i));
});
