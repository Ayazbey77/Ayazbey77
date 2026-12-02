import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../../app/assets/js/engine.js';
import { newProject } from '../../app/assets/js/state/store.js';
import { field } from '../../app/assets/js/core/fields.js';
import * as G from '../../app/assets/js/core/geometry.js';
import { computeCost, shareScenario } from '../../app/assets/js/core/quantity.js';

E.setRulesForTests(JSON.parse(readFileSync(new URL('../../app/rules/rules-tr.json', import.meta.url), 'utf8')));
E.setCatalogForTests(JSON.parse(readFileSync(new URL('../../app/rules/furniture-tr.json', import.meta.url), 'utf8')));

function demo(o = {}) {
  const p = newProject('test');
  p.parcel.points = G.rectangle(25, 40);
  Object.assign(p.zoning, { taks: field(0.3), kaks: field(1.5), maxFloors: field(5), hmax: field(15.5), front: field(5), side: field(3), rear: field(3), basementCount: field(o.basements ?? 1) });
  p.design.typicalMix = ['2+1', '2+1'];
  if (o.roof) p.design.facade = { roof: o.roof };
  return p;
}
const item = (q, code) => q.items.find((i) => i.code === code).qty;

test('Metraj: döşeme betonu = kat alanı × plak × (1 + kiriş oranı) ile tutarlı', () => {
  const p = demo({ basements: 0 });
  const q = E.projectQuantities(p);
  const z = E.computeZoning(p).results;
  const slabMin = z.footprintArea * z.floors * 0.15 * 1.3;
  assert.ok(Math.abs(q.totals.floorArea - z.footprintArea * z.floors) < 0.01);
  assert.ok(q.totals.concrete > slabMin, 'toplam beton döşemeden büyük');
  assert.ok(q.totals.concrete < slabMin * 3, 'makul üst sınır');
  // radye: oturum × 0,80
  assert.ok(Math.abs(item(q, 'rebar') - q.totals.rebar) < 0.01);
});

test('Metraj: bodrum eklenince beton, kalıp ve yalıtım artar', () => {
  const a = E.projectQuantities(demo({ basements: 0 }));
  const b = E.projectQuantities(demo({ basements: 1 }));
  assert.ok(b.totals.concrete > a.totals.concrete);
  assert.ok(item(b, 'waterproof') > item(a, 'waterproof'));
});

test('Metraj: pencere/kapı adetleri plandan, eğimli çatı alanı düz çatıdan büyük', () => {
  const q = E.projectQuantities(demo({ roof: 'flat' }));
  const q2 = E.projectQuantities(demo({ roof: 'hip' }));
  assert.ok(item(q, 'doorInt') >= 8 * 5, 'her 2+1 dairede en az 5 iç kapı');
  assert.ok(item(q, 'window') > 20);
  assert.ok(item(q2, 'roof') > item(q, 'roof'));
  for (const it of q.items) assert.ok(Number.isFinite(it.qty) && it.qty >= 0, it.label);
});

test('Maliyet: girilmeyen fiyatlar listelenir, toplam ve genel gider doğru', () => {
  const q = { items: [{ code: 'a', label: 'A', qty: 10 }, { code: 'b', label: 'B', qty: 5 }] };
  const c = computeCost(q, { a: { mat: 100, lab: 20 } }, { overheadRatio: 0.1, grossArea: 12 });
  assert.equal(c.mat, 1000); assert.equal(c.lab, 200);
  assert.ok(Math.abs(c.total - 1320) < 1e-9);
  assert.equal(c.perM2, 110);
  assert.deepEqual(c.missing, ['B']);
  assert.equal(c.complete, false);
});

test('Kat karşılığı: arsa sahibi değer payı hedefe yakın ve tüm birimler dağıtılır', () => {
  const units = Array.from({ length: 10 }, (_, i) => ({ no: String(i + 1), kind: 'konut', area: 100 + i * 5 }));
  const s = shareScenario(units, { konut: 30000 }, 0.5, 10000000);
  assert.ok(Math.abs(s.landRatio - 0.5) < 0.06, String(s.landRatio));
  assert.equal(s.units.filter((u) => u.owner).length, 10);
  assert.ok(Math.abs(s.land + s.contractor - s.total) < 1e-6);
  assert.ok(Math.abs(s.profit - (s.contractor - 10000000)) < 1e-6);
});
