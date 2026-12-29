import test from 'node:test';
import assert from 'node:assert/strict';
import { parseDxf, flatten, cleanText, cleanMText } from '../js/core/dxf.js';
import { hesapla } from '../js/core/hesap.js';

const enc = new TextEncoder();
const dxf = (...g) => enc.encode(g.map(([c, v]) => `${c}\r\n${v}\r\n`).join(''));
const bas = [[0, 'SECTION'], [2, 'HEADER'], [9, '$ACADVER'], [1, 'AC1032'], [9, '$INSUNITS'], [70, 6], [0, 'ENDSEC']];
const line = (x1, y1, x2, y2) => [[0, 'LINE'], [8, '0'], [10, x1], [20, y1], [11, x2], [21, y2]];
const ins = (name, x, y, ek = []) => [[0, 'INSERT'], [8, 'K'], [2, name], [10, x], [20, y], ...ek];
const belge = (blok, ents) => dxf(...bas, [0, 'SECTION'], [2, 'BLOCKS'], ...blok, [0, 'ENDSEC'], [0, 'SECTION'], [2, 'ENTITIES'], ...ents, [0, 'ENDSEC'], [0, 'EOF']);
const blok = (name, bx, by, ents) => [[0, 'BLOCK'], [8, '0'], [2, name], [10, bx], [20, by], ...ents, [0, 'ENDBLK']];

test('blok: taban noktası, ölçek, dönme ve katman devri', () => {
  const f = flatten(parseDxf(belge(blok('B', 1, 1, line(1, 1, 2, 1)), ins('B', 10, 20, [[41, 2], [42, 2], [50, 90]]))));
  const l = f.prims[0];
  assert.equal(f.insunits, 6);
  assert.equal(l.layer, 'K');
  for (const [k, v] of Object.entries({ x1: 10, y1: 20, x2: 10, y2: 22 })) assert.ok(Math.abs(l[k] - v) < 1e-9, k);
});
test('aynı pafta iki kez konmuşsa bir kez okunur ve bildirilir', () => {
  const cok = Array.from({ length: 160 }, (_, i) => line(i, 0, i, 1)).flat();
  const b = belge(blok('P', 0, 0, cok), [...ins('P', 0, 0), ...ins('P', 0, 500)]);
  const f = flatten(parseDxf(b));
  assert.equal(f.prims.length, 160); assert.equal(f.duplicates.length, 1);
  assert.equal(flatten(parseDxf(b), { dedupe: false }).prims.length, 320);
});
test('kapalı katman, gizli nesne ve kâğıt uzayı okunmaz', () => {
  const f = flatten(parseDxf(dxf(...bas, [0, 'SECTION'], [2, 'TABLES'], [0, 'TABLE'], [2, 'LAYER'], [0, 'LAYER'], [2, 'KAPALI'], [70, 0], [62, -7], [0, 'ENDTAB'], [0, 'ENDSEC'],
    [0, 'SECTION'], [2, 'ENTITIES'], [0, 'LINE'], [8, 'KAPALI'], [10, 0], [20, 0], [11, 1], [21, 1], ...line(0, 0, 1, 1), [60, 1], ...line(0, 0, 1, 1), [67, 1], ...line(0, 0, 3, 4), [0, 'ENDSEC'], [0, 'EOF'])));
  assert.equal(f.prims.length, 1); assert.equal(f.prims[0].x2, 3);
});
test('LWPOLYLINE, eski POLYLINE ve ölçü', () => {
  const f = flatten(parseDxf(belge([], [[0, 'LWPOLYLINE'], [8, 'a'], [90, 2], [70, 1], [10, 0], [20, 0], [10, 5], [20, 0], [42, 1],
    [0, 'POLYLINE'], [8, 'a'], [70, 0], [0, 'VERTEX'], [8, 'a'], [10, 1], [20, 2], [0, 'VERTEX'], [8, 'a'], [10, 3], [20, 4], [0, 'SEQEND'],
    [0, 'DIMENSION'], [8, 'a'], [1, ''], [42, 4.55], [13, 0], [23, 0], [14, 4.55], [24, 0]])));
  assert.deepEqual(f.prims[0].pts, [[0, 0], [5, 0]]); assert.equal(f.prims[0].closed, true); assert.deepEqual(f.prims[0].bulges, [0, 1]);
  assert.deepEqual(f.prims[1].pts, [[1, 2], [3, 4]]); assert.equal(f.prims[2].val, 4.55);
});
test('yazı temizliği', () => {
  assert.equal(cleanText('27ƒ8/9 etr. l=150ÿÿÿÿ'), '27Ø8/9 etr. l=150');
  assert.equal(cleanText('%%c12  l=100'), 'Ø12 l=100');
  assert.equal(cleanText('20 m%%178'), '20 m²');
  assert.equal(cleanText('8Φ14 ve 3∅12'), '8Ø14 ve 3Ø12');
  assert.equal(cleanMText('{\\fArial|b0;Yatak\\POd.}'), 'Yatak Od.');
});

const S = (kalem, miktar, durum = 'kesin', o = {}) => ({ id: Math.random() + '', kalem, ad: 'X', miktar, birim: 'm²', durum, ...o });
test('kesin kalem fiyatlanır, genel toplam yalnız her şey tamamsa çıkar', () => {
  const r = hesapla([S('kalip.kolon', 64.8), S('kalip.perde', 39)], { 'kalip.kolon': 1500, 'kalip.perde': 1500 });
  assert.equal(r.kalemler[0].tutar, 97200); assert.equal(r.genelToplam, 155700);
});
test('KİLİT: tek belirsiz satır bile kalemin fiyatını ve genel toplamı kapatır', () => {
  const r = hesapla([S('kalip.kolon', 64.8), S('kalip.kolon', null, 'belirsiz', { neden: 'kesit yok' }), S('kalip.perde', 39)], { 'kalip.kolon': 1500, 'kalip.perde': 1500 });
  assert.equal(r.kalemler[0].tutar, null); assert.equal(r.kalemler[0].miktar, 64.8); assert.equal(r.genelToplam, null); assert.equal(r.araToplam, 58500);
});
test('KİLİT: bozuk değer, eksik eleman, fiyatsız kalem', () => {
  assert.equal(hesapla([S('sap', NaN)], { sap: 10 }).genelToplam, null);
  assert.equal(hesapla([S('sap', -4)], { sap: 10 }).genelToplam, null);
  assert.equal(hesapla([S('sap', 5)], { sap: 10 }, { eksikler: [{ kalem: 'sap', neden: 'mahal okunamadı' }] }).kalemler[0].tutar, null);
  assert.equal(hesapla([S('sap', 5), S('boya.tavan', 5)], { sap: 10 }).genelToplam, null);
  assert.equal(hesapla([S('sap', 5), S('boya.tavan', 5)], { sap: 10 }, { haric: new Set(['boya.tavan']) }).genelToplam, 50);
  assert.equal(hesapla([], {}).genelToplam, null);
});
test('KİLİT: aynı kimlik, yanlış birim, tanınmayan eksik, yanıtsız soru, hariç kalem', () => {
  const a = S('kalip.kolon', 10), f = { 'kalip.kolon': 1500 };
  assert.equal(hesapla([a, a], f).genelToplam, null);
  assert.equal(hesapla([{ ...a, birim: 'cm²' }], f).genelToplam, null);
  assert.equal(hesapla([a], f, { eksikler: [{ kalem: 'kalip', neden: 'x' }] }).genelToplam, null);
  assert.equal(hesapla([a], f, { sorular: [{ id: 'q', mesaj: 'kopya mı?' }] }).genelToplam, null);
  const r = hesapla([a, S('sap', null, 'belirsiz')], f, { haric: ['sap'] });
  assert.equal(r.genelToplam, 15000); assert.equal(r.kismi, true);
});
test('proje hatalıysa: projedeki değer fiyatlanır ve uyarı sayılır; yazmayan değer uydurulmaz', () => {
  const f = { 'kalip.kolon': 1500, 'beton.merdiven': 3000 };
  const r = hesapla([S('kalip.kolon', 10), S('kalip.kolon', 5, 'uyarili', { neden: 'iki farklı değer' })], f);
  assert.equal(r.kalemler[0].tutar, 22500); assert.equal(r.kalemler[0].uyarili, 1); assert.equal(r.genelToplam, 22500);
  const q = hesapla([S('kalip.kolon', 10), S('beton.merdiven', null, 'belirsiz', { birim: 'm³', neden: 'kalınlık yazmıyor' })], f);
  assert.equal(q.araToplam, 15000); assert.equal(q.genelToplam, null); assert.equal(q.engeller.length, 1);
});
