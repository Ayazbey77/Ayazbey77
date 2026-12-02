/**
 * Hesaplama boru hattı: proje → imar analizi → kat planı alternatifleri (önbellekli).
 * Aynı girdiler için hesap tekrarlanmaz; sonuçlar deterministiktir.
 */
import { analyzeZoning } from './core/zoning.js';
import { planBuilding } from './core/floorplan.js';
import { createRuleSet } from './core/rules.js';
import { num, val } from './core/fields.js';

let baseRules = null;
export async function loadRules(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error('Mevzuat parametre dosyası yüklenemedi');
  baseRules = await res.json();
  return baseRules;
}
export const getBaseRules = () => baseRules;
export function rulesFor(project) { return createRuleSet(baseRules, project.ruleOverrides || {}); }

export function zoningInput(p) {
  const z = p.zoning;
  return {
    points: p.parcel.points,
    frontEdges: p.parcel.frontEdges,
    edgeOverrides: p.parcel.edgeOverrides,
    docArea: num(p.parcel.docArea),
    taks: num(z.taks), kaks: num(z.kaks), maxFloors: num(z.maxFloors), hmax: num(z.hmax),
    nizam: val(z.nizam), setbacks: { front: num(z.front), side: num(z.side), rear: num(z.rear) },
    groundFloorUse: p.design.groundUse, basementCount: num(z.basementCount) || 0,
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

export function computePlan(p) {
  const z = computeZoning(p);
  if (!z.ok || !z.results.footprint) return { ok: false, errors: ['Kat planı için önce geçerli bir imar analizi ve bina oturumu gerekir.'], alternatives: [] };
  const r = z.results;
  const inp = {
    W: r.footprint.width, D: r.footprint.depth, floors: r.floors,
    groundUse: p.design.groundUse, shopCount: p.design.shopCount,
    typicalMix: p.design.typicalMix, groundMix: p.design.groundMix,
    zoning: { elevatorRequired: r.elevatorRequired, protectedHallRequired: r.protectedHallRequired, secondStairRequired: r.secondStairRequired, typicalHeight: r.typicalHeight, groundHeight: r.groundHeight },
  };
  const key = JSON.stringify([inp, p.ruleOverrides]);
  if (cache.pKey !== key) { cache.plan = planBuilding(inp, rulesFor(p)); cache.pKey = key; }
  return cache.plan;
}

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
