import test from 'node:test';
import assert from 'node:assert/strict';
import { planBuilding, computeCore } from '../../app/assets/js/core/floorplan.js';
import { rules } from './helpers.mjs';
import * as G from '../../app/assets/js/core/geometry.js';

const R = rules();
const Z = { elevatorRequired: true, typicalHeight: 3 };

function checkNoOverlap(floor) {
  const rects = [...floor.units.flatMap((u) => u.pieces), ...floor.circulation.map((c) => c.rect), floor.coreRect];
  for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
    const a = rects[i], b = rects[j];
    const ox = Math.min(a[2], b[2]) - Math.max(a[0], b[0]);
    const oy = Math.min(a[3], b[3]) - Math.max(a[1], b[1]);
    assert.ok(!(ox > 1e-6 && oy > 1e-6), `Çakışma: ${JSON.stringify(a)} ${JSON.stringify(b)}`);
  }
  // Alan korunumu: daireler + çekirdek + dolaşım + artık = kat alanı
  const sum = floor.units.reduce((s, u) => s + u.gross, 0) + floor.coreArea + floor.circArea + Math.max(0, floor.leftover || 0);
  assert.ok(Math.abs(sum - floor.floorArea) < 0.01, `alan korunumu ${sum} vs ${floor.floorArea}`);
  for (const r of rects) assert.ok(r[0] >= -1e-6 && r[1] >= -1e-6 && r[2] <= floor.W + 1e-6 && r[3] <= floor.D + 1e-6, 'oturum dışına taşma');
}

test('Çekirdek ölçüleri mevzuat parametrelerinden türetilir', () => {
  const c = computeCore(R, { floorHeight: 3, elevator: true });
  assert.equal(c.risers, 17); // 3.00 / 0.18 → 17 basamak
  assert.ok(c.riserHeight <= 0.18);
  assert.equal(c.stairW, 3.0); // 2×1.20 + 0.10 + 2×0.25
  assert.equal(c.stairD, 3.86); // 8×0.27 + 1,20 ara sahanlık + 2×0.25 (kat sahanlığı = kat holü 1,50 m)
  assert.equal(c.floorLanding, 0);
  assert.ok(c.shaftInGap && c.shaft === 0); // şaft asansör yanındaki boşlukta
  assert.ok(c.width * (c.depth + c.hallDepth) < 30, `çekirdek+hol ${c.width * (c.depth + c.hallDepth)}`);
  const noLift = computeCore(R, { floorHeight: 3, elevator: false });
  assert.equal(noLift.elevW, 0);
  assert.ok(noLift.riserHeight <= 0.16 + 1e-9); // asansörsüz: rıht ≤ 16 cm
  assert.equal(computeCore(R, { floorHeight: 3, elevator: true, elevators: 2 }).elevators, 2);
  const wide = computeCore(rules({ 'core.stairFlightWidth': 1.5 }), { floorHeight: 3, elevator: false });
  assert.equal(wide.stairW, 3.6);
});

test('Senaryo 7: iki adet 2+1 daireli kat', () => {
  const r = planBuilding({ W: 18, D: 14, floors: 4, groundUse: 'konut', typicalMix: ['2+1', '2+1'], zoning: Z }, R);
  assert.ok(r.ok);
  assert.ok(r.alternatives.length >= 2, 'en az iki alternatif');
  for (const a of r.alternatives) {
    for (const f of a.floors) checkNoOverlap(f);
    const typ = a.floors[1];
    assert.equal(typ.units.length, 2);
    assert.ok(typ.units.every((u) => u.type === '2+1'));
    assert.ok(typ.units.every((u) => u.door >= 1));
  }
  const best = r.alternatives[0];
  assert.ok(best.floors[1].units.every((u) => u.gross >= 75 && u.gross <= 125), 'tip aralığında');
});

test('Senaryo 8: bir 1+1 ve bir 3+1 daireli kat – alanlar tipe uygun', () => {
  const r = planBuilding({ W: 18, D: 14, floors: 4, groundUse: 'konut', typicalMix: ['1+1', '3+1'], zoning: Z }, R);
  const best = r.alternatives[0];
  const u11 = best.floors[1].units.find((u) => u.type === '1+1');
  const u31 = best.floors[1].units.find((u) => u.type === '3+1');
  assert.ok(u31.gross > u11.gross * 1.6);
  for (const f of best.floors) checkNoOverlap(f);
});

test('Senaryo 6: zemin kat ticari, üst katlar konut', () => {
  const r = planBuilding({ W: 18, D: 14, floors: 5, groundUse: 'ticari', shopCount: 2, typicalMix: ['2+1', '2+1'], zoning: Z }, R);
  const best = r.alternatives[0];
  const g = best.floors[0];
  assert.ok(g.commercial);
  assert.equal(g.units.filter((u) => u.commercial).length, 2);
  assert.ok(g.circulation.some((c) => c.kind === 'entrance'));
  // Çekirdek bütün katlarda aynı konumda (düşey süreklilik)
  for (const f of best.floors) assert.deepEqual(f.coreRect, best.floors[1].coreRect);
  assert.equal(best.shopCount, 2);
  assert.equal(best.unitCount, 8);
  for (const f of best.floors) checkNoOverlap(f);
});

test('Dört daireli kat (2×2+1, 2×1+1) – tüm daireler dolaşıma bağlı', () => {
  const r = planBuilding({ W: 24, D: 16, floors: 3, groundUse: 'konut', typicalMix: ['2+1', '2+1', '1+1', '1+1'], zoning: Z }, R);
  assert.ok(r.alternatives.length >= 3);
  for (const a of r.alternatives) for (const f of a.floors) { checkNoOverlap(f); assert.ok(f.units.every((u) => u.door >= 1 - 1e-9)); }
});

test('Sığmayan daire kurgusu uyarı verir', () => {
  const r = planBuilding({ W: 12, D: 12, floors: 3, groundUse: 'konut', typicalMix: ['3+1', '3+1', '3+1'], zoning: Z }, R);
  assert.ok(r.warnings.some((w) => /sığmıyor/.test(w)) || !r.ok);
});

test('Deterministik: aynı girdi aynı sonuç', () => {
  const inp = { W: 20, D: 15, floors: 4, groundUse: 'konut', typicalMix: ['1+1', '2+1', '2+1'], zoning: Z };
  const a = JSON.stringify(planBuilding(inp, R)), b = JSON.stringify(planBuilding(inp, R));
  assert.equal(a, b);
});

test('Daire poligonu alanı parça toplamına eşit', () => {
  const r = planBuilding({ W: 18, D: 14, floors: 2, groundUse: 'konut', typicalMix: ['2+1', '2+1'], zoning: Z }, R);
  for (const u of r.alternatives[0].floors[1].units) assert.ok(Math.abs(G.area(u.polygon) - u.gross) < 1e-6);
});

test('Hiçbir alternatifte daireye atanmamış boş alan kalmaz', () => {
  for (const [W, D, mix] of [[19, 15.78, ['2+1', '2+1']], [24, 16, ['2+1', '2+1', '1+1', '1+1']], [30, 16, ['1+1', '1+1', '2+1', '2+1', '1+0', '1+0']], [20, 15, ['1+1', '2+1', '2+1']]]) {
    const r = planBuilding({ W, D, floors: 3, groundUse: 'konut', typicalMix: mix, zoning: Z }, R);
    for (const a of r.alternatives) for (const f of a.floors) assert.ok(Math.abs(f.leftover || 0) < 0.5, `${a.id} ${W}x${D} boş alan ${f.leftover}`);
  }
});

test('Aynı tip daireler dengeli dağıtılır (büyük oturumda bile)', () => {
  const r = planBuilding({ W: 19, D: 15.78, floors: 3, groundUse: 'konut', typicalMix: ['2+1', '2+1'], zoning: Z }, R);
  const u = r.alternatives[0].floors[1].units;
  assert.ok(Math.abs(u[0].gross - u[1].gross) / u[0].gross < 0.05, `${u[0].gross} vs ${u[1].gross}`);
});

test('Bina girişi gerçekçi: 2 m koridor (+ çekirdek önü hol), tüm kolon değil', () => {
  for (const gu of ['konut', 'ticari']) {
    const r = planBuilding({ W: 19, D: 15.78, floors: 4, groundUse: gu, shopCount: 2, typicalMix: ['2+1', '2+1'], zoning: Z }, R);
    for (const a of r.alternatives) {
      const ent = a.floors[0].circulation.find((c) => c.kind === 'entrance');
      if (!ent) continue;
      const w = Math.min(ent.rect[2] - ent.rect[0], ent.rect[3] - ent.rect[1]);
      assert.ok(w <= R.get('core.entranceWidth') + 1e-6 || ent.rect[3] - ent.rect[1] <= 1.6, `${gu} ${a.id} giriş genişliği ${w}`);
      checkNoOverlap(a.floors[0]);
    }
  }
});
