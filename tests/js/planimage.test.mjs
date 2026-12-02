import test from 'node:test';
import assert from 'node:assert/strict';
import { extractParcel, ringToMeters, detectScale } from '../../app/assets/js/core/planimage.js';
import * as G from '../../app/assets/js/core/geometry.js';
import { analyzeZoning } from '../../app/assets/js/core/zoning.js';
import { rules } from './helpers.mjs';

// Yapay pafta: 1/1000 ölçek, 300 dpi → 1 m = 11.81 px. Beyaz zemin, ince kadastro çizgileri.
const PPM = 300 / 25.4;
function synth() {
  const w = 1200, h = 1000, g = new Uint8Array(w * h).fill(255);
  const line = (x0, y0, x1, y1, t = 2) => {
    const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(x0 + ((x1 - x0) * i) / n), y = Math.round(y0 + ((y1 - y0) * i) / n);
      for (let a = 0; a < t; a++) for (let b = 0; b < t; b++) g[(y + b) * w + x + a] = 0;
    }
  };
  // Ada sınırı (yol üstte: y < 200 boş alan), parseller 15 m × 25 m
  const top = 200, pw = Math.round(15 * PPM), ph = Math.round(25 * PPM);
  line(100, top, 100 + 4 * pw, top);
  line(100, top + ph, 100 + 4 * pw, top + ph);
  for (let i = 0; i <= 4; i++) line(100 + i * pw, top, 100 + i * pw, top + ph);
  // Arka ada (aradaki 2. yol yok – komşu ada bitişik)
  line(100, top + 2 * ph, 100 + 4 * pw, top + 2 * ph);
  line(100, top + ph, 100, top + 2 * ph); line(100 + 4 * pw, top + ph, 100 + 4 * pw, top + 2 * ph);
  return { gray: g, w, h, top, pw, ph };
}

test('pafta: dokunulan dikdörtgen parsel alanı ve yol cephesi bulunur', () => {
  const img = synth();
  const seed = { x: 100 + img.pw * 1.5, y: img.top + img.ph / 2 };
  const r = extractParcel(img, [seed], { pxPerM: PPM });
  assert.ok(r.ok, r.message || r.reason);
  const m = ringToMeters(r.ring, PPM);
  const area = Math.abs(G.signedArea(m));
  assert.ok(Math.abs(area - 375) < 25, `alan ${area}`);
  assert.equal(m.length, 4);
  assert.ok(r.frontEdges.length >= 1, 'yol cephesi bulunmalı');
  // Yol cephesi üst kenar olmalı (görüntüde y en küçük)
  for (const i of r.frontEdges) {
    const a = r.ring[i], b = r.ring[(i + 1) % r.ring.length];
    assert.ok(Math.max(a[1], b[1]) < img.top + 10, `kenar ${i} yol tarafında değil`);
  }
});

test('pafta: ölçek metinden okunur', () => {
  assert.equal(detectScale('ÖLÇEK: 1/1000'), 1000);
  assert.equal(detectScale('PAFTA 1:500 ölçekli'), 500);
  assert.equal(detectScale('1\n1000'), 1000);
});

test('imar: TAKS/KAKS yokken Hmax ve bitişik nizamla hesap yapılır', () => {
  const z = analyzeZoning({ points: G.rectangle(10, 17), frontEdges: [0], setbacks: { front: 0, side: null, rear: 3 }, taks: null, kaks: null, hmax: 15.5, nizam: 'bitisik' }, rules());
  assert.ok(z.ok);
  assert.ok(z.results.totalEmsalArea > 0);
  assert.ok(z.notes.some((n) => n.code === 'kaks-missing'));
  assert.ok(z.notes.some((n) => n.code === 'nizam'));
});
