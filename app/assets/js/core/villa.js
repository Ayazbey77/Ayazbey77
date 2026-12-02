/**
 * AYAZ STUDIO – Villa yerleşim ve plan motoru (Aşama 3)
 * - Yapı yaklaşma sınırı içinde (ön kenar çerçevesinde) sıralar halinde villa yerleşimi
 * - Düzen: müstakil (blok = 1 villa), ikiz (blok = 2), sıra (blok = 4); bloklar arası villa.gap
 * - Toplam taban alanı TAKS'la, toplam inşaat alanı emsalle sınırlandırılır; belirleyici kısıt açıklanır
 * - Villa katları: zemin (salon, mutfak, misafir odası, WC), üst (yatak odaları, banyolar), çatı katı
 */
import { intervalsAtY, rectangle, area as polyArea } from './geometry.js';

const R2 = (v) => Math.round(v * 100) / 100;
const BLOCK = { mustakil: 1, ikiz: 2, sira: 4 };
export const ARR_LABEL = { mustakil: 'Müstakil', ikiz: 'İkiz', sira: 'Sıra (bitişik)' };

function intersect(A, B) {
  const out = [];
  let i = 0, j = 0;
  while (i < A.length && j < B.length) {
    const lo = Math.max(A[i][0], B[j][0]), hi = Math.min(A[i][1], B[j][1]);
    if (hi - lo > 1e-9) out.push([lo, hi]);
    if (A[i][1] < B[j][1]) i++; else j++;
  }
  return out;
}

/** y aralığı boyunca tamamen içeride kalan x aralıkları */
function freeIntervals(polys, y0, y1) {
  const ys = new Set([y0 + 1e-7, y1 - 1e-7]);
  for (const p of polys) for (const q of p) if (q[1] > y0 && q[1] < y1) { ys.add(q[1] - 1e-7); ys.add(q[1] + 1e-7); }
  let cur = null;
  for (const y of ys) { const iv = intervalsAtY(polys, y); cur = cur === null ? iv : intersect(cur, iv); if (!cur.length) break; }
  return cur || [];
}

/**
 * polys: yerel çerçevede yaklaşma sınırı poligonları (ön kenar y = min)
 * opt: { count (0 = azami), width, depth, arrangement, floors, taksArea, kaksArea }
 */
export function planVillaSite(polys, opt, rules) {
  const notes = [];
  const Wv = opt.width || rules.get('villa.width'), Dv = opt.depth || rules.get('villa.depth');
  const gap = rules.get('villa.gap'), rowGap = rules.get('villa.rowGap');
  const per = BLOCK[opt.arrangement] || 1;
  const floors = Math.max(1, Math.min(opt.floors, rules.get('villa.maxFloors')));
  if (opt.floors > floors) notes.push({ level: 'info', text: `Villa kat adedi ${floors} ile sınırlandı (villa.maxFloors parametresi; imar ${opt.floors} kata izin veriyor).` });
  const all = polys.flat();
  const minY = Math.min(...all.map((p) => p[1])), maxY = Math.max(...all.map((p) => p[1]));
  const slots = [];
  for (let y = minY; y + Dv <= maxY + 1e-6; y += Dv + rowGap) {
    const ivs = freeIntervals(polys, y, y + Dv);
    for (const [a, b] of ivs) {
      let x = a;
      while (x + Wv <= b + 1e-6) {
        // blok: per villa yan yana (ortak duvar), blok sonunda boşluk
        let k = 0;
        while (k < per && x + Wv <= b + 1e-6) { slots.push({ x, y, block: `${R2(y)}:${R2(a)}:${slots.length - k}`, idx: k }); x += Wv; k++; }
        x += gap;
      }
    }
  }
  const capGeom = slots.length;
  const capTaks = opt.taksArea ? Math.floor(opt.taksArea / (Wv * Dv) + 1e-9) : Infinity;
  const capKaks = opt.kaksArea ? Math.floor(opt.kaksArea / (Wv * Dv * floors) + 1e-9) : Infinity;
  const cap = Math.min(capGeom, capTaks, capKaks);
  const gov = cap === capGeom ? 'yerleşim geometrisi (çekmeler, villa ölçüleri ve aralıklar)' : cap === capTaks ? 'TAKS (toplam taban alanı)' : 'KAKS / emsal (toplam inşaat alanı)';
  notes.push({ level: 'info', text: `Azami villa sayısı ${cap}: geometri ${capGeom}, TAKS ${capTaks === Infinity ? '—' : capTaks}, emsal ${capKaks === Infinity ? '—' : capKaks}. Belirleyici: ${gov}.` });
  let count = opt.count > 0 ? Math.min(opt.count, cap) : cap;
  if (opt.count > cap) notes.push({ level: 'warn', text: `İstenen ${opt.count} villa sığmıyor; ${cap} villa yerleştirildi (${gov}).` });
  if (!cap) notes.push({ level: 'error', text: `Yaklaşma sınırı içine ${Wv} × ${Dv} m villa yerleştirilemiyor. Villa ölçülerini küçültün.` });
  // İkiz/sıra düzende yarım kalan blokları önlemek için ilk 'count' slot alınır (önden arkaya, soldan sağa)
  const villas = slots.slice(0, count).map((s, i) => ({ no: `V${i + 1}`, local: rectangle(Wv, Dv, s.x, s.y), x: s.x, y: s.y, attached: per > 1 }));
  return {
    ok: count > 0, villas, notes, Wv, Dv, floors, capacity: { geom: capGeom, taks: capTaks, kaks: capKaks, max: cap }, governing: gov,
    totalFootprint: count * Wv * Dv, totalArea: count * Wv * Dv * floors, arrangement: opt.arrangement || 'mustakil',
  };
}

/** Villa katları: iç merdiven sol-ön köşede; kat objeleri kat planı çizicisiyle uyumludur */
export function villaFloors(Wv, Dv, floors, heights) {
  const stair = [0, 0, 2.8, 4.8];
  const pieces = [[0, stair[3], Wv, Dv], [stair[2], 0, Wv, stair[3]]];
  const gross = Wv * Dv - (stair[2] - stair[0]) * (stair[3] - stair[1]);
  const poly = [[0, stair[3]], [stair[2], stair[3]], [stair[2], 0], [Wv, 0], [Wv, Dv], [0, Dv]];
  const core = { width: 2.8, depth: 4.8, stairW: 2.8, stairD: 4.8, flightWidth: 1.0, perFlight: Math.ceil(Math.ceil(heights[0] / 0.18) / 2), riserHeight: heights[0] / Math.ceil(heights[0] / 0.18), tread: 0.27, nStairs: 1, elevator: false, risers: Math.ceil(heights[0] / 0.18) };
  const out = [];
  for (let i = 0; i < floors; i++) {
    const program = i === 0 ? 'villa-zemin' : i === 1 ? 'villa-ust' : 'villa-cati';
    const facade = { front: Wv - stair[2] + (i ? 0 : 0), rear: Wv, left: Dv - stair[3], right: Dv };
    facade.total = facade.front + facade.rear + facade.left + facade.right;
    const u = { slot: 'V', no: 'V', type: 'Villa', program, pieces: pieces.map((p) => p.slice()), polygon: poly, gross, net: gross * 0.85, facade, door: 1, commonShare: 0, grossWithCommon: gross, status: 'ok' };
    out.push({
      index: i, name: i === 0 ? 'Zemin kat' : i === 1 ? '1. kat' : `${i}. kat (çatı katı)`, W: Wv, D: Dv, units: [u],
      circulation: [{ kind: i === 0 ? 'entrance' : 'hall', label: i === 0 ? 'Giriş + merdiven' : 'Merdiven holü', rect: stair }],
      coreParts: [{ kind: 'stair', label: 'Merdiven', rect: stair }], coreRect: stair, coreArea: 0, circArea: (stair[2] - stair[0]) * (stair[3] - stair[1]),
      unitSum: gross, floorArea: Wv * Dv, eff: gross / (Wv * Dv), leftover: 0, warnings: [], commonArea: 0, villa: true,
    });
  }
  return { floors: out, core };
}

export function villaArea(site) { return site.Wv * site.Dv * site.floors; }
export { polyArea };
