// Plan kalite taraması: node tests/quality/plan-quality.mjs  (-v ayrıntılı)
// Kalite taraması: senaryo × alternatif × kat × daire → oda kontrolleri ve plan kusurları
import { readFileSync } from 'node:fs';
import * as E from '../../app/assets/js/engine.js';
import { newProject } from '../../app/assets/js/state/store.js';
import { field } from '../../app/assets/js/core/fields.js';
import * as G from '../../app/assets/js/core/geometry.js';
E.setRulesForTests(JSON.parse(readFileSync(new URL('../../app/rules/rules-tr.json', import.meta.url), 'utf8')));
E.setCatalogForTests(JSON.parse(readFileSync(new URL('../../app/rules/furniture-tr.json', import.meta.url), 'utf8')));
const verbose = process.argv[2] === '-v';
const parcels = [[20, 30], [25, 40], [30, 30], [18, 35], [40, 25], [22, 28]];
const mixes = [['2+1', '2+1'], ['1+1', '3+1'], ['1+1', '2+1', '2+1'], ['3+1', '3+1'], ['2+1', '2+1', '2+1', '2+1'], ['1+1', '1+1', '2+1'], ['4+1']];
const stat = { units: 0, roomFail: 0, rooms: 0, noRooms: 0, depoBig: 0, overRoom: 0, extraRoom: 0, entranceDirect: 0, missFurn: 0, conflict: 0, noAlt: 0, kinds: {}, issues: {} };
for (const [w, d] of parcels) for (const mix of mixes) for (const gu of ['konut', 'ticari']) {
  const p = newProject('qa');
  p.parcel.points = G.rectangle(w, d);
  Object.assign(p.zoning, { taks: field(0.35), kaks: field(1.75), maxFloors: field(5), front: field(5), side: field(3), rear: field(3) });
  p.design.typicalMix = mix; p.design.groundUse = gu;
  const plan = E.computePlan(p);
  if (!plan.ok) { stat.noAlt++; continue; }
  for (const alt of plan.alternatives) {
    for (const fi of [0, 1]) {
      if (!alt.floors[fi] || alt.floors[fi].commercial) continue;
      const rooms = E.floorRooms(p, alt, fi);
      for (const [no, res] of Object.entries(rooms)) {
        stat.units++;
        if (!res.ok) { stat.noRooms++; if (verbose) console.log('NOROOM', w, d, mix.join(' '), alt.id, res.issues[0]); continue; }
        for (const r of res.rooms) {
          stat.rooms++;
          if (r.checks && !r.checks.ok) { stat.roomFail++; for (const t of r.checks.issues) { const k = r.kind + ': ' + t.replace(/[\d.,]+/g, '#').slice(0, 40); stat.issues[k] = (stat.issues[k] || 0) + 1; } }
          if (r.kind === 'depo' && r.area > 6) stat.depoBig++;
          const t = r.target;
          if (t && r.net > t * 1.8 && ['yatak', 'yatak2', 'mutfak', 'salon'].includes(r.kind)) { stat.overRoom++; if (verbose) console.log('OVER', w, d, mix.join(' '), alt.id, fi, r.label, r.net.toFixed(1), 'hedef', t.toFixed(1)); }
          if (r.label.startsWith('Ek oda')) stat.extraRoom++;
          stat.missFurn += (r.missing || []).length;
          stat.conflict += (r.conflicts || []).length;
        }
        if (res.issues.some((x) => x.startsWith('Daire girişi doğrudan'))) stat.entranceDirect++;
      }
    }
  }
}
console.log(JSON.stringify({ ...stat, issues: undefined }, null, 0));
console.log('Oda sorunu oranı: %' + ((stat.roomFail / stat.rooms) * 100).toFixed(1));
console.log(Object.entries(stat.issues).sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `${n}\t${k}`).join('\n'));
