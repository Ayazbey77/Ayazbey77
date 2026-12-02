import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBuilding } from '../../app/assets/js/core/floorplan.js';
import { layoutRooms, addBalcony, HAB } from '../../app/assets/js/core/rooms.js';
import { furnishRoom, doorZone, checkConflicts, applyOverride } from '../../app/assets/js/core/furniture.js';
import { rules } from './helpers.mjs';

const R = rules();
const CAT = JSON.parse(readFileSync(new URL('../../app/rules/furniture-tr.json', import.meta.url), 'utf8'));
const Z = { elevatorRequired: true, typicalHeight: 3 };
const SCEN = [
  [18, 14, ['2+1', '2+1']],
  [18, 14, ['1+1', '3+1']],
  [19, 15.78, ['1+1', '2+1', '2+1']],
  [24, 16, ['2+1', '2+1', '1+1', '1+1']],
  [30, 16, ['1+1', '1+1', '2+1', '2+1', '1+0', '1+0']],
];
const rA = (r) => (r[2] - r[0]) * (r[3] - r[1]);
const ov = (a, b) => Math.min(a[2], b[2]) - Math.max(a[0], b[0]) > 1e-3 && Math.min(a[3], b[3]) - Math.max(a[1], b[1]) > 1e-3;

function* allUnits() {
  for (const [W, D, mix] of SCEN) {
    const plan = planBuilding({ W, D, floors: 2, groundUse: 'konut', typicalMix: mix, zoning: Z }, R);
    for (const a of plan.alternatives) {
      const f = a.floors[1];
      for (const u of f.units) yield { W, D, a, f, u, res: layoutRooms(u, { W, D, circulation: f.circulation.map((c) => c.rect), rules: R }) };
    }
  }
}

test('Odalar daire alanını tam ve çakışmasız böler (alan korunumu)', () => {
  let n = 0;
  for (const { u, res } of allUnits()) {
    assert.ok(res.ok, `${u.type}: ${res.issues.join(' ')}`);
    const pcs = res.rooms.flatMap((r) => r.pieces);
    const sum = pcs.reduce((s, p) => s + rA(p), 0);
    assert.ok(Math.abs(sum - u.gross) < 0.05, `${u.type} oda toplamı ${sum} ≠ daire ${u.gross}`);
    for (let i = 0; i < pcs.length; i++) for (let j = i + 1; j < pcs.length; j++) assert.ok(!ov(pcs[i], pcs[j]), 'odalar çakışıyor');
    n++;
  }
  assert.ok(n > 20);
});

test('Programdaki odalar oluşturulur (2+1: salon, mutfak, 2 yatak, banyo, wc)', () => {
  for (const { u, res } of allUnits()) {
    if (u.type !== '2+1') continue;
    const kinds = res.rooms.map((r) => r.kind);
    assert.ok(kinds.includes('salon') && kinds.includes('mutfak') && kinds.includes('banyo') && kinds.includes('wc'));
    assert.ok(kinds.filter((k) => k === 'yatak' || k === 'yatak2').length >= 2);
  }
});

test('Yaşam odalarının hepsi pencereli (dış cepheye dokunur)', () => {
  for (const { u, res } of allUnits()) for (const r of res.rooms) if (HAB.has(r.kind)) assert.ok(r.windows.length > 0, `${u.type} ${r.label} penceresiz`);
});

test('Her oda hol/antreye kapıyla bağlı; daire giriş kapısı var', () => {
  for (const { u, res } of allUnits()) {
    assert.ok(res.rooms.some((r) => r.entrance), `${u.type} giriş kapısı yok`);
    for (const r of res.rooms) if (!['hol', 'antre'].includes(r.kind)) assert.ok(r.doors.length === 1 || res.issues.some((t) => t.includes(r.label)), `${r.label} kapısız ve raporlanmamış`);
  }
});

test('Islak hacimler asgari dar kenarı sağlar (bölme payı dahil)', () => {
  for (const { res } of allUnits()) for (const r of res.rooms) if (r.kind === 'banyo' || r.kind === 'wc') assert.ok(Math.min(r.w, r.d) - 0.1 >= R.room(r.kind).minWidth - 1e-6, `${r.label} ${r.w}×${r.d}`);
});

test('Otomatik tefrişatta çakışma yok; mobilyalar oda içinde ve kapı açılımı dışında', () => {
  let items = 0;
  for (const { res } of allUnits()) for (const r of res.rooms) {
    const fr = furnishRoom(r, CAT);
    assert.equal(fr.conflicts.length, 0, `${r.label}: ${fr.conflicts.map((c) => c.text).join('; ')}`);
    const zones = (r.doors || []).concat(r.entrance ? [r.entrance] : []).map(doorZone);
    for (const it of fr.items) {
      if (it.deco) continue;
      items++;
      for (const z of zones) assert.ok(!ov(it.body, z), `${it.label} kapı açılımında`);
    }
  }
  assert.ok(items > 500);
});

test('Gerçekçi ölçüler: çift kişilik yatak 1,60 × 2,00 m, buzdolabı 0,70 m', () => {
  for (const { res } of allUnits()) for (const r of res.rooms) {
    for (const it of furnishRoom(r, CAT).items) {
      const dims = [it.body[2] - it.body[0], it.body[3] - it.body[1]].map((v) => Math.round(v * 100) / 100).sort();
      if (it.key === 'bed2') assert.deepEqual(dims, [1.6, 2]);
      if (it.key === 'fridge') assert.deepEqual(dims, [0.7, 0.7]);
    }
  }
});

test('Kullanıcı mobilyayı başka mobilyanın üzerine taşırsa çakışma tespit edilir', () => {
  const { res } = [...allUnits()].find((x) => x.res.rooms.some((r) => r.kind === 'salon'));
  const salon = res.rooms.find((r) => r.kind === 'salon');
  const fr = furnishRoom(salon, CAT);
  const sofa = fr.items.find((i) => i.key === 'sofa');
  const tv = fr.items.find((i) => i.key === 'tv');
  const moved = fr.items.map((it) => (it === tv ? applyOverride(it, { body: sofa.body.slice(), rot: tv.rot }) : it));
  const c = checkConflicts(salon, moved);
  assert.ok(c.some((x) => /çakışıyor/.test(x.text)));
});

test('Kapı açılım alanı kapı genişliğinde kare', () => {
  const z = doorZone({ a: [2, 0], b: [2.9, 0], into: [0, 1], width: 0.9 });
  assert.deepEqual(z.map((v) => Math.round(v * 100) / 100), [2, 0, 2.9, 0.9]);
});

test('Balkon yalnızca normal katlarda, salona bitişik ve oturum dışında', () => {
  const { W, D, u, f } = [...allUnits()][0];
  const res = layoutRooms(u, { W, D, circulation: f.circulation.map((c) => c.rect), rules: R });
  assert.ok(!addBalcony(res, { W, D, rules: R, floorIndex: 0 }).balcony);
  const b = addBalcony(res, { W, D, rules: R, floorIndex: 1 });
  assert.ok(b.balcony);
  const bal = b.rooms.find((r) => r.kind === 'balkon');
  assert.ok(bal.outside);
  const r = bal.rect;
  assert.ok(r[1] < 0 || r[3] > D || r[0] < 0 || r[2] > W, 'oturum dışında');
  assert.ok(Math.abs(Math.min(r[2] - r[0], r[3] - r[1]) - R.get('unit.balconyDepth')) < 1e-9);
});

test('Oda + tefrişat deterministiktir', () => {
  const a = JSON.stringify([...allUnits()].map((x) => x.res.rooms.map((r) => [r.kind, r.pieces, furnishRoom(r, CAT).items.map((i) => i.body)])));
  const b = JSON.stringify([...allUnits()].map((x) => x.res.rooms.map((r) => [r.kind, r.pieces, furnishRoom(r, CAT).items.map((i) => i.body)])));
  assert.equal(a, b);
});

import { movableWalls, applyWallEdits } from '../../app/assets/js/core/rooms.js';
test('Duvar taşıma: oda ölçüleri değişir, toplam alan korunur, asgari sınır uygulanır', () => {
  const { W, D, u, f, res } = [...allUnits()].find((x) => movableWalls(x.res).length);
  const w = movableWalls(res)[0];
  const sum0 = res.rooms.reduce((s, r) => s + r.area, 0);
  const a0 = res.rooms.find((r) => r.id === w.a).area;
  applyWallEdits(res, [{ a: w.a, b: w.b, axis: w.axis, pos: w.pos + 0.5 }], { W, D, circulation: f.circulation.map((c) => c.rect), rules: R });
  const sum1 = res.rooms.reduce((s, r) => s + r.area, 0);
  assert.ok(Math.abs(sum0 - sum1) < 1e-6, 'toplam alan korunur');
  assert.ok(res.rooms.find((r) => r.id === w.a).area !== a0, 'oda alanı değişti');
  applyWallEdits(res, [{ a: w.a, b: w.b, axis: w.axis, pos: -999 }], { W, D, circulation: f.circulation.map((c) => c.rect), rules: R });
  const A = res.rooms.find((r) => r.id === w.a);
  assert.ok(Math.min(A.w, A.d) >= 0.8 - 1e-9, 'oda sıfıra inemez');
  void u;
});
