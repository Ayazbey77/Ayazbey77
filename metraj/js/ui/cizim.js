/** Çizim görüntüleyici: elemanın çevresini gösterir, elemanı işaretler. Kaydırma, iki parmakla ve tekerlekle yakınlaştırma. */
import { h, ikonDugme } from './dom.js';

export function cizimGoruntu(c, kutu, { kesin, ad }) {
  const tuval = h('canvas', { class: 'cizim-tuval', tabindex: 0, role: 'img', 'aria-label': `${ad} elemanının çizimdeki yeri` }), cx = tuval.getContext('2d');
  const k = [kutu[0] - c.ox, kutu[1] - c.oy, kutu[2] - c.ox, kutu[3] - c.oy];
  let o = 1, tx = 0, ty = 0, W = 0, H = 0, bekle = 0;
  const kap = h('div', { class: 'cizim' }, tuval, h('div', { class: 'cizim-araclar' },
    ikonDugme('arti', 'Yakınlaştır', () => yak(1.5)), ikonDugme('eksi', 'Uzaklaştır', () => yak(1 / 1.5)), ikonDugme('sigdir', 'Elemana dön', () => sigdir()),
    ikonDugme('buyut', 'Tam ekran', () => { kap.classList.toggle('tam'); olc(); sigdir(); })));
  const sigdir = () => {
    const g = Math.max(k[2] - k[0], (k[3] - k[1]) * .4, 1e-6), y = Math.max(k[3] - k[1], g * .2);
    o = Math.min(W / (g * 1.9), H / (y * 2.4)); tx = W / 2 - o * (k[0] + k[2]) / 2; ty = H / 2 + o * (k[1] + k[3]) / 2; ciz();
  };
  const yak = (f, x = W / 2, y = H / 2) => { tx = x - (x - tx) * f; ty = y - (y - ty) * f; o *= f; ciz(); };
  const olc = () => { const r = tuval.getBoundingClientRect(), d = Math.min(window.devicePixelRatio || 1, 2.5); W = r.width; H = r.height; tuval.width = Math.round(W * d); tuval.height = Math.round(H * d); cx.setTransform(d, 0, 0, d, 0, 0); };
  const ciz = () => { if (!bekle) bekle = requestAnimationFrame(cizSimdi); };
  function cizSimdi() {
    bekle = 0; if (!W) return;
    const st = getComputedStyle(kap), murekkep = st.getPropertyValue('--cizgi-cizim').trim(), vurgu = st.getPropertyValue(kesin ? '--ana' : '--belirsiz').trim(), zemin = st.getPropertyValue('--cizim-zemin').trim();
    cx.fillStyle = zemin; cx.fillRect(0, 0, W, H);
    const x0 = -tx / o, x1 = (W - tx) / o, y0 = (ty - H) / o, y1 = ty / o, s = c.seg, az = .6 / o;
    cx.strokeStyle = murekkep; cx.lineWidth = 1; cx.beginPath();
    for (let i = 0, n = 0; i < s.length; i += 4) {
      const a = s[i], b = s[i + 1], p = s[i + 2], q = s[i + 3];
      if ((a < x0 && p < x0) || (a > x1 && p > x1) || (b < y0 && q < y0) || (b > y1 && q > y1)) continue;
      if (Math.abs(a - p) < az && Math.abs(b - q) < az) continue;
      cx.moveTo(tx + a * o, ty - b * o); cx.lineTo(tx + p * o, ty - q * o);
      if (++n % 4000 === 0) { cx.stroke(); cx.beginPath(); }
    }
    cx.stroke();
    cx.fillStyle = murekkep; const t = c.tx;
    for (let i = 0, j = 0; i < t.length; i += 4, j++) {
      const b = t[i + 2] * o; if (b < 5 || b > 400 || t[i] < x0 - 40 * t[i + 2] || t[i] > x1 || t[i + 1] < y0 - 40 * t[i + 2] || t[i + 1] > y1 + 40 * t[i + 2]) continue;
      cx.save(); cx.translate(tx + t[i] * o, ty - t[i + 1] * o); cx.rotate(-t[i + 3]); cx.font = `${b * 1.25}px "Barlow SC", sans-serif`; cx.fillText(c.ts[j], 0, 0); cx.restore();
    }
    const X = tx + k[0] * o, Y = ty - k[3] * o, G = Math.max(6, (k[2] - k[0]) * o), Q = Math.max(6, (k[3] - k[1]) * o);
    cx.save(); cx.globalAlpha = .16; cx.fillStyle = vurgu; cx.fillRect(X, Y, G, Q); cx.restore();
    cx.strokeStyle = vurgu; cx.lineWidth = 3; if (!kesin) cx.setLineDash([9, 6]); cx.strokeRect(X - 3, Y - 3, G + 6, Q + 6); cx.setLineDash([]);
  }
  const p = new Map(); const yer = (e) => { const r = tuval.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  tuval.addEventListener('pointerdown', (e) => { tuval.setPointerCapture(e.pointerId); p.set(e.pointerId, yer(e)); });
  tuval.addEventListener('pointermove', (e) => {
    if (!p.has(e.pointerId)) return; const onceki = [...p.values()].map((q) => [...q]); p.set(e.pointerId, yer(e)); const yeni = [...p.values()];
    if (yeni.length === 1) { tx += yeni[0][0] - onceki[0][0]; ty += yeni[0][1] - onceki[0][1]; ciz(); return; }
    const u = (a) => Math.hypot(a[0][0] - a[1][0], a[0][1] - a[1][1]) || 1, m = (a) => [(a[0][0] + a[1][0]) / 2, (a[0][1] + a[1][1]) / 2], a = m(onceki), b = m(yeni);
    tx += b[0] - a[0]; ty += b[1] - a[1]; yak(u(yeni) / u(onceki), b[0], b[1]);
  });
  for (const t of ['pointerup', 'pointercancel']) tuval.addEventListener(t, (e) => p.delete(e.pointerId));
  tuval.addEventListener('wheel', (e) => { e.preventDefault(); const [x, y] = yer(e); yak(Math.exp(-e.deltaY * .0015), x, y); }, { passive: false });
  tuval.addEventListener('keydown', (e) => {
    const f = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] }[e.key];
    if (f) { tx += f[0]; ty += f[1]; ciz(); } else if (e.key === '+') yak(1.4); else if (e.key === '-') yak(1 / 1.4); else if (e.key === 'Escape' && kap.classList.contains('tam')) { kap.classList.remove('tam'); olc(); sigdir(); } else return;
    e.preventDefault();
  });
  let ilk = true; const g = new ResizeObserver(() => { if (!tuval.isConnected) return; const w = W, q = H; olc(); if (ilk && W) { ilk = false; sigdir(); } else { tx += (W - w) / 2; ty += (H - q) / 2; cizSimdi(); } });
  g.observe(tuval); kap.kapat = () => g.disconnect(); return kap;
}
