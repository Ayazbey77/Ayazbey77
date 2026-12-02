import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseZoningText, parseTrNumber, parseCoordinateLines } from '../../app/assets/js/core/docparse.js';
import { parseGeoJSON, parseKML, parseCoordinateText, lonLatToLocal } from '../../app/assets/js/core/geoimport.js';
import * as G from '../../app/assets/js/core/geometry.js';

const sample = readFileSync(new URL('../fixtures/imar-durumu-ornek.txt', import.meta.url), 'utf8');

test('Türkçe sayı ayrıştırma', () => {
  assert.equal(parseTrNumber('0,30', 'ratio'), 0.3);
  assert.equal(parseTrNumber('1.000,00', 'area'), 1000);
  assert.equal(parseTrNumber('1.250', 'area'), 1250);
  assert.equal(parseTrNumber('1.50', 'ratio'), 1.5);
  assert.equal(parseTrNumber('15,50', 'length'), 15.5);
  assert.equal(parseTrNumber('1,234.5', 'area'), 1234.5);
  assert.equal(parseTrNumber('abc'), null);
});

test('İmar durumu metninden alanlar çıkarılır ve teyitsiz işaretlenir', () => {
  const r = parseZoningText(sample);
  const f = r.fields;
  assert.equal(f.il.value, 'İstanbul');
  assert.equal(f.ilce.value, 'Kartal');
  assert.equal(f.ada.value, 1254);
  assert.equal(f.parsel.value, 17);
  assert.equal(f.parcelArea.value, 1000);
  assert.equal(f.taks.value, 0.3);
  assert.equal(f.kaks.value, 1.5);
  assert.equal(f.maxFloors.value, 5);
  assert.equal(f.hmax.value, 15.5);
  assert.equal(f.front.value, 5);
  assert.equal(f.side.value, 3);
  assert.equal(f.rear.value, 3);
  assert.equal(f.nizam.value, 'ayrik');
  assert.equal(f.pafta.value, 'F22D-14B');
  assert.equal(f.taks.status, 'unverified');
  assert.equal(r.coordinates.length, 4);
  assert.ok(r.planNotes.length >= 3);
});

test('Belgede olmayan bilgi varsayılmaz (eksik)', () => {
  const r = parseZoningText('Ada: 12 Parsel: 5\nTAKS: 0,35');
  assert.equal(r.fields.kaks.value, null);
  assert.equal(r.fields.kaks.status, 'missing');
  assert.equal(r.fields.front.status, 'missing');
});

test('Çelişkili değerler işaretlenir', () => {
  const r = parseZoningText('TAKS: 0,30\nAçıklama: TAKS: 0,40');
  assert.equal(r.fields.taks.status, 'conflict');
  assert.equal(r.fields.taks.value, null);
  assert.deepEqual(r.fields.taks.alternatives.map((a) => a.value), [0.3, 0.4]);
});

test('OCR çıktısında güven düzeyi orta', () => {
  const r = parseZoningText('TAKS: 0,30', { method: 'ocr' });
  assert.equal(r.fields.taks.confidence, 'orta');
});

test('Ondalığı okunamamış TAKS (30) yüzde olarak yorumlanır, güven düşük', () => {
  const r = parseZoningText('TAKS: 30');
  assert.equal(r.fields.taks.value, 0.3);
  assert.equal(r.fields.taks.confidence, 'düşük');
});

test('Aralık dışı değer alınmaz (TAKS 3,5)', () => {
  const r = parseZoningText('TAKS: 3,5');
  assert.equal(r.fields.taks.value, null);
});

test('Belgeden aktarılan parsel koordinatları → 25×40 = 1000 m²', () => {
  const c = parseCoordinateLines(sample);
  const txt = c.map((p) => `${p.id} ${p.y} ${p.x}`).join('\n');
  const r = parseCoordinateText(txt, 'YX');
  assert.equal(G.area(r.points), 1000);
});

test('GeoJSON (TKGM biçimi) aktarımı ve yerel dönüşüm', () => {
  // ≈ 20 m × 30 m parsel (40° enleminde)
  const lat0 = 40, lon0 = 29;
  const dLat = 30 / 111034.6; // yaklaşık – testte alanı lonLatToLocal ile çapraz doğrularız
  const pts = lonLatToLocal([[lon0, lat0], [lon0 + 0.0002, lat0], [lon0 + 0.0002, lat0 + dLat], [lon0, lat0 + dLat]], [lon0, lat0]);
  const expected = G.area(pts);
  const gj = { type: 'FeatureCollection', features: [{ type: 'Feature', properties: { ilAd: 'KOCAELİ', ilceAd: 'GEBZE', mahalleAd: 'CUMHURİYET', adaNo: '105', parselNo: '3', alan: '600,25' }, geometry: { type: 'Polygon', coordinates: [[[lon0, lat0], [lon0 + 0.0002, lat0], [lon0 + 0.0002, lat0 + dLat], [lon0, lat0 + dLat], [lon0, lat0]]] } }] };
  const r = parseGeoJSON(JSON.stringify(gj));
  assert.equal(r.parcels.length, 1);
  assert.ok(Math.abs(r.parcels[0].area - expected) < 0.05); // mm yuvarlama
  assert.ok(Math.abs(pts[1][0] - 0.0002 * Math.PI / 180 * 6386976.165 * Math.cos(40 * Math.PI / 180)) < 0.01);
  assert.equal(r.parcels[0].props.il, 'Kocaeli');
  assert.equal(r.parcels[0].props.ada, 105);
  assert.equal(r.parcels[0].props.parcelArea, 600.25);
});

test('KML aktarımı', () => {
  const kml = '<kml><Placemark><name>P1</name><Polygon><outerBoundaryIs><LinearRing><coordinates>29,40,0 29.0002,40,0 29.0002,40.0002,0 29,40.0002,0 29,40,0</coordinates></LinearRing></outerBoundaryIs></Polygon></Placemark></kml>';
  const r = parseKML(kml);
  assert.equal(r.parcels.length, 1);
  assert.equal(r.parcels[0].points.length, 4);
  assert.ok(r.parcels[0].area > 300 && r.parcels[0].area < 400);
});

test('Koordinat listesi: X Y sırası', () => {
  const r = parseCoordinateText('1 4520000 412000\n2 4520000 412020\n3 4520030 412020\n4 4520030 412000', 'XY');
  assert.equal(G.area(r.points), 600);
});
