import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../../app/assets/js/core/geometry.js';
import { analyzeZoning, deriveEdgeRoles } from '../../app/assets/js/core/zoning.js';
import { rules, close } from './helpers.mjs';

const base = (o = {}) => ({ points: G.rectangle(20, 30), frontEdges: [0], setbacks: { front: 5, side: 3, rear: 3 }, taks: 0.3, kaks: 1.5, maxFloors: 5, ...o });

test('Kenar rolleri: ön=0 → yan, arka, yan', () => {
  assert.deepEqual(deriveEdgeRoles(G.rectangle(20, 30), [0]), ['front', 'side', 'rear', 'side']);
  assert.deepEqual(deriveEdgeRoles(G.rectangle(20, 30), [1]), ['side', 'front', 'side', 'rear']);
});

test('Köşe parsel: iki ön kenar', () => {
  const r = deriveEdgeRoles(G.rectangle(20, 30), [0, 1]);
  assert.equal(r[0], 'front'); assert.equal(r[1], 'front');
});

test('Prompt örneği: 1000 m², TAKS 0,30, KAKS 1,50 → taban 300, emsal 1500', () => {
  const z = analyzeZoning({ points: G.rectangle(25, 40), frontEdges: [0], setbacks: { front: 5, side: 3, rear: 3 }, taks: 0.3, kaks: 1.5, maxFloors: 5 }, rules());
  assert.ok(z.ok);
  assert.equal(z.results.parcelArea, 1000);
  assert.ok(close(z.results.taksArea, 300));
  assert.ok(close(z.results.kaksArea, 1500));
  assert.ok(close(z.results.maxFootprint, 300)); // yaklaşma sınırı 19×32=608 > 300
  assert.equal(z.results.footprintGovernedBy.key, 'taks');
  assert.ok(close(z.results.totalEmsalArea, 1500));
  assert.ok(close(z.results.footprint.area, 300, 0.5));
});

test('20×30 parsel: çekmeler TAKS\'tan bağımsız ve karşılaştırmalı', () => {
  const z = analyzeZoning(base(), rules());
  const r = z.results;
  assert.equal(r.parcelArea, 600);
  assert.ok(close(r.buildableArea, 308));
  assert.ok(close(r.taksArea, 180));
  assert.ok(close(r.maxFootprint, 180));
  assert.ok(close(r.kaksArea, 900));
  // TAKS 180 × 5 kat = 900 = KAKS
  assert.ok(close(r.totalEmsalArea, 900));
  assert.ok(close(r.footprint.area, 180, 0.5));
  assert.ok(close(r.footprint.width, 14, 0.05));
});

test('Kat adedi sınırı emsali kısıtlar ve açıklanır', () => {
  const z = analyzeZoning(base({ maxFloors: 3 }), rules());
  assert.ok(close(z.results.totalEmsalArea, 540));
  assert.equal(z.results.emsalGovernedBy.key, 'taks-floors');
  assert.ok(z.notes.some((n) => n.code === 'emsal-unused'));
});

test('Yençok kat sayısını sınırlar', () => {
  const z = analyzeZoning(base({ maxFloors: 5, hmax: 12.5 }), rules());
  // zemin 3.00 + normal 3.00 → floor((12.5-3)/3)+1 = 4
  assert.equal(z.results.floors, 4);
  assert.ok(z.notes.some((n) => n.code === 'floors-h'));
});

test('Zemin ticari ise kat yüksekliği değişir', () => {
  const z = analyzeZoning(base({ maxFloors: null, hmax: 15.5, groundFloorUse: 'ticari' }), rules());
  // (15.5-4)/3 = 3.83 → 3 +1 = 4
  assert.equal(z.results.floors, 4);
});

test('Çekmeler sonucunda yapılaşabilir alan kalmayan parsel', () => {
  const z = analyzeZoning(base({ points: G.rectangle(8, 8) }), rules());
  assert.equal(z.ok, false);
  assert.ok(z.notes.some((n) => n.code === 'no-buildable'));
});

test('Eksik çekme varsayılmaz', () => {
  const z = analyzeZoning(base({ setbacks: { front: 5, side: null, rear: 3 } }), rules());
  assert.equal(z.ok, false);
  assert.ok(z.notes.some((n) => n.code === 'setback-missing'));
});

test('Bitişik nizamda yan çekme 0', () => {
  const z = analyzeZoning(base({ nizam: 'bitisik', setbacks: { front: 5, side: null, rear: 3 } }), rules());
  assert.ok(z.ok);
  assert.ok(close(z.results.buildableArea, 20 * 22));
});

test('Kenar bazlı çekme override', () => {
  const z = analyzeZoning(base({ edgeOverrides: { 1: 0 } }), rules());
  assert.ok(close(z.results.buildableArea, 17 * 22));
});

test('Belge alanı farkı uyarısı', () => {
  const z = analyzeZoning(base({ docArea: 640 }), rules());
  assert.ok(z.notes.some((n) => n.code === 'area-diff'));
  const z2 = analyzeZoning(base({ docArea: 601 }), rules());
  assert.ok(z2.notes.some((n) => n.code === 'area-ok'));
});

test('Asansör gerekliliği bodrum dahil kat sayısına göre', () => {
  assert.equal(analyzeZoning(base({ maxFloors: 3 }), rules()).results.elevatorRequired, false);
  assert.equal(analyzeZoning(base({ maxFloors: 3, basementCount: 1 }), rules()).results.elevatorRequired, true);
});

test('Parametre override kural setinden okunur', () => {
  const z = analyzeZoning(base({ maxFloors: 3 }), rules({ 'core.elevatorMinFloors': 3 }));
  assert.equal(z.results.elevatorRequired, true);
});

test('Eğik ve yamuk parselde bina oturumu yaklaşma sınırı içinde', () => {
  const p = G.rotatePts([[0, 0], [40, 0], [34, 30], [4, 32]], 0.4);
  const z = analyzeZoning({ points: p, frontEdges: [0], setbacks: { front: 5, side: 3, rear: 3 }, taks: 0.4, kaks: 2, maxFloors: 5 }, rules());
  assert.ok(z.ok);
  for (const q of z.results.footprint.world) {
    assert.ok(G.pointInPolygon(q, z.results.buildable) || z.results.buildable.some((b) => G.dist(b, q) < 1e-6) || minEdgeDist(q, z.results.buildable) < 1e-6);
  }
});
function minEdgeDist(p, poly) { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, G.distPointSegment(p, poly[i], poly[(i + 1) % poly.length])); return m; }
