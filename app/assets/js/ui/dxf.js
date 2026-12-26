/**
 * SVG teknik çizimini DXF (R12, ASCII) dosyasına dönüştürür. Birim: metre ($INSUNITS = 6).
 * Katmanlar SVG katmanlarından (data-layer) alınır; gizli katmanlar ve arayüz öğeleri aktarılmaz.
 * Desteklenen öğeler: çizgi, çoklu çizgi, poligon, dikdörtgen, daire, elips (çokgen yaklaşımı), yay (kapı), metin.
 */
const TR = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', Ç: 'C', Ğ: 'G', İ: 'I', Ö: 'O', Ş: 'S', Ü: 'U' };
const layerName = (s) => String(s || '0').replace(/[çğıöşüÇĞİÖŞÜ]/g, (c) => TR[c]).toUpperCase().replace(/[^A-Z0-9_-]/g, '_').slice(0, 31) || '0';
const n = (v) => (Math.round(v * 10000) / 10000).toString();

/**
 * opts.layer: (svg katman adı) → DXF katman adı; opts.areas: [{layer, pts}] kapalı çoklu çizgi (emsal alanları)
 */
export function svgToDxf(svg, opts = {}) {
  const ents = [];
  const layers = new Set(['0']);
  const pt = (x, y) => [Number(x), -Number(y)];
  const line = (L, a, b) => ents.push(`0\nLINE\n8\n${L}\n10\n${n(a[0])}\n20\n${n(a[1])}\n30\n0\n11\n${n(b[0])}\n21\n${n(b[1])}\n31\n0`);
  const poly = (L, pts, closed) => { for (let i = 0; i + 1 < pts.length; i++) line(L, pts[i], pts[i + 1]); if (closed && pts.length > 2) line(L, pts[pts.length - 1], pts[0]); };
  const walk = (el, L) => {
    if (el.getAttribute && (el.getAttribute('display') === 'none' || el.hasAttribute('data-ui'))) return;
    const lay = el.getAttribute && el.getAttribute('data-layer');
    if (lay) { L = opts.layer ? opts.layer(lay) : layerName(lay); layers.add(L); }
    const tag = (el.tagName || '').toLowerCase();
    const a = (k) => Number(el.getAttribute(k) || 0);
    if (tag === 'line') line(L, pt(a('x1'), a('y1')), pt(a('x2'), a('y2')));
    else if (tag === 'polyline' || tag === 'polygon') {
      const ps = (el.getAttribute('points') || '').trim().split(/\s+/).map((s) => s.split(',').map(Number)).filter((p) => p.length === 2 && p.every(Number.isFinite)).map((p) => pt(p[0], p[1]));
      poly(L, ps, tag === 'polygon');
    } else if (tag === 'rect') {
      const x = a('x'), y = a('y'), w = a('width'), h = a('height');
      if (w > 0 && h > 0 && el.getAttribute('fill') !== 'transparent') poly(L, [pt(x, y), pt(x + w, y), pt(x + w, y + h), pt(x, y + h)], true);
    } else if (tag === 'circle') ents.push(`0\nCIRCLE\n8\n${L}\n10\n${n(a('cx'))}\n20\n${n(-a('cy'))}\n30\n0\n40\n${n(a('r'))}`);
    else if (tag === 'ellipse') { const cx = a('cx'), cy = a('cy'), rx = a('rx'), ry = a('ry'); const ps = []; for (let i = 0; i < 24; i++) { const t = (i / 24) * Math.PI * 2; ps.push(pt(cx + rx * Math.cos(t), cy + ry * Math.sin(t))); } poly(L, ps, true); }
    else if (tag === 'path') {
      const m = (el.getAttribute('d') || '').match(/M\s*([-\d.]+)[ ,]([-\d.]+)\s*A\s*([-\d.]+)\s+[-\d.]+\s+\d\s+\d\s+(\d)\s+([-\d.]+)[ ,]([-\d.]+)/);
      if (m) {
        // Kapı açılım yayı: 90° yay, çizgi parçalarıyla
        const p0 = [Number(m[1]), Number(m[2])], p1 = [Number(m[5]), Number(m[6])], r = Number(m[3]);
        const mid = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], d = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]);
        const h = Math.sqrt(Math.max(0, r * r - (d / 2) ** 2)), sweep = m[4] === '1' ? 1 : -1;
        const c = [mid[0] - sweep * h * (p1[1] - p0[1]) / d, mid[1] + sweep * h * (p1[0] - p0[0]) / d];
        let t0 = Math.atan2(p0[1] - c[1], p0[0] - c[0]), t1 = Math.atan2(p1[1] - c[1], p1[0] - c[0]);
        if (sweep > 0 && t1 < t0) t1 += 2 * Math.PI; if (sweep < 0 && t1 > t0) t1 -= 2 * Math.PI;
        const ps = []; for (let i = 0; i <= 12; i++) { const t = t0 + ((t1 - t0) * i) / 12; ps.push(pt(c[0] + r * Math.cos(t), c[1] + r * Math.sin(t))); }
        poly(L, ps, false);
      }
    } else if (tag === 'text') {
      const txt = (el.textContent || '').replace(/[çğıöşüÇĞİÖŞÜ]/g, (ch) => TR[ch]).replace(/[^\x20-\x7E²]/g, '').replace('²', '2');
      if (txt.trim()) {
        const tr = (el.getAttribute('transform') || '').match(/rotate\(([-\d.]+)/);
        const h = Number(el.getAttribute('font-size') || 0.3);
        const x = a('x'), y = -a('y');
        ents.push(`0\nTEXT\n8\n${L}\n10\n${n(x)}\n20\n${n(y)}\n30\n0\n40\n${n(h)}\n1\n${txt}\n50\n${n(tr ? -Number(tr[1]) : 0)}\n72\n1\n11\n${n(x)}\n21\n${n(y)}\n31\n0\n73\n2`);
      }
    }
    for (const ch of el.children || []) walk(ch, L);
  };
  walk(svg, '0');
  for (const a of opts.areas || []) { layers.add(a.layer); ents.push(`0\nPOLYLINE\n8\n${a.layer}\n66\n1\n10\n0\n20\n0\n30\n0\n70\n1\n${a.pts.map((q) => `0\nVERTEX\n8\n${a.layer}\n10\n${n(q[0])}\n20\n${n(q[1])}\n30\n0`).join('\n')}\n0\nSEQEND\n8\n${a.layer}`); }
  const lt = [...layers].map((l, i) => `0\nLAYER\n2\n${l}\n70\n0\n62\n${(i % 7) + 1}\n6\nCONTINUOUS`).join('\n');
  return ['0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1009\n9\n$INSUNITS\n70\n6\n0\nENDSEC',
    `0\nSECTION\n2\nTABLES\n0\nTABLE\n2\nLAYER\n70\n${layers.size}\n${lt}\n0\nENDTAB\n0\nENDSEC`,
    `0\nSECTION\n2\nENTITIES\n${ents.join('\n')}\n0\nENDSEC`, '0\nEOF', ''].join('\n');
}
