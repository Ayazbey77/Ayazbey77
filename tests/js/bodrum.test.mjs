import test from 'node:test';
import assert from 'node:assert/strict';
import { project } from './teknik.test.mjs';
import * as E from '../../app/assets/js/engine.js';
import * as G from '../../app/assets/js/core/geometry.js';
import { requiredCars, requiredShelter, waterTank } from '../../app/assets/js/core/basement.js';

const R = E.rulesFor(project()), U = (type, gross, commercial = false) => ({ type, gross, commercial });
const hit = (a, b, m = 0.01) => a[0] < b[2] - m && a[2] > b[0] + m && a[1] < b[3] - m && a[3] > b[1] + m;

test('otopark ihtiyacı Ek-1: konut dilimleri, dükkân ve yukarı yuvarlama', () => {
  assert.equal(requiredCars(Array(3).fill(U('1+1', 79)), R).cars, 1);
  assert.equal(requiredCars([U('2+1', 80), U('2+1', 119)], R).cars, 1);
  assert.equal(requiredCars([U('3+1', 120), U('4+1', 179.9)], R).cars, 2);
  assert.equal(requiredCars([U('5+1', 180)], R).cars, 2);
  assert.equal(requiredCars([U('dükkan', 30, true), U('dükkan', 120, true)], R).cars, 4); // 1 + 2,4
});
test('sığınak ihtiyacı: 10 daire sınırı, karma yapı, kişi hesabı, WC', () => {
  assert.equal(requiredShelter(Array(9).fill(U('2+1', 100)), R, 3000).required, false);
  const s = requiredShelter(Array(10).fill(U('2+1', 100)), R); assert.equal(s.required, true); assert.equal(s.persons, 40);
  assert.equal(requiredShelter([U('1+1', 50), U('dükkan', 200, true)], R, 1400).required, false);
  const k = requiredShelter([U('1+1', 50), U('dükkan', 200, true)], R, 1500); assert.equal(k.required, true); assert.equal(k.persons, 13);
  assert.equal(requiredShelter(Array(40).fill(U('3+1', 130)), R).wcPairs, 2); assert.equal(requiredShelter(Array(40).fill(U('3+1', 130)), R).exits, 2);
});
test('su deposu hacmi (PAİY m.36)', () => { assert.equal(waterTank(6), 3); assert.equal(waterTank(20), 10); assert.equal(waterTank(5, true), 15); });

const CASES = {
  ayrık: {}, 'üç odalı': { mix: ['3+1', '3+1'] }, büyük: { w: 40, d: 45, taks: 0.35, kaks: 2.1, floors: 6, hmax: 18.5, mix: ['2+1', '2+1', '3+1', '3+1'] },
  bitişik: { w: 15, d: 30, nizam: 'bitisik', side: 0, taks: 0.6, kaks: 2.4, mix: ['2+1', '2+1'] }, dar: { w: 16, d: 30, taks: 0.3, kaks: 1.2, floors: 4, hmax: 12.5, mix: ['2+1'] },
  'iki bodrum': { w: 30, d: 40, taks: 0.4, kaks: 2.4, floors: 6, hmax: 18.5, basement: 2, mix: ['3+1', '3+1', '2+1'] }, 'yalnız bina altı': { w: 30, d: 40, taks: 0.4, kaks: 2.4, floors: 6, hmax: 18.5, mix: ['3+1', '3+1', '2+1'], design: { basement: { scope: 'bina', ramp: 'right' } } },
};
for (const [name, o] of Object.entries(CASES)) test(`bodrum planı (${name}): çakışma yok, ölçüler ve sınırlar tutar`, () => {
  const p = project(o), b = E.basementPlan(p); assert.ok(b.ok, b.warnings[0]);
  const nos = b.levels.flatMap((l) => l.stalls.map((s) => s.no)); assert.deepEqual(nos, nos.map((_, i) => i + 1)); assert.equal(nos.length, b.placed);
  for (const l of b.levels) {
    const inner = G.offsetPolygon(l.poly, l.poly.map(() => 0.29)).polygon, solid = [...l.stalls.map((s) => s.rect), ...l.rooms.map((r) => r.rect), b.coreRect, b.lobby];
    solid.forEach((a, i) => solid.slice(i + 1).forEach((c) => assert.ok(!hit(a, c) || (a === b.coreRect || a === b.lobby) && (c === b.coreRect || c === b.lobby), `çakışma ${a} / ${c}`)));
    for (const s of l.stalls) {
      const w = s.rect[2] - s.rect[0], h = s.rect[3] - s.rect[1]; assert.ok(Math.min(w, h) >= 2.4 - 1e-6 && Math.max(w, h) >= 4.9 - 1e-6);
      for (const a of l.aisles) assert.ok(!hit(s.rect, a.rect), 'park yeri yolu kesmez');
      // Ön kenarı (2,40 m) tam olarak yola dayanır
      assert.ok(l.aisles.some((a) => { const q = a.rect, x = Math.min(q[2], s.rect[2]) - Math.max(q[0], s.rect[0]), y = Math.min(q[3], s.rect[3]) - Math.max(q[1], s.rect[1]); return (h > w && x > 2.39 && Math.abs(y) < 0.02) || (w > h && y > 2.39 && Math.abs(x) < 0.02); }), `yer ${s.no} yola açılmıyor`);
      for (const c of [[s.rect[0], s.rect[1]], [s.rect[2], s.rect[3]]]) assert.ok(G.pointInPolygon([c[0] + (c[0] < (s.rect[0] + s.rect[2]) / 2 ? 0.02 : -0.02), c[1] + (c[1] < (s.rect[1] + s.rect[3]) / 2 ? 0.02 : -0.02)], inner));
    }
    for (const c of l.columns) for (const q of [...l.stalls.map((s) => s.rect), ...l.aisles.map((a) => a.rect)]) assert.ok(!hit(c.rect, q, 0.03), `kolon ${c.name}`);
    for (const q of l.poly) assert.ok(G.pointInPolygon([q[0] + (q[0] < 1 ? 0.03 : -0.03), q[1] + (q[1] < 1 ? 0.03 : -0.03)], b.parcel), 'parsel içinde');
    assert.ok(l.lobbyDoor, 'hol kapısı');
    for (const q of [...solid, ...l.columns.map((c) => c.rect)]) assert.ok(!hit(q, l.inRamp.rect, 0.03), `rampa ${l.inRamp.rect} / ${q}`);
    assert.ok(Math.abs((l.inRamp.z0 - l.inRamp.z1) / (l.inRamp.rect[3] - l.inRamp.rect[1])) <= 0.2 + 1e-3);
    // Boşa kazı yok: arka perde ya bina hattında ya da son hacme bitişik
    const back = Math.max(...b.levels.flatMap((x) => [...x.stalls.map((s) => s.rect[3]), ...x.rooms.map((r2) => r2.rect[3]), ...x.aisles.map((a) => a.rect[3]), x.inRamp.rect[3], x.down ? x.down.rect[3] : 0]));
    assert.ok(l.outline[3] <= Math.max(E.computeZoning(p).results.footprint.depth, back + 0.31));
  }
  const r = b.ramp; assert.ok(r.drop / (r.rect[3] - r.rect[1]) <= 0.2 + 1e-3); assert.ok(r.rect[2] - r.rect[0] >= 2.99);
  if (b.shelterRoom) { assert.ok(b.shelterRoom.net >= b.shelter.net); assert.ok(b.shelterRoom.door && b.shelterRoom.inner); assert.notEqual(Math.abs(b.shelterRoom.door.a[0] - b.shelterRoom.door.b[0]) < 0.01, Math.abs(b.shelterRoom.inner.a[0] - b.shelterRoom.inner.b[0]) < 0.01, 'dik dönüş'); }
  assert.equal(JSON.stringify(E.basementPlan(project(o)).levels), JSON.stringify(b.levels));
  const it = E.compliance(p).filter((x) => x.group === 'Bodrum'); assert.ok(it.length > 4); assert.ok(it.every((x) => x.ref));
  assert.equal(it.find((x) => x.id === 'otopark').level, b.placed >= b.need.cars ? 'uygun' : 'ihlal');
});
test('bodrum yoksa ihtiyaç bildirilir; seçenek değerleri beyaz listeden geçer', () => {
  const p = project({ basement: 0, design: { basement: { scope: '<x>', ramp: 5 } } });
  assert.deepEqual(p.design.basement, { scope: 'auto', ramp: 'auto' });
  const b = E.basementPlan(p); assert.equal(b.ok, false); assert.ok(b.need.cars > 0);
  assert.equal(E.compliance(p).find((x) => x.id === 'otopark').level, 'uyari');
});
test('umumi binada engelli yeri 3,50 m', () => {
  const p = project({ w: 40, d: 45, mix: ['Ofis', 'Ofis'] }); p.buildingType = 'ticari';
  const b = E.basementPlan(p); if (!b || !b.ok) return;
  const d = b.levels.flatMap((l) => l.stalls).filter((s) => s.kind === 'engelli'); assert.ok(d.length >= 1); for (const s of d) assert.ok(Math.min(s.rect[2] - s.rect[0], s.rect[3] - s.rect[1]) >= 3.5);
});
test('çizilen dış perde, dış ve iç hat arasındaki alanla aynıdır', async () => {
  const { wallBands } = await import('../../app/assets/js/ui/basement.js');
  for (const o of Object.values(CASES)) for (const l of E.basementPlan(project(o)).levels) {
    const B = wallBands(l.poly, 0.3), inB = (x, y) => B.some((q) => x > q[0] && x < q[2] && y > q[1] && y < q[3]);
    const xs = l.poly.map((p) => p[0]), ys = l.poly.map((p) => p[1]);
    for (let x = Math.min(...xs) + 0.057; x < Math.max(...xs); x += 0.23) for (let y = Math.min(...ys) + 0.053; y < Math.max(...ys); y += 0.23) assert.equal(inB(x, y), G.pointInPolygon([x, y], l.poly) && !G.pointInPolygon([x, y], l.inner), `${x},${y}`);
  }
});
