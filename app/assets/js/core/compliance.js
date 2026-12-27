/**
 * Denetim: modelin yönetmelik hükümleriyle satır satır karşılaştırılması.
 * Dayanak metinler: Planlı Alanlar İmar Yönetmeliği (PAİY, RG 01.07.2026-33297 değişikliği dahil) ve
 * Binaların Yangından Korunması Hakkında Yönetmelik (BYKHY). Sınır değerler rules-tr.json'dan okunur.
 *
 * Seviyeler: ihlal (hükme aykırı) · eksik (hüküm vermek için bilgi yok, değer varsayılmaz) ·
 *            uyari (planla/idareyle teyit gerekir) · uygun · bilgi (hüküm değil)
 */
import * as G from './geometry.js';
import { stairFor } from './floorplan.js';

export const LEVELS = [['ihlal', 'İhlal'], ['eksik', 'Eksik bilgi'], ['uyari', 'Uyarı'], ['uygun', 'Uygun'], ['bilgi', 'Bilgi']];
const f2 = (v) => (Math.round(v * 100) / 100).toFixed(2).replace('.', ',');
const LIVE = new Set(['salon', 'yatak', 'yatak2']);
const SIDE = { S: 'ön', N: 'arka', W: 'sol yan', E: 'sağ yan' };

/**
 * m: { zoningInput, z: {ok, results, notes}, alt, rooms(i) → {no: sonuç}, ledger, rules, nizam, subasman, roof, pending, party, edgeTypes }
 * Dönüş: [{ id, group, level, title, detail, ref, go: {view, params}, fix: {id, label} }]
 */
export function runCompliance(m) {
  const out = [];
  const { rules, z } = m;
  const inp = m.zoningInput, r = z.results || {};
  const g = (k) => rules.get(k);
  const add = (group, level, id, title, detail, ref, extra = {}) => out.push({ id, group, level, title, detail, ref, ...extra });
  /** v ≥ lim (min) ya da v ≤ lim (max) denetimi; tek satırda uygun/ihlal */
  const lim = (group, id, title, v, op, limit, unit, ref, extra) => {
    const ok = op === '>=' ? v >= limit - 1e-6 : v <= limit + 1e-6;
    add(group, ok ? 'uygun' : 'ihlal', id, title, `${f2(v)} ${unit} (${op === '>=' ? 'en az' : 'en çok'} ${f2(limit)} ${unit})`, ref, extra);
    return ok;
  };
  const P = 'Parsel ve imar', K = 'Kütle ve yükseklik', C = 'Merdiven ve asansör', U = 'Daireler', E = 'Emsal, otopark, sığınak';
  const imar = { go: { view: 'imar', params: {} } }, parsel = { go: { view: 'parsel', params: {} } }, kurgu = { go: { view: 'kurgu', params: {} } };

  /* ------------ bilgi eksikleri ------------ */
  if (!inp.points || inp.points.length < 3) { add(P, 'eksik', 'parsel', 'Parsel geometrisi yok', 'Köşe koordinatları veya ölçüler girilmeden denetim yapılamaz.', 'PAİY m.57/3', parsel); return out; }
  if (inp.taks == null) add(P, 'eksik', 'taks', 'TAKS girilmemiş', m.nizam === 'bitisik' ? 'Bitişik nizamda taban alanı çekmelerle sınırlandı.' : `Planda yoksa taban alanı en çok %${Math.round(g('zoning.taksCapNoTaks') * 100)} olabilir; hesap buna göre yapıldı.`, 'PAİY m.5/6, m.20/3', imar);
  if (inp.kaks == null) add(P, 'eksik', 'kaks', 'KAKS / emsal girilmemiş', 'Planda emsal yoksa katlar alanı TAKS × kat adedi ile bulunur.', 'PAİY m.21/4', imar);
  if (inp.maxFloors == null && inp.hmax == null) add(P, 'eksik', 'kat', 'Kat adedi ve yençok yok', 'En az biri imar durumundan girilmelidir.', 'PAİY m.9', imar);
  for (const [k, l] of [['front', 'Ön'], ['side', 'Yan'], ['rear', 'Arka']]) {
    if (inp.setbacks[k] == null && !(k === 'side' && m.nizam === 'bitisik')) add(P, 'eksik', 'cekme-' + k, `${l} bahçe mesafesi girilmemiş`, `Planda aksine hüküm yoksa en az ${f2(g(`zoning.${k}Min`))} m uygulanır.`, `PAİY m.23/1-${{ front: 'a', side: 'b', rear: 'c' }[k]}`, { ...imar, fix: { id: 'setback:' + k, label: `${f2(g(`zoning.${k}Min`))} m uygula` } });
  }
  if (m.pending) add(P, 'uyari', 'teyit', `Belgeden okunan ${m.pending} değer teyit bekliyor`, 'Belge okuma sonuçları teyit edilmeden kesin kabul edilmemelidir.', '—', imar);
  if (r.docAreaDiff !== undefined && r.docAreaDiff !== null) {
    const ratio = Math.abs(r.docAreaDiff) / inp.docArea;
    add(P, ratio > g('parcel.areaToleranceRatio') ? 'uyari' : 'uygun', 'alan', 'Geometrik alan ile tapu/çap alanı', `Fark ${f2(r.docAreaDiff)} m² (%${f2(ratio * 100)})`, 'PAİY m.57/3', parsel);
  }
  if (!z.ok) { (z.notes || []).filter((n) => n.level === 'error' && n.code !== 'setback-missing' && n.code !== 'floors-missing').forEach((n, i) => add(P, 'ihlal', 'imar-hata-' + i, 'İmar hesabı tamamlanamadı', n.text, 'İmar durumu', imar)); return out; }

  /* ------------ bahçe mesafeleri ------------ */
  const floors = r.floors;
  const extra = Math.max(0, floors - 4) * g('zoning.gardenPerFloor');
  for (const [k, l] of [['front', 'Ön'], ['side', 'Yan'], ['rear', 'Arka']]) {
    const v = inp.setbacks[k];
    if (v == null || (k === 'side' && m.nizam === 'bitisik')) continue;
    const need = g(`zoning.${k}Min`) + (k === 'front' ? 0 : extra);
    const ref = k === 'front' ? 'PAİY m.23/1-a' : `PAİY m.23/1-${k === 'side' ? 'b' : 'c'}${extra ? ', ç' : ''}`;
    if (v < need - 1e-6) add(P, 'uyari', 'bahce-' + k, `${l} bahçe ${f2(v)} m – yönetmelik değeri ${f2(need)} m`, `${k !== 'front' && extra ? `${floors} katlı binada 4 katın üzerindeki her kat için ${f2(g('zoning.gardenPerFloor'))} m artırılır. ` : ''}Uygulama imar planı daha küçük mesafeyi açıkça veriyorsa geçerlidir; vermiyorsa aykırıdır.`, ref, { ...imar, fix: { id: `setback:${k}:${need}`, label: `${f2(need)} m uygula` } });
    else add(P, 'uygun', 'bahce-' + k, `${l} bahçe mesafesi`, `${f2(v)} m (en az ${f2(need)} m)`, ref, imar);
  }

  /* ------------ çekme: kütle – parsel sınırı ------------ */
  if (r.footprint) {
    const w = r.footprint.world, pts = inp.points, bad = [];
    pts.forEach((a, i) => {
      const b = pts[(i + 1) % pts.length];
      let d = Infinity;
      w.forEach((q, j) => { d = Math.min(d, G.distPointSegment(q, a, b), G.distPointSegment(a, q, w[(j + 1) % w.length]), G.distPointSegment(b, q, w[(j + 1) % w.length])); });
      if (d < r.edgeSetbacks[i] - 0.011) bad.push(`K${i + 1} kenarında ${Math.round((r.edgeSetbacks[i] - d) * 100)} cm (${f2(d)} m < ${f2(r.edgeSetbacks[i])} m)`);
    });
    if (bad.length) add(P, 'ihlal', 'yaklasma', 'Bina yapı yaklaşma sınırını aşıyor', bad.join('; '), 'PAİY m.23/1', imar);
    else add(P, 'uygun', 'yaklasma', 'Bina yapı yaklaşma sınırı içinde', `${pts.length} parsel kenarının tamamı denetlendi.`, 'PAİY m.23/1', imar);

    /* ------------ TAKS / KAKS ------------ */
    const A = r.parcelArea, taks = r.footprintArea / A;
    if (inp.taks != null) lim(P, 'taks-deger', 'Taban alanı katsayısı (TAKS)', taks, '<=', inp.taks, '', 'İmar durumu, PAİY m.20', imar);
    else if (m.nizam !== 'bitisik') lim(P, 'taks-deger', 'Taban alanı katsayısı (planda TAKS yok)', taks, '<=', g('zoning.taksCapNoTaks'), '', 'PAİY m.5/6', imar);
    const L = m.ledger;
    if (L && inp.kaks != null) {
      const over = Math.max(0, L.cappedSum - L.cap);
      lim(P, 'kaks-deger', 'Kat alanı katsayısı (KAKS / emsal)', (L.emsalArea + over) / A, '<=', inp.kaks, '', 'İmar durumu, PAİY m.21, m.22', imar);
    }
  }

  /* ------------ kütle ------------ */
  const sub = Number(m.subasman) || 0;
  lim(K, 'subasman', 'Subasman kotu', sub, '<=', g('floor.subasmanMax'), 'm', 'PAİY m.4/1-yyy', { go: { view: 'kesit', params: {} } });
  if (sub < 0) add(K, 'ihlal', 'subasman-alt', 'Zemin kat ±0.00 kotunun altında', `${f2(sub)} m`, 'PAİY m.4/1-yyy', { go: { view: 'kesit', params: {} } });
  const nFloors = m.alt ? m.alt.floors.length : floors;
  const h = sub + r.groundHeight + (nFloors - 1) * r.typicalHeight;
  if (inp.hmax != null) lim(K, 'hmax', 'Bina yüksekliği (±0.00 – saçak)', h, '<=', inp.hmax, 'm', 'İmar durumu, PAİY m.4/1-n', imar);
  if (inp.maxFloors != null) add(K, nFloors <= inp.maxFloors ? 'uygun' : 'uyari', 'kat-adedi', 'Kat adedi', nFloors <= inp.maxFloors ? `${nFloors} kat (en çok ${inp.maxFloors})` : `${nFloors} kat, imar durumunda ${inp.maxFloors} kat: çekme kat ancak plan notu izin veriyorsa yapılabilir.`, 'İmar durumu', kurgu);
  const comm = inp.groundFloorUse === 'ticari';
  lim(K, 'kat-zemin', 'Zemin kat yüksekliği', r.groundHeight, '<=', comm ? g('floor.maxHeightCommercialGround') : g('floor.maxHeightResidential'), 'm', 'PAİY m.28/1', { go: { view: 'mevzuat', params: {} } });
  if (inp.buildingType !== 'ticari') lim(K, 'kat-normal', 'Normal kat yüksekliği', r.typicalHeight, '<=', g('floor.maxHeightResidential'), 'm', 'PAİY m.28/1-c', { go: { view: 'mevzuat', params: {} } });
  lim(K, 'ic-yukseklik', 'İç yükseklik (döşeme ve kaplama düşülmüş)', Math.min(r.groundHeight, r.typicalHeight) - g('qty.slabThickness') - 0.07, '>=', g('floor.minClearHeight'), 'm', 'PAİY m.28/4', { go: { view: 'mevzuat', params: {} } });
  if (r.footprint && m.roof && m.roof !== 'flat') {
    const span = Math.min(r.footprint.width, r.footprint.depth);
    lim(K, 'mahya', 'Mahya yüksekliği', (span / 2) * g('qty.roofSlope'), '<=', g('roof.maxRidge'), 'm', 'PAİY m.40/4', { go: { view: 'sonuc', params: { tab: 'cephe' } } });
  } else if (m.roof) lim(K, 'parapet', 'Teras çatı parapeti', Math.max(g('qty.parapetHeight'), 0), '>=', g('roof.parapet'), 'm', 'PAİY m.40/6 (çatı kullanıma açıksa)', { go: { view: 'mevzuat', params: {} } });

  const alt = m.alt;
  if (!alt) { add(U, 'eksik', 'plan', 'Kat planı oluşturulmadı', 'Daire dağılımı seçilmeden plan denetimi yapılamaz.', '—', kurgu); return out; }

  /* ------------ merdiven / asansör ------------ */
  const c = alt.core, total = nFloors + (r.basementCount || 0);
  const mev = { go: { view: 'mevzuat', params: {} } };
  lim(C, 'kol', 'Ortak merdiven kolu genişliği', c.flightWidth, '>=', inp.buildingType === 'ticari' ? 1.5 : 1.2, 'm', 'PAİY m.31/1-a', mev);
  lim(C, 'riht', `Rıht yüksekliği (${r.elevatorRequired ? 'asansörlü' : 'asansörsüz'} bina)`, Math.max(c.riserHeight, nFloors > 1 ? stairFor(c, r.groundHeight).riserHeight : 0), '<=', r.elevatorRequired ? 0.18 : 0.16, 'm', 'PAİY m.31/2-a', mev);
  lim(C, 'basamak', 'Basamak genişliği', c.tread, '>=', 0.27, 'm', 'PAİY m.31/2-b', mev);
  const form = (2 * c.riserHeight + c.tread) * 100;
  add(C, form >= 60 - 1e-6 && form <= 64 + 1e-6 ? 'uygun' : 'ihlal', 'formul', 'Basamak formülü 2a + b', `${f2(form)} cm (60–64 cm)`, 'PAİY m.31/2-b', mev);
  const stair = alt.floors[Math.min(1, nFloors - 1)].coreParts.find((p) => p.kind === 'stair');
  if (stair) {
    const q = stair.rect, F = alt.floors[0], b = m.party || {};
    const lit = Math.abs(q[1]) < 0.01 || Math.abs(q[3] - F.D) < 0.01 || (!b.left && Math.abs(q[0]) < 0.01) || (!b.right && Math.abs(q[2] - F.W) < 0.01);
    add(C, lit ? 'uygun' : 'uyari', 'merdiven-isik', 'Merdiven evinin doğal ışığı', lit ? 'Merdiven evi dış cepheden ışık alıyor.' : 'Merdiven evi iç bölgede: çatı ışıklığı (veya ışıklık) yapılması zorunludur. Çatı planında ışıklık gösterildi.', 'PAİY m.31/1-b', kurgu);
  }
  if (r.elevatorRequired) add(C, c.elevator ? 'uygun' : 'ihlal', 'asansor', 'Asansör zorunluluğu', `Bodrum dahil ${total} kat (≥ ${g('core.elevatorMinFloors')}): asansör ${c.elevator ? 'var' : 'YOK'}`, 'PAİY m.34/1', kurgu);
  else if (r.elevatorReserve) add(C, c.elevator ? 'uygun' : 'ihlal', 'asansor', 'Asansör yeri', `Bodrum dahil ${total} kat: asansör yeri bırakıl${c.elevator ? 'dı' : 'malıdır'}.`, 'PAİY m.34/1', kurgu);
  const above = alt.floors.slice(1).reduce((a, f) => a + f.units.filter((u) => !u.commercial).length, 0);
  const needTwo = (inp.maxFloors || nFloors) >= g('core.elevatorDoubleFloors') || above > g('core.elevatorDoubleUnits');
  if (needTwo) add(C, (c.elevators || 0) >= 2 ? 'uygun' : 'ihlal', 'asansor2', 'En az 2 asansör', `Zemin kat üzerinde ${above} konut, ${nFloors} kat; çekirdekte ${c.elevators || 0} asansör var.`, 'PAİY m.34/4', (c.elevators || 0) >= 2 ? kurgu : { ...kurgu, fix: { id: 'elevator2', label: '2 asansörlü çekirdek' } });
  if (r.structureHeight > g('fire.secondStairHeight')) add(C, c.nStairs >= 2 ? 'uygun' : 'ihlal', 'yangin', 'İkinci kaçış merdiveni', `Yapı yüksekliği (bodrum dahil) ${f2(r.structureHeight)} m > ${f2(g('fire.secondStairHeight'))} m; ${c.nStairs} merdiven var.`, 'BYKHY m.48/5-b', kurgu);
  else add(C, 'uygun', 'yangin', 'Kaçış merdiveni', `Yapı yüksekliği (bodrum dahil) ${f2(r.structureHeight)} m ≤ ${f2(g('fire.secondStairHeight'))} m: tek merdiven yeterli.`, 'BYKHY m.48/5-a', kurgu);
  const ent = alt.floors[0].circulation.find((x) => x.kind === 'entrance');
  if (ent) lim(C, 'giris', 'Bina giriş koridoru (net)', Math.min(ent.rect[2] - ent.rect[0], ent.rect[3] - ent.rect[1]) - g('unit.partyWall'), '>=', 1.5, 'm', 'PAİY m.30/1', mev);

  /* ------------ daireler ------------ */
  let checked = 0; const seen = new Set();
  alt.floors.forEach((F, i) => {
    const sig = F.units.map((u) => u.type + u.pieces.flat().map((v) => v.toFixed(2)).join()).join('|') + (i === 0 ? 'z' : '');
    if (seen.has(sig)) return; seen.add(sig);
    const rooms = F.commercial ? {} : m.rooms(i) || {};
    for (const u of F.units) {
      if (u.commercial || /^Ofis/.test(u.type)) continue;
      const go = { go: { view: 'sonuc', params: { tab: 'daire', kat: i, daire: u.no } } };
      const T = `${F.name}, daire ${u.no} (${u.type})`;
      if (u.status === 'illegal') add(U, 'uyari', `alan-${i}-${u.no}`, `${T}: çok küçük`, `${f2(u.gross)} m² brüt; asgari piyeslerin toplamına göre yetersiz görünüyor.`, 'PAİY m.29/1', go);
      const res = rooms[u.no];
      if (!res || !res.ok) { add(U, 'ihlal', `oda-${i}-${u.no}`, `${T}: oda planı sığmıyor`, (res && res.issues[0]) || 'Zorunlu piyesler yerleştirilemedi.', 'PAİY m.29/1', kurgu); continue; }
      checked++;
      const rs = res.rooms, has = (k) => rs.some((x) => x.kind === k);
      const nRooms = rs.filter((x) => LIVE.has(x.kind)).length;
      const kitchen = has('mutfak') || rs.some((x) => x.openKitchen || /mutfak/i.test(x.label));
      const miss = [!has('salon') && 'oturma odası', u.type !== '1+0' && !has('yatak') && !has('yatak2') && 'yatak odası', !kitchen && 'mutfak', !has('banyo') && 'banyo', !has('wc') && nRooms > 3 && 'tuvalet'].filter(Boolean);
      if (miss.length) add(U, 'ihlal', `piyes-${i}-${u.no}`, `${T}: zorunlu piyes eksik`, miss.join(', '), 'PAİY m.29/1-2', go);
      for (const x of rs) {
        if (x.outside) continue;
        if (x.checks && x.checks.issues) for (const t of x.checks.issues) {
          const law = /^(Net alan|Dar kenar)/.test(t) && ['salon', 'yatak', 'mutfak', 'banyo', 'wc', 'hol', 'antre'].includes(x.kind);
          if (law) add(U, 'ihlal', `olcu-${i}-${u.no}-${x.id}-${t.slice(0, 3)}`, `${T}: ${x.label}`, t.replace(/ \([^)]*\)\.?$/, '.'), x.kind === 'hol' || x.kind === 'antre' ? 'PAİY m.29/3' : 'PAİY m.29/1', go);
        }
        if (LIVE.has(x.kind) && !(x.windows && x.windows.length)) add(U, 'ihlal', `isik-${i}-${u.no}-${x.id}`, `${T}: ${x.label} penceresiz`, 'Oturma ve yatak odaları doğrudan dışarıdan ışık ve hava almalıdır.', 'PAİY m.32/1', go);
        if (x.kind === 'mutfak' && !(x.windows && x.windows.length)) add(U, 'uyari', `mutfak-${i}-${u.no}`, `${T}: mutfak penceresiz`, 'Mutfak dış cepheden veya ışıklıktan yararlanmalıdır.', 'PAİY m.32/1', go);
        for (const wd of x.windows || []) if ((F.blind || {}).left && wd.side === 'W' || (F.blind || {}).right && wd.side === 'E') add(U, 'ihlal', `sagir-${i}-${u.no}-${x.id}`, `${T}: komşu duvarında pencere`, 'Bitişik nizamda komşu sınırındaki duvarda pencere/kapı açılamaz.', 'PAİY m.39/4', go);
      }
      const e = rs.find((x) => x.entrance);
      if (e && e.entrance.width < g('door.unitEntrance') - 1e-6) add(U, 'ihlal', `kapi-${i}-${u.no}`, `${T}: giriş kapısı dar`, `${f2(e.entrance.width)} m (en az ${f2(g('door.unitEntrance'))} m net)`, 'PAİY m.39/1-c', go);
      const nd = rs.flatMap((x) => (x.outside ? [] : (x.doors || []).filter((d) => d.width < g('door.room') - 1e-6).map(() => x.label)));
      if (nd.length) add(U, 'ihlal', `ickapi-${i}-${u.no}`, `${T}: iç kapı dar`, `${[...new Set(nd)].join(', ')} (en az ${f2(g('door.room'))} m net)`, 'PAİY m.39/1-c', go);
      if (res.balconyBlocked) add(U, 'bilgi', `balkon-${i}-${u.no}`, `${T}: balkon yapılamıyor`, `Salonun baktığı cephede çıkma parsel sınırına ${f2(g('overhang.minToBoundary'))} m'den fazla yaklaşırdı.`, 'PAİY m.41/1-b', go);
      if (res.balcony && F.overhang && res.balcony.depth > F.overhang[res.balcony.side] + 1e-6) add(U, 'ihlal', `cikma-${i}-${u.no}`, `${T}: balkon çıkması fazla`, `${SIDE[res.balcony.side]} cephede ${f2(res.balcony.depth)} m (en çok ${f2(F.overhang[res.balcony.side])} m)`, 'PAİY m.41/1-b', go);
    }
  });
  if (checked && !out.some((x) => x.group === U && x.level === 'ihlal')) add(U, 'uygun', 'daire-ok', 'Piyesler, ölçüler, kapılar ve doğal ışık', `${checked} farklı daire planı denetlendi; asgari ölçülerin altında piyes yok.`, 'PAİY m.29, m.32, m.39', { go: { view: 'sonuc', params: { tab: 'kat' } } });

  /* ------------ emsal harici, otopark, sığınak ------------ */
  const L = m.ledger, led = { go: { view: 'sonuc', params: { tab: 'emsal' } } };
  if (L) {
    lim(E, 'yuzde30', 'Emsal harici alanlar / emsal', L.capRatio * 100, '<=', g('emsal.excludedRatio') * 100, '%', 'PAİY m.5/8', led);
    if (L.shafts) add(E, 'bilgi', 'baca', 'Hava bacaları', `Kat planında ${L.shafts} hava bacası (0,60 × 0,60 m) yeri ayrılmalıdır; planda henüz çizilmez.`, 'PAİY m.32/3-5', led);
  }
  const BM = m.basement, Q = 'Bodrum', bd = { go: { view: 'bodrum', params: {} } };
  if (BM) {
    const nc = BM.need.cars, why = BM.need.rows.map((x) => `${x.label}: ${x.units}`).join(', ');
    if (!r.basementCount) { if (nc || BM.shelter.required) add(Q, 'uyari', 'otopark', `Otopark: ${nc} araç gerekli, bodrum yok`, `${why}. Otopark bodrumda, arka/yan bahçede veya belediyenin kabulüyle bedelle karşılanır.${BM.shelter.required ? ` ${f2(BM.shelter.net)} m² net sığınak da gerekir.` : ''}`, 'Otopark Yön. m.4, Ek-1', bd); }
    else if (!BM.ok) add(Q, 'ihlal', 'otopark', 'Bodrum planı kurulamadı', BM.warnings[0] || '', 'Otopark Yön. m.5/1', bd);
    else {
      const l0 = BM.levels[0], last = BM.levels[BM.levels.length - 1], slab = g('qty.slabThickness'), beam = g('basement.beam'), num2 = (id, t, v, op, lm, u, ref) => lim(Q, id, t, v, op, lm, u, ref, bd);
      add(Q, BM.placed >= nc ? 'uygun' : 'ihlal', 'otopark', `Otopark: ${BM.placed} yer / ${nc} araç`, `${why}. Belediye meclisi oranları artırabilir.`, 'Otopark Yön. m.8, Ek-1', bd);
      num2('rampa-egim', 'Rampa eğimi', BM.ramp.slope * 100, '<=', BM.umumi ? 15 : g('parking.rampSlope') * 100, '%', 'Otopark Yön. m.5/1-h-5');
      num2('rampa-en', 'Rampa net genişliği', g('parking.rampWidth'), '>=', 2.75, 'm', 'Otopark Yön. m.5/1-h-6');
      add(Q, BM.ramp.where === 'bina' ? 'uyari' : 'uygun', 'rampa-yer', 'Rampa başlangıcı', BM.ramp.where === 'bina' ? 'Rampa parsel sınırında başlıyor ancak bina içinden geçiyor; zemin katta araç geçişi ayrılmalıdır.' : 'Rampa parsel sınırı içinde başlıyor, yola dik.', 'Otopark Yön. m.5/1-c; PAİY m.16/5', bd);
      add(Q, BM.aisle >= g('parking.aisle') - 1e-6 ? 'uygun' : BM.placed < 15 ? 'uyari' : 'ihlal', 'yol', 'Otopark yolu genişliği', `${f2(BM.aisle)} m; 90° parkta en az 6,00 m, 15 araçtan az ve tek yönlü düzende 4,90 m.`, 'Otopark Yön. m.5/1-h-7', bd);
      num2('bodrum-yukseklik', 'Otopark net yüksekliği (kiriş altı)', l0.h - slab - beam, '>=', g('parking.headroom'), 'm', 'Otopark Yön. m.5/1-h-4; PAİY m.28');
      const sub = m.subasman || 0; if (l0.area > r.footprint.area + 5) num2('bahce-alti', 'Bahçe altındaki kısmın net yüksekliği', Math.min(0, sub) - g('basement.soil') - g('basement.gardenSlab') - l0.z, '>=', g('parking.headroom'), 'm', 'Otopark Yön. m.5/1-b, h-4');
      if (BM.scope === 'on') add(Q, 'uyari', 'on-bahce', 'Ön bahçe altında bodrum', `Parsel sınırına ${f2(g('basement.frontMin'))} m mesafe bırakıldı; idarenin uygun görmesi gerekir.`, 'PAİY m.23/2; Otopark Yön. m.5/1-b', bd);
      if (BM.ev) add(Q, 'uygun', 'elektrikli', 'Elektrikli araç yeri', `${BM.ev} yer (zorunlu otopark ≥ 20: en az %5)`, 'Otopark Yön. m.5/1-j', bd);
      if (BM.umumi) { const nd = BM.levels.flatMap((l) => l.stalls).filter((x) => x.kind === 'engelli').length, w = Math.max(1, Math.ceil(BM.placed / 20)); add(Q, nd >= w ? 'uygun' : 'ihlal', 'engelli', 'Engelli park yeri', `${nd} yer (en az ${w}; 3,50 m genişlik)`, 'Otopark Yön. m.4, m.5/1-h', bd); }
      if (BM.shelter.required) {
        const s = BM.shelterRoom;
        add(Q, s && s.net >= BM.shelter.net - 0.01 ? 'uygun' : 'ihlal', 'siginak', `Sığınak: ${f2(BM.shelter.net)} m² net gerekli`, s ? `Planda ${f2(s.net)} m² net (WC ve niş hariç), ${BM.shelter.persons} kişi, ${BM.shelter.wcPairs} erkek + ${BM.shelter.wcPairs} kadın WC; giriş dik açı dönüşlü.` : 'Bu bodruma sığmadı.', 'Sığınak Yön. m.7-8 (RG 07.11.2025)', bd);
        num2('siginak-yukseklik', 'Sığınak net yüksekliği', last.h - slab, '>=', g('shelter.minHeight'), 'm', 'Sığınak Yön. m.8');
        if (s && BM.shelter.exits > 1 && !s.door2) add(Q, 'uyari', 'siginak-cikis', 'Sığınakta ikinci çıkış', '100 m²’den büyük sığınakta iki çıkış gerekir; ikinci çıkış planda yerleştirilemedi.', 'Sığınak Yön. m.8', bd);
        add(Q, 'bilgi', 'siginak-kabuk', 'Sığınak kabuğu ve havalandırma', 'Dışa bakan duvar ve tavan 60 cm betonarme veya üstünde en az 60 cm toprak olmalı; mekanik havalandırma zorunlu, jeneratör sığınak dışında. Statik ve mekanik projede çözülür.', 'Sığınak Yön. m.8', bd);
      } else add(Q, 'uygun', 'siginak', 'Sığınak gerekmiyor', `Konut ${g('shelter.minUnits')} bağımsız bölümün altında.`, 'Sığınak Yön. m.7', bd);
      const wt = last.rooms.find((x) => x.kind === 'su'); add(Q, wt ? 'uygun' : 'uyari', 'su-deposu', `Su deposu: ${f2(BM.tank)} m³`, wt ? `${f2(wt.net)} m² oda ayrıldı (depo + hidrofor).` : 'Bodrumda yer kalmadı; bahçede gömülü depo gerekir.', 'PAİY m.36', bd);
      const la = (BM.lobby[2] - BM.lobby[0]) * (BM.lobby[3] - BM.lobby[1]);
      if (inp.buildingType !== 'ticari' && total > 4) add(Q, la <= 6.01 ? 'uygun' : 'uyari', 'bodrum-ygh', 'Merdiven önünde yangın güvenlik holü', `Bodrumdaki hol ${f2(la)} m²; yangın güvenlik holü 3–6 m² olmalıdır. ${la > 6 ? 'Holün bir bölümü yangın kapısıyla ayrılmalıdır.' : ''}`, 'BYKHY m.34/3, m.48/6', bd);
      const park = BM.levels.reduce((a, l) => a + l.parkArea, 0);
      if (park > 600) add(Q, 'uyari', 'sprinkler', 'Kapalı otoparkta yağmurlama', `Otopark ${f2(park)} m² (> 600 m²): yağmurlama sistemi gerekir${park > 2000 ? '; 2000 m² aşıldığı için mekanik duman tahliyesi de zorunlu' : ''}.`, 'BYKHY m.60, m.96', bd);
    }
  }
  return out;
}

export function countLevels(items) {
  const c = { ihlal: 0, eksik: 0, uyari: 0, uygun: 0, bilgi: 0 };
  for (const x of items) c[x.level]++;
  return c;
}
