import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../app/assets/js/core/geometry.js';
import { close } from './helpers.mjs';

test('20×30 dikdörtgen parsel alanı = 600 m², çevre = 100 m', () => {
  const p = G.rectangle(20, 30);
  assert.equal(G.area(p), 600);
  assert.equal(G.perimeter(p), 100);
  assert.equal(G.classifyShape(p).code, 'rectangle');
  assert.deepEqual(G.interiorAngles(p).map((a) => Math.round(a)), [90, 90, 90, 90]);
});

test('Saat yönündeki poligon alanı da pozitif hesaplanır', () => {
  const p = G.rectangle(20, 30).reverse();
  assert.equal(G.area(p), 600);
  assert.ok(!G.isCCW(p));
});

test('Kare tanıma', () => { assert.equal(G.classifyShape(G.rectangle(15, 15)).code, 'square'); });

test('Yamuk parsel: tabanlar 30 ve 20, yükseklik 25 → 625 m²', () => {
  const p = [[0, 0], [30, 0], [25, 25], [5, 25]];
  assert.ok(close(G.area(p), 625));
  assert.equal(G.classifyShape(p).code, 'trapezoid');
});

test('Üçgen: 3-4-5 dik üçgen alanı 6', () => {
  const t = G.triangleFromSides(3, 4, 5);
  assert.ok(close(G.area(t.points), 6, 1e-9));
  assert.equal(G.classifyShape(t.points).label, 'Dik üçgen');
});

test('Üçgen eşitsizliği sağlanmazsa hata', () => {
  const t = G.triangleFromSides(1, 2, 10);
  assert.equal(t.points, null);
});

test('Düzensiz içbükey çokgen (L) alanı ve sınıflama', () => {
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
  assert.equal(G.area(L), 30 * 10 + 10 * 20);
  const c = G.classifyShape(L);
  assert.equal(c.code, 'concave-polygon');
  assert.equal(c.convex, false);
  const ang = G.interiorAngles(L).map((a) => Math.round(a));
  assert.deepEqual(ang, [90, 90, 90, 270, 90, 90]);
});

test('Kendini kesen poligon geçersiz', () => {
  const bow = [[0, 0], [10, 10], [10, 0], [0, 10]];
  const v = G.validatePolygon(bow);
  assert.equal(v.valid, false);
});

test('Kenar+açı (traverse): 20×30 dikdörtgen kapanır', () => {
  const t = G.polygonFromTraverse([20, 30, 20, 30], [90, 90, 90, 90]);
  assert.ok(t.closureError < 1e-9);
  assert.ok(close(G.area(t.points), 600, 1e-6));
  assert.equal(t.angularMisclosure, 0);
});

test('Kenar+açı: K1 açısı boş bırakılabilir', () => {
  const t = G.polygonFromTraverse([20, 30, 20, 30], [null, 90, 90, 90]);
  assert.ok(close(G.area(t.points), 600, 1e-6));
});

test('Kenar+açı: hatalı ölçüde kapanma hatası raporlanır', () => {
  const t = G.polygonFromTraverse([20, 30, 20.5, 30], [90, 90, 90, 90]);
  assert.ok(close(t.closureError, 0.5, 1e-9));
  const adj = G.polygonFromTraverse([20, 30, 20.5, 30], [90, 90, 90, 90], { adjust: true });
  assert.ok(adj.adjusted);
});

test('Sadece kenar uzunluklarıyla dörtgen oluşturulamaz', () => {
  const t = G.polygonFromTraverse([20, 30, 20, 30], [null, null, null, null]);
  assert.equal(t.points, null);
  assert.match(t.issues[0], /açı/);
});

test('4 kenar + köşegen ile dörtgen: 20×30 dikdörtgen', () => {
  const q = G.quadFromSidesAndDiagonal(20, 30, 20, 30, Math.hypot(20, 30));
  assert.ok(close(G.area(q.points), 600, 1e-6));
});

test('Çekme: 20×30 parselde ön 5, yan 3, arka 3 → 14×22 = 308 m²', () => {
  const p = G.rectangle(20, 30); // kenar0 = ön (y=0)
  const off = G.offsetPolygon(p, [5, 3, 3, 3]);
  assert.equal(off.method, 'halfplane');
  assert.ok(close(off.area, 14 * 22, 1e-6));
  const b = G.bbox(off.polygon);
  assert.ok(close(b.minY, 5) && close(b.maxY, 27) && close(b.minX, 3) && close(b.maxX, 17));
});

test('Çekme: saat yönünde girilmiş parselde kenar eşlemesi korunur', () => {
  const cw = [[0, 0], [0, 30], [20, 30], [20, 0]]; // kenar3 = (20,0)->(0,0) ön
  const off = G.offsetPolygon(cw, [3, 3, 3, 5]);
  const b = G.bbox(off.polygon);
  assert.ok(close(b.minY, 5), 'ön çekme y=0 kenarına uygulanmalı');
  assert.ok(close(off.area, 14 * 22, 1e-6));
});

test('Çekme sonrası yapılaşabilir alan kalmaması', () => {
  const p = G.rectangle(8, 10);
  const off = G.offsetPolygon(p, [5, 3, 5, 3]);
  assert.equal(off.polygon, null);
  assert.equal(off.area, 0);
});

test('Yamuk parselde çekme – yarı düzlem kesimiyle bilinen sonuç', () => {
  // Simetrik yamuk: alt 30, üst 20, yükseklik 20. Tüm kenarlar 2 m çekme.
  const p = [[0, 0], [30, 0], [25, 20], [5, 20]];
  const off = G.offsetPolygon(p, [2, 2, 2, 2]);
  // Yan kenar eğimi: dx=5, dy=20 → kenar uzunluğu √425; 2 m paralel kaydırma yatayda 2·√425/20 kadar
  const shift = (2 * Math.sqrt(425)) / 20;
  const bottomW = 30 - 2 * (shift + 2 * 5 / 20);
  const topW = 20 - 2 * (shift - 2 * 5 / 20);
  const expected = ((bottomW + topW) / 2) * 16;
  assert.ok(close(off.area, expected, 1e-6), `${off.area} vs ${expected}`);
});

test('İçbükey L parselde çekme (miter) – bilinen sonuç', () => {
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
  const off = G.offsetPolygon(L, [2, 2, 2, 2, 2, 2]);
  assert.equal(off.method, 'boolean');
  // İç L: [2,2]-[28,2]-[28,8]-[8,8]-[8,28]-[2,28]
  const expected = 26 * 6 + 6 * 20;
  assert.ok(close(off.area, expected, 1e-6), `${off.area}`);
});

test('İçbükey parselde dar boyun ikiye ayrılır', () => {
  // Dambıl biçimi: iki 10×10 kare, 2 m genişliğinde boğazla bağlı
  const P = [[0, 0], [10, 0], [10, 4], [14, 4], [14, 0], [24, 0], [24, 10], [14, 10], [14, 6], [10, 6], [10, 10], [0, 10]];
  const off = G.offsetPolygon(P, new Array(12).fill(1.5));
  assert.ok(off.polygons.length >= 2, 'iki parça');
  assert.ok(close(off.area, 2 * 7 * 7, 1e-6), `${off.area}`);
});

test('Dikdörtgende en büyük iç dikdörtgen = kendisi; alan sınırıyla kırpılır', () => {
  const r = G.largestInscribedRect([G.rectangle(14, 22, 3, 5)]);
  assert.ok(close(r.area, 308, 1e-6));
  const capped = G.largestInscribedRect([G.rectangle(14, 22, 3, 5)], { maxArea: 180, minDepth: 8 });
  assert.ok(close(capped.area, 180, 1e-6));
  assert.ok(close(capped.w, 14, 1e-6), 'cephe genişliği korunur');
  assert.ok(close(capped.y, 5, 1e-6), 'ön çizgiye yaslanır');
});

test('Üçgende en büyük iç dikdörtgen ≈ üçgen alanının yarısı', () => {
  const tri = [[0, 0], [20, 0], [10, 20]];
  const r = G.largestInscribedRect([tri], { step: 0.05 });
  assert.ok(Math.abs(r.area - 100) < 0.6, `${r.area}`);
});

test('L poligonda iç dikdörtgen', () => {
  const L = [[0, 0], [30, 0], [30, 10], [10, 10], [10, 30], [0, 30]];
  const r = G.largestInscribedRect([L]);
  assert.ok(close(r.area, 300, 1e-6));
});

test('Kenar çerçevesi: eğik ön kenar x eksenine döner', () => {
  const p = G.rotatePts(G.rectangle(20, 30), Math.PI / 6);
  const f = G.edgeFrame(p, 0);
  const loc = f.toLocal(p);
  assert.ok(close(loc[1][0], 20, 1e-9) && close(loc[1][1], 0, 1e-9));
  const back = f.toWorld(loc);
  assert.ok(close(back[2][0], p[2][0], 1e-9));
});
