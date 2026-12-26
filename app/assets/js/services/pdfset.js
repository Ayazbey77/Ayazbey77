/**
 * Pafta seti → çok sayfalı vektör PDF (gerçek ölçekli). Her pafta ayrı sayfadır; çizimler ekrandaki SVG'den birebir aktarılır.
 * pdf-lib + fontkit (MIT) ve DejaVu Sans Condensed (serbest lisans, Türkçe karakterler gömülü) kullanılır.
 */
const MM = 72 / 25.4;
export const PAPERS = { A4: [297, 210], A3: [420, 297], A2: [594, 420], A1: [841, 594], A0: [1189, 841] };
export const FRAME = { l: 20, r: 10, t: 10, b: 10, title: 36 }; // mm – solda dosyalama payı, altta antet

let lib = null;
export async function loadPdf(base) {
  if (lib) return lib;
  const m = await import('../../vendor/pdf-lib/pdf-lib.esm.min.js');
  if (!globalThis.fontkit) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = base + 'assets/vendor/pdf-lib/fontkit.umd.min.js'; s.onload = res; s.onerror = () => rej(new Error('Yazı tipi motoru yüklenemedi')); document.head.appendChild(s); });
  const get = async (f) => { const r = await fetch(base + 'assets/fonts/' + f); if (!r.ok) throw new Error('Yazı tipi yüklenemedi'); return new Uint8Array(await r.arrayBuffer()); };
  lib = { ...m, fontkit: globalThis.fontkit, reg: await get('DejaVuSansCondensed.ttf'), bold: await get('DejaVuSansCondensed-Bold.ttf') };
  return lib;
}

/** Ölçekte çizimin sığdığı en küçük kâğıt (yatay) */
export function pickPaper(wM, hM, scale) {
  const w = (wM * 1000) / scale, h = (hM * 1000) / scale;
  for (const [k, [W, H]] of Object.entries(PAPERS)) if (k !== 'A4' && w <= W - FRAME.l - FRAME.r - 8 && h <= H - FRAME.t - FRAME.b - FRAME.title - 8) return k;
  return null;
}

export class PdfSet {
  static async create(base, meta) {
    const L = await loadPdf(base);
    const doc = await L.PDFDocument.create();
    doc.registerFontkit(L.fontkit);
    const s = new PdfSet();
    Object.assign(s, { L, doc, meta, reg: await doc.embedFont(L.reg, { subset: true }), bold: await doc.embedFont(L.bold, { subset: true }) });
    doc.setTitle(meta.project + ' – pafta seti'); doc.setCreator('AYAZ STUDIO'); doc.setLanguage('tr-TR'); doc.setSubject('Mimari ön etüt paftaları');
    return s;
  }
  color(c, def = null) {
    if (!c || c === 'none' || c === 'transparent') return def;
    let m;
    if ((m = /^#([0-9a-f]{3})$/i.exec(c))) c = '#' + [...m[1]].map((x) => x + x).join('');
    if ((m = /^#([0-9a-f]{6})$/i.exec(c))) { const n = parseInt(m[1], 16); return { c: this.L.rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255), o: 1 }; }
    if ((m = /^rgba?\(([^)]+)\)$/i.exec(c))) { const p = m[1].split(',').map(Number); return { c: this.L.rgb(p[0] / 255, p[1] / 255, p[2] / 255), o: p[3] === undefined ? 1 : p[3] }; }
    return def;
  }
  /** Yazı tipinde bulunmayan karakterler PDF'i bozmasın */
  clean(t) { return String(t ?? '').replace(/[⛔⚠✕]/g, '!').replace(/[^\u0020-\u007E\u00A0-\u00FF\u011E\u011F\u0130\u0131\u015E\u015F\u2013\u2014\u2018-\u201D\u2022\u2026\u2212\u2248\u2264\u2265\u20BA\u0394\u2192\u2713]/g, ''); }
  text(pg, t, xMm, yMm, size, o = {}) {
    const f = o.bold ? this.bold : this.reg; let s = this.clean(t);
    if (o.max) { while (s.length > 1 && f.widthOfTextAtSize(s, size) > o.max * MM) s = s.slice(0, -2) + '…'; }
    const w = f.widthOfTextAtSize(s, size), x = xMm * MM - (o.align === 'c' ? w / 2 : o.align === 'r' ? w : 0);
    pg.drawText(s, { x, y: pg.getHeight() - yMm * MM, size, font: f, color: (this.color(o.color) || { c: this.L.rgb(0.07, 0.14, 0.25) }).c });
  }
  line(pg, x0, y0, x1, y1, t = 0.35) { const H = pg.getHeight(); pg.drawLine({ start: { x: x0 * MM, y: H - y0 * MM }, end: { x: x1 * MM, y: H - y1 * MM }, thickness: t * MM, color: this.L.rgb(0.07, 0.14, 0.25) }); }
  box(pg, x, y, w, h, t = 0.35, fill = null) { const f = this.color(fill); pg.drawRectangle({ x: x * MM, y: pg.getHeight() - (y + h) * MM, width: w * MM, height: h * MM, borderWidth: t * MM, borderColor: this.L.rgb(0.07, 0.14, 0.25), ...(f ? { color: f.c } : {}) }); }

  /** Çerçeve + antet. sh: {code, title, scale, paper, no, total} */
  page(sh) {
    const [W, H] = PAPERS[sh.paper], pg = this.doc.addPage([W * MM, H * MM]), F = FRAME, m = this.meta;
    this.box(pg, F.l, F.t, W - F.l - F.r, H - F.t - F.b, 0.7);
    const y = H - F.b - F.title, x0 = F.l, x1 = W - F.r;
    this.line(pg, x0, y, x1, y, 0.7);
    const cw = Math.min(400, x1 - x0), cx = x1 - cw; // antet sağa dayalı
    if (cx > x0 + 1) this.line(pg, cx, y, cx, H - F.b, 0.5);
    const cols = [0, 0.27, 0.56, 0.8, 1].map((k) => cx + cw * k);
    cols.slice(1, -1).forEach((c) => this.line(pg, c, y, c, H - F.b, 0.35));
    const cell = (i, r, lbl, v, big) => { const x = cols[i] + 2, yy = y + 4 + r * 8.6; this.text(pg, lbl, x, yy, 5.5, { color: '#5b6b85' }); this.text(pg, v || '—', x, yy + 3.7, big ? 9 : 7.5, { bold: !!big, max: cols[i + 1] - cols[i] - 4 }); };
    cell(0, 0, 'PROJE', m.project, true); cell(0, 1, 'YAPI SAHİBİ', m.owner); cell(0, 2, 'YER', m.place); cell(0, 3, 'ADA / PARSEL / PAFTA', m.parcel);
    cell(1, 0, 'MİMAR (PROJE MÜELLİFİ)', m.architect); cell(1, 1, 'ODA SİCİL / BÜRO TESCİL', m.license); cell(1, 2, 'İLGİLİ İDARE', m.authority); cell(1, 3, 'İMZA', ' ');
    cell(2, 0, 'PAFTA ADI', sh.title, true); cell(2, 1, 'ÖLÇEK', sh.scale ? `1/${sh.scale}` : '—'); cell(2, 2, 'KÂĞIT', sh.paper); cell(2, 3, 'TARİH', m.date);
    this.text(pg, 'PAFTA NO', cols[3] + 2, y + 4, 5.5, { color: '#5b6b85' }); this.text(pg, sh.code, (cols[3] + cols[4]) / 2, y + 15, 17, { bold: true, align: 'c' }); this.text(pg, `${sh.no} / ${sh.total}`, (cols[3] + cols[4]) / 2, y + 21, 7, { align: 'c' });
    this.text(pg, 'ÖN ETÜT ÇİZİMİDİR', (cols[3] + cols[4]) / 2, y + 28, 6.5, { bold: true, align: 'c', color: '#c0392b' }); this.text(pg, 'Ruhsat projesi yerine geçmez', (cols[3] + cols[4]) / 2, y + 32, 5.5, { align: 'c', color: '#c0392b' });
    return { pg, W, H, area: { x: F.l + 4, y: F.t + 4, w: W - F.l - F.r - 8, h: H - F.t - F.b - F.title - 8 } };
  }

  /** SVG çizimini verilen ölçekte, alan ortasına basar. b: dünya sınırları (m) */
  drawing(pgx, svg, b, scale, area = pgx.area) {
    const { pg } = pgx, k = (1000 / scale) * MM, H = pg.getHeight();
    const w = b.maxX - b.minX, h = b.maxY - b.minY;
    const ox = (area.x + area.w / 2) * MM - (b.minX + w / 2) * k, oy = H - (area.y + area.h / 2) * MM - (b.minY + h / 2) * k;
    const X = (x) => ox + x * k, Y = (sy) => oy - sy * k; // svg y aşağı = −dünya y
    const lw = (el) => Math.max(0.1, Number(el.getAttribute('stroke-width') || 1) * 0.42);
    const op = (el) => { const v = el.getAttribute('opacity'); return v === null ? 1 : Number(v); };
    const dash = (el) => { const d = (el.getAttribute('stroke-dasharray') || '').trim(); return d ? d.split(/[\s,]+/).map((v) => Number(v) * 0.6) : undefined; };
    const path = (el, pts, closed) => {
      if (pts.length < 2 || !pts.flat().every(Number.isFinite)) return;
      const f = closed ? this.color(el.hasAttribute('fill') ? el.getAttribute('fill') : '#000000') : null, s = this.color(el.getAttribute('stroke'));
      if (!f && !s) return;
      const d = pts.map((p, i) => `${i ? 'L' : 'M'}${(X(p[0])).toFixed(2)},${(-Y(p[1])).toFixed(2)}`).join('') + (closed ? 'Z' : '');
      const o = op(el);
      pg.drawSvgPath(d, { x: 0, y: 0, ...(f ? { color: f.c, opacity: f.o * o } : {}), ...(s ? { borderColor: s.c, borderWidth: lw(el), borderOpacity: s.o * o, borderDashArray: dash(el) } : {}) });
    };
    const ell = (cx, cy, rx, ry) => Array.from({ length: 28 }, (_, i) => { const t = (i / 28) * Math.PI * 2; return [cx + rx * Math.cos(t), cy + ry * Math.sin(t)]; });
    const walk = (el) => {
      if (el.getAttribute('display') === 'none' || el.hasAttribute('data-ui')) return;
      const a = (n) => Number(el.getAttribute(n) || 0), tag = el.tagName.toLowerCase();
      if (tag === 'line') path(el, [[a('x1'), a('y1')], [a('x2'), a('y2')]], false);
      else if (tag === 'rect') path(el, [[a('x'), a('y')], [a('x') + a('width'), a('y')], [a('x') + a('width'), a('y') + a('height')], [a('x'), a('y') + a('height')]], true);
      else if (tag === 'polygon' || tag === 'polyline') path(el, (el.getAttribute('points') || '').trim().split(/\s+/).map((s) => s.split(',').map(Number)), tag === 'polygon');
      else if (tag === 'circle') path(el, ell(a('cx'), a('cy'), a('r'), a('r')), true);
      else if (tag === 'ellipse') path(el, ell(a('cx'), a('cy'), a('rx'), a('ry')), true);
      else if (tag === 'path') {
        const m = (el.getAttribute('d') || '').match(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*A\s*([-\d.]+)\s+[-\d.]+\s+[-\d.]+\s+\d\s+(\d)\s+([-\d.]+)[ ,]([-\d.]+)/);
        if (m) path(el, arcPts([+m[1], +m[2]], [+m[5], +m[6]], +m[3], m[4] === '1'), false);
      } else if (tag === 'text') {
        const s = this.clean(el.textContent), size = a('font-size') * k; if (!s.trim() || size < 1.2) return;
        const f = Number(el.getAttribute('font-weight') || 400) >= 600 ? this.bold : this.reg;
        const tw = f.widthOfTextAtSize(s, size), an = el.getAttribute('text-anchor'), rot = (el.getAttribute('transform') || '').match(/rotate\(([-\d.]+)/), ang = rot ? -Number(rot[1]) : 0, r = (ang * Math.PI) / 180;
        const dx = an === 'start' ? 0 : an === 'end' ? -tw : -tw / 2, dy = -size * 0.34, c = this.color(el.getAttribute('fill') || '#13233f');
        if (!c) return;
        pg.drawText(s, { x: X(a('x')) + dx * Math.cos(r) - dy * Math.sin(r), y: Y(a('y')) + dx * Math.sin(r) + dy * Math.cos(r), size, font: f, color: c.c, rotate: this.L.degrees(ang) });
      }
      for (const ch of el.children) walk(ch);
    };
    walk(svg);
  }
  /** Çizgisel ölçek */
  scaleBar(pgx, scale) {
    const { pg, area } = pgx, unit = scale <= 60 ? 1 : scale <= 120 ? 2 : 5, n = 5, w = (unit * 1000) / scale, y = area.y + area.h - 2, x = area.x;
    for (let i = 0; i < n; i++) this.box(pg, x + i * w, y - 2, w, 2, 0.2, i % 2 ? '#ffffff' : '#13233f');
    for (let i = 0; i <= n; i++) this.text(pg, String(i * unit) + (i === n ? ' m' : ''), x + i * w, y - 3, 6, { align: 'c' });
  }
  /** Tablo; sığmayan satırlar döndürülür. cols: [{t, w (oran), a}] */
  table(pgx, title, cols, rows, area = pgx.area, o = {}) {
    const { pg } = pgx, rh = o.rh || 5.2, sum = cols.reduce((a, c) => a + c.w, 0), xs = [area.x]; cols.forEach((c) => xs.push(xs[xs.length - 1] + (area.w * c.w) / sum));
    let y = area.y + 5;
    this.text(pg, title, area.x, y, 10, { bold: true }); y += 2.5;
    const row = (r, bold, fill) => { if (fill) pg.drawRectangle({ x: area.x * MM, y: pg.getHeight() - (y + rh) * MM, width: area.w * MM, height: rh * MM, color: this.color(fill).c }); r.forEach((v, i) => { const a = cols[i].a; this.text(pg, v, a === 'r' ? xs[i + 1] - 1 : xs[i] + 1, y + rh * 0.7, o.size || 7, { bold, align: a, max: xs[i + 1] - xs[i] - 2 }); }); this.line(pg, area.x, y + rh, area.x + area.w, y + rh, 0.12); y += rh; };
    row(cols.map((c) => c.t), true, '#efebe2');
    let i = 0;
    for (; i < rows.length && y + rh <= area.y + area.h; i++) row(rows[i].c || rows[i], !!rows[i].b, rows[i].b ? '#f6f3ea' : null);
    return { rest: rows.slice(i), y };
  }
  save() { return this.doc.save(); }
}

function arcPts(p0, p1, r, sweep) {
  const d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) || 1e-6, mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2)), s = sweep ? 1 : -1;
  const c = [mid[0] - (s * h * (p1[1] - p0[1])) / d, mid[1] + (s * h * (p1[0] - p0[0])) / d];
  const t0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]); let t1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
  if (s > 0 && t1 < t0) t1 += 2 * Math.PI; if (s < 0 && t1 > t0) t1 -= 2 * Math.PI;
  return Array.from({ length: 13 }, (_, i) => { const t = t0 + ((t1 - t0) * i) / 12; return [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]; });
}
