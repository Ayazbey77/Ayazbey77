import test from 'node:test';
import assert from 'node:assert/strict';
import { katAdlari, paftaBul } from '../js/statik/paftalar.js';
test('ortak kat başlıkları açılır', () => {
  assert.deepEqual(katAdlari('1.2.3. NORMAL KAT KALIP PLANI 1/50'), ['1.NORMAL KAT', '2.NORMAL KAT', '3.NORMAL KAT']);
  assert.deepEqual(katAdlari('1-4. NORMAL KAT KALIP PLANI'), ['1.NORMAL KAT', '2.NORMAL KAT', '3.NORMAL KAT', '4.NORMAL KAT']);
  assert.deepEqual(katAdlari('1. VE 2. NORMAL KAT KALIP PLANI'), ['1.NORMAL KAT', '2.NORMAL KAT']);
  assert.deepEqual(katAdlari('ZEMİN KAT KALIP PLANI 1/50'), ['ZEMİN KAT']);
  assert.deepEqual(katAdlari('2.NORMAL KAT KALIP PLANI 1/50'), ['2.NORMAL KAT']);
});
const pafta = (x, ek) => [{ t: 'P', closed: true, pts: [[x, 0], [x + 30, 0], [x + 30, 20], [x, 20]] }, ...[['ZEMİN KAT KALIP PLANI 1/50', 1, 1], ['KZ01 (25/50)', 5, 5], ['SZ01', 6, 6], ...ek].map(([s, a, b]) => ({ t: 'T', s, x: x + a, y: b, h: 0.5, rot: 0, layer: 'a' }))];
test('patlatılmış kopya ayıklanır, farklı içerik çelişki olur', () => {
  const k = paftaBul({ prims: [...pafta(0, []), ...pafta(100, [])] });
  assert.equal(k.length, 1); assert.equal(k.kopyalar.length, 1);
  const c = paftaBul({ prims: [...pafta(0, []), ...pafta(100, [['KZ02', 9, 9]])] });
  assert.equal(c.length, 2); assert.equal(c.celiskiler.length, 1);
});
