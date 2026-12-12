import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planBuilding } from '../../app/assets/js/core/floorplan.js';
import { layoutRooms } from '../../app/assets/js/core/rooms.js';
import { createRuleSet } from '../../app/assets/js/core/rules.js';

const base = JSON.parse(readFileSync(new URL('../../app/rules/rules-tr.json', import.meta.url), 'utf8'));
const Z = { elevatorRequired: true, typicalHeight: 3 };
const run = (W, D, mix, targets = {}, extra = {}) => {
  const R = createRuleSet(base, {}, { unitTargets: targets });
  return { R, plan: planBuilding({ W, D, floors: 4, groundUse: 'konut', typicalMix: mix, zoning: Z, ...extra }, R) };
};
const roomFails = (f, R) => f.units.filter((u) => !layoutRooms(u, { W: f.W, D: f.D, circulation: f.circulation.map((c) => c.rect), rules: R }).ok).length;
const key = (a) => a.slice().sort().join(',');

test('karışık daire dağılımı: istenen adet ve tipler her katta birebir', () => {
  for (const mix of [['1+1', '2+1'], ['1+1', '1+1', '2+1'], ['2+1', '3+1'], ['1+1', '2+1', '1+1', '2+1']]) {
    const { plan } = run(19, 15.8, mix);
    assert.ok(plan.ok, mix.join('+'));
    for (const f of plan.alternatives[0].floors) assert.equal(key(f.units.map((u) => u.type)), key(mix));
  }
});

test('tek daireli kat dar oturumda reddedilmez', () => {
  assert.ok(run(10, 14, ['1+1']).plan.ok);
  assert.ok(run(9, 20, ['2+1']).plan.ok);
});

test('kullanıcının istediği m² ile 5 × 1+1 (35 m²) tüm odalarıyla çizilir', () => {
  const { R, plan } = run(19, 15.78, ['1+1', '1+1', '1+1', '1+1', '1+1'], { '1+1': 35 });
  assert.ok(plan.ok);
  assert.equal(roomFails(plan.alternatives[0].floors[1], R), 0);
});

test('yasal sınır içindeki küçük daire çizilir ve uyarılır; altındaki "yasal sınır altı" olur', () => {
  const { plan } = run(19, 15.78, ['1+1', '1+1', '1+1', '1+1', '1+1', '1+1'], { '1+1': 35 });
  const f = plan.alternatives[0].floors[1];
  assert.equal(f.units.length, 6);
  for (const u of f.units) assert.ok(u.gross >= 35 ? ['ok', 'small', 'large'].includes(u.status) : u.status === 'illegal');
  assert.ok(f.units.some((u) => u.status === 'small'));
  assert.ok(f.warnings.some((w) => /yasal sınır içinde/.test(w)));
});

test('artan m² için daire tipi önerilir', () => {
  const { plan } = run(19, 15.8, ['2+1', '2+1']);
  const f = plan.alternatives[0].floors[1];
  assert.ok(f.advice && f.advice.items.some((a) => a.kind === 'add'));
});

test('kata özel dağılım uygulanır', () => {
  const { plan } = run(19, 15.8, ['1+1', '2+1', '1+1'], {}, { floorMixes: { 2: ['3+1', '1+1'] } });
  assert.ok(plan.ok);
  assert.equal(key(plan.alternatives[0].floors[2].units.map((u) => u.type)), key(['3+1', '1+1']));
  assert.equal(key(plan.alternatives[0].floors[1].units.map((u) => u.type)), key(['1+1', '2+1', '1+1']));
});
