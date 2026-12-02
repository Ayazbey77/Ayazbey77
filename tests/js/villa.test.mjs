import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as E from '../../app/assets/js/engine.js';
import { newProject } from '../../app/assets/js/state/store.js';
import { field } from '../../app/assets/js/core/fields.js';
import * as G from '../../app/assets/js/core/geometry.js';
import { planVillaSite } from '../../app/assets/js/core/villa.js';
import { rules } from './helpers.mjs';

E.setRulesForTests(JSON.parse(readFileSync(new URL('../../app/rules/rules-tr.json', import.meta.url), 'utf8')));
E.setCatalogForTests(JSON.parse(readFileSync(new URL('../../app/rules/furniture-tr.json', import.meta.url), 'utf8')));
const ov = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1e-6 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1e-6;
const bb = (p) => { const b = G.bbox(p); return [b.minX, b.minY, b.maxX, b.maxY]; };

test('Senaryo 9: 25 villalık parsel yerleşimi', () => {
  const p = newProject('villa');
  p.buildingType = 'villa';
  p.parcel.points = G.rectangle(110, 150);
  Object.assign(p.zoning, { taks: field(0.25), kaks: field(0.5), maxFloors: field(2), front: field(5), side: field(3), rear: field(3) });
  p.design.villa = { count: 25, arrangement: 'mustakil', width: 10, depth: 12 };
  const V = E.computeVillas(p);
  assert.equal(V.site.villas.length, 25);
  const r = E.computeZoning(p).results;
  for (let i = 0; i < 25; i++) {
    for (const q of V.site.villas[i].world) assert.ok(G.pointInPolygon(q, r.buildable) || r.buildable.some((b) => G.dist(b, q) < 1e-6) || Math.min(...r.buildable.map((_, k) => G.distPointSegment(q, r.buildable[k], r.buildable[(k + 1) % r.buildable.length]))) < 1e-6, 'yaklaşma sınırı içinde');
    for (let j = i + 1; j < 25; j++) assert.ok(!ov(bb(V.site.villas[i].world), bb(V.site.villas[j].world)), 'villalar çakışmaz');
  }
  assert.ok(V.site.totalFootprint <= r.taksArea + 1e-6);
  assert.ok(V.site.totalArea <= r.kaksArea + 1e-6);
  assert.ok(V.rooms.every((f) => f.V.ok), 'villa katlarında odalar üretilir');
  const q = E.projectQuantities(p);
  assert.ok(q.totals.floorArea > 25 * 10 * 12 * 2 - 1);
});

test('Villa sayısı emsalle sınırlanır ve gerekçelendirilir', () => {
  const s = planVillaSite([G.rectangle(100, 100)], { count: 0, width: 10, depth: 12, arrangement: 'mustakil', floors: 2, taksArea: 5000, kaksArea: 2400 }, rules());
  assert.equal(s.villas.length, 10); // 2400 / (120×2)
  assert.match(s.governing, /KAKS/);
});

test('İkiz düzende bloklar ortak duvarlı', () => {
  const s = planVillaSite([G.rectangle(60, 14)], { count: 0, width: 10, depth: 12, arrangement: 'ikiz', floors: 2 }, rules());
  assert.ok(s.villas.length >= 4);
  assert.equal(s.villas[1].x - s.villas[0].x, 10);
  assert.equal(s.villas[2].x - s.villas[1].x, 10 + rules().get('villa.gap'));
});

test('Ticari yapı: ofis katları, ofis kat yüksekliği ve ofis odaları', () => {
  const p = newProject('ofis');
  p.buildingType = 'ticari';
  p.parcel.points = G.rectangle(25, 40);
  Object.assign(p.zoning, { taks: field(0.4), kaks: field(2), hmax: field(15.5), front: field(5), side: field(3), rear: field(3) });
  p.design.typicalMix = ['Ofis-M', 'Ofis-M'];
  p.design.groundUse = 'ticari';
  const z = E.computeZoning(p).results;
  assert.equal(z.typicalHeight, 3.5);
  const alt = E.selectedAlternative(p);
  assert.ok(alt);
  const rooms = E.floorRooms(p, alt, 1);
  const kinds = Object.values(rooms).flatMap((r) => r.rooms.map((x) => x.kind));
  assert.ok(kinds.includes('ofis') && kinds.includes('toplanti') && kinds.includes('yonetici'));
  const desks = Object.values(rooms).flatMap((r) => r.rooms.flatMap((x) => x.furniture || [])).filter((i) => i.key === 'desk');
  assert.ok(desks.length >= 6, `${desks.length} çalışma masası`);
});
