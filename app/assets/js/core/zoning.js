/**
 * AYAZ STUDIO – İmar hesaplama motoru
 * Hesaplamalar birbirinden bağımsız yapılır, karşılaştırılır ve sonucu belirleyen kısıt açıklanır.
 */
import * as G from './geometry.js';
import { computeCore } from './floorplan.js';
import { num, val } from './fields.js';

export const ROLE_LABEL = { front: 'Ön (yol)', side: 'Yan', rear: 'Arka' };

/**
 * Ön kenar(lar)a göre diğer kenarların rolünü belirler.
 * Ön kenarın dış normaline zıt yöndeki kenarlar "arka", diğerleri "yan" olur.
 */
export function deriveEdgeRoles(pts, frontEdges = [0]) {
  const P = pts;
  const n = P.length;
  const ccw = G.isCCW(P);
  const E = G.edges(P);
  const outward = (e) => { const l = G.leftNormal(e.dir); return ccw ? [-l[0], -l[1]] : l; };
  const fronts = new Set(frontEdges.filter((i) => i >= 0 && i < n));
  if (!fronts.size) fronts.add(0);
  // Ön kenarların uzunlukla ağırlıklı ortalama dış normali
  let fn = [0, 0];
  for (const i of fronts) fn = G.add(fn, G.mul(outward(E[i]), E[i].length));
  fn = G.norm(fn);
  return E.map((e, i) => {
    if (fronts.has(i)) return 'front';
    const c = G.dot(outward(e), fn);
    return c < -0.5 ? 'rear' : 'side';
  });
}

export function edgeSetbacks(roles, setbacks, overrides = {}, edgeTypes = {}) {
  return roles.map((r, i) => {
    const o = overrides && overrides[i];
    if (o !== undefined && o !== null && o !== '' && Number.isFinite(Number(o))) return Number(o);
    // Kamusal alana (park, yeşil alan vb.) komşu kenarda ön bahçe mesafesi aranır (PAİY m.23/1-a)
    const v = edgeTypes && edgeTypes[i] === 'kamusal' ? Math.max(setbacks[r] || 0, setbacks.front || 0) : setbacks[r];
    return Number.isFinite(v) ? v : 0;
  });
}

/**
 * Ana imar analizi.
 * input: {
 *   points: [[x,y]...], frontEdges: [i], edgeOverrides: {i: m},
 *   docArea, taks, kaks, maxFloors, hmax, nizam, setbacks: {front, side, rear},
 *   groundFloorUse: 'konut'|'ticari', basementCount
 * }
 */
export function analyzeZoning(input, rules) {
  const notes = [];
  const add = (level, text, code) => notes.push({ level, text, code });
  const r = {};

  const pts = input.points;
  const v = G.validatePolygon(pts || []);
  if (!v.valid) {
    v.issues.forEach((t) => add('error', t, 'geom'));
    return { ok: false, notes, results: r };
  }
  const n = pts.length;
  const A = G.area(pts);
  r.parcelArea = A;
  r.perimeter = G.perimeter(pts);
  r.shape = G.classifyShape(pts);

  const docArea = num(input.docArea);
  if (docArea) {
    const diff = A - docArea;
    r.docAreaDiff = diff;
    const tol = rules.get('parcel.areaToleranceRatio');
    if (Math.abs(diff) / docArea > tol) add('warn', `Geometrik alan (${fmt(A)} m²) ile belgedeki alan (${fmt(docArea)} m²) arasında %${fmt((Math.abs(diff) / docArea) * 100, 1)} fark var. Koordinatları veya ölçüleri kontrol ediniz. Hesaplarda belge alanı esas alınmaz; geometrik alan kullanılır.`, 'area-diff');
    else add('info', `Geometrik alan belgedeki alanla uyumlu (fark ${fmt(diff)} m²).`, 'area-ok');
  }

  // --- Kenar rolleri ve çekmeler
  const frontEdges = input.frontEdges && input.frontEdges.length ? input.frontEdges : [0];
  const roles = deriveEdgeRoles(pts, frontEdges);
  const nizam = val(input.nizam) || 'ayrik';
  const sb = {
    front: num(input.setbacks?.front),
    side: num(input.setbacks?.side),
    rear: num(input.setbacks?.rear),
  };
  const missingSb = Object.entries(sb).filter(([, x]) => x === null).map(([k]) => k);
  if (nizam === 'bitisik' && sb.side === null) { sb.side = 0; add('info', 'Bitişik nizam: yan bahçe mesafesi 0 m alındı (plan notlarıyla teyit ediniz).', 'nizam'); }
  const stillMissing = Object.entries(sb).filter(([, x]) => x === null).map(([k]) => k);
  if (stillMissing.length) {
    const lbl = stillMissing.map((k) => ({ front: 'ön', side: 'yan', rear: 'arka' }[k])).join(', ');
    add('error', `Çekme mesafesi eksik: ${lbl} bahçe. Değer varsayılmaz; lütfen imar durumundan giriniz.`, 'setback-missing');
    return { ok: false, notes, results: { ...r, roles } };
  }
  if (missingSb.length && nizam !== 'bitisik') { /* zaten hata */ }
  if (nizam === 'ikiz') add('info', 'İkiz nizam: ortak sınır kenarının çekmesini kenar bazında 0 m olarak ayarlayınız.', 'nizam');
  const dists = edgeSetbacks(roles, sb, input.edgeOverrides, input.edgeTypes);
  r.roles = roles;
  r.edgeSetbacks = dists;

  const off = G.offsetPolygon(pts, dists);
  off.warnings.forEach((t) => add('warn', t, 'offset'));
  r.buildable = off.polygon;
  r.buildablePolygons = off.polygons;
  r.buildableArea = off.area;
  if (!off.polygon) {
    add('error', 'Çekme mesafeleri uygulandıktan sonra yapılaşabilir alan kalmıyor. Bu parselde mevcut çekmelerle yapı oturumu oluşturulamaz.', 'no-buildable');
    return { ok: false, notes, results: r };
  }

  // --- TAKS / KAKS / Kat
  const taks = num(input.taks), kaks = num(input.kaks), katAdedi = num(input.maxFloors), hmax = num(input.hmax);
  const groundUse = input.groundFloorUse || 'konut';
  const gH = groundUse === 'ticari' ? rules.get('floor.groundHeightCommercial') : rules.get('floor.groundHeight');
  const tH = input.buildingType === 'ticari' ? rules.get('floor.officeHeight') : rules.get('floor.typicalHeight');

  if (taks !== null && (taks <= 0 || taks > 1)) add('error', 'TAKS 0 ile 1 arasında olmalıdır.', 'taks-range');
  if (kaks !== null && kaks <= 0) add('error', 'KAKS / Emsal pozitif olmalıdır.', 'kaks-range');

  // Kat sayısı: kat adedi ve yençok bağımsız hesaplanır, küçüğü esas alınır
  let floorsFromH = null;
  if (hmax !== null) {
    if (hmax < gH) add('error', `Yençok (${fmt(hmax)} m) zemin kat yüksekliğinden (${fmt(gH)} m) küçük.`, 'hmax');
    else floorsFromH = Math.floor((hmax - gH) / tH + 1e-9) + 1;
  }
  r.floorsFromHmax = floorsFromH;
  r.floorsFromKat = katAdedi;
  r.hmax = hmax;
  let floors = null;
  if (katAdedi !== null && floorsFromH !== null) {
    floors = Math.min(katAdedi, floorsFromH);
    if (floorsFromH < katAdedi) add('warn', `Yençok ${fmt(hmax)} m ile kat yükseklikleri (zemin ${fmt(gH)} m, normal ${fmt(tH)} m) esas alındığında en fazla ${floorsFromH} kat yapılabilir; imar durumundaki ${katAdedi} kat yerine ${floorsFromH} kat esas alındı.`, 'floors-h');
    else add('info', `Kat adedi ${katAdedi}; yençok ${fmt(hmax)} m bu kat adedine izin veriyor (${floorsFromH} kata kadar).`, 'floors');
  } else if (katAdedi !== null) { floors = katAdedi; add('info', `Kat adedi imar durumundan: ${katAdedi}. Yençok girilmediği için yükseklik kontrolü yapılamadı.`, 'floors'); }
  else if (floorsFromH !== null) { floors = floorsFromH; add('info', `Kat adedi belirtilmemiş; yençok ${fmt(hmax)} m ve kat yükseklikleri ile ${floors} kat hesaplandı (parametreler: zemin ${fmt(gH)} m, normal ${fmt(tH)} m).`, 'floors-h'); }
  else { add('error', 'Kat adedi veya yençok (Hmax) bilgisinden en az biri gereklidir.', 'floors-missing'); }
  r.floors = floors;
  if (floors !== null && floors < 1) { add('error', 'Hesaplanan kat sayısı 1\'den küçük.', 'floors'); return { ok: false, notes, results: r }; }
  if (floors === null) return { ok: false, notes, results: r };

  r.buildingHeight = gH + (floors - 1) * tH;
  // Yapı yüksekliği (PAİY m.4): bodrumlar dahil bütün katlar – yangın eşikleri buna göre uygulanır
  r.structureHeight = r.buildingHeight + Math.max(0, num(input.basementCount) || 0) * rules.get('qty.basementHeight');
  r.groundHeight = gH; r.typicalHeight = tH;

  // Bağımsız limitler
  r.taksArea = taks !== null ? A * taks : null;
  r.geometricFootprint = off.area; // yaklaşma sınırı içi alan
  const footprintCandidates = [{ key: 'geom', label: 'Yapı yaklaşma sınırı (çekmeler)', value: off.area }];
  if (r.taksArea !== null) footprintCandidates.push({ key: 'taks', label: `TAKS (${fmt(taks, 2)} × ${fmt(A)} m²)`, value: r.taksArea });
  const capped = r.taksArea === null && nizam !== 'bitisik';
  if (capped) footprintCandidates.push({ key: 'taks-cap', label: `Planda TAKS yok: en çok %${fmt(rules.get('zoning.taksCapNoTaks') * 100, 0)} (PAİY m.5/6)`, value: A * rules.get('zoning.taksCapNoTaks') });
  footprintCandidates.sort((a, b) => a.value - b.value);
  r.maxFootprint = footprintCandidates[0].value;
  r.footprintGovernedBy = footprintCandidates[0];
  if (r.taksArea === null) add('warn', capped ? `TAKS belirtilmemiş: PAİY m.5/6 gereği taban alanı çekme mesafelerine göre ve en çok %${fmt(rules.get('zoning.taksCapNoTaks') * 100, 0)} alındı. İmar durumunda TAKS olmadığını teyit ediniz.` : 'TAKS belirtilmemiş (bitişik nizam): azami taban alanı yalnızca çekme mesafeleriyle sınırlandı. İmar durumunda TAKS olmadığını teyit ediniz.', 'taks-missing');
  add('info', `Azami taban alanını belirleyen kısıt: ${footprintCandidates[0].label} → ${fmt(r.maxFootprint)} m².` + (footprintCandidates[1] ? ` (Diğer: ${footprintCandidates[1].label} → ${fmt(footprintCandidates[1].value)} m²)` : ''), 'footprint-gov');

  // Emsal
  let emsalLimits = [];
  if (kaks !== null) emsalLimits.push({ key: 'kaks', label: `KAKS/Emsal (${fmt(kaks, 2)} × ${fmt(A)} m²)`, value: A * kaks });
  if (r.taksArea !== null) emsalLimits.push({ key: 'taks-floors', label: `TAKS alanı × ${floors} kat`, value: r.taksArea * floors });
  emsalLimits.push({ key: 'geom-floors', label: `Yaklaşma sınırı alanı × ${floors} kat`, value: off.area * floors });
  if (capped && kaks === null) emsalLimits.push({ key: 'kaks-cap', label: `Planda TAKS/KAKS yok: en çok %${fmt(rules.get('zoning.taksCapNoKaks') * 100, 0)} × ${floors} kat (PAİY m.5/6)`, value: A * rules.get('zoning.taksCapNoKaks') * floors });
  r.kaksArea = kaks !== null ? A * kaks : null;
  if (kaks === null) add('warn', 'KAKS/Emsal belirtilmemiş: toplam alan taban alanı × kat adedi ile hesaplandı. İmar durumunu teyit ediniz.', 'kaks-missing');
  emsalLimits.sort((a, b) => a.value - b.value);
  r.emsalLimits = emsalLimits;
  r.totalEmsalArea = emsalLimits[0].value;
  r.emsalGovernedBy = emsalLimits[0];
  add('info', `Emsale dahil toplam alanı belirleyen kısıt: ${emsalLimits[0].label} → ${fmt(r.totalEmsalArea)} m².`, 'emsal-gov');
  if (r.kaksArea !== null && r.totalEmsalArea < r.kaksArea - 0.5) {
    add('warn', `KAKS'ın izin verdiği ${fmt(r.kaksArea)} m²'nin ${fmt(r.kaksArea - r.totalEmsalArea)} m²'si kullanılamıyor (kısıt: ${emsalLimits[0].label}).`, 'emsal-unused');
  }

  // Emsal harici çekirdek (merdiven evi, asansör kuyusu, tesisat şaftı): İmar yönetmeliğine göre emsale dahil değildir
  // (toplamı emsale konu alanın %30'unu aşamaz). Bu alan kat alanına eklenir; böylece emsal tam kullanılır.
  const bCount = Math.max(0, num(input.basementCount) || 0);
  const coreEst = computeCore(rules, {
    floorHeight: tH, maxHeight: floors > 1 ? Math.max(tH, gH) : tH,
    elevator: floors + bCount >= rules.get('core.elevatorReserveFloors'),
    installed: floors + bCount >= rules.get('core.elevatorMinFloors'),
    elevators: floors + bCount >= rules.get('core.elevatorDoubleFloors') ? 2 : 1,
    secondStair: r.structureHeight > rules.get('fire.secondStairHeight'),
    protectedHall: r.structureHeight > rules.get('fire.protectedHallHeight'),
  });
  const exRatio0 = rules.get('emsal.excludedRatio');
  const coreFloor = coreEst.width * coreEst.depth;
  r.coreExcludedPerFloor = input.buildingType === 'villa' ? 0 : Math.min(coreFloor, (exRatio0 * r.totalEmsalArea) / floors);
  // Planlamaya esas normal kat alanı (taban) = emsal payı + emsal harici çekirdek, TAKS/yaklaşma sınırını aşmadan
  r.typicalFloorTarget = Math.min(r.maxFootprint, r.totalEmsalArea / floors + r.coreExcludedPerFloor);
  if (r.coreExcludedPerFloor > 0 && r.totalEmsalArea / floors < r.maxFootprint - 0.5) add('info', `Merdiven, asansör ve şaft (≈${fmt(r.coreExcludedPerFloor)} m²/kat) emsal harici sayıldı ve kat alanına eklendi; emsal daireler için tam kullanılır.`, 'core-excluded');

  // Planlamaya esas dikdörtgen bina oturumu – ön kenar çerçevesinde
  const frame = G.edgeFrame(pts, frontEdges[0]);
  const localBuildable = off.polygons.map((p) => frame.toLocal(p));
  const rect = G.largestInscribedRect(localBuildable, {
    maxArea: r.typicalFloorTarget,
    minWidth: rules.get('building.minFootprintWidth'),
    minDepth: rules.get('building.minFootprintDepth'),
    maxDepth: rules.get('building.maxFootprintDepth'),
    step: 0.1,
  });
  if (!rect) {
    add('error', `Yapılaşabilir alana asgari ölçülerde (${fmt(rules.get('building.minFootprintWidth'))} × ${fmt(rules.get('building.minFootprintDepth'))} m) dikdörtgen bina oturumu sığmıyor.`, 'no-rect');
    r.footprint = null;
  } else {
    // 1 cm hassasiyete yuvarla (inşaat ölçüsü), içeride kalacak şekilde
    const w = Math.floor(rect.w * 100 + 1e-6) / 100, h = Math.floor(rect.h * 100 + 1e-6) / 100;
    const x = rect.x + (rect.w - w) / 2;
    const local = G.rectangle(w, h, x, rect.y);
    r.footprint = { local, world: frame.toWorld(local), width: w, depth: h, area: w * h, frameAngle: frame.angle, frameOrigin: frame.origin };
    r.footprintArea = w * h;
    r.overhang = overhangLimits(r.footprint.world, pts, roles, dists, input.edgeTypes || {}, rules);
    if (r.footprintArea < r.typicalFloorTarget - 1) {
      add('info', `Dikdörtgen bina oturumu ${fmt(w)} × ${fmt(h)} m = ${fmt(r.footprintArea)} m². Hedef normal kat alanı ${fmt(r.typicalFloorTarget)} m² – parsel/yaklaşma sınırı geometrisi nedeniyle dikdörtgen oturum ${fmt(r.typicalFloorTarget - r.footprintArea)} m² daha küçük.`, 'rect');
    } else add('info', `Bina oturumu: ${fmt(w)} m (cephe) × ${fmt(h)} m (derinlik) = ${fmt(r.footprintArea)} m².`, 'rect');
  }

  const planFloorArea = r.footprintArea || 0;
  // Emsale konu alan: kat alanı – emsal harici çekirdek
  r.plannedGrossArea = planFloorArea * floors;
  r.plannedTotalArea = Math.max(0, planFloorArea - (r.coreExcludedPerFloor || 0)) * floors;
  r.unusedEmsal = Math.max(0, r.totalEmsalArea - r.plannedTotalArea);
  // Kullanılmayan emsal için öneriler (kalan alan kat alanına ve dairelere nasıl katılabilir)
  r.emsalAdvice = [];
  if (r.footprint && kaks !== null && r.unusedEmsal > Math.max(5, 0.02 * r.totalEmsalArea)) {
    const geomLoss = Math.max(0, r.typicalFloorTarget - r.footprintArea) * floors;
    if (geomLoss > 5) r.emsalAdvice.push(`Parsel/yaklaşma sınırı biçimi ve azami bina derinliği (${fmt(rules.get('building.maxFootprintDepth'))} m, parametre) nedeniyle dikdörtgen oturum toplamda ≈${fmt(geomLoss, 0)} m² küçük kaldı; bu alan çatı katı (çekme kat) veya kapalı çıkma ile kullanılabilir.`);
    const capFloors = floorsFromH !== null && katAdedi !== null ? Math.min(katAdedi, floorsFromH) : floors;
    if (floors >= capFloors) {
      const perFloor = Math.max(0, r.footprintArea - (r.coreExcludedPerFloor || 0));
      if (r.unusedEmsal >= 0.35 * perFloor && r.unusedEmsal <= perFloor * 1.05) r.emsalAdvice.push(`Kalan ≈${fmt(r.unusedEmsal, 0)} m² emsal, bir normal katın ≈%${fmt((r.unusedEmsal / Math.max(1, perFloor)) * 100, 0)}'i kadar: son kat dairelerine bağlı çatı arası piyesi (emsale dahil) veya – plan notu izin veriyorsa – çekme kat olarak değerlendirilebilir (yapı kurgusunda seçenek var).`);
    }
    if (r.footprintGovernedBy.key === 'taks' && r.footprintArea >= r.maxFootprint - 1) r.emsalAdvice.push(`Normal kat alanı TAKS ile sınırlı (${fmt(r.maxFootprint)} m²): kat alanının tamamı zaten dairelere ve çekirdeğe dağıtıldı; kalan emsal ancak ek kat/çatı katı ile kullanılabilir.`);
    else if (r.unusedEmsal > perFloorOr(r)) r.emsalAdvice.push(`Kalan emsal bir kattan büyük: kat adedi veya yençok sınırını imar durumuyla teyit edin; yençok izin veriyorsa kat adedi artırılabilir.`);
  }
  r.emsalUsageRatio = r.totalEmsalArea > 0 ? r.plannedTotalArea / r.totalEmsalArea : 0;

  // Emsal harici, bodrum, brüt inşaat
  const exRatio = rules.get('emsal.excludedRatio');
  r.emsalExcludedMax = r.plannedTotalArea * exRatio;
  const basements = Math.max(0, num(input.basementCount) || 0);
  r.basementCount = basements;
  r.basementAreaEach = basements ? off.area : 0;
  r.basementArea = basements * off.area;
  if (basements) add('info', `Bodrum kat alanı yaklaşma sınırı içi alan (${fmt(off.area)} m²) üzerinden tahmin edildi. Bodrumun emsal dışı sayılması kullanım amacına bağlıdır (otopark, sığınak, depo vb.) – plan notlarıyla teyit ediniz.`, 'basement');
  r.grossConstructionEstimate = r.plannedGrossArea + r.basementArea;
  add('info', `Emsal harici alanlar (merdiven, asansör, açık çıkmalar vb.) emsale konu alanın en fazla %${fmt(exRatio * 100, 0)}'u kadar olabilir (parametre, ${rules.meta('emsal.excludedRatio').source}). Bu sınır ${fmt(r.emsalExcludedMax)} m².`, 'excluded');

  // Yükseklik kontrolleri
  if (hmax !== null && r.buildingHeight > hmax + 1e-6) add('error', `Hesaplanan bina yüksekliği (${fmt(r.buildingHeight)} m) yençoku (${fmt(hmax)} m) aşıyor.`, 'height');
  const elevatorMin = rules.get('core.elevatorMinFloors');
  r.elevatorRequired = floors + basements >= elevatorMin;
  r.elevatorReserve = !r.elevatorRequired && floors + basements >= rules.get('core.elevatorReserveFloors');
  r.elevatorCount = r.elevatorRequired && floors + basements >= rules.get('core.elevatorDoubleFloors') ? 2 : 1;
  if (r.elevatorReserve) add('info', `Toplam ${floors + basements} kat: asansör zorunlu değil ancak asansör kuyusu yeri bırakılmalıdır (${rules.meta('core.elevatorReserveFloors').source}); çekirdekte kuyu ayrıldı.`, 'elevator-reserve');
  if (r.elevatorCount > 1) add('warn', `${floors + basements} kat: en az 2 asansör gerekir; biri 1,20 m genişlik, 2,52 m² kabin ve 1,10 m kapılı (sedye) olmalıdır (${rules.meta('core.elevatorDoubleFloors').source}).`, 'elevator2');
  add('info', r.elevatorRequired ? `Toplam ${floors + basements} kat (bodrum dahil) ≥ ${elevatorMin}: asansör gereklidir (${rules.meta('core.elevatorMinFloors').source}).` : `Toplam ${floors + basements} kat (bodrum dahil) < ${elevatorMin}: mevzuat parametresine göre asansör zorunlu değil.`, 'elevator');
  r.protectedHallRequired = r.structureHeight > rules.get('fire.protectedHallHeight');
  r.secondStairRequired = r.structureHeight > rules.get('fire.secondStairHeight');
  if (r.protectedHallRequired) add('warn', `Yapı yüksekliği (bodrum dahil) ${fmt(r.structureHeight)} m > ${fmt(rules.get('fire.protectedHallHeight'))} m: yangın güvenlik holü gerekebilir (${rules.meta('fire.protectedHallHeight').source}).`, 'fire');
  if (r.secondStairRequired) add('warn', `Yapı yüksekliği (bodrum dahil) ${fmt(r.structureHeight)} m > ${fmt(rules.get('fire.secondStairHeight'))} m: ikinci kaçış merdiveni gerekebilir.`, 'fire2');

  return { ok: true, notes, results: r };
}

/**
 * Bina oturumunun her cephesi (S ön, E sağ, N arka, W sol) için izin verilen azami açık çıkma derinliği (m) – PAİY m.41:
 * yol cephesinde yaklaşma sınırından en çok 1,50 m ve parsel içinde; yan/arka parsel sınırına 3,00 m'den fazla yaklaşamaz.
 */
export function overhangLimits(world, pts, roles, dists, edgeTypes, rules) {
  const max = rules.get('overhang.max'), gap = rules.get('overhang.minToBoundary');
  const E = G.edges(pts);
  const segDist = (a, b, c, d) => (G.segmentsIntersect(a, b, c, d) ? 0 : Math.min(G.distPointSegment(a, c, d), G.distPointSegment(b, c, d), G.distPointSegment(c, a, b), G.distPointSegment(d, a, b)));
  const W = G.ensureCCW(world);
  const out = {};
  // rectangle(): S alt kenar (0-1), E (1-2), N (2-3), W (3-0)
  ['S', 'E', 'N', 'W'].forEach((side, i) => {
    const a = W[i], b = W[(i + 1) % 4];
    const dir = G.norm(G.sub(b, a)), n = [dir[1], -dir[0]];
    let best = 0;
    for (let d = max; d > 0.049; d -= 0.05) {
      const p = G.add(a, G.mul(n, d)), q = G.add(b, G.mul(n, d));
      if (!G.pointInPolygon(p, pts) && !G.pointInPolygon(q, pts) && !G.pointInPolygon(G.mul(G.add(p, q), 0.5), pts)) continue;
      const ok = E.every((e, j) => {
        const c = pts[j], f = pts[(j + 1) % pts.length];
        const now = segDist(a, b, c, f), then = segDist(p, q, c, f);
        if (then >= now - 0.01) return true; // bu sınıra yaklaşmıyor
        const road = roles[j] === 'front' || edgeTypes[j] === 'kamusal';
        return then >= (road ? Math.max(0, dists[j] - max) : gap) - 1e-6;
      });
      if (ok) { best = Math.round(d * 100) / 100; break; }
    }
    out[side] = best;
  });
  return out;
}

function perFloorOr(r) { return Math.max(1, (r.footprintArea || 0) - (r.coreExcludedPerFloor || 0)); }

export function fmt(v, d = 2) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('tr-TR', { minimumFractionDigits: d, maximumFractionDigits: d });
}
