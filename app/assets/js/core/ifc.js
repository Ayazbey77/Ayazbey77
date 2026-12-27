/**
 * IFC 4.3 (ISO 16739-1) yazıcı – ISO-10303-21 metni. Kat planı modelinden: arsa, bina, katlar, mahaller, duvarlar,
 * kapı/pencere boşlukları, döşemeler, merdiven, asansör, çatı, temel. Kolonlar yazılmaz (statik projeye aittir).
 * Varlık adları Dijital Proje Yönetmeliği EK-5 şablonundadır.
 */
import { wallGraph } from './walls.js';
import { unionPolygon, stairFor } from './floorplan.js';
import { stairProfile } from './section.js';
import { entityName } from './dijital.js';
import { basementRooms } from './basement.js';

const B64 = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz_$';
/** Metin anahtarından kararlı IFC GUID: aynı model → aynı kimlik */
export function guid(key) {
  let out = '', h1 = 0x811c9dc5, h2 = 0x9e3779b9;
  for (let k = 0; k < 22; k++) {
    const s = key + '#' + k;
    for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 0x01000193) >>> 0; h2 = Math.imul(h2 + s.charCodeAt(i) + (h1 >>> 7), 0x85ebca6b) >>> 0; h2 = (h2 ^ (h2 >>> 13)) >>> 0; }
    out += B64[k === 0 ? (h1 ^ h2) & 3 : ((h1 >>> 5) ^ h2) & 63];
  }
  return out;
}
/** STEP metin kaçışı: Türkçe karakterler \X2\ ile */
const S = (t) => (t === null || t === undefined ? '$' : `'${String(t).replace(/\\/g, '\\\\').replace(/'/g, "''").replace(/[^\x20-\x7e]/g, (c) => `\\X2\\${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0')}\\X0\\`)}'`);
const N = (v) => { const s = (Math.round(v * 1e5) / 1e5).toString(); return /[.e]/.test(s) ? s : s + '.'; };

/** m: technicalModel; info: {project, place, architect, date, parcel:[[x,y]], origin, angle, numbers} */
export function buildIfc(m, info) {
  const L = []; let id = 0;
  const add = (t) => { L.push(`#${++id}=${t};`); return '#' + id; };
  const list = (a) => `(${a.join(',')})`;
  const pt = (...p) => add(`IFCCARTESIANPOINT((${p.map(N).join(',')}))`), dir = (...p) => add(`IFCDIRECTION((${p.map(N).join(',')}))`);
  const person = add(`IFCPERSON($,${S(info.architect || 'Belirtilmedi')},$,$,$,$,$,$)`), org = add(`IFCORGANIZATION($,'AYAZ STUDIO',$,$,$)`);
  const pao = add(`IFCPERSONANDORGANIZATION(${person},${org},$)`), app = add(`IFCAPPLICATION(${org},'0.4','AYAZ STUDIO','AYAZSTUDIO')`);
  const own = add(`IFCOWNERHISTORY(${pao},${app},$,.ADDED.,$,$,$,${Math.floor(new Date(info.date || Date.now()).getTime() / 1000)})`);
  const O = pt(0, 0, 0), Z = dir(0, 0, 1), Xd = dir(1, 0, 0);
  const world = add(`IFCAXIS2PLACEMENT3D(${O},${Z},${Xd})`), ctx = add(`IFCGEOMETRICREPRESENTATIONCONTEXT($,'Model',3,1.E-05,${world},$)`), body = add(`IFCGEOMETRICREPRESENTATIONSUBCONTEXT('Body','Model',*,*,*,*,${ctx},$,.MODEL_VIEW.,$)`);
  const units = add(`IFCUNITASSIGNMENT((${add('IFCSIUNIT(*,.LENGTHUNIT.,$,.METRE.)')},${add('IFCSIUNIT(*,.AREAUNIT.,$,.SQUARE_METRE.)')},${add('IFCSIUNIT(*,.VOLUMEUNIT.,$,.CUBIC_METRE.)')},${add('IFCSIUNIT(*,.PLANEANGLEUNIT.,$,.RADIAN.)')}))`);
  const project = add(`IFCPROJECT(${S(guid('project'))},${own},${S(info.project)},$,$,$,$,(${ctx}),${units})`);

  const place = (rel, x, y, z, ang = 0) => add(`IFCLOCALPLACEMENT(${rel || '$'},${add(`IFCAXIS2PLACEMENT3D(${pt(x, y, z)},${Z},${ang ? dir(Math.cos(ang), Math.sin(ang), 0) : Xd})`)})`);
  const poly2 = (ps) => { const q = ps.map((p) => pt(p[0], p[1])); return add(`IFCPOLYLINE(${list([...q, q[0]])})`); };
  const profile = (ps, holes = []) => (holes.length ? add(`IFCARBITRARYPROFILEDEFWITHVOIDS(.AREA.,$,${poly2(ps)},${list(holes.map(poly2))})`) : add(`IFCARBITRARYCLOSEDPROFILEDEF(.AREA.,$,${poly2(ps)})`));
  const rect = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
  const at = (z) => add(`IFCAXIS2PLACEMENT3D(${z ? pt(0, 0, z) : O},$,$)`);
  const extrude = (ps, h, z = 0, holes = []) => add(`IFCEXTRUDEDAREASOLID(${profile(ps, holes)},${at(z)},${Z},${N(h)})`);
  const shape = (solids, type = 'SweptSolid') => add(`IFCPRODUCTDEFINITIONSHAPE($,$,(${add(`IFCSHAPEREPRESENTATION(${body},'Body','${type}',${list(solids)})`)}))`);
  const colors = {};
  const paint = (solids, name, [r, g, b], tr = 0) => { if (!colors[name]) colors[name] = add(`IFCSURFACESTYLE(${S(name)},.BOTH.,(${add(`IFCSURFACESTYLESHADING(${add(`IFCCOLOURRGB($,${N(r)},${N(g)},${N(b)})`)},${N(tr)})`)}))`); for (const s of solids) add(`IFCSTYLEDITEM(${s},(${colors[name]}),$)`); };
  const mats = {}, matOf = (el, name) => { (mats[name] = mats[name] || []).push(el); };
  const pset = (el, name, props) => { const ps = props.filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => add(`IFCPROPERTYSINGLEVALUE(${S(k)},$,${typeof v === 'boolean' ? `IFCBOOLEAN(.${v ? 'T' : 'F'}.)` : typeof v === 'number' ? `IFCREAL(${N(v)})` : `IFCLABEL(${S(v)})`},$)`)); add(`IFCRELDEFINESBYPROPERTIES(${S(guid('rp' + name + el))},${own},$,$,(${el}),${add(`IFCPROPERTYSET(${S(guid('ps' + name + el))},${own},${S(name)},$,${list(ps)})`)})`); };
  const qty = (el, name, qs) => add(`IFCRELDEFINESBYPROPERTIES(${S(guid('rq' + name + el))},${own},$,$,(${el}),${add(`IFCELEMENTQUANTITY(${S(guid('q' + name + el))},${own},${S(name)},$,$,${list(qs.map(([t, k, v]) => add(`IFCQUANTITY${t}(${S(k)},$,$,${N(v)},$)`)))})`)})`);

  const sitePl = place(null, 0, 0, 0);
  const siteShape = info.parcel && info.parcel.length > 2 ? shape([extrude(info.parcel, 0.05, -0.05)]) : '$';
  const site = add(`IFCSITE(${S(guid('site'))},${own},${S(entityName('IfcSite', 'PARSEL', info.place))},$,$,${sitePl},${siteShape},$,.ELEMENT.,$,$,0.,$,$)`);
  const bPl = place(sitePl, info.origin[0], info.origin[1], 0, info.angle);
  const building = add(`IFCBUILDING(${S(guid('building'))},${own},${S(entityName('IfcBuilding', 'BLOK_00'))},$,$,${bPl},$,$,.ELEMENT.,0.,$,$)`);
  const aggr = (k, a, bs) => bs.length && add(`IFCRELAGGREGATES(${S(guid('agg' + k))},${own},$,$,${a},${list(bs)})`);
  aggr('p', project, [site]); aggr('s', site, [building]);

  const { rules, W, D, core } = m, slab = rules.get('qty.slabThickness');
  const storeys = [], count = { walls: 0, doors: 0, windows: 0, spaces: 0, slabs: 0 };
  const storey = (key, name, z) => { const pl = place(bPl, 0, 0, z), s = add(`IFCBUILDINGSTOREY(${S(guid('st' + key))},${own},${S(entityName('IfcBuildingStorey', name))},$,$,${pl},$,${S(name)},.ELEMENT.,${N(z)})`); storeys.push(s); return { s, pl, z, el: [], sp: [] }; };
  const contain = (st, key) => { if (st.el.length) add(`IFCRELCONTAINEDINSPATIALSTRUCTURE(${S(guid('c' + key))},${own},$,$,${list(st.el)},${st.s})`); aggr('sp' + key, st.s, st.sp); };

  // Temel
  const BP = m.basement && m.basement.ok ? m.basement : null, bo = BP ? BP.levels[BP.levels.length - 1].outline : [0, 0, W, D], bb = [Math.min(0, bo[0]) - 0.5, Math.min(0, bo[1]) - 0.5, Math.max(W, bo[2]) + 0.5, Math.max(D, bo[3]) + 0.5];
  const f0 = storey('temel', 'Temel', m.levels.low);
  { const so = extrude(rect(bb), m.levels.raft, -m.levels.raft); paint([so], 'Beton', [0.62, 0.62, 0.6]); const e = add(`IFCFOOTING(${S(guid('raft'))},${own},${S(entityName('IfcFooting', 'RADYE', `${m.levels.raft * 100}cm`))},$,$,${place(f0.pl, 0, 0, 0)},${shape([so])},'TML01',.PAD_FOOTING.)`); f0.el.push(e); matOf(e, 'Betonarme'); contain(f0, 'temel'); }
  function stairAt(p, k, K, st, hh) {
    const rot = core.stairD > core.stairW + 0.2 && p.rect[2] - p.rect[0] > p.rect[3] - p.rect[1] + 0.2, a = rot ? 0 : 1, q = p.rect, t = 0.25, fw = core.flightWidth;
    const sf = stairFor(core, hh), pr = stairProfile({ a: q[a], b: q[a + 2], z: 0, h: hh, floor: 0 }, core, false);
    const flight = (ps, from) => { // profil (s,z) düzleminde, genişlik yönünde uzatılır
      const e0 = ps[ps.length - 1], b0 = ps[0], pol = [...ps, [e0[0], e0[1] - 0.25], [b0[0], b0[1] - 0.05]];
      const pos = rot ? add(`IFCAXIS2PLACEMENT3D(${pt(0, q[1] + from + fw, 0)},${dir(0, -1, 0)},${Xd})`) : add(`IFCAXIS2PLACEMENT3D(${pt(q[0] + from, 0, 0)},${Xd},${dir(0, 1, 0)})`);
      return add(`IFCEXTRUDEDAREASOLID(${profile(pol)},${pos},${Z},${N(fw)})`);
    };
    const lr = rot ? [pr.landing.a, q[1] + t, pr.landing.b, q[3] - t] : [q[0] + t, pr.landing.a, q[2] - t, pr.landing.b];
    const so = [flight(pr.cut, t), flight(pr.beyond, core.stairW - t - fw), extrude(rect(lr), 0.15, pr.landing.z - 0.15)]; paint(so, 'Beton', [0.62, 0.62, 0.6]);
    const e = add(`IFCSTAIR(${S(guid(K + 'stair' + k))},${own},${S(entityName('IfcStair', `${sf.risers}x${(sf.riserHeight * 100).toFixed(1)}`, `${core.tread * 100}cm`))},$,$,${place(st.pl, 0, 0, 0)},${shape(so)},${S(K + '-M' + (k + 1))},.HALF_TURN_STAIR.)`);
    st.el.push(e); matOf(e, 'Betonarme'); pset(e, 'Pset_StairCommon', [['RiserHeight', sf.riserHeight], ['NumberOfRiser', sf.risers], ['TreadLength', core.tread]]);
  }
  // Bodrum planı: perde, hacimler, rampa, merdiven
  function basementStorey(l, b, st) {
    const K = b.key, last = l === BP.levels[BP.levels.length - 1], o0 = () => place(st.pl, 0, 0, 0), grey = [0.62, 0.62, 0.6], holes = BP.coreParts.filter((p) => ['stair', 'elevator', 'shaft'].includes(p.kind)).map((p) => rect([p.rect[0] + 0.125, p.rect[1] + 0.125, p.rect[2] - 0.125, p.rect[3] - 0.125]));
    const wall = (key, nm, outer, inner, h, conc) => { const so = extrude(outer, h, 0, [inner]); paint([so], conc ? 'Beton' : 'Ic duvar', conc ? grey : [0.97, 0.97, 0.96]); const e = add(`IFCWALL(${S(guid(K + key))},${own},${S(entityName('IfcWall', nm))},$,$,${o0()},${shape([so])},${S(K + '-' + key)},.${conc ? 'SHEAR' : 'PARTITIONING'}.)`); st.el.push(e); count.walls++; matOf(e, conc ? 'Betonarme' : 'Tuğla'); return e; };
    const hole = (e, key, r, h, label) => { const op = add(`IFCOPENINGELEMENT(${S(guid(K + key))},${own},${S(entityName('IfcOpeningElement', label))},$,$,${o0()},${shape([extrude(rect(r), h)])},$,.OPENING.)`); add(`IFCRELVOIDSELEMENT(${S(guid(K + key + 'v'))},${own},$,$,${e},${op})`); return op; };
    const doorIn = (e, key, d, t, label) => { const x = Math.abs(d.a[1] - d.b[1]) < 0.01, w = Math.hypot(d.b[0] - d.a[0], d.b[1] - d.a[1]), r = x ? [d.a[0], d.a[1] - t - 0.05, d.b[0], d.a[1] + t + 0.05] : [d.a[0] - t - 0.05, d.a[1], d.a[0] + t + 0.05, d.b[1]], op = hole(e, key, r, 2.1, 'KAPI'), so = extrude(rect(x ? [d.a[0], d.a[1] - 0.025, d.b[0], d.a[1] + 0.025] : [d.a[0] - 0.025, d.a[1], d.a[0] + 0.025, d.b[1]]), 2.1); paint([so], 'Kapi', [0.55, 0.38, 0.22]); const f = add(`IFCDOOR(${S(guid(K + key + 'f'))},${own},${S(entityName('IfcDoor', `${Math.round(w * 100)}x210`))},$,${S(label)},${o0()},${shape([so])},${S(K + key)},2.1,${N(w)},.DOOR.,.SINGLE_SWING_LEFT.,$)`); add(`IFCRELFILLSELEMENT(${S(guid(K + key + 'r'))},${own},$,$,${op},${f})`); st.el.push(f); count.doors++; };
    const inset = (r, t) => rect([r[0] + t, r[1] + t, r[2] - t, r[3] - t]), hw = b.h - slab, sub = m.levels.list.find((x) => x.floor === 0).z, hg = l.index === 1 && (l.area > W * D + 1) ? Math.min(hw, Math.min(0, sub) - rules.get('basement.soil') - rules.get('basement.gardenSlab') - b.z) : hw;
    const pe = wall('perde', 'BODRUM_PERDE', l.poly, l.inner, hg, true);
    if (l.ramp) { const q = l.ramp.rect; hole(pe, 'giris', [q[0] + (l.ramp.side === 'left' ? 0.3 : 0), l.outline[1] - 0.1, q[2] - (l.ramp.side === 'right' ? 0.3 : 0), Math.max(l.outline[1] + 0.4, Math.min(q[3], l.outline[1] + 0.6))], hg + 0.1, 'RAMPA'); }
    if (!last) { const so = extrude(l.poly, slab, -slab, holes); paint([so], 'Beton', grey); const e = add(`IFCSLAB(${S(guid(K + 'slab'))},${own},${S(entityName('IfcSlab', 'BODRUM'))},$,$,${o0()},${shape([so])},${S(K + '-D')},.FLOOR.)`); st.el.push(e); matOf(e, 'Betonarme'); count.slabs++; }
    for (const r of l.rooms) { const t = r.kind === 'siginak' ? 0.3 : 0.1, e = wall('w' + r.kind, r.kind === 'siginak' ? 'SIGINAK' : 'TEKNIK', rect(r.rect), inset(r.rect, t), hg, r.kind === 'siginak'); if (r.door) doorIn(e, 'k' + r.kind, r.door, t, r.label + ' kapısı'); if (r.door2) doorIn(e, 'k2' + r.kind, r.door2, t, r.label + ' 2. çıkış'); }
    { const e = wall('whol', 'HOL', rect(BP.lobby), inset(BP.lobby, 0.1), hw, false); if (l.lobbyDoor) doorIn(e, 'khol', l.lobbyDoor, 0.1, 'Yangın kapısı'); }
    for (const r of basementRooms(l, BP)) if (!['siginak-ic', 'rampa'].includes(r.kind)) { const e = add(`IFCSPACE(${S(guid(K + 'sp' + r.id))},${own},${S(entityName('IfcSpace', info.numbers[`${-l.index}|ortak|${r.id}`], r.label))},$,$,${o0()},${shape(r.rects.map((q) => extrude(rect(q), Math.min(hg, 2.4))))},${S(r.label)},.ELEMENT.,.${r.kind === 'otopark' ? 'PARKING' : 'INTERNAL'}.,$)`); st.sp.push(e); count.spaces++; qty(e, 'Qto_SpaceBaseQuantities', [['AREA', 'NetFloorArea', r.net], ['LENGTH', 'Height', Math.min(hg, 2.4)]]); }
    const ramp = (key, q, z0, z1, dirY, side) => { // eğimli plak: (y,z) düzleminde profil, x boyunca uzatılır
      const ps = dirY > 0 ? [[q[1], z0], [q[3], z1], [q[3], z1 - 0.2], [q[1], z0 - 0.2]] : [[q[3], z0], [q[1], z1], [q[1], z1 - 0.2], [q[3], z0 - 0.2]], x0 = q[0] + (side === 'left' ? 0.25 : 0), pos = add(`IFCAXIS2PLACEMENT3D(${pt(x0, 0, 0)},${Xd},${dir(0, 1, 0)})`), so = add(`IFCEXTRUDEDAREASOLID(${profile(ps)},${pos},${Z},${N(q[2] - q[0] - 0.25)})`); paint([so], 'Beton', grey);
      const e = add(`IFCRAMP(${S(guid(K + key))},${own},${S(entityName('IfcRamp', 'OTOPARK'))},$,$,${o0()},${shape([so])},${S(K + '-R')},.STRAIGHT_RUN_RAMP.)`); st.el.push(e); matOf(e, 'Betonarme'); };
    ramp('ramp', l.inRamp.rect, l.inRamp.z0 - b.z, 0, l.inRamp.dir, l.inRamp.side);
    if (l.index === 1) { const G0 = [...[[l.outline[0], l.outline[1], Math.min(0, l.outline[0]) ? 0 : l.outline[0], l.outline[3]], [W, l.outline[1], l.outline[2], l.outline[3]], [0, D, W, l.outline[3]], [0, l.outline[1], W, 0]]].filter((q) => q[2] - q[0] > 0.05 && q[3] - q[1] > 0.05).map((q) => { const R = l.ramp.rect; return q[0] < R[2] - 0.05 && q[2] > R[0] + 0.05 && q[1] < R[3] ? [q[0], Math.min(q[3], R[3]), q[2], q[3]] : q; }).filter((q) => q[3] - q[1] > 0.05); if (G0.length) { const sos = G0.map((q) => extrude(rect(q), rules.get('basement.gardenSlab'), hg)); paint(sos, 'Beton', grey); const e = add(`IFCSLAB(${S(guid(K + 'bahce'))},${own},${S(entityName('IfcSlab', 'BAHCE_ALTI_TAVAN'))},$,$,${o0()},${shape(sos)},${S(K + '-BD')},.ROOF.)`); st.el.push(e); matOf(e, 'Betonarme'); count.slabs++; } }
    BP.coreParts.forEach((p, k) => p.kind === 'stair' && stairAt(p, k, K, st, b.h));
  }
  // Bodrumlar: dış perde ve döşeme
  for (const b of m.levels.list.filter((x) => x.floor !== null && x.floor < 0)) {
    const st = storey(b.key, b.name, b.z), t = rules.get('qty.basementWall');
    if (BP) { basementStorey(BP.levels[-b.floor - 1], b, st); contain(st, b.key); continue; }
    const so = extrude(rect([0, 0, W, D]), b.h - slab, 0, [rect([t, t, W - t, D - t])]); paint([so], 'Beton', [0.62, 0.62, 0.6]);
    const e = add(`IFCWALL(${S(guid('bw' + b.key))},${own},${S(entityName('IfcWall', 'BODRUM_PERDE', `${t * 100}cm`))},$,$,${place(st.pl, 0, 0, 0)},${shape([so])},${S(b.key)},.SHEAR.)`); st.el.push(e); matOf(e, 'Betonarme');
    const sp = extrude(rect([t, t, W - t, D - t]), b.h - slab); st.sp.push(add(`IFCSPACE(${S(guid('bs' + b.key))},${own},${S(entityName('IfcSpace', 'BODRUM'))},$,$,${place(st.pl, 0, 0, 0)},${shape([sp])},${S('Bodrum (otopark, sığınak, teknik)')},.ELEMENT.,.INTERNAL.,$)`));
    contain(st, b.key);
  }

  m.floors.forEach((f, i) => {
    const lv = m.levels.list.find((x) => x.floor === i), st = storey('k' + i, f.name, lv.z), h = lv.h - slab, rooms = m.roomsOf(i), K = 'k' + i;
    // Döşeme (merdiven/asansör boşluklu)
    const holes = i === 0 && !BP ? [] : f.coreParts.filter((p) => ['stair', 'elevator', 'shaft'].includes(p.kind)).map((p) => [p.rect[0] + 0.125, p.rect[1] + 0.125, p.rect[2] - 0.125, p.rect[3] - 0.125]);
    const slabs = [extrude(rect([0, 0, W, D]), slab, -slab, holes.map(rect))];
    for (const [no, res] of Object.entries(rooms)) if (res && res.ok) for (const r of res.rooms) if (r.outside) slabs.push(extrude(rect(r.rect), slab, -slab));
    slabs.forEach((so, k) => { paint([so], 'Beton', [0.62, 0.62, 0.6]); const e = add(`IFCSLAB(${S(guid(`${K}slab${k}`))},${own},${S(entityName('IfcSlab', k ? 'BALKON' : 'KAT', `${slab * 100}cm`))},$,$,${place(st.pl, 0, 0, 0)},${shape([so])},${S(`${K}-D${k}`)},.FLOOR.)`); st.el.push(e); matOf(e, 'Betonarme'); count.slabs++; });
    // Mahaller
    const space = (key, no, label, polys, net, ext, unit) => {
      const e = add(`IFCSPACE(${S(guid(K + 'sp' + key))},${own},${S(entityName('IfcSpace', no, label))},$,$,${place(st.pl, 0, 0, 0)},${shape(polys.map((p) => extrude(p, h)))},${S(label)},.ELEMENT.,.${ext ? 'EXTERNAL' : 'INTERNAL'}.,$)`);
      st.sp.push(e); count.spaces++; qty(e, 'Qto_SpaceBaseQuantities', [['AREA', 'NetFloorArea', net], ['LENGTH', 'Height', h]]); pset(e, 'Pset_SpaceCommon', [['Reference', no], ['IsExternal', !!ext]]); if (unit) pset(e, 'TREpys_Mahal', [['BagimsizBolumNo', unit]]);
    };
    const union = (ps) => { const u = ps.length > 1 ? unionPolygon(ps) : null; return u ? [u] : ps.map(rect); };
    f.circulation.forEach((c, k) => space('ortak' + k, info.numbers[`${i}|ortak|${k}`], c.label, [rect(c.rect)], (c.rect[2] - c.rect[0]) * (c.rect[3] - c.rect[1])));
    for (const u of f.units) {
      const res = rooms[u.no];
      if (res && res.ok) for (const r of res.rooms) space(u.no + r.id, info.numbers[`${i}|${u.no}|${r.id}`], r.label, union(r.pieces), r.net, r.outside, u.no);
      else space(String(u.no), info.numbers[`${i}|${u.no}|*`], u.commercial ? 'Dükkan' : 'Daire', union(u.pieces), u.net, false, u.no);
    }
    // Duvarlar, boşluklar, doğramalar
    const NAME = { dis: 'DIS', komsu: 'KOMSU', cekirdek: 'CEKIRDEK', daire: 'DAIRE_ARASI', bolme: 'BOLME' };
    wallGraph(f, rooms, rules).forEach((w, k) => {
      const len = w.hi - w.lo, x = w.axis === 'x';
      const c0 = w.out === 1 ? w.pos - w.t : w.out === -1 ? w.pos : w.pos - w.t / 2;
      const r = x ? [c0, w.lo, c0 + w.t, w.hi] : [w.lo, c0, w.hi, c0 + w.t];
      const pl = place(st.pl, r[0], r[1], 0), so = extrude(rect([0, 0, r[2] - r[0], r[3] - r[1]]), h);
      const ext = w.kind === 'dis' || w.kind === 'komsu', conc = w.kind === 'cekirdek';
      paint([so], ext ? 'Dis duvar' : conc ? 'Beton' : 'Ic duvar', ext ? [0.93, 0.91, 0.86] : conc ? [0.62, 0.62, 0.6] : [0.97, 0.97, 0.96]);
      const e = add(`IFCWALL(${S(guid(`${K}w${w.axis}${w.pos.toFixed(2)}${w.lo.toFixed(2)}`))},${own},${S(entityName('IfcWall', NAME[w.kind], `${w.t * 100}cm`))},$,$,${pl},${shape([so])},${S(`${K}-W${k + 1}`)},.${conc ? 'SHEAR' : ext ? 'SOLIDWALL' : 'PARTITIONING'}.)`);
      st.el.push(e); count.walls++; matOf(e, conc ? 'Betonarme' : ext ? 'Gazbeton 25 cm' : 'Tuğla');
      pset(e, 'Pset_WallCommon', [['Reference', NAME[w.kind]], ['IsExternal', ext], ['LoadBearing', conc]]); qty(e, 'Qto_WallBaseQuantities', [['LENGTH', 'Length', len], ['LENGTH', 'Width', w.t], ['LENGTH', 'Height', h]]);
      w.openings.forEach((o, j) => {
        const ow = o.hi - o.lo, oh = Math.min(o.z1, h - 0.02) - o.z0, s0 = o.lo - w.lo;
        const box = (t) => (x ? [-t, 0, w.t + t, ow] : [0, -t, ow, w.t + t]), opl = place(pl, x ? 0 : s0, x ? s0 : 0, o.z0), key = `${K}o${k}_${j}`;
        const op = add(`IFCOPENINGELEMENT(${S(guid(key))},${own},${S(entityName('IfcOpeningElement', o.kind === 'door' ? 'KAPI' : 'PENCERE'))},$,$,${opl},${shape([extrude(rect(box(0.05)), oh)])},$,.OPENING.)`);
        add(`IFCRELVOIDSELEMENT(${S(guid(key + 'v'))},${own},$,$,${e},${op})`);
        const q = 0.05, m0 = w.t / 2 - q / 2, panel = extrude(rect(x ? [m0, 0, m0 + q, ow] : [0, m0, ow, m0 + q]), oh);
        const door = o.kind === 'door'; paint([panel], door ? 'Kapi' : 'Cam', door ? [0.55, 0.38, 0.22] : [0.62, 0.78, 0.9], door ? 0 : 0.5);
        const fl = add(`${door ? 'IFCDOOR' : 'IFCWINDOW'}(${S(guid(key + 'f'))},${own},${S(entityName(door ? 'IfcDoor' : 'IfcWindow', `${Math.round(ow * 100)}x${Math.round(oh * 100)}`))},$,${S(o.label)},${place(opl, 0, 0, 0)},${shape([panel])},${S(key)},${N(oh)},${N(ow)},.${door ? 'DOOR' : 'WINDOW'}.,.${door ? 'SINGLE_SWING_LEFT' : ow > 1.2 ? 'DOUBLE_PANEL_VERTICAL' : 'SINGLE_PANEL'}.,$)`);
        add(`IFCRELFILLSELEMENT(${S(guid(key + 'r'))},${own},$,$,${op},${fl})`); st.el.push(fl); count[door ? 'doors' : 'windows']++;
      });
    });
    // Merdiven ve asansör
    f.coreParts.forEach((p, k) => {
      if (p.kind === 'elevator') { const so = extrude(rect([p.rect[0] + 0.35, p.rect[1] + 0.35, p.rect[2] - 0.35, p.rect[3] - 0.35]), 2.2); if (i === 0) { const e = add(`IFCTRANSPORTELEMENT(${S(guid(K + 'lift' + k))},${own},${S(entityName('IfcTransportElement', 'ASANSOR'))},$,$,${place(st.pl, 0, 0, 0)},${shape([so])},'ASN01',.ELEVATOR.)`); st.el.push(e); } }
      if (p.kind === 'stair' && i < m.floors.length - 1) stairAt(p, k, K, st, lv.h);
    });
    contain(st, K);
  });
  // Çatı
  const top = storey('cati', 'Çatı', m.levels.top);
  { const so = extrude(rect([0, 0, W, D]), slab, -slab); paint([so], 'Beton', [0.62, 0.62, 0.6]); const e = add(`IFCSLAB(${S(guid('roofslab'))},${own},${S(entityName('IfcSlab', 'TAVAN'))},$,$,${place(top.pl, 0, 0, 0)},${shape([so])},'CD1',.ROOF.)`); top.el.push(e); matOf(e, 'Betonarme'); }
  if (m.roof.type === 'flat') { const t = 0.25, so = extrude(rect([0, 0, W, D]), rules.get('roof.parapet'), 0, [rect([t, t, W - t, D - t])]); paint([so], 'Dis duvar', [0.93, 0.91, 0.86]); top.el.push(add(`IFCWALL(${S(guid('parapet'))},${own},${S(entityName('IfcWall', 'PARAPET', '110cm'))},$,$,${place(top.pl, 0, 0, 0)},${shape([so])},'PRP',.PARAPET.)`)); } else {
    const o = 0.5, h = Math.min(W, D) / 2, rise = h * m.roof.slope, ax = W >= D, hip = m.roof.type === 'hip', e0 = hip ? h : -o;
    const V = [[-o, -o, 0], [W + o, -o, 0], [W + o, D + o, 0], [-o, D + o, 0], ...(ax ? [[e0, D / 2, rise], [W - e0, D / 2, rise]] : [[W / 2, e0, rise], [W / 2, D - e0, rise]])].map((p) => pt(...p));
    const F = ax ? [[3, 2, 1, 0], [0, 1, 5, 4], [2, 3, 4, 5], [0, 4, 3], [1, 2, 5]] : [[3, 2, 1, 0], [1, 2, 5, 4], [3, 0, 4, 5], [0, 1, 4], [2, 3, 5]];
    // Kare kütlede kırma çatı mahyası noktaya iner: tekrarlı köşe ayıklanır
    const pyr = hip && Math.abs(W - D) < 0.02;
    const faces = F.map((q) => [...new Set(q.map((k) => (pyr && k === 5 ? 4 : k)))]).filter((q) => q.length > 2).map((q) => add(`IFCFACE((${add(`IFCFACEOUTERBOUND(${add(`IFCPOLYLOOP(${list(q.map((k) => V[k]))})`)},.T.)`)}))`));
    const so = add(`IFCFACETEDBREP(${add(`IFCCLOSEDSHELL(${list(faces)})`)})`); paint([so], 'Kiremit', [0.7, 0.35, 0.23]);
    top.el.push(add(`IFCROOF(${S(guid('roof'))},${own},${S(entityName('IfcRoof', hip ? 'KIRMA' : 'BESIK'))},$,$,${place(top.pl, 0, 0, 0)},${shape([so], 'Brep')},'CATI',.${hip ? 'HIP_ROOF' : 'GABLE_ROOF'}.)`));
  }
  contain(top, 'cati');
  aggr('b', building, storeys);
  for (const [n, els] of Object.entries(mats)) add(`IFCRELASSOCIATESMATERIAL(${S(guid('mat' + n))},${own},$,$,${list(els)},${add(`IFCMATERIAL(${S(n)},$,$)`)})`);
  const stamp = new Date(info.date || Date.now()).toISOString().slice(0, 19);
  const text = `ISO-10303-21;\nHEADER;\nFILE_DESCRIPTION(('ViewDefinition [ReferenceView_V1.2]'),'2;1');\nFILE_NAME(${S(info.file || 'model.ifc')},'${stamp}',(${S(info.architect || '')}),('AYAZ STUDIO'),'AYAZ STUDIO 0.3','AYAZ STUDIO','');\nFILE_SCHEMA(('IFC4X3_ADD2'));\nENDSEC;\nDATA;\n${L.join('\n')}\nENDSEC;\nEND-ISO-10303-21;\n`;
  return { text, count };
}
