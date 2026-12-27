import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import * as E from '../../app/assets/js/engine.js';
import { newProject, migrate } from '../../app/assets/js/state/store.js';
import * as G from '../../app/assets/js/core/geometry.js';
import { field } from '../../app/assets/js/core/fields.js';
import { countLevels } from '../../app/assets/js/core/compliance.js';
import { wallGraph } from '../../app/assets/js/core/walls.js';
import { stairProfile } from '../../app/assets/js/core/section.js';
import { buildIfc, guid } from '../../app/assets/js/core/ifc.js';
import { LAYERS, layerFor, fileName, entityName } from '../../app/assets/js/core/dijital.js';
import { zip, xlsx } from '../../app/assets/js/services/zip.js';

const J = (f) => JSON.parse(readFileSync(new URL('../../app/rules/' + f, import.meta.url), 'utf8'));
E.setRulesForTests(J('rules-tr.json')); E.setCatalogForTests(J('furniture-tr.json'));
export function project(o = {}) {
  const p = newProject('Test');
  p.parcel.points = G.rectangle(o.w || 25, o.d || 40);
  Object.assign(p.zoning, { taks: field(o.taks === undefined ? 0.3 : o.taks), kaks: field(o.kaks === undefined ? 1.5 : o.kaks), maxFloors: field(o.floors || 5), hmax: field(o.hmax === undefined ? 15.5 : o.hmax), front: field(5), side: field(o.side ?? 3), rear: field(o.rear ?? 3), nizam: field(o.nizam || 'ayrik'), basementCount: field(o.basement ?? 1) });
  p.design.typicalMix = o.mix || ['2+1', '1+1', '2+1'];
  Object.assign(p.design, o.design || {});
  return migrate(p);
}
const by = (items, id) => items.find((x) => x.id === id);

test('denetim: eksik değer varsayılmaz, EKSİK satırı olur', () => {
  const p = project(); p.zoning.side = field(null); p.zoning.kaks = field(null);
  const it = E.compliance(p);
  assert.equal(by(it, 'cekme-side').level, 'eksik'); assert.equal(by(it, 'kaks').level, 'eksik');
  assert.ok(!it.some((x) => x.id === 'yaklasma'));
});
test('denetim: 5 katta yan/arka bahçe 3,50 m (m.23/1-ç) ve subasman üst sınırı', () => {
  let it = E.compliance(project());
  assert.equal(by(it, 'bahce-side').level, 'uyari'); assert.match(by(it, 'bahce-side').ref, /23\/1-b, ç/);
  it = E.compliance(project({ side: 3.5, rear: 3.5 })); assert.equal(by(it, 'bahce-side').level, 'uygun');
  it = E.compliance(project({ design: { subasman: 1.5 } }));
  assert.equal(by(it, 'subasman').level, 'ihlal'); assert.equal(by(it, 'hmax').level, 'ihlal'); // 1,50 + 15 > 15,50
});
test('denetim: her satırda dayanak var, örnek projede ihlal yok', () => {
  const it = E.compliance(project());
  assert.ok(it.length > 20); for (const x of it) assert.ok(x.ref && x.title && x.level);
  assert.equal(countLevels(it).ihlal, 0, JSON.stringify(it.filter((x) => x.level === 'ihlal')));
});
test('PAİY m.5/6: planda TAKS yoksa ayrık nizamda taban en çok %60, KAKS da yoksa emsal %40 × kat', () => {
  const z = E.computeZoning(project({ taks: null, kaks: null, w: 40, d: 60, side: 3, rear: 3 })).results;
  assert.ok(z.maxFootprint <= 0.6 * 2400 + 1e-6); assert.ok(z.totalEmsalArea <= 0.4 * 2400 * 5 + 1e-6);
  const b = E.computeZoning(project({ taks: null, kaks: null, nizam: 'bitisik', side: 0 })).results;
  assert.notEqual(b.footprintGovernedBy.key, 'taks-cap');
});
test('PAİY m.41: balkon yan/arka parsel sınırına 3,00 m\'den fazla yaklaşmaz', () => {
  const r = E.computeZoning(project()).results;
  assert.equal(r.overhang.S, 1.5); assert.equal(r.overhang.W, 0); assert.equal(r.overhang.E, 0);
  const p = project(), alt = E.selectedAlternative(p);
  for (const f of [1, 2]) for (const x of Object.values(E.floorRooms(p, alt, f))) if (x.balcony) assert.ok(x.balcony.depth <= r.overhang[x.balcony.side] + 1e-6, x.balcony.side);
});
test('kamusal alana komşu kenarda ön bahçe mesafesi uygulanır (m.23/1-a)', () => {
  const p = project(); p.parcel.edgeTypes = { 1: 'kamusal' };
  assert.equal(E.computeZoning(p).results.edgeSetbacks[1], 5);
});
test('PAİY m.34/4: zemin üstünde 20\'den fazla konut → 2 asansör; 3 katlı yapıda rıht ≤ 16 cm', () => {
  const p = project({ w: 40, d: 40, taks: 0.4, kaks: 2.4, floors: 7, hmax: 21.5, basement: 0, mix: ['1+1', '1+1', '1+1', '1+1', '2+1', '2+1'] });
  const a = E.selectedAlternative(p); assert.ok(a.floors.slice(1).flatMap((f) => f.units).length > 20); assert.equal(a.core.elevators, 2);
  const s = E.selectedAlternative(project({ floors: 3, hmax: 9.5, basement: 0, kaks: 0.9 })); assert.ok(s.core.elevator && s.core.riserHeight <= 0.16 + 1e-9);
});
const deep = { w: 18, d: 40, taks: 0.45, kaks: 2.2, side: 3, mix: ['1+1', '2+1', '1+1', '2+1'] };
for (const [name, o] of [['ayrık', {}], ['bitişik', { nizam: 'bitisik', side: 0 }], ['derin', deep], ['ticari zemin', { design: { groundUse: 'ticari', shopCount: 2 }, hmax: 16.5 }], ['kırma çatı', { design: { facade: { roof: 'hip' } } }]]) {
  test(`teknik model (${name}): kot zinciri, kesit, duvar grafiği ve mahal numaraları tutarlı`, () => {
    const p = project(o), m = E.technicalModel(p); assert.ok(m);
    const r = m.r; assert.ok(Math.abs(m.levels.top - r.buildingHeight) < 1e-6 || m.floors.some((f) => f.penthouse));
    for (const k of ['a', 'b']) {
      const s = m.section(k); assert.ok(s.walls.length > m.floors.length * 2);
      for (const w of s.walls) assert.ok(w.a >= s.baseA - 0.13 && w.b <= s.baseB + 0.13 && w.z1 > w.z0);
      const ext = s.walls.filter((w) => w.ext && w.z0 >= -0.01); assert.equal(ext.length, m.floors.length * 2, 'her katta iki dış duvar');
    }
    assert.ok(m.section('a').stairs.length === m.floors.length + m.basement.levels.length, 'A-A merdivenden geçer (m.57)');
    const pr = stairProfile({ a: 0, b: m.core.stairD, z: 0, h: 3, floor: 0 }, m.core, false);
    assert.ok(Math.abs(pr.beyond[pr.beyond.length - 1][1] - (m.r.typicalHeight)) < 0.02, 'merdiven üst kata ulaşır');
    const { list } = m.rooms(); assert.equal(new Set(list.map((x) => x.no)).size, list.length);
    for (const x of list) assert.match(x.no, /^[BK]\d\d_[A-Z0-9]{3}_\d{3}$/);
    m.floors.forEach((f, i) => { const g = wallGraph(f, m.roomsOf(i), m.rules); assert.equal(g.lost, 0, `${f.name}: ${g.lost} açıklık duvara bağlanamadı`); if (f.blind.left) for (const w of g) if (w.kind === 'komsu') assert.equal(w.openings.length, 0); });
  });
}
test('Dijital Proje Yönetmeliği adlandırmaları', () => {
  for (const v of [...Object.values(LAYERS), layerFor('Şey öğesi')]) { assert.match(v, /^[A-Z]{2}-[A-Z]{4}-[A-Z0-9]{1,15}(-[1-4T])?$/); }
  assert.equal(fileName({ code: '270001', tur: 'PL', kat: 'K01' }), '270001_00_MM_XXXX_PL_MMC_K01_01_000');
  assert.equal(entityName('IfcWall', 'DIS', '25cm'), 'MM-DVR-DIS_25CM');
});
test('IFC: kimlikler tekil ve kararlı, başvurular tanımlı', () => {
  const p = project({ design: { facade: { roof: 'gable' } } }), m = E.technicalModel(p), info = { project: 'Çınar Apartmanı', origin: m.r.footprint.world[0], angle: 0, parcel: p.parcel.points, numbers: m.rooms().map, date: '2026-12-26' };
  const a = buildIfc(m, info), b = buildIfc(m, info); assert.equal(a.text, b.text);
  const ids = new Set([...a.text.matchAll(/^#(\d+)=/gm)].map((x) => x[1])); for (const x of a.text.matchAll(/#(\d+)/g)) assert.ok(ids.has(x[1]));
  const gs = [...a.text.matchAll(/=IFC[A-Z]+\('([0-9A-Za-z_$]{22})'/g)].map((x) => x[1]); assert.equal(new Set(gs).size, gs.length); assert.ok(gs.length > 300);
  assert.ok(a.count.doors > 20 && a.count.windows > 20 && a.count.spaces > 40); assert.match(guid('x'), /^[0-3]/);
  if (process.env.OUT) writeFileSync(process.env.OUT + '/t.ifc', a.text);
});
test('ZIP ve XLSX yazıcı', () => {
  const z = zip([{ name: 'ş.txt', data: 'merhaba' }]); assert.deepEqual([...z.slice(0, 4)], [0x50, 0x4b, 3, 4]);
  const x = xlsx([{ name: 'Mahal', rows: [['No', 'Alan'], ['K00_D01_001', 12.5]] }]); assert.ok(x.length > 1000);
  if (process.env.OUT) writeFileSync(process.env.OUT + '/t.xlsx', x);
});

test('güneş: Ankara 21 Haziran öğle yüksekliği ≈ 73,5°, 21 Aralık ≈ 26,6°; gölge kuzeye düşer', async () => {
  const S = await import('../../app/assets/js/core/sun.js');
  const noon = (d) => Math.max(...Array.from({ length: 300 }, (_, i) => S.sunPosition(39.9, 32.9, d, 10 + i / 60).alt));
  assert.ok(Math.abs(noon(172) - 73.5) < 0.5); assert.ok(Math.abs(noon(355) - 26.6) < 0.5);
  assert.equal(Object.keys(S.PROVINCES).length, 81); assert.equal(S.provinceOf('istanbul').name, 'İstanbul');
  const q = S.sunPosition(39.9, 32.9, 80, 12.9), sh = S.shadowPolygon(G.rectangle(10, 10), 15, q.alt, q.az);
  assert.ok(Math.max(...sh.map((p) => p[1])) > 20 && Math.min(...sh.map((p) => p[1])) > -0.5);
  assert.ok(S.facadeHours(39.9, 32.9, 355, [0, -1]).hours > 8.5); assert.equal(S.facadeHours(39.9, 32.9, 355, [0, 1]).hours, 0);
});
test('yüksek ticari zemin katta merdiven üst kata ulaşır ve merdiven evine sığar', () => {
  const m = E.technicalModel(project({ design: { groundUse: 'ticari' }, hmax: 16.5 })), st = m.section('a').stairs.find((x) => x.floor === 0);
  assert.equal(m.r.groundHeight, 4); const pr = stairProfile(st, m.core, false), q = pr.beyond[pr.beyond.length - 1];
  assert.ok(Math.abs(q[1] - st.z - 4) < 0.01); assert.ok(pr.landing.b - pr.landing.a >= m.core.flightWidth - 0.06, 'sahanlık ≥ kol genişliği');
});
test('kesit çizgisi duvar üstüne gelse de kat boydan boya çizilir', () => {
  const m = E.technicalModel(project({ w: 30, d: 40, taks: 0.4, kaks: 2.4, floors: 6, hmax: 18.5, basement: 2, mix: ['3+1', '3+1', '2+1'] }));
  for (const k of ['a', 'b']) { const s = m.section(k); m.floors.forEach((f, i) => { const z = m.levels.list.find((x) => x.floor === i).z, ext = s.walls.filter((w) => w.ext && Math.abs(w.z0 - z) < 0.01); assert.ok(ext.some((w) => w.a < 0.01) && ext.some((w) => w.b > s.L - 0.01), `${k} kesiti ${f.name}`); }); }
});
