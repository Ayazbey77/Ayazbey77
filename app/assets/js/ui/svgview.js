/**
 * SVG teknik çizim görüntüleyici: yakınlaştırma, kaydırma, dokunmatik sıkıştırma, katmanlar, dışa aktarma.
 * Dünya koordinatları metre ve y yukarı; SVG'de y aşağı olduğundan çizim sırasında y ters çevrilir.
 */
const NS = 'http://www.w3.org/2000/svg';

export class SvgView {
  constructor(host, opts = {}) {
    this.host = host;
    this.opts = opts;
    this.hidden = new Set(opts.hiddenLayers || []);
    this.svg = document.createElementNS(NS, 'svg');
    this.svg.setAttribute('class', 'drawing');
    this.svg.setAttribute('xmlns', NS);
    this.svg.setAttribute('role', 'img');
    this.svg.setAttribute('aria-label', opts.label || 'Teknik çizim');
    this.root = document.createElementNS(NS, 'g');
    this.svg.appendChild(this.root);
    host.appendChild(this.svg);
    this.vb = { x: -10, y: -10, w: 40, h: 40 };
    this.layers = {};
    this.pointers = new Map();
    this.drag = null;
    this.bindEvents();
    this.apply();
  }

  /* ---------------- çizim API'si ---------------- */
  clear() { this.root.innerHTML = ''; this.layers = {}; }
  layer(name, label) {
    if (!this.layers[name]) {
      const g = document.createElementNS(NS, 'g');
      g.setAttribute('data-layer', name);
      if (label) g.setAttribute('data-label', label);
      if (this.hidden.has(name)) g.setAttribute('display', 'none');
      this.root.appendChild(g);
      this.layers[name] = g;
    }
    return this.layers[name];
  }
  el(layer, tag, attrs = {}, text) {
    const e = document.createElementNS(NS, tag);
    for (const [k, v] of Object.entries(attrs)) if (v !== undefined && v !== null) e.setAttribute(k, v);
    if (text !== undefined) e.textContent = text;
    (typeof layer === 'string' ? this.layer(layer) : layer).appendChild(e);
    return e;
  }
  static P(pts) { return pts.map((p) => `${r4(p[0])},${r4(-p[1])}`).join(' '); }
  poly(layer, pts, attrs = {}) { return this.el(layer, 'polygon', { points: SvgView.P(pts), 'vector-effect': 'non-scaling-stroke', ...attrs }); }
  polyline(layer, pts, attrs = {}) { return this.el(layer, 'polyline', { points: SvgView.P(pts), fill: 'none', 'vector-effect': 'non-scaling-stroke', ...attrs }); }
  line(layer, a, b, attrs = {}) { return this.el(layer, 'line', { x1: r4(a[0]), y1: r4(-a[1]), x2: r4(b[0]), y2: r4(-b[1]), 'vector-effect': 'non-scaling-stroke', ...attrs }); }
  rect(layer, r, attrs = {}) { return this.el(layer, 'rect', { x: r4(r[0]), y: r4(-r[3]), width: r4(r[2] - r[0]), height: r4(r[3] - r[1]), 'vector-effect': 'non-scaling-stroke', ...attrs }); }
  circle(layer, c, rad, attrs = {}) { return this.el(layer, 'circle', { cx: r4(c[0]), cy: r4(-c[1]), r: rad, ...attrs }); }
  path(layer, d, attrs = {}) { return this.el(layer, 'path', { d, 'vector-effect': 'non-scaling-stroke', ...attrs }); }
  text(layer, p, str, attrs = {}) {
    const { rotate, ...rest } = attrs;
    const t = this.el(layer, 'text', { x: r4(p[0]), y: r4(-p[1]), 'text-anchor': 'middle', 'dominant-baseline': 'central', 'font-family': 'Inter, system-ui, sans-serif', ...rest }, str);
    if (rotate) t.setAttribute('transform', `rotate(${r4(-rotate)} ${r4(p[0])} ${r4(-p[1])})`);
    return t;
  }
  /** Ölçü çizgisi: a→b, normal yönde offset (m), yazı boyu fs */
  dim(layer, a, b, offset, label, fs = 0.4, color = '#5b6b85') {
    const dx = b[0] - a[0], dy = b[1] - a[1];
    const L = Math.hypot(dx, dy);
    if (L < 1e-6) return;
    const n = [-dy / L, dx / L];
    const A = [a[0] + n[0] * offset, a[1] + n[1] * offset], B = [b[0] + n[0] * offset, b[1] + n[1] * offset];
    const g = this.el(layer, 'g', { class: 'dim' });
    this.line(g, a, [A[0] + n[0] * 0.15 * Math.sign(offset || 1), A[1] + n[1] * 0.15 * Math.sign(offset || 1)], { stroke: color, 'stroke-width': 0.6, opacity: 0.6 });
    this.line(g, b, [B[0] + n[0] * 0.15 * Math.sign(offset || 1), B[1] + n[1] * 0.15 * Math.sign(offset || 1)], { stroke: color, 'stroke-width': 0.6, opacity: 0.6 });
    this.line(g, A, B, { stroke: color, 'stroke-width': 0.8 });
    const tk = 0.18;
    for (const P of [A, B]) this.line(g, [P[0] - (dx / L + n[0]) * tk, P[1] - (dy / L + n[1]) * tk], [P[0] + (dx / L + n[0]) * tk, P[1] + (dy / L + n[1]) * tk], { stroke: color, 'stroke-width': 1 });
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (ang > 90.01 || ang < -89.99) ang += 180;
    const mid = [(A[0] + B[0]) / 2 + n[0] * fs * 0.7 * Math.sign(offset || 1), (A[1] + B[1]) / 2 + n[1] * fs * 0.7 * Math.sign(offset || 1)];
    this.text(g, mid, label, { 'font-size': fs, fill: color, rotate: ang, 'paint-order': 'stroke', stroke: '#fff', 'stroke-width': fs * 0.25 });
  }

  /* ---------------- görünüm ---------------- */
  setLayerVisible(name, vis) {
    if (vis) this.hidden.delete(name); else this.hidden.add(name);
    const g = this.layers[name];
    if (g) { if (vis) g.removeAttribute('display'); else g.setAttribute('display', 'none'); }
  }
  layerList() { return Object.entries(this.layers).map(([k, g]) => ({ name: k, label: g.getAttribute('data-label') || k, visible: !this.hidden.has(k) })); }

  fit(b, pad = 0.08) {
    if (!b) return;
    const w = Math.max(1, b.maxX - b.minX), hgt = Math.max(1, b.maxY - b.minY);
    const rect = this.svg.getBoundingClientRect();
    const ar = rect.width > 0 && rect.height > 0 ? rect.width / rect.height : 1.5;
    let W = w * (1 + 2 * pad), H = hgt * (1 + 2 * pad);
    if (W / H < ar) W = H * ar; else H = W / ar;
    const cx = (b.minX + b.maxX) / 2, cy = -(b.minY + b.maxY) / 2;
    this.vb = { x: cx - W / 2, y: cy - H / 2, w: W, h: H };
    this.lastFit = b;
    this.apply();
  }
  refit() { if (this.lastFit) this.fit(this.lastFit); }
  apply() {
    const v = this.vb;
    this.svg.setAttribute('viewBox', `${r4(v.x)} ${r4(v.y)} ${r4(v.w)} ${r4(v.h)}`);
    this.svg.setAttribute('preserveAspectRatio', 'xMidYMid meet');
    if (this.opts.onView) this.opts.onView(this.vb);
  }
  clientToSvg(cx, cy) {
    const pt = this.svg.createSVGPoint();
    pt.x = cx; pt.y = cy;
    const m = this.svg.getScreenCTM();
    if (!m) return { x: 0, y: 0 };
    const p = pt.matrixTransform(m.inverse());
    return { x: p.x, y: p.y };
  }
  /** Ekran → dünya (metre, y yukarı) */
  toWorld(cx, cy) { const p = this.clientToSvg(cx, cy); return [p.x, -p.y]; }
  zoomAt(factor, cx, cy) {
    const p = this.clientToSvg(cx, cy);
    const v = this.vb;
    const nw = Math.min(5000, Math.max(0.5, v.w * factor));
    const k = nw / v.w;
    this.vb = { x: p.x - (p.x - v.x) * k, y: p.y - (p.y - v.y) * k, w: v.w * k, h: v.h * k };
    this.apply();
  }
  zoomCenter(f) { const r = this.svg.getBoundingClientRect(); this.zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); }
  pixelSize() { const r = this.svg.getBoundingClientRect(); return r.width ? this.vb.w / r.width : 0.05; }

  bindEvents() {
    const s = this.svg;
    s.addEventListener('wheel', (e) => { e.preventDefault(); this.zoomAt(Math.exp(e.deltaY * 0.0015), e.clientX, e.clientY); }, { passive: false });
    s.addEventListener('pointerdown', (e) => {
      s.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.pointers.size === 1) {
        const claimed = this.opts.onPointerDown && this.opts.onPointerDown(e, this);
        this.drag = claimed ? { kind: 'custom' } : { kind: 'pan', x: e.clientX, y: e.clientY, vb: { ...this.vb }, moved: false };
      } else if (this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        this.drag = { kind: 'pinch', d: Math.hypot(a.x - b.x, a.y - b.y), cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
      }
    });
    s.addEventListener('pointermove', (e) => {
      if (!this.pointers.has(e.pointerId)) { if (this.opts.onHover) this.opts.onHover(e, this); return; }
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const d = this.drag;
      if (!d) return;
      if (d.kind === 'custom') { this.opts.onPointerMove && this.opts.onPointerMove(e, this); return; }
      if (d.kind === 'pan') {
        const r = s.getBoundingClientRect();
        const k = this.vb.w / r.width;
        const kx = Math.max(k, this.vb.h / r.height);
        if (Math.abs(e.clientX - d.x) + Math.abs(e.clientY - d.y) > 3) d.moved = true;
        this.vb = { ...this.vb, x: d.vb.x - (e.clientX - d.x) * kx, y: d.vb.y - (e.clientY - d.y) * kx };
        this.apply();
      } else if (d.kind === 'pinch' && this.pointers.size === 2) {
        const [a, b] = [...this.pointers.values()];
        const nd = Math.hypot(a.x - b.x, a.y - b.y);
        if (nd > 0 && d.d > 0) { this.zoomAt(d.d / nd, d.cx, d.cy); d.d = nd; }
      }
    });
    const end = (e) => {
      const d = this.drag;
      this.pointers.delete(e.pointerId);
      if (d && d.kind === 'custom') this.opts.onPointerUp && this.opts.onPointerUp(e, this);
      else if (d && d.kind === 'pan' && !d.moved && this.opts.onClick) this.opts.onClick(e, this);
      if (this.pointers.size === 0) this.drag = null;
    };
    s.addEventListener('pointerup', end);
    s.addEventListener('pointercancel', end);
    if (typeof ResizeObserver !== 'undefined') new ResizeObserver(() => this.refit()).observe(this.host);
  }

  /* ---------------- dışa aktarma ---------------- */
  exportSVG(bounds) {
    const clone = this.svg.cloneNode(true);
    clone.querySelectorAll('[display="none"]').forEach((n) => n.remove());
    clone.querySelectorAll('[data-ui]').forEach((n) => n.remove());
    if (bounds) {
      const pad = Math.max(bounds.maxX - bounds.minX, bounds.maxY - bounds.minY) * 0.06;
      clone.setAttribute('viewBox', `${r4(bounds.minX - pad)} ${r4(-bounds.maxY - pad)} ${r4(bounds.maxX - bounds.minX + 2 * pad)} ${r4(bounds.maxY - bounds.minY + 2 * pad)}`);
      const w = bounds.maxX - bounds.minX + 2 * pad, hh = bounds.maxY - bounds.minY + 2 * pad;
      clone.setAttribute('width', `${r4(w * 10)}mm`); // 1:100 ölçek
      clone.setAttribute('height', `${r4(hh * 10)}mm`);
    }
    clone.removeAttribute('class');
    const bg = document.createElementNS(NS, 'rect');
    const vb = clone.getAttribute('viewBox').split(' ').map(Number);
    bg.setAttribute('x', vb[0]); bg.setAttribute('y', vb[1]); bg.setAttribute('width', vb[2]); bg.setAttribute('height', vb[3]); bg.setAttribute('fill', '#ffffff');
    clone.insertBefore(bg, clone.firstChild);
    return '<?xml version="1.0" encoding="UTF-8"?>\n' + new XMLSerializer().serializeToString(clone);
  }
  async exportPNG(bounds, pxPerMeter = 40) {
    const svgText = this.exportSVG(bounds);
    const vb = svgText.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
    const w = Math.min(8000, Math.round(vb[2] * pxPerMeter)), hh = Math.min(8000, Math.round(vb[3] * pxPerMeter));
    const fixed = svgText.replace(/width="[^"]*mm"/, `width="${w}"`).replace(/height="[^"]*mm"/, `height="${hh}"`);
    const img = new Image();
    const url = URL.createObjectURL(new Blob([fixed], { type: 'image/svg+xml' }));
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = url; });
    const c = document.createElement('canvas');
    c.width = w; c.height = hh;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, w, hh);
    ctx.drawImage(img, 0, 0, w, hh);
    URL.revokeObjectURL(url);
    return new Promise((res) => c.toBlob(res, 'image/png'));
  }
}

function r4(v) { return Math.round(v * 10000) / 10000; }
