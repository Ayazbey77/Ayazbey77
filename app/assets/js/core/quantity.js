/**
 * AYAZ STUDIO – Yaklaşık metraj, maliyet ve yatırım (kat karşılığı) motoru (Aşama 4)
 *
 * Metraj, üretilen projenin geometrisinden (kat alanları, cephe uzunlukları, oda bölmeleri, pencere/kapı
 * sayıları, balkonlar) ve "qty.*" varsayım parametrelerinden türetilir. Taşıyıcı sistem miktarları
 * (beton, demir, kalıp) statik proje olmadan KESİN DEĞİLDİR; kullanılan her varsayım çıktıda listelenir.
 */

const rA = (r) => Math.max(0, r[2] - r[0]) * Math.max(0, r[3] - r[1]);
const rP = (r) => 2 * ((r[2] - r[0]) + (r[3] - r[1]));
const segLen = (s) => Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]);
const EPS = 1e-6;

function polyPerim(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += Math.hypot(b[0] - a[0], b[1] - a[1]); } return s; }

/** İki dikdörtgen kümesi arasındaki toplam ortak kenar uzunluğu */
function shared(A, B) {
  let s = 0;
  for (const a of A) for (const b of B) {
    if (Math.abs(a[2] - b[0]) < EPS || Math.abs(a[0] - b[2]) < EPS) s += Math.max(0, Math.min(a[3], b[3]) - Math.max(a[1], b[1]));
    if (Math.abs(a[3] - b[1]) < EPS || Math.abs(a[1] - b[3]) < EPS) s += Math.max(0, Math.min(a[2], b[2]) - Math.max(a[0], b[0]));
  }
  return s;
}

const WET = new Set(['banyo', 'wc']);
const DRY_FLOOR = new Set(['salon', 'yatak', 'yatak2', 'hol', 'antre', 'depo']);

/**
 * input: {
 *   floors: [{ W, D, height, units, circulation, coreRect, core, commercial, rooms: { [unitNo]: roomsResult } }],
 *   basements: n, basementArea, basementPerimeter, roofType: 'flat'|'hip'|'gable', footprintArea
 * }
 */
export function computeQuantities(input, rules) {
  const P = (k) => rules.get(k);
  const A = [];
  const q = {};
  const add = (k, v) => { q[k] = (q[k] || 0) + v; };
  const t = P('qty.slabThickness'), bf = P('qty.beamFactor'), span = P('qty.columnSpan');
  const ca = P('qty.columnA'), cb = P('qty.columnB');
  const winH = P('qty.windowHeight'), wetWinH = P('qty.wetWindowHeight'), doorH = P('qty.doorHeight');
  const tileH = P('qty.wetTileHeight');
  const wallCore = rules.get('core.wallThickness');

  for (const f of input.floors) {
    const { W, D, height: h } = f;
    const area = W * D;
    const ext = 2 * (W + D);
    add('floorArea', area);
    // --- Taşıyıcı sistem
    add('concreteSlab', area * t * (1 + bf));
    const nx = Math.ceil(W / span - EPS) + 1, ny = Math.ceil(D / span - EPS) + 1;
    const cols = nx * ny;
    add('columnCount', cols);
    add('concreteColumn', cols * ca * cb * h);
    const corePer = rP(f.coreRect);
    add('concreteShear', corePer * wallCore * h);
    // merdiven: iki kol + sahanlıklar (eğik plak 0,15 m)
    const c = f.core;
    const flight = Math.hypot(c.perFlight * c.riserHeight, (c.perFlight - 1) * c.tread);
    add('concreteStair', c.nStairs * (2 * flight * c.flightWidth * 0.15 + 2 * c.flightWidth * (c.stairW - 0.5) * 0.15));
    add('formwork', area * (1 + P('qty.beamFormworkFactor')) + cols * 2 * (ca + cb) * h + 2 * corePer * h + ext * t);
    // --- Açıklıklar
    let winArea = 0, winCount = 0, intDoors = 0, entDoors = 0, balcDoors = 0, partition = 0, tileWall = 0, tileFloor = 0, parquet = 0, screed = 0, kitchenBack = 0, railing = 0, balcArea = 0;
    for (const u of f.units) {
      const res = f.rooms && f.rooms[u.no];
      if (u.commercial || !res || !res.ok) {
        // Dükkan / odasız birim: ön cephe vitrin, birim içi bölme yok
        const front = u.pieces.filter((r) => Math.abs(r[1]) < EPS).reduce((s, r) => s + (r[2] - r[0]), 0);
        if (u.commercial) { winArea += Math.max(0, front - 1.2) * (h - 1.0); winCount += front > 0 ? 1 : 0; entDoors++; }
        screed += u.gross * 0.95;
        tileFloor += u.commercial ? u.gross * 0.95 : 0;
        continue;
      }
      entDoors++;
      const inside = res.rooms.filter((r) => !r.outside);
      // iç bölme uzunluğu = (oda çevreleri toplamı − daire çevresi − aynı oda parçaları arası) / 2
      const roomPer = inside.reduce((s, r) => s + r.pieces.reduce((x, p) => x + rP(p), 0), 0);
      let samePieces = 0;
      for (const r of inside) for (let i = 0; i < r.pieces.length; i++) for (let j = i + 1; j < r.pieces.length; j++) samePieces += shared([r.pieces[i]], [r.pieces[j]]);
      const uPer = u.polygon ? polyPerim(u.polygon) : u.pieces.reduce((s, p) => s + rP(p), 0);
      partition += Math.max(0, (roomPer - uPer - 2 * samePieces) / 2);
      for (const r of res.rooms) {
        intDoors += (r.doors || []).length - (r.outside ? 1 : 0);
        if (r.outside) { balcDoors++; balcArea += r.area; const len = Math.max(r.w, r.d), dep = Math.min(r.w, r.d); railing += len + 2 * dep; continue; }
        for (const w of r.windows || []) { winArea += segLen(w) * (w.high ? wetWinH : winH); winCount++; }
        const per = r.pieces.reduce((x, p) => x + rP(p), 0);
        if (WET.has(r.kind)) { tileFloor += r.net; tileWall += Math.max(0, per * tileH - 0.8 * doorH); }
        else if (r.kind === 'mutfak') { tileFloor += r.net; kitchenBack += Math.max(r.w, r.d) * 0.6; }
        else if (DRY_FLOOR.has(r.kind)) parquet += r.net;
        screed += r.net;
      }
    }
    // Daireler/dolaşım arası duvarlar (çekirdek perdeleri hariç)
    const cells = [...f.units.map((u) => (u.polygon ? polyPerim(u.polygon) : u.pieces.reduce((s, p) => s + rP(p), 0))), ...f.circulation.map((cc) => rP(cc.rect))];
    const coreContact = shared([f.coreRect], [...f.units.flatMap((u) => u.pieces), ...f.circulation.map((cc) => cc.rect)]);
    const party = Math.max(0, (cells.reduce((s, v) => s + v, 0) + corePer - ext) / 2 - coreContact - (corePer - coreContact > 0 ? 0 : 0));
    for (const cc of f.circulation) { screed += rA(cc.rect); tileFloor += rA(cc.rect); }
    const openings = winArea + balcDoors * 0.9 * 2.2 + (f.circulation.some((cc) => cc.kind === 'entrance') ? 1.2 * 2.2 : 0);
    const extWall = Math.max(0, ext * h - openings);
    const partArea = Math.max(0, partition * (h - t) - intDoors * 0.9 * doorH);
    const partyArea = Math.max(0, party * (h - t) - entDoors * 1.0 * doorH);
    add('wallExterior', extWall);
    add('wallInterior', partArea);
    add('wallParty', partyArea);
    add('plasterInterior', extWall + 2 * partArea + 2 * partyArea + 2 * corePer * h + area - rA(f.coreRect));
    add('tileWall', tileWall + kitchenBack);
    add('tileFloor', tileFloor + balcArea);
    add('parquet', parquet);
    add('screed', screed + balcArea);
    add('paint', Math.max(0, extWall + 2 * partArea + 2 * partyArea - tileWall - kitchenBack) + area - rA(f.coreRect));
    add('facade', extWall);
    add('windowArea', winArea); add('windowCount', winCount);
    add('doorInterior', intDoors); add('doorUnit', entDoors); add('doorBalcony', balcDoors);
    add('railing', railing); add('balconyArea', balcArea);
    add('concreteSlab', balcArea * t);
  }
  // --- Bodrum ve temel
  const nb = input.basements || 0;
  const fpA = input.footprintArea;
  const bA = nb ? input.basementArea : fpA;
  const bPer = nb ? input.basementPerimeter : input.footprintPerimeter;
  add('concreteFoundation', bA * P('qty.raftThickness'));
  add('formwork', bPer * P('qty.raftThickness'));
  if (nb) {
    const hb = P('qty.basementHeight');
    add('concreteBasementWall', nb * bPer * P('qty.basementWall') * hb);
    add('concreteSlab', nb * input.basementArea * t * (1 + bf));
    add('formwork', nb * (input.basementArea * (1 + P('qty.beamFormworkFactor')) + 2 * bPer * hb));
    add('screed', nb * input.basementArea);
    add('waterproof', bA + nb * bPer * hb);
  } else add('waterproof', bA);
  // --- Çatı
  const roof = input.roofType || 'flat';
  if (roof === 'flat') { add('roof', fpA); add('waterproof', fpA); add('facade', input.footprintPerimeter * P('qty.parapetHeight')); }
  else { const s = P('qty.roofSlope'); add('roof', fpA * Math.sqrt(1 + s * s) * 1.08); }
  const concreteSuper = (q.concreteSlab || 0) + (q.concreteColumn || 0) + (q.concreteShear || 0) + (q.concreteStair || 0) + (q.concreteBasementWall || 0);
  const concreteTotal = concreteSuper + (q.concreteFoundation || 0);
  const rebar = (concreteSuper * P('qty.rebarSuper') + (q.concreteFoundation || 0) * P('qty.rebarFoundation')) / 1000;

  const items = [
    ['concrete', 'Kaba yapı', 'Beton (toplam, C30 varsayımı)', 'm³', concreteTotal, `Döşeme+kiriş ${r1(q.concreteSlab)}, kolon ${r1(q.concreteColumn)} (${q.columnCount} adet ${ca}×${cb}), perde ${r1(q.concreteShear)}, merdiven ${r1(q.concreteStair)}, temel ${r1(q.concreteFoundation)}${nb ? ', bodrum perde ' + r1(q.concreteBasementWall) : ''}`],
    ['rebar', 'Kaba yapı', 'Betonarme demiri', 'ton', rebar, `Üst yapı ${P('qty.rebarSuper')} kg/m³, temel ${P('qty.rebarFoundation')} kg/m³ varsayımı`],
    ['formwork', 'Kaba yapı', 'Kalıp', 'm²', q.formwork, 'Döşeme altı + kiriş payı + kolon/perde yüzeyleri + temel kenarı'],
    ['waterproof', 'Kaba yapı', 'Su yalıtımı', 'm²', q.waterproof, nb ? 'Temel altı + bodrum perde dışı' + (roof === 'flat' ? ' + teras çatı' : '') : 'Temel altı' + (roof === 'flat' ? ' + teras çatı' : '')],
    ['wallExt', 'Duvar', 'Dış duvar (açıklıklar düşülmüş)', 'm²', q.wallExterior, 'Kat çevresi × kat yüksekliği − pencere/kapı'],
    ['wallParty', 'Duvar', 'Daireler / koridor arası duvar', 'm²', q.wallParty, 'Daire ve dolaşım sınırları (çekirdek perdeleri hariç)'],
    ['wallInt', 'Duvar', 'İç bölme duvarı', 'm²', q.wallInterior, 'Oda bölmeleri, iç kapılar düşülmüş'],
    ['plaster', 'İnce yapı', 'İç sıva (duvar + tavan)', 'm²', q.plasterInterior, 'Bölmelerin iki yüzü, dış duvar iç yüzü, perde yüzleri, tavan'],
    ['screed', 'İnce yapı', 'Şap', 'm²', q.screed, 'Net zemin alanları'],
    ['tileFloor', 'İnce yapı', 'Yer seramiği', 'm²', q.tileFloor, 'Islak hacim, mutfak, ortak alan, balkon, dükkan zeminleri'],
    ['tileWall', 'İnce yapı', 'Duvar seramiği', 'm²', q.tileWall, `Islak hacimlerde ${tileH} m yükseklik + mutfak tezgâh arası`],
    ['parquet', 'İnce yapı', 'Parke / laminat', 'm²', q.parquet, 'Salon, yatak odaları, hol, antre'],
    ['paint', 'İnce yapı', 'İç boya', 'm²', q.paint, 'Sıva yüzeyleri − seramik kaplı yüzeyler'],
    ['facade', 'Cephe', 'Cephe kaplaması / boya', 'm²', q.facade, roof === 'flat' ? 'Dış duvar net alanı + parapet' : 'Dış duvar net alanı'],
    ['insulation', 'Cephe', 'Mantolama (ısı yalıtımı)', 'm²', q.facade, 'Cephe net alanı ile aynı'],
    ['roof', 'Çatı', roof === 'flat' ? 'Teras çatı' : 'Eğimli çatı örtüsü', 'm²', q.roof, roof === 'flat' ? 'Oturum alanı' : `Eğim %${Math.round(P('qty.roofSlope') * 100)}, saçak payı %8`],
    ['window', 'Doğrama', 'Pencere (PVC/alüminyum + çift cam)', 'm²', q.windowArea, `${q.windowCount} adet; pencere yüksekliği ${winH} m (ıslak hacim ${wetWinH} m)`],
    ['doorInt', 'Doğrama', 'İç kapı', 'adet', q.doorInterior, 'Oda kapıları'],
    ['doorUnit', 'Doğrama', 'Daire / dükkan giriş kapısı', 'adet', q.doorUnit, 'Çelik kapı (daire), vitrin kapısı (dükkan)'],
    ['doorBalc', 'Doğrama', 'Balkon kapısı', 'adet', q.doorBalcony, ''],
    ['railing', 'Doğrama', 'Balkon korkuluğu', 'm', q.railing, `Balkon toplamı ${r1(q.balconyArea)} m²`],
  ].map(([code, group, label, unit, qty, note]) => ({ code, group, label, unit, qty: Math.round((qty || 0) * 100) / 100, note }));
  A.push('Taşıyıcı sistem miktarları (beton, demir, kalıp) statik proje yapılmadan kesin değildir; ızgara aksı, kesitler ve donatı oranı varsayımdır.');
  A.push('Duvar ve kaplama miktarları oluşturulan plan geometrisinden hesaplanır; fire payı eklenmemiştir.');
  A.push('Tesisat (elektrik, sıhhi, mekanik), asansör, peyzaj, otopark ve proje/harç giderleri kapsam dışıdır.');
  return { items, assumptions: A, totals: { floorArea: q.floorArea, concrete: concreteTotal, rebar } };
}
const r1 = (v) => (Math.round((v || 0) * 10) / 10).toLocaleString('tr-TR');

/**
 * Maliyet: prices = { [code]: { mat, lab } } (birim fiyat, ₺). Fiyatı girilmeyen kalem hesaba katılmaz ve listelenir.
 */
export function computeCost(qty, prices = {}, { overheadRatio = 0.1, grossArea = 0 } = {}) {
  let mat = 0, lab = 0;
  const missing = [];
  const lines = qty.items.map((it) => {
    const p = prices[it.code] || {};
    const pm = num(p.mat), pl = num(p.lab);
    if (pm === null && pl === null) missing.push(it.label);
    const m = (pm || 0) * it.qty, l = (pl || 0) * it.qty;
    mat += m; lab += l;
    return { ...it, mat: m, lab: l, total: m + l, priced: pm !== null || pl !== null };
  });
  const overhead = (mat + lab) * overheadRatio;
  const total = mat + lab + overhead;
  return { lines, mat, lab, overhead, total, perM2: grossArea > 0 ? total / grossArea : null, missing, complete: missing.length === 0 };
}
const num = (v) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? null : Number(v));

/**
 * Kat karşılığı paylaşım. units: [{ no, kind: 'konut'|'dukkan', area, type }], prices: { konut, dukkan } (₺/m²)
 * Arsa sahibine düşen birimler, değer payı hedefe en yakın olacak şekilde deterministik olarak seçilir.
 */
export function shareScenario(units, prices, landShare, cost) {
  const vals = units.map((u) => ({ ...u, value: u.area * (num(prices[u.kind === 'dukkan' ? 'dukkan' : 'konut']) || 0) }));
  const total = vals.reduce((s, u) => s + u.value, 0);
  const target = total * landShare;
  // Değere göre azalan sırada; her birim, hedef sapmasını en çok azaltan tarafa verilir
  const sorted = vals.slice().sort((a, b) => b.value - a.value || String(a.no).localeCompare(String(b.no), 'tr', { numeric: true }));
  let land = 0;
  const owner = {};
  for (const u of sorted) {
    if (Math.abs(target - (land + u.value)) < Math.abs(target - land)) { owner[u.no] = 'arsa'; land += u.value; }
    else owner[u.no] = 'muteahhit';
  }
  const contractor = total - land;
  const profit = cost !== null && cost !== undefined ? contractor - cost : null;
  return {
    landShare, total, land, contractor, landRatio: total ? land / total : 0,
    units: vals.map((u) => ({ ...u, owner: owner[u.no] })),
    cost, profit, margin: profit !== null && cost ? profit / cost : null,
  };
}
