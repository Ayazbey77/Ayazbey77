/**
 * DXF okuyucu. Bayt dizisi üzerinde satır satır ilerler; 100 MB+ dosyada dev bir metin (string) oluşturmaz.
 *
 * parseDxf(bytes) -> { insunits, layers: Map<ad,{off}>, blocks: Map<ad,{x,y,ents}>, ents }
 * flatten(doc)    -> { prims, inserts, duplicates, missing, insunits, okunmayan: {TÜR:adet}, gizliKatman: {katman:adet} }
 *
 * prims (hepsi dünya koordinatında, çizim biriminde):
 *   {t:'L',layer,x1,y1,x2,y2,src}   {t:'P',layer,pts:[[x,y]],bulges|null,closed,src}
 *   {t:'C',layer,x,y,r,src}         {t:'A',layer,x,y,r,a0,a1,src}   (derece, saat yönü tersi)
 *   {t:'T',layer,x,y,s,h,rot,src}   {t:'D',layer,val,text,x1,y1,x2,y2,rot,src} (ölçü; val = ölçülen uzunluk)
 * src = blok yolu ('' = model uzayı, 'A/B' = A bloğu içindeki B bloğu)
 */
const WANT = new Set(['LINE', 'LWPOLYLINE', 'POLYLINE', 'VERTEX', 'SEQEND', 'CIRCLE', 'ARC', 'TEXT', 'MTEXT', 'INSERT', 'ATTRIB', 'DIMENSION']);
const utf8 = new TextDecoder('utf-8', { fatal: false });
const cp1254 = new TextDecoder('windows-1254');

/** Sta4CAD yazı sonu dolgusu (ÿ), %%c/ƒ çap işareti ve \U+XXXX kaçışlarını temizler */
export function cleanText(s) {
  return s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/%%[cC]/g, 'Ø').replace(/[ƒΦφϕø∅⌀]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%').replace(/%%[uUoOkK]/g, '').replace(/%%(\d{3})/g, (_, k) => cp1254.decode(new Uint8Array([Number(k) & 255])))
    .replace(/ÿ+/g, '').replace(/\s+/g, ' ').trim();
}
export function cleanMText(s) {
  return cleanText(s.replace(/\\P/g, '\n').replace(/\\[ACcfFHQTW][^;\\]*;/g, '').replace(/\\p[^;]*;/g, '').replace(/\\S([^;^#/]*)[\^#/]([^;]*);/g, '$1/$2')
    .replace(/\\[LlOoKk]/g, '').replace(/\\~/g, ' ').replace(/(^|[^\\])[{}]/g, '$1').replace(/\n/g, ' '));
}

export function parseDxf(bytes, onProgress) {
  const n = bytes.length;
  if (n > 22 && utf8.decode(bytes.subarray(0, 18)).startsWith('AutoCAD Binary DXF')) throw new Error('İkili (binary) DXF desteklenmiyor. ASCII DXF veya DWG yükleyin.');
  let p = 0, vs = 0, ve = 0, code = 0, latin = false;
  const next = () => {
    if (p >= n) return false;
    let neg = false, c = 0, ch = bytes[p], any = false;
    while (p < n && (ch = bytes[p]) !== 10) { if (ch === 45) neg = true; else if (ch >= 48 && ch <= 57) { c = c * 10 + ch - 48; any = true; } p++; }
    p++;
    if (!any) return false;
    code = neg ? -c : c;
    vs = p;
    let e = bytes.indexOf(10, p); if (e < 0) e = n;
    p = e + 1; ve = e > vs && bytes[e - 1] === 13 ? e - 1 : e;
    return true;
  };
  const raw = () => {
    const b = bytes.subarray(vs, ve);
    if (latin) return cp1254.decode(b);
    const s = utf8.decode(b);
    return s.includes('\uFFFD') ? cp1254.decode(b) : s;
  };
  const num = () => Number(String.fromCharCode.apply(null, bytes.subarray(vs, ve)));
  const names = new Map();
  const intern = (s) => { const v = names.get(s); if (v !== undefined) return v; names.set(s, s); return s; };

  const doc = { insunits: 0, layers: new Map(), blocks: new Map(), ents: [], okunmayan: {}, kagit: 0 };
  let section = '', table = '', type = '', e = null, block = null, poly = null, insert = null, hv = '', tick = 0, curLayer = null;
  const isEnt = () => section === 'ENTITIES' || section === 'BLOCKS';
  const flush = () => {
    if (!e) return;
    const x = e; e = null;
    if (x.type === 'BLOCK') { block = { x: x.x || 0, y: x.y || 0, ents: [] }; doc.blocks.set(x.name, block); return; }
    if (x.paper) { doc.kagit++; return; }
    if (x.hidden) return;
    if (x.type === 'VERTEX') { if (poly && !(x.flags & 16 && x.flags & 128)) { poly.pts.push([x.x || 0, x.y || 0]); poly.bulges.push(x.bulge || 0); } return; }
    if (x.type === 'SEQEND') { poly = null; insert = null; return; }
    if (x.type === 'ATTRIB') { if (insert) insert.attribs.push([x.tag || '', x.s || '']); return; }
    const out = section === 'BLOCKS' ? block && block.ents : doc.ents;
    if (!out) return;
    if (x.type === 'POLYLINE') { x.pts = []; x.bulges = []; x.closed = !!(x.flags & 1); poly = x; if (x.flags & 80) { return; } }
    if (x.type === 'LWPOLYLINE') x.closed = !!(x.flags & 1);
    if (x.type === 'INSERT') { x.attribs = []; insert = x; }
    out.push(x);
  };
  while (next()) {
    if ((++tick & 0x3fffff) === 0 && onProgress) onProgress(p / n);
    if (code === 0) {
      flush();
      type = raw();
      if (type === 'SECTION') { section = ''; continue; }
      if (type === 'ENDSEC') { section = ''; block = null; continue; }
      if (type === 'EOF') break;
      if (section === 'TABLES') { curLayer = type === 'LAYER' ? { off: false } : null; continue; }
      if (type === 'ENDBLK') { block = null; continue; }
      if (isEnt() && (WANT.has(type) || type === 'BLOCK')) { e = { type, layer: '0' }; if (type === 'LWPOLYLINE') { e.pts = []; e.bulges = []; } }
      else if (isEnt()) doc.okunmayan[type] = (doc.okunmayan[type] || 0) + 1;
      continue;
    }
    if (!section) { if (code === 2) section = raw(); continue; }
    if (section === 'HEADER') {
      if (code === 9) hv = raw();
      else if (hv === '$INSUNITS' && code === 70) doc.insunits = num();
      else if (hv === '$ACADVER' && code === 1) latin = raw() < 'AC1021';
      continue;
    }
    if (section === 'TABLES') {
      if (curLayer) { if (code === 2) doc.layers.set(raw(), curLayer); else if (code === 70 && num() & 1) curLayer.off = true; else if (code === 62 && num() < 0) curLayer.off = true; }
      continue;
    }
    if (!e) continue;
    const t = e.type;
    switch (code) {
      case 8: e.layer = intern(raw()); break;
      case 60: if (num() === 1) e.hidden = true; break;
      case 67: if (num() === 1) e.paper = true; break;
      case 230: if (num() < 0) e.flip = true; break;
      case 70: if (t === 'DIMENSION' || t === 'LWPOLYLINE' || t === 'POLYLINE' || t === 'VERTEX') e.flags = num(); break;
      case 1: if (t === 'TEXT' || t === 'MTEXT' || t === 'DIMENSION' || t === 'ATTRIB') e.s = (e.s || '') + raw(); break;
      case 3: if (t === 'MTEXT') e.s = (e.s || '') + raw(); break;
      case 2: if (t === 'INSERT') e.name = intern(raw()); else if (t === 'BLOCK') e.name = raw(); else if (t === 'ATTRIB') e.tag = raw(); break;
      case 10: if (t === 'LWPOLYLINE') { e.pts.push([num(), 0]); e.bulges.push(0); } else e.x = num(); break;
      case 20: if (t === 'LWPOLYLINE') e.pts[e.pts.length - 1][1] = num(); else e.y = num(); break;
      case 11: if (t === 'MTEXT') e.dx = num(); else if (t === 'LINE' || t === 'TEXT') e.x2 = num(); break;
      case 21: if (t === 'MTEXT') e.dy = num(); else if (t === 'LINE' || t === 'TEXT') e.y2 = num(); break;
      case 13: e.x3 = num(); break; case 23: e.y3 = num(); break;
      case 14: e.x4 = num(); break; case 24: e.y4 = num(); break;
      case 40: if (t !== 'LWPOLYLINE') e.r = num(); break;
      case 41: e.sx = num(); break;
      case 42: if (t === 'LWPOLYLINE') e.bulges[e.bulges.length - 1] = num(); else if (t === 'VERTEX') e.bulge = num(); else e.sy = num(); break;
      case 44: e.dcol = num(); break; case 45: e.drow = num(); break;
      case 71: e.g71 = num(); break;
      case 50: e.a0 = num(); break;
      case 51: e.a1 = num(); break;
      default:
    }
    if (t === 'INSERT') { if (code === 70) e.cols = num(); if (code === 71) e.rows = num(); }
  }
  flush();
  return doc;
}

const ID = [1, 0, 0, 1, 0, 0]; // a b c d tx ty : x' = a x + c y + tx, y' = b x + d y + ty
const mul = (m, k) => [m[0] * k[0] + m[2] * k[1], m[1] * k[0] + m[3] * k[1], m[0] * k[2] + m[2] * k[3], m[1] * k[2] + m[3] * k[3], m[0] * k[4] + m[2] * k[5] + m[4], m[1] * k[4] + m[3] * k[5] + m[5]];
const rad = Math.PI / 180;

export function flatten(doc, { skipHiddenLayers = true, maxDepth = 12, dedupe = true } = {}) {
  const prims = [], inserts = [], duplicates = [], missing = new Set(), gizli = {};
  const seenTop = new Map();
  const off = (l) => skipHiddenLayers && doc.layers.get(l)?.off;
  const walk = (ents, m0, src, parentLayer, depth) => {
    for (const e of ents) {
      const layer = e.layer === '0' && parentLayer ? parentLayer : e.layer;
      if (off(e.layer)) { gizli[e.layer] = (gizli[e.layer] || 0) + 1; continue; }
      const m = e.flip ? mul(m0, [-1, 0, 0, 1, 0, 0]) : m0;
      const det = m[0] * m[3] - m[1] * m[2], k = Math.sqrt(Math.abs(det)) || 1;
      const X = (x, y) => m[0] * x + m[2] * y + m[4], Y = (x, y) => m[1] * x + m[3] * y + m[5];
      const ang = (d) => { const c = Math.cos(d * rad), s = Math.sin(d * rad); return (Math.atan2(m[1] * c + m[3] * s, m[0] * c + m[2] * s) / rad + 360) % 360; };
      switch (e.type) {
        // LINE ve MTEXT/DIMENSION noktaları WCS'dedir; ayna (flip) uygulanmaz
        case 'LINE': { const a = m0; prims.push({ t: 'L', layer, x1: a[0] * e.x + a[2] * e.y + a[4], y1: a[1] * e.x + a[3] * e.y + a[5], x2: a[0] * e.x2 + a[2] * e.y2 + a[4], y2: a[1] * e.x2 + a[3] * e.y2 + a[5], src }); break; }
        case 'LWPOLYLINE': case 'POLYLINE':
          if (e.pts.length > 1) prims.push({ t: 'P', layer, pts: e.pts.map(([x, y]) => [X(x, y), Y(x, y)]), bulges: e.bulges.some((b) => b) ? e.bulges.map((b) => (det < 0 ? -b : b)) : null, closed: e.closed, src });
          break;
        case 'CIRCLE': prims.push({ t: 'C', layer, x: X(e.x, e.y), y: Y(e.x, e.y), r: e.r * k, src }); break;
        case 'ARC': { let a0 = ang(e.a0 || 0), a1 = ang(e.a1 || 0); if (det < 0) [a0, a1] = [a1, a0]; prims.push({ t: 'A', layer, x: X(e.x, e.y), y: Y(e.x, e.y), r: e.r * k, a0, a1, src }); break; }
        case 'TEXT': { const s = cleanText(e.s || ''); if (s) prims.push({ t: 'T', layer, x: X(e.x, e.y), y: Y(e.x, e.y), s, h: (e.r || 0) * k, rot: ang(e.a0 || 0), src }); break; }
        case 'MTEXT': { const s = cleanMText(e.s || ''); const r = e.dx !== undefined ? Math.atan2(e.dy || 0, e.dx) / rad : e.a0 || 0; const a = m0; if (s) prims.push({ t: 'T', layer, x: a[0] * e.x + a[2] * e.y + a[4], y: a[1] * e.x + a[3] * e.y + a[5], s, h: (e.r || 0) * k, rot: ang(r), src }); break; }
        case 'DIMENSION': {
          const a = m0, px = (x, y) => a[0] * x + a[2] * y + a[4], py = (x, y) => a[1] * x + a[3] * y + a[5];
          if (e.x3 === undefined || e.x4 === undefined) break;
          prims.push({ t: 'D', layer, val: e.sy !== undefined ? e.sy * k : null, text: cleanMText(e.s || ''), x1: px(e.x3, e.y3), y1: py(e.x3, e.y3), x2: px(e.x4, e.y4), y2: py(e.x4, e.y4), rot: ang(e.a0 || 0), src }); break;
        }
        case 'INSERT': {
          const b = doc.blocks.get(e.name);
          if (!b) { missing.add(e.name); break; }
          if (depth >= maxDepth) break;
          const sx = e.sx ?? 1, sy = e.sy ?? 1, r = (e.a0 || 0) * rad, c = Math.cos(r), s = Math.sin(r);
          if (depth === 0 && dedupe) {
            // Aynı büyük blok (pafta) model uzayına birden çok kez konmuşsa yalnız ilki okunur
            if (b.ents.length >= 150 && !/^\*/.test(e.name)) {
              const key = [e.name, sx.toFixed(4), sy.toFixed(4), Math.round(e.a0 || 0)].join('|');
              if (seenTop.has(key)) { duplicates.push({ name: e.name, x: X(e.x, e.y), y: Y(e.x, e.y), count: b.ents.length }); break; }
              seenTop.set(key, 1);
            }
          }
          const cols = Math.max(1, e.cols || 1), rows = Math.max(1, e.rows || 1);
          for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) {
            const ox = i * (e.dcol || 0), oy = j * (e.drow || 0);
            const k1 = [c * sx, s * sx, -s * sy, c * sy, e.x + c * ox - s * oy, e.y + s * ox + c * oy];
            const mm = mul(mul(m, k1), [1, 0, 0, 1, -b.x, -b.y]);
            inserts.push({ name: e.name, layer, x: X(e.x + ox, e.y + oy), y: Y(e.x + ox, e.y + oy), rot: ang(e.a0 || 0), sx: sx * k, sy: sy * k, mirrored: (sx * sy < 0) !== (det < 0), attribs: e.attribs || [], src });
            walk(b.ents, mm, src ? src + '/' + e.name : e.name, layer, depth + 1);
          }
          for (const [, v] of e.attribs || []) if (v) prims.push({ t: 'T', layer, x: X(e.x, e.y), y: Y(e.x, e.y), s: cleanText(v), h: 0, rot: 0, src: (src ? src + '/' : '') + e.name });
          break;
        }
        default:
      }
    }
  };
  walk(doc.ents, ID, '', null, 0);
  // Üst üste birebir aynı çizilmiş nesne (çizimde sık görülen kopya) bir kez sayılır
  const gorulen = new Set(), tek = []; let ustUste = 0;
  const f3 = (v) => Math.round(v * 1000);
  const ox = prims.length ? (prims[0].x ?? prims[0].x1 ?? prims[0].pts[0][0]) : 0, oy = prims.length ? (prims[0].y ?? prims[0].y1 ?? prims[0].pts[0][1]) : 0;
  for (const p of prims) {
    let k = null;
    if (p.t === 'T') k = `T${p.s}|${f3(p.x - ox)}|${f3(p.y - oy)}|${f3(p.h)}`;
    else if (p.t === 'L') { const a = f3(p.x1 - ox), b = f3(p.y1 - oy), c = f3(p.x2 - ox), d = f3(p.y2 - oy); k = a < c || (a === c && b <= d) ? `${p.layer}|${a}|${b}|${c}|${d}` : `${p.layer}|${c}|${d}|${a}|${b}`; }
    else if (p.t === 'P') k = `P${p.layer}|${p.closed}|${p.pts.map(([x, y]) => f3(x - ox) + ',' + f3(y - oy)).join(';')}`;
    if (k !== null) { if (gorulen.has(k)) { ustUste++; continue; } gorulen.add(k); }
    tek.push(p);
  }
  return { prims: tek, ustUste, inserts, duplicates, missing: [...missing], insunits: doc.insunits, okunmayan: doc.okunmayan, kagitUzayi: doc.kagit, gizliKatman: gizli };
}
