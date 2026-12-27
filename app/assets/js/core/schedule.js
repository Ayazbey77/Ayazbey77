/**
 * Mahal numaralama, doğrama (kapı/pencere) tipleri, aks sistemi ve kot zinciri.
 * Tamamı kat planından türetilir; elle girilen ikinci bir liste yoktur.
 */
import { basementRooms } from './basement.js';
const R2 = (v) => Math.round(v * 100) / 100;

/** Kat kodu (Dijital Proje Yön. EK-2 Tablo 2.14): B01, K00, K01 … */
export const floorCode = (i) => (i < 0 ? 'B' : 'K') + String(Math.abs(i)).padStart(2, '0');

/** Mahal kısaltmaları (EK-3 Tablo 3.2) */
export const ROOM_ABBR = { salon: 'SLN', mutfak: 'MUT', yatak: 'EBY', yatak2: 'YTO', banyo: 'BAN', wc: 'WCC', antre: 'ANT', hol: 'HOL', depo: 'DEP', balkon: 'BLK', hall: 'KHL', corridor: 'KOR', entrance: 'GIH', stair: 'MRD', elevator: 'ASN', shaft: 'SFT', ofis: 'OFS', yonetici: 'YMO', toplanti: 'TPO', dukkan: 'DKN' };

/**
 * Mahal listesi. Numara EK-3 Tablo 3.1'e göre Kat_Bölüm_Sıra: K01_D04_001 (D: daire, T: ticari, ORT: ortak alan).
 * Dönüş: { list: [{no, floor, floorIndex, unit, type, label, kind, abbr, net, id}], map: {"kat|daire|oda": no} }
 */
export function roomSchedule(floors, roomsOf, basement = null) {
  const list = [], map = {};
  if (basement && basement.ok) for (const l of basement.levels.slice().reverse()) basementRooms(l, basement).forEach((r, k) => { const no = `${floorCode(-l.index)}_ORT_${String(k + 1).padStart(3, '0')}`; map[`${-l.index}|ortak|${r.id}`] = no; list.push({ no, floor: l.name, floorIndex: -l.index, unit: 'Ortak', type: '', label: r.label, kind: r.kind, abbr: r.abbr, net: r.net, id: r.id }); });
  floors.forEach((f, i) => {
    const cnt = {};
    const next = (sec) => { cnt[sec] = (cnt[sec] || 0) + 1; return `${floorCode(i)}_${sec}_${String(cnt[sec]).padStart(3, '0')}`; };
    const put = (sec, key, row) => { const no = next(sec); map[`${i}|${key}`] = no; list.push({ no, floor: f.name, floorIndex: i, ...row, net: R2(row.net) }); };
    const A = (r) => (r[2] - r[0]) * (r[3] - r[1]);
    f.circulation.forEach((c, k) => put('ORT', `ortak|${k}`, { unit: 'Ortak', type: '', label: c.label, kind: c.kind, abbr: ROOM_ABBR[c.kind] || 'ORT', net: A(c.rect), id: k }));
    f.coreParts.filter((p) => ['stair', 'elevator', 'shaft'].includes(p.kind)).forEach((p) => put('ORT', `core|${p.label}`, { unit: 'Ortak', type: '', label: p.label, kind: p.kind, abbr: ROOM_ABBR[p.kind], net: A(p.rect), id: p.label }));
    const rooms = f.commercial ? {} : roomsOf(i) || {};
    for (const u of f.units.slice().sort((a, b) => String(a.no).localeCompare(String(b.no), 'tr', { numeric: true }))) {
      const res = rooms[u.no], n = String(u.no).replace(/\D/g, ''), sec = (u.commercial ? 'T' : 'D') + n.padStart(2, '0').slice(-2);
      if (!res || !res.ok) { put(sec, `${u.no}|*`, { unit: u.no, type: u.commercial ? 'Dükkan' : u.type, label: u.commercial ? 'Dükkan' : 'Daire (oda planı yok)', kind: u.commercial ? 'dukkan' : 'unit', abbr: u.commercial ? 'DKN' : 'DGR', net: u.net, id: '*' }); continue; }
      for (const r of res.rooms) put(sec, `${u.no}|${r.id}`, { unit: u.no, type: u.type, label: r.label, kind: r.kind, abbr: ROOM_ABBR[r.kind] || 'ODA', net: r.net, id: r.id });
    }
  });
  return { list, map };
}

/** Doğrama çizelgesi: aynı ölçüdeki kapı ve pencereler tek tipte toplanır (K1…, P1…) */
export function openingSchedule(floors, roomsOf, rules, groundHeight = 3, basement = null) {
  const D = new Map(), W = new Map();
  const put = (M, key, row, i) => { const e = M.get(key) || { ...row, count: 0, floors: {} }; e.count++; e.floors[i] = (e.floors[i] || 0) + 1; M.set(key, e); };
  const dh = rules.get('qty.doorHeight'), wh = rules.get('qty.windowHeight'), wet = rules.get('qty.wetWindowHeight');
  const dist = (w) => Math.hypot(w.b[0] - w.a[0], w.b[1] - w.a[1]);
  if (basement && basement.ok) for (const l of basement.levels) {
    const i = -l.index;
    if (l.ramp) put(D, 'otopark', { place: 'Otopark giriş kapısı', w: rules.get('parking.rampWidth'), h: 2.2, material: 'Motorlu seksiyonel / panjur' }, i);
    if (l.lobbyDoor) put(D, 'ygh', { place: 'Otopark holü yangın kapısı', w: 1, h: 2.1, material: '90 dk duman sızdırmaz, kendiliğinden kapanır' }, i);
    for (const q of l.rooms) { if (q.kind === 'siginak') { put(D, 'siginak', { place: 'Sığınak kapısı', w: 0.9, h: 2.1, material: 'Demir (Sığınak Yön.)' }, i); if (q.door2) put(D, 'siginak', { place: 'Sığınak kapısı' }, i); for (const s of q.parts) if (/^WC/.test(s.label)) put(D, 'swc', { place: 'Sığınak WC kapısı', w: 0.8, h: 2.1, material: 'Ahşap / PVC' }, i); } else if (q.door) put(D, 'teknik', { place: 'Teknik hacim kapısı', w: 1, h: 2.1, material: 'Çelik, yangına dayanıklı' }, i); }
  }
  floors.forEach((f, i) => {
    if (i === 0) put(D, 'bina', { place: 'Bina girişi', w: Math.max(1.5, rules.get('door.building')), h: 2.4, material: 'Alüminyum + cam, çift kanat', net: 1.5 }, i);
    for (const p of f.coreParts) if (p.kind === 'elevator') put(D, 'asansor', { place: 'Asansör kat kapısı', w: 0.9, h: 2.1, material: 'Otomatik sürgülü' }, i);
    const rooms = f.commercial ? {} : roomsOf(i) || {};
    for (const u of f.units) {
      if (u.commercial) { const fr = Math.min(3, Math.max(1.5, u.facade.front - 0.6)); put(W, 'vitrin' + fr.toFixed(1), { place: 'Dükkan vitrini', w: R2(fr), h: R2(groundHeight - 1), sill: 0.1, material: 'Alüminyum + temperli cam' }, i); continue; }
      const res = rooms[u.no];
      if (!res || !res.ok) continue;
      for (const r of res.rooms) {
        if (r.entrance) put(D, 'daire' + r.entrance.width.toFixed(2), { place: 'Daire giriş kapısı', w: R2(r.entrance.width), h: dh, material: 'Çelik kapı' }, i);
        for (const d of r.doors || []) {
          const place = r.outside ? 'Balkon kapısı' : ['banyo', 'wc'].includes(r.kind) ? 'Islak hacim kapısı' : 'Oda kapısı';
          put(D, place + d.width.toFixed(2), { place, w: R2(d.width), h: r.outside ? 2.2 : dh, material: r.outside ? 'PVC / alüminyum, ısıcam' : 'Ahşap iç kapı' }, i);
        }
        for (const w of r.windows || []) {
          const L = Math.round(dist(w) * 20) / 20;
          put(W, (w.high ? 'v' : 'p') + L.toFixed(2), { place: w.high ? 'Islak hacim (vasistas)' : 'Oda penceresi', w: L, h: w.high ? wet : wh, sill: w.high ? 1.6 : 0.9, material: 'PVC / alüminyum, ısıcam' }, i);
        }
      }
    }
  });
  const fin = (M, p) => [...M.values()].sort((a, b) => b.w - a.w || b.h - a.h).map((e, k) => ({ code: p + (k + 1), ...e, area: R2(e.w * e.h), total: R2(e.w * e.h * e.count) }));
  return { doors: fin(D, 'K'), windows: fin(W, 'P') };
}

/**
 * Aks sistemi önerisi: dış cephe ve çekirdek kenarları sabit akslardır; aralar azami açıklığı aşmayacak şekilde bölünür.
 * x aksları rakam, y aksları harf. Taşıyıcı sistem kararı statik projeye aittir.
 */
export function computeAxes(floor, span = 5) {
  const div = (fixed, max) => {
    const s = [...new Set(fixed.map((v) => R2(v)))].sort((a, b) => a - b).filter((v, i, a) => i === 0 || i === a.length - 1 || (v - a[i - 1] >= 1.2 && a[a.length - 1] - v >= 1.2));
    const out = [];
    for (let i = 0; i < s.length; i++) {
      out.push(s[i]);
      if (i + 1 < s.length) { const L = s[i + 1] - s[i], n = Math.ceil(L / max - 1e-6); for (let k = 1; k < n; k++) out.push(R2(s[i] + (L * k) / n)); }
    }
    return out;
  };
  const c = floor.coreRect;
  const xs = div([0, c[0], c[2], floor.W], span), ys = div([0, c[1], c[3], floor.D], span);
  const L = 'ABCDEFGHJKLMNPRSTUVYZ';
  return { x: xs.map((v, i) => ({ v, name: String(i + 1) })), y: ys.map((v, i) => ({ v, name: L[i] || 'Z' + i })) };
}

/** Kot zinciri: temel altından çatıya; planda, kesitte ve görünüşte aynı liste kullanılır */
export function levels({ floors, groundHeight, typicalHeight, subasman = 0, basements = 0, basementHeight = 3, raft = 0.8, roof = 'flat', parapet = 1.1, ridge = 0 }) {
  const out = [];
  let z = subasman;
  floors.forEach((f, i) => { const h = i === 0 ? groundHeight : typicalHeight; out.push({ key: 'kat' + i, name: f.name, z: R2(z), h, floor: i }); z += h; });
  const top = R2(z);
  const base = [];
  for (let b = 1; b <= basements; b++) base.unshift({ key: 'bodrum' + b, name: `${b}. bodrum kat`, z: R2(subasman - b * basementHeight), h: basementHeight, floor: -b });
  const low = basements ? subasman - basements * basementHeight : Math.min(subasman, 0) - 0.3;
  return {
    list: [{ key: 'temel', name: 'Temel alt kotu', z: R2(low - raft), h: raft, floor: null }, ...base, ...out, { key: 'sacak', name: 'Saçak (son kat tavan)', z: top, h: 0, floor: null }, roof === 'flat' ? { key: 'parapet', name: 'Parapet üstü', z: R2(top + parapet), h: 0, floor: null } : { key: 'mahya', name: 'Mahya', z: R2(top + ridge), h: 0, floor: null }],
    top, low: R2(low), raft,
  };
}
export const kot = (z) => (Math.abs(z) < 0.005 ? '±0.00' : (z > 0 ? '+' : '−') + Math.abs(z).toFixed(2));
