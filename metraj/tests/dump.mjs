// node tests/dump.mjs dosya.dwg cikti.json  -> düzleştirilmiş çizim
import fs from 'node:fs';
import { dwgToDxf, isDwg } from '../js/core/dwg.js';
import { parseDxf, flatten } from '../js/core/dxf.js';
let b = new Uint8Array(fs.readFileSync(process.argv[2])); const t = Date.now();
if (isDwg(b)) { const r = await dwgToDxf(b); b = r.dxf; console.log('dxf', b.length, 'uyarı', r.warningCode, Date.now() - t, 'ms'); }
const doc = parseDxf(b); console.log('okundu', Date.now() - t, 'ms', doc.blocks.size, 'blok');
const f = flatten(doc); const c = {}; for (const q of f.prims) c[q.t] = (c[q.t] || 0) + 1;
console.log(c, 'insert', f.inserts.length, 'kopya', f.duplicates, 'eksik', f.missing.slice(0, 5), 'birim', f.insunits, Date.now() - t, 'ms');
if (process.argv[3]) { const w = fs.openSync(process.argv[3], 'w'); fs.writeSync(w, '{"insunits":' + f.insunits + ',"duplicates":' + JSON.stringify(f.duplicates) + ',"inserts":' + JSON.stringify(f.inserts) + ',"prims":[\n'); for (let i = 0; i < f.prims.length; i += 5000) fs.writeSync(w, (i ? ',\n' : '') + f.prims.slice(i, i + 5000).map((x) => JSON.stringify(x)).join(',\n')); fs.writeSync(w, ']}'); fs.closeSync(w); }
