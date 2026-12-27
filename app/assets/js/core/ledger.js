/**
 * Emsal defteri: emsale dahil / emsal harici alanlar, %30 sınırı, otopark, sığınak, hava bacası ve ışıklık.
 * Değerler rules-tr.json parametrelerinden okunur (PAİY RG 01.07.2026, Otopark Yön. 2018, Sığınak Yön. 2025 değ.).
 * Ön etüt hesabıdır; belediye yönetmeliği ve plan notlarıyla teyit edilmelidir.
 */
import { requiredCars, requiredShelter } from './basement.js';
const R2 = (v) => Math.round(v * 100) / 100;
const WET = new Set(['banyo', 'wc', 'dus']);
const LIVE = new Set(['salon', 'yatak', 'yatak2', 'ofis', 'yonetici', 'toplanti']);

/**
 * z: imar sonuçları (results), alt: seçili alternatif, roomsOf(floorIndex) → { [unitNo]: odalar sonucu } (isteğe bağlı),
 * plan: bodrum kat planı (basement.js) – varsa alan ve yerleşen araç sayısı oradan alınır
 */
export function buildLedger(z, alt, rules, roomsOf = null, plan = null) {
  const items = [];
  const g = (k, d) => { try { return rules.get(k); } catch (e) { return d; } };
  const floors = alt ? alt.floors : [];
  const units = floors.flatMap((f) => f.units);

  // 1) Emsale dahil: kat alanları – emsal harici çekirdek
  const floorAreaSum = floors.reduce((a, f) => a + f.floorArea, 0);
  const coreA = alt ? alt.core.width * alt.core.depth : 0;
  const coreSum = coreA * floors.length;

  // 2) Hava bacası: penceresiz ıslak hacimler (kat başına en fazla N piyes bir bacayı kullanır)
  const vs = g('vent.shaftSize', 0.6), per = g('vent.roomsPerShaft', 4);
  let shafts = 0, wetNoWin = 0, needLight = [];
  floors.forEach((f, i) => {
    if (f.commercial || !roomsOf) return;
    const rooms = roomsOf(i) || {};
    let n = 0;
    for (const u of f.units) {
      const res = rooms[u.no];
      if (!res || !res.ok) continue;
      for (const r of res.rooms) {
        if (WET.has(r.kind) && !(r.windows && r.windows.length)) n++;
        if (LIVE.has(r.kind) && !(r.windows && r.windows.length)) needLight.push(`${f.name} daire ${u.no}: ${r.label}`);
      }
    }
    wetNoWin += n;
    shafts += Math.ceil(n / per);
  });
  const shaftEach = (vs + 0.2) * (vs + 0.2); // 10 cm duvarlarla
  const shaftArea = shafts * shaftEach;

  // 3) Işıklık (gerekiyorsa): penceresiz yaşam odası varsa
  const big = (z.floors || 0) >= 7;
  const lightArea = needLight.length ? (big ? g('light.bigArea', 9) : g('light.smallArea', 4.5)) : 0;

  // 4) Balkonlar (açık çıkma) – emsal harici, daire net alanının en fazla %20'si
  let balcony = 0, balconyOver = 0;
  floors.forEach((f, i) => {
    if (!roomsOf || f.commercial) return;
    const rooms = roomsOf(i) || {};
    for (const u of f.units) {
      const res = rooms[u.no];
      const b = res && res.balcony ? res.balcony.area : 0;
      const cap = g('balcony.maxRatio', 0.2) * (u.net || 0);
      balcony += Math.min(b, cap); balconyOver += Math.max(0, b - cap);
    }
  });

  const emsalArea = Math.max(0, floorAreaSum - coreSum - shaftArea - lightArea * Math.max(0, floors.length - 1));
  items.push({ group: 'dahil', label: 'Kat alanları (daire, kat holü, koridor)', area: R2(emsalArea), note: `${floors.length} kat toplamı ${R2(floorAreaSum)} m² – harici alanlar düşüldü` });
  if (balconyOver > 0.5) items.push({ group: 'dahil', label: 'Balkonların %20 sınırını aşan kısmı', area: R2(balconyOver), note: 'PAİY m.22: aşan kısım emsale dahil' });
  const capped = [
    { label: 'Merdiven evi, asansör kuyusu, tesisat şaftı', area: R2(coreSum), note: `${R2(coreA)} m² × ${floors.length} kat` },
    shafts ? { label: `Hava bacaları (${shafts} adet, ${vs.toFixed(2).replace('.', ',')} × ${vs.toFixed(2).replace('.', ',')} m)`, area: R2(shaftArea), note: `${wetNoWin} penceresiz banyo/WC; kat başına ${per} piyese 1 baca (PAİY m.32)` } : null,
    lightArea ? { label: 'Işıklık (gerekli)', area: R2(lightArea * Math.max(1, floors.length - 1)), note: `asgari ${big ? g('light.bigArea', 9) : g('light.smallArea', 4.5)} m², dar kenar ${big ? g('light.bigSide', 2) : g('light.smallSide', 1.5)} m – ${needLight.slice(0, 3).join('; ')}` } : null,
    balcony ? { label: 'Balkonlar (açık çıkma)', area: R2(balcony), note: 'daire net alanının en fazla %20\'si' } : null,
  ].filter(Boolean);
  capped.forEach((x) => items.push({ group: 'harici', ...x }));
  const cappedSum = capped.reduce((a, x) => a + x.area, 0);
  const capBase = z.totalEmsalArea || emsalArea;
  const cap = g('emsal.excludedRatio', 0.3) * capBase;

  // 5) Otopark ve sığınak (bodrumda – %30 sınırına dahil değil, zorunlu miktar)
  const carArea = g('parking.carArea', 20), park = plan ? plan.need : requiredCars(units, rules), cars = park.cars;
  const parkArea = cars * carArea, laid = !!(plan && plan.ok);
  const basement = laid ? plan.area : (z.basementCount || 0) * (z.basementAreaEach || 0);
  const sh = plan ? plan.shelter : requiredShelter(units, rules, emsalArea), shelterGross = sh.net * 1.2;
  if (parkArea) items.push({ group: 'bodrum', label: `Zorunlu otopark (${cars} araç × ${carArea} m²)`, area: parkArea, note: `${park.rows.map((r) => `${r.label}: ${r.units} birim → ${String(r.cars).replace('.', ',')}`).join('; ')} (Otopark Yön. Ek-1; belediye artırabilir)` });
  if (sh.required) items.push({ group: 'bodrum', label: `Sığınak (${sh.persons} kişi × ${g('shelter.m2PerPerson', 1)} m² net)`, area: R2(shelterGross), note: 'Sığınak Yön. m.7-8; brüt ≈ net × 1,2' });
  const basementNeed = parkArea + shelterGross;

  const warnings = [];
  if (cappedSum > cap + 0.5) warnings.push(`Emsal harici alanlar (${R2(cappedSum)} m²) emsalin %${Math.round(g('emsal.excludedRatio', 0.3) * 100)} sınırını (${R2(cap)} m²) aşıyor: aşan ${R2(cappedSum - cap)} m² emsale dahil sayılır.`);
  if (laid) warnings.push(...plan.warnings.filter((t) => /yerleşti;|sığmadı/.test(t)));
  else if (basementNeed > 0 && basement < basementNeed - 0.5) warnings.push(`Bodrum alanı (${R2(basement)} m²) otopark + sığınak ihtiyacını (${R2(basementNeed)} m²) karşılamıyor: bodrum kat, açık otopark veya otopark bedeli gerekir.`);
  if (needLight.length) warnings.push(`Penceresiz yaşam odası var: ışıklık gerekir (${needLight.slice(0, 2).join('; ')}).`);
  return {
    items, cappedSum: R2(cappedSum), cap: R2(cap), capRatio: capBase ? cappedSum / capBase : 0,
    emsalArea: R2(emsalArea), parking: { cars, area: parkArea, placed: laid ? plan.placed : null, rows: park.rows }, shelter: { ...sh, gross: R2(shelterGross) },
    shafts, basement: R2(basement), basementNeed: R2(basementNeed), warnings,
  };
}
