/**
 * Hesaplama boru hattı: proje → imar analizi → kat planı alternatifleri (önbellekli).
 * Aynı girdiler için hesap tekrarlanmaz; sonuçlar deterministiktir.
 */
import { analyzeZoning } from './core/zoning.js';
import { planBuilding } from './core/floorplan.js';
import { createRuleSet } from './core/rules.js';
import { num, val } from './core/fields.js';
import { layoutRooms, addBalcony, applyWallEdits } from './core/rooms.js';
import { furnishRoom } from './core/furniture.js';

let baseRules = null;
let furnitureCatalog = null;
export async function loadRules(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Mevzuat parametre dosyası yüklenemedi');
  baseRules = await res.json();
  const fr = await fetch(url.replace('rules-tr.json', 'furniture-tr.json'), { cache: 'no-cache' });
  if (!fr.ok) throw new Error('Mobilya kataloğu yüklenemedi');
  furnitureCatalog = await fr.json();
  return baseRules;
}
export const getCatalog = () => furnitureCatalog;
export function setCatalogForTests(c) { furnitureCatalog = c; }
export function setRulesForTests(r) { baseRules = r; }
export const getBaseRules = () => baseRules;
export function rulesFor(project) { return createRuleSet(baseRules, project.ruleOverrides || {}, { unitTargets: (project.design && project.design.unitTargets) || {} }); }

export function zoningInput(p) {
  const z = p.zoning;
  return {
    points: p.parcel.points,
    frontEdges: p.parcel.frontEdges,
    edgeOverrides: p.parcel.edgeOverrides, edgeTypes: p.parcel.edgeTypes || {},
    docArea: num(p.parcel.docArea),
    taks: num(z.taks), kaks: num(z.kaks), maxFloors: num(z.maxFloors), hmax: num(z.hmax),
    nizam: val(z.nizam), setbacks: { front: num(z.front), side: num(z.side), rear: num(z.rear) },
    buildingType: p.buildingType, groundFloorUse: p.design.groundUse, basementCount: num(z.basementCount) || 0,
  };
}

const cache = { zKey: null, z: null, pKey: null, plan: null };

export function computeZoning(p) {
  const rules = rulesFor(p);
  const inp = zoningInput(p);
  const key = JSON.stringify([inp, p.ruleOverrides]);
  if (cache.zKey !== key) { cache.z = analyzeZoning(inp, rules); cache.zKey = key; }
  return cache.z;
}

/**
 * Bitişik / ikiz nizamda komşuya bitişik (sağır) yan cepheler. Kullanıcı yapı kurgusunda seçer;
 * seçmediyse bitişikte iki yan, ikizde sol yan sağır kabul edilir (güvenli varsayım).
 */
export function penthouseState(p) { const z = computeZoning(p); return z.ok ? penthouseInput({ ...p, design: { ...p.design, penthouse: true } }, z.results) : null; }

export function partySides(p) {
  const nz = val(p.zoning.nizam);
  const ps = p.design.party;
  if (nz === 'bitisik') return ps && ps.asked ? { left: !!ps.left, right: !!ps.right } : { left: true, right: true };
  if (nz === 'ikiz') return ps && ps.asked ? { left: !!ps.left, right: !!ps.right } : { left: true, right: false };
  return {};
}

/**
 * Çekme kat (yalnızca kullanıcı açarsa – PAİY'de genel hüküm yoktur, imar planı/plan notu izin vermelidir):
 * kalan emsal + emsal harici çekirdek kadar alan, ön cepheden en az 3 m çekilerek.
 */
function penthouseInput(p, r) {
  if (!p.design.penthouse || !r.footprint || !(r.unusedEmsal > 5)) return null;
  if (r.hmax != null && r.buildingHeight + r.typicalHeight > r.hmax + 1e-6) return null; // yençok ek kata izin vermiyor
  const W = r.footprint.width, D = r.footprint.depth;
  const target = r.unusedEmsal + (r.coreExcludedPerFloor || 0);
  const s = Math.max(3, D - target / W);
  if (D - s < 6) return null;
  return { setback: Math.round(s * 100) / 100 };
}

export function computePlan(p) {
  const z = computeZoning(p);
  if (!z.ok || !z.results.footprint) return { ok: false, errors: ['Kat planı için önce geçerli bir imar analizi ve bina oturumu gerekir.'], alternatives: [] };
  const r = z.results;
  const inp = {
    W: r.footprint.width, D: r.footprint.depth, floors: r.floors,
    groundUse: p.design.groundUse, shopCount: p.design.shopCount,
    typicalMix: p.design.typicalMix, groundMix: p.design.groundMix, floorMixes: p.design.floorMixes || null,
    blind: partySides(p),
    penthouse: penthouseInput(p, r), overhang: r.overhang || null,
    zoning: { elevatorRequired: r.elevatorRequired || r.elevatorReserve, elevatorInstalled: r.elevatorRequired, elevatorCount: r.elevatorCount, protectedHallRequired: r.protectedHallRequired, secondStairRequired: r.secondStairRequired, typicalHeight: r.typicalHeight, groundHeight: r.groundHeight },
  };
  const key = JSON.stringify([inp, p.ruleOverrides, p.design.unitTargets || null]);
  if (cache.pKey !== key) {
    const rules = rulesFor(p);
    let plan = planBuilding(inp, rules);
    if (plan.ok && furnitureCatalog) rankWithRooms(plan, rules);
    // PAİY m.34/4: zemin kat üzerinde 20'den fazla konut varsa en az 2 asansör – çekirdek buna göre yeniden kurulur
    if (plan.ok && inp.zoning.elevatorRequired && (inp.zoning.elevatorCount || 1) < 2) {
      const above = plan.alternatives[0].floors.slice(1).reduce((a, f) => a + f.units.filter((u) => !u.commercial).length, 0);
      if (above > rules.get('core.elevatorDoubleUnits')) {
        const p2 = planBuilding({ ...inp, zoning: { ...inp.zoning, elevatorCount: 2 } }, rules);
        if (p2.ok) { if (furnitureCatalog) rankWithRooms(p2, rules); p2.warnings.push(`Zemin kat üzerinde ${above} konut var (> ${rules.get('core.elevatorDoubleUnits')}): çekirdek 2 asansörlü kuruldu (PAİY m.34/4).`); plan = p2; }
      }
    }
    cache.plan = plan; cache.pKey = key; cache.rooms = new Map();
  }
  return cache.plan;
}

/**
 * Oda ve tefrişat sonuçlarını alternatif puanına katar (oda ergonomisi, ıslak hacim düzeni, tefrişat uyumu).
 * Puan = 0,7 × kat planı puanı + 0,3 × (0,5 oda + 0,25 ıslak hacim + 0,25 tefrişat).
 */
function rankWithRooms(plan, rules) {
  for (const a of plan.alternatives) {
    const f = (a.typicalIndex > 0 && a.floors[a.typicalIndex]) || a.floors.find((x, i) => i > 0 && !x.commercial) || a.floors.find((x) => !x.commercial);
    if (!f) continue;
    let rs = 0, ws = 0, placed = 0, missing = 0, n = 0, fails = 0;
    const issues = [];
    for (const u of f.units) {
      const res = unitRooms(u, f, rules, 0);
      if (!res.ok) { issues.push(`Daire ${u.no}: ${res.issues[0]}`); n++; fails++; continue; }
      rs += res.score.rooms; ws += res.score.wet; n++;
      placed += res.furn.placed; missing += res.furn.missing;
      for (const t of res.issues.slice(0, 2)) issues.push(`Daire ${u.no} – ${t}`);
    }
    // Zemin kat ve kata özel dağılımlı katlar: yalnızca oda sığma kontrolü (farklı geometri)
    const seenSig = new Set([f.units.map((u) => u.type + u.pieces.flat().join()).join('|')]);
    for (const g of a.floors) {
      if (g === f || g.commercial) continue;
      const sg = g.units.map((u) => u.type + u.pieces.flat().join()).join('|');
      if (seenSig.has(sg)) continue;
      seenSig.add(sg);
      for (const u of g.units) {
        const res = layoutRooms(u, { W: g.W, D: g.D, circulation: g.circulation.map((c) => c.rect), rules, blind: g.blind });
        if (!res.ok) { fails++; issues.push(`${g.name}, daire ${u.no}: ${res.issues[0]}`); }
      }
    }
    if (!n) continue;
    const roomS = rs / n, wetS = ws / n, furnS = placed + missing ? (placed / (placed + missing)) * 100 : 100;
    a.sub = { ...a.sub, rooms: roomS, wet: wetS, furniture: furnS };
    a.planScore = a.score;
    a.score = Math.round((0.7 * a.score + 0.3 * (0.5 * roomS + 0.25 * wetS + 0.25 * furnS)) * 100) / 100;
    // Odaları çizilemeyen daire içeren alternatif, oda planı çıkan alternatiflerin arkasına düşer
    a.roomFails = fails;
    if (fails) a.score = Math.round(a.score * Math.max(0.4, 1 - 0.25 * fails) * 100) / 100;
    a.roomIssues = issues;
  }
  plan.alternatives.sort((x, y) => (x.roomFails ? 1 : 0) - (y.roomFails ? 1 : 0) || y.score - x.score);
}

/** Bir dairenin odaları + tefrişatı (kullanıcı düzenlemeleri dahil) */
export function unitRooms(u, floor, rules, floorIndex, overrides = null, variants = null, opts = {}) {
  const res0 = layoutRooms(u, { W: floor.W, D: floor.D, circulation: floor.circulation.map((c) => c.rect), rules, blind: floor.blind });
  if (opts.walls && opts.walls.length) applyWallEdits(res0, opts.walls, { W: floor.W, D: floor.D, circulation: floor.circulation.map((c) => c.rect), rules, blind: floor.blind });
  const res = opts.balcony === false ? res0 : addBalcony(res0, { W: floor.W, D: floor.D, rules, floorIndex, blind: floor.blind, overhang: floor.overhang });
  let placed = 0, missing = 0;
  if (res.ok && furnitureCatalog) {
    let diningInKitchen = false;
    for (const r of res.rooms) {
      const fr = furnishRoom(r, furnitureCatalog, { variant: variants ? variants[r.id] || 0 : 0, overrides: overrides || null });
      r.furniture = fr.items; r.missing = fr.missing; r.conflicts = fr.conflicts;
      if (r.kind === 'mutfak' && fr.items.some((it) => it.key === 'dining4')) diningInKitchen = true;
    }
    for (const r of res.rooms) {
      if (r.kind === 'salon' && diningInKitchen) r.missing = r.missing.filter((m) => !m.startsWith('Yemek masası'));
      else if (r.kind === 'salon') r.missing = r.missing.map((m) => (m.startsWith('Yemek masası') ? 'Yemek masası' : m));
      placed += r.furniture.filter((i) => !i.deco).length; missing += r.missing.length;
    }
  }
  res.furn = { placed, missing };
  return res;
}

/** Seçili alternatifteki bir katın tüm dairelerinin odaları (önbellekli) */
export function floorRooms(p, alt, floorIndex) {
  const rules = rulesFor(p);
  const f = alt.floors[floorIndex];
  const out = {};
  for (const u of f.units) {
    if (u.commercial) continue;
    const key = unitKey(alt, floorIndex, u);
    const ov = (p.design.furniture || {})[key] || null;
    const vr = (p.design.roomVariants || {})[key] || null;
    const balcony = !(p.design.facade && p.design.facade.balcony === false);
    const walls = ((p.design.walls || {})[key]) || null;
    const ck = JSON.stringify([key, ov, vr, cache.pKey, balcony, walls]);
    if (!cache.rooms) cache.rooms = new Map();
    if (!cache.rooms.has(ck)) cache.rooms.set(ck, unitRooms(u, f, rules, floorIndex, ov, vr, { balcony, walls }));
    out[u.no] = cache.rooms.get(ck);
  }
  return out;
}
export const unitKey = (alt, floorIndex, u) => `${alt.id}|${floorIndex}|${u.no}`;

export function selectedAlternative(p) {
  const plan = computePlan(p);
  if (!plan.ok) return null;
  return plan.alternatives.find((a) => a.id === p.design.selectedAlt) || plan.alternatives[0];
}

/** Kullanıcıya gösterilecek teyit edilmemiş / çelişkili alan listesi */
export function pendingVerifications(p) {
  const out = [];
  const scan = (obj, prefix) => {
    for (const [k, f] of Object.entries(obj)) {
      if (f && typeof f === 'object' && 'src' in f && f.src === 'doc' && f.st !== 'verified') out.push({ path: prefix + '.' + k, field: f });
    }
  };
  scan(p.location, 'location'); scan(p.zoning, 'zoning');
  if (p.parcel.docArea && p.parcel.docArea.src === 'doc' && p.parcel.docArea.st !== 'verified') out.push({ path: 'parcel.docArea', field: p.parcel.docArea });
  return out;
}

import { computeQuantities, computeCost, shareScenario } from './core/quantity.js';
import { perimeter as polyPerimeter } from './core/geometry.js';

/** Seçili alternatifin yaklaşık metrajı (tüm katlar, oda bölmeleri dahil) */
export function projectQuantities(p) {
  if (p.buildingType === 'villa') return villaQuantities(p);
  const z = computeZoning(p);
  const alt = selectedAlternative(p);
  if (!z.ok || !alt) return null;
  const r = z.results;
  const rules = rulesFor(p);
  const floors = alt.floors.map((f, i) => ({
    W: f.W, D: f.D, height: i === 0 ? r.groundHeight : r.typicalHeight, units: f.units, circulation: f.circulation,
    coreRect: f.coreRect, core: alt.core, commercial: f.commercial, rooms: f.commercial ? {} : floorRooms(p, alt, i),
  }));
  const bpl = basementPlan(p, alt), bp = bpl && bpl.ok ? bpl : null;
  return computeQuantities({
    floors, basements: r.basementCount, basementArea: bp ? bp.area / bp.levels.length : r.basementAreaEach,
    basementPerimeter: bp ? bp.levels.reduce((s, l) => s + polyPerimeter(l.poly), 0) / bp.levels.length : r.buildable ? polyPerimeter(r.buildable) : 0,
    footprintArea: r.footprintArea, footprintPerimeter: 2 * (r.footprint.width + r.footprint.depth),
    roofType: (p.design.facade && p.design.facade.roof) || 'flat',
  }, rules);
}

export function projectCost(p) {
  const q = projectQuantities(p);
  if (!q) return null;
  const z = computeZoning(p).results;
  const V = p.buildingType === 'villa' ? computeVillas(p) : null;
  const gross = V ? V.site.villas.length * V.site.Wv * V.site.Dv * (V.site.floors + (z.basementCount || 0)) : z.plannedGrossArea + ((basementPlan(p) || {}).area || z.basementArea);
  const c = p.cost || {};
  const oh = c.overheadRatio !== undefined && c.overheadRatio !== null && c.overheadRatio !== '' ? Number(c.overheadRatio) : rulesFor(p).get('qty.overheadRatio');
  return { q, cost: computeCost(q, c.prices || {}, { overheadRatio: oh, grossArea: gross }), gross };
}

export function investmentScenarios(p) {
  const pc = projectCost(p);
  const V = p.buildingType === 'villa' ? computeVillas(p) : null;
  const alt = V ? null : selectedAlternative(p);
  if ((!alt && !V) || !pc) return null;
  const units = V ? V.site.villas.map((v) => ({ no: v.no, kind: 'konut', type: 'Villa', area: V.site.Wv * V.site.Dv * V.site.floors, floor: `${V.site.floors} kat` })) : alt.floors.flatMap((f) => f.units.map((u) => ({ no: u.no, kind: u.commercial ? 'dukkan' : 'konut', type: u.commercial ? 'Dükkan' : u.type, area: u.grossWithCommon, floor: f.name })));
  const inv = p.invest || {};
  const shares = (inv.shares && inv.shares.length ? inv.shares : [0.4, 0.5, 0.6]).map(Number).filter((x) => x > 0 && x < 1);
  const cost = pc.cost.complete ? pc.cost.total : null;
  return { units, scenarios: shares.map((s) => shareScenario(units, inv.prices || {}, s, cost)), costComplete: pc.cost.complete, cost: pc.cost.total };
}

/* ---------------- Villa ---------------- */
import { planVillaSite, villaFloors } from './core/villa.js';
import { edgeFrame } from './core/geometry.js';
const vcache = { key: null, val: null };
export function computeVillas(p) {
  const z = computeZoning(p);
  if (!z.ok || !z.results.buildablePolygons || !z.results.buildablePolygons.length) return null;
  const r = z.results;
  const rules = rulesFor(p);
  const v = p.design.villa || {};
  const key = JSON.stringify([zoningInput(p), p.ruleOverrides, v, p.design.facade, p.design.furniture, p.design.roomVariants]);
  if (vcache.key === key) return vcache.val;
  const frame = edgeFrame(p.parcel.points, (p.parcel.frontEdges || [0])[0]);
  const local = r.buildablePolygons.map((q) => frame.toLocal(q));
  const site = planVillaSite(local, { count: Number(v.count) || 0, width: Number(v.width) || 0, depth: Number(v.depth) || 0, arrangement: v.arrangement || 'mustakil', floors: r.floors, taksArea: r.taksArea, kaksArea: r.kaksArea ?? r.totalEmsalArea }, rules);
  for (const vi of site.villas) vi.world = frame.toWorld(vi.local);
  const heights = Array.from({ length: site.floors }, (_, i) => (i === 0 ? r.groundHeight : r.typicalHeight));
  const vf = villaFloors(site.Wv, site.Dv, site.floors, heights);
  const balcony = !(p.design.facade && p.design.facade.balcony === false);
  const key0 = 'villa';
  const rooms = vf.floors.map((f, i) => ({ V: unitRooms(f.units[0], f, rules, i, ((p.design.furniture || {})[`${key0}|${i}|V`]) || null, ((p.design.roomVariants || {})[`${key0}|${i}|V`]) || null, { balcony }) }));
  const val = { site, floors: vf.floors, core: vf.core, rooms, heights, frame, angle: frame.angle };
  vcache.key = key; vcache.val = val;
  return val;
}

function villaQuantities(p) {
  const V = computeVillas(p);
  if (!V || !V.site.ok) return null;
  const rules = rulesFor(p);
  const r = computeZoning(p).results;
  const n = V.site.villas.length;
  const floors = V.floors.map((f, i) => ({ W: f.W, D: f.D, height: V.heights[i], units: f.units, circulation: f.circulation, coreRect: f.coreRect, core: V.core, commercial: false, rooms: V.rooms[i] }));
  const fp = V.site.Wv * V.site.Dv;
  const q = computeQuantities({ floors, basements: r.basementCount, basementArea: fp, basementPerimeter: 2 * (V.site.Wv + V.site.Dv), footprintArea: fp, footprintPerimeter: 2 * (V.site.Wv + V.site.Dv), roofType: (p.design.facade && p.design.facade.roof) || 'hip' }, rules);
  q.items = q.items.map((it) => ({ ...it, qty: Math.round(it.qty * n * 100) / 100, note: `${n} villa × (${it.note || 'villa başına'})` }));
  q.totals = { floorArea: q.totals.floorArea * n, concrete: q.totals.concrete * n, rebar: q.totals.rebar * n };
  q.assumptions.unshift(`Metraj tek villa için hesaplanıp ${n} villa ile çarpılmıştır; peyzaj, site içi yol ve altyapı dahil değildir.`);
  return q;
}

/* ---------------- Teknik model: denetim, kesit, pafta ---------------- */
import { runCompliance } from './core/compliance.js';
import { buildLedger } from './core/ledger.js';
import { resolveFacade } from './core/facade.js';
import { levels, roomSchedule, openingSchedule, computeAxes } from './core/schedule.js';
import { buildSection, defaultCuts } from './core/section.js';
import { planBasement } from './core/basement.js';

export function projectRoof(p) { return resolveFacade(p.design.facade || {}).roof; }

const ccache = { key: null, val: null };
/** Projenin denetim satırları (model değişmedikçe önbellekten) */
export function compliance(p) {
  const z = computeZoning(p), rules = rulesFor(p);
  const villa = p.buildingType === 'villa';
  const alt = z.ok && !villa ? selectedAlternative(p) : null;
  const key = JSON.stringify([cache.zKey, cache.pKey, p.design, p.zoning.nizam, pendingVerifications(p).length]);
  if (ccache.key === key) return ccache.val;
  const rooms = (i) => floorRooms(p, alt, i);
  const items = runCompliance({
    zoningInput: zoningInput(p), z, alt, rooms, rules, nizam: val(p.zoning.nizam) || 'ayrik', subasman: p.design.subasman || 0,
    roof: projectRoof(p), pending: pendingVerifications(p).length, party: partySides(p), ledger: alt ? ledgerOf(p) : null, basement: alt ? basementPlan(p) : null,
  }).filter((x) => !(villa && x.id === 'plan'));
  if (villa) items.push({ id: 'villa', group: 'Daireler', level: 'bilgi', title: 'Villa planları', detail: 'Villa iç planı ve merdiveni bu sürümde madde madde denetlenmez; parsel ve kütle satırları geçerlidir.', ref: '—' });
  ccache.key = key; ccache.val = items;
  return items;
}

/** Emsal defteri: bodrum planı varsa gerçek yerleşimle */
export function ledgerOf(p, a = null) {
  const alt = a || selectedAlternative(p);
  return buildLedger(computeZoning(p).results, alt, rulesFor(p), (i) => floorRooms(p, alt, i), basementPlan(p, alt));
}

const bcache = { key: null, val: null };
/** Bodrum kat planı (otopark, rampa, sığınak, teknik hacim). Bodrum yoksa ihtiyaç sayıları yine döner. */
export function basementPlan(p, a = null) {
  const z = computeZoning(p);
  if (!z.ok || !z.results.footprint || p.buildingType === 'villa') return null;
  const alt = a || selectedAlternative(p);
  if (!alt) return null;
  const r = z.results, rules = rulesFor(p), opts = p.design.basement || {};
  const key = JSON.stringify([cache.zKey, cache.pKey, alt.id, alt.floors.map((f) => f.units.map((u) => [u.type, u.gross])), alt.core.width, opts, p.design.subasman || 0]);
  if (bcache.key === key) return bcache.val;
  const typ = alt.floors[Math.min(1, alt.floors.length - 1)], c = typ.coreRect, f = r.footprint;
  // Kat holü: çekirdek genişliğindeki parça
  const h = (typ.circulation.find((x) => x.kind === 'hall') || typ.circulation.find((x) => x.kind === 'corridor') || { rect: c }).rect;
  const clip = [Math.max(h[0], c[0]), Math.max(h[1], c[1]), Math.min(h[2], c[2]), Math.min(h[3], c[3])], side = [Math.max(h[0], c[0]), h[1], Math.min(h[2], c[2]), h[3]], up = [h[0], Math.max(h[1], c[1]), h[2], Math.min(h[3], c[3])];
  const ok = (q) => q[2] - q[0] > 1 && q[3] - q[1] > 1, lobby = ok(side) && !(ok(clip)) ? side : ok(up) ? up : h;
  const cs = Math.cos(-f.frameAngle), sn = Math.sin(-f.frameAngle), O = f.world[0];
  const parcel = p.parcel.points.map(([x, y]) => [(x - O[0]) * cs - (y - O[1]) * sn, (x - O[0]) * sn + (y - O[1]) * cs]);
  const bh = rules.get('qty.basementHeight'), sub = p.design.subasman || 0, n = r.basementCount || 0;
  const val = planBasement({
    W: f.width, D: f.depth, parcel, roles: r.roles, edgeTypes: p.parcel.edgeTypes || {}, setbacks: r.edgeSetbacks, blind: partySides(p), coreRect: c, coreParts: typ.coreParts, lobby,
    levels: Array.from({ length: n }, (_, i) => ({ index: i + 1, z: Math.round((sub - (i + 1) * bh) * 100) / 100, h: bh })), units: alt.floors.flatMap((x) => x.units), umumi: p.buildingType === 'ticari',
    emsalArea: alt.floors.reduce((s, x) => s + x.floorArea, 0) - alt.core.width * alt.core.depth * alt.floors.length, rules, opts,
  });
  bcache.key = key; bcache.val = val;
  return val;
}

/** Kesit, görünüş, pafta ve IFC'nin ortak kaynağı */
export function technicalModel(p) {
  const z = computeZoning(p);
  if (!z.ok || p.buildingType === 'villa') return null;
  const alt = selectedAlternative(p);
  if (!alt) return null;
  const r = z.results, rules = rulesFor(p);
  const roof = { type: projectRoof(p), slope: rules.get('qty.roofSlope') };
  const W = r.footprint.width, D = r.footprint.depth;
  const lv = levels({ floors: alt.floors, groundHeight: r.groundHeight, typicalHeight: r.typicalHeight, subasman: p.design.subasman || 0, basements: r.basementCount || 0, basementHeight: rules.get('qty.basementHeight'), raft: rules.get('qty.raftThickness'), roof: roof.type, parapet: rules.get('roof.parapet'), ridge: (Math.min(W, D) / 2) * roof.slope });
  const roomsOf = (i) => (alt.floors[i].commercial ? {} : floorRooms(p, alt, i)), basement = basementPlan(p);
  const typ = alt.floors[Math.min(1, alt.floors.length - 1)];
  const cuts = defaultCuts(typ, alt.core), sec = p.design.section || {};
  const len = (c) => (c.axis === 'y' ? W : D);
  if (Number.isFinite(sec.a)) cuts.a = { ...cuts.a, pos: sec.a * len(cuts.a), moved: true };
  if (Number.isFinite(sec.b)) cuts.b = { ...cuts.b, pos: sec.b * len(cuts.b), moved: true };
  // Kesit çizgisi bir duvarın tam üstüne gelirse o duvar boyunca kesmemek için en yakın mahal içine kaydırılır
  for (const k of ['a', 'b']) {
    const c = cuts[k], d = c.axis === 'y' ? 0 : 1, ed = new Set();
    const put = (q) => { ed.add(Math.round(q[d] * 1000)); ed.add(Math.round(q[d + 2] * 1000)); };
    alt.floors.forEach((f, i) => { f.units.forEach((u) => u.pieces.forEach(put)); f.circulation.forEach((x) => put(x.rect)); f.coreParts.forEach((x) => put(x.rect)); for (const res of Object.values(roomsOf(i) || {})) if (res && res.ok) res.rooms.forEach((x) => x.pieces.forEach(put)); });
    if (basement && basement.ok) for (const l of basement.levels) [...l.rooms.map((x) => x.rect), ...l.aisles.map((x) => x.rect), ...l.stalls.map((x) => x.rect), l.inRamp.rect, l.outline].forEach(put);
    const E = [...ed], free = (v) => v > 0.15 && v < len(c) - 0.15 && !E.some((e) => Math.abs(e / 1000 - v) < 0.06);
    for (let s = 0; s <= 1.5; s += 0.05) { const v = [c.pos + s, c.pos - s].find(free); if (v !== undefined) { cuts[k] = { ...c, pos: Math.round(v * 1000) / 1000 }; break; } }
  }
  const base = { floors: alt.floors, core: alt.core, roomsOf, levels: lv, rules, roof, W, D, basement };
  return {
    ...base, alt, r, cuts, axes: basement && basement.ok ? basement.axes : computeAxes(typ, rules.get('qty.columnSpan')), columns: basement && basement.ok ? basement.columns : null,
    section: (k) => buildSection({ ...base, ...cuts[k] }),
    rooms: () => roomSchedule(alt.floors, roomsOf, basement), openings: () => openingSchedule(alt.floors, roomsOf, rules, r.groundHeight, basement),
  };
}
