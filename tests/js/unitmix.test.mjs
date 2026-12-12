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

test('bitişik nizam: yan cepheler sağır – pencere ve cephe yalnız ön/arka', () => {
  const R = createRuleSet(base, {});
  const plan = planBuilding({ W: 19, D: 15.8, floors: 4, groundUse: 'konut', typicalMix: ['2+1', '1+1', '2+1'], zoning: Z, blind: { left: true, right: true } }, R);
  assert.ok(plan.ok);
  const f = plan.alternatives[0].floors[1];
  assert.deepEqual(f.blind, { left: true, right: true });
  for (const u of f.units) assert.equal(u.facade.left + u.facade.right, 0);
  for (const u of f.units) {
    const res = layoutRooms(u, { W: f.W, D: f.D, circulation: f.circulation.map((c) => c.rect), rules: R, blind: f.blind });
    if (!res.ok) continue;
    for (const r of res.rooms) for (const w of r.windows || []) assert.ok(w.side === 'S' || w.side === 'N', `yan cephede pencere: ${r.kind} ${w.side}`);
  }
});

test('hedef karışım yüzdesi katlara dengeli dağıtılır', async () => {
  const { distributeTargetMix } = await import('../../app/assets/js/core/advisor.js');
  const R = createRuleSet(base, {});
  const r = distributeTargetMix({ '1+1': 30, '2+1': 50, '3+1': 20 }, 3, 5, R);
  assert.equal(r.mixes.length, 5);
  assert.equal(r.mixes.flat().length, 15);
  assert.equal(r.counts['3+1'], 3);
  assert.equal(r.counts['1+1'] + r.counts['2+1'], 12);
  assert.ok(Math.abs(r.counts['2+1'] - 7.5) <= 0.5);
  for (const m of r.mixes) assert.equal(m.length, 3);
});

test('çekme kat: ön cephede teras, daireler terasa bakar, kat sayısı +1', () => {
  const R = createRuleSet(base, {});
  const plan = planBuilding({ W: 19, D: 15.8, floors: 4, groundUse: 'konut', typicalMix: ['2+1', '2+1'], zoning: Z, penthouse: { setback: 4 } }, R);
  assert.ok(plan.ok);
  const a = plan.alternatives[0];
  assert.equal(a.floors.length, 5);
  const ph = a.floors[4];
  assert.ok(ph.penthouse && ph.terrace);
  for (const u of ph.units) for (const r of u.pieces) assert.ok(r[1] >= 4 - 1e-6);
});

test('emsal defteri: otopark, sığınak ve %30 sınırı', async () => {
  const { buildLedger } = await import('../../app/assets/js/core/ledger.js');
  const R = createRuleSet(base, {});
  const plan = planBuilding({ W: 19, D: 15.8, floors: 5, groundUse: 'konut', typicalMix: ['1+1', '2+1', '1+1'], zoning: Z }, R);
  const z = { floors: 5, totalEmsalArea: 1500, basementCount: 1, basementAreaEach: 300 };
  const L = buildLedger(z, plan.alternatives[0], R);
  assert.equal(L.shelter.required, true); // 15 daire ≥ 10
  assert.ok(L.parking.cars >= 5);
  assert.ok(L.cappedSum > 0 && L.cap === 450);
  assert.ok(L.warnings.some((w) => /Bodrum alanı/.test(w)) || L.basement >= L.basementNeed);
});
