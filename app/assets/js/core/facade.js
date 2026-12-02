/**
 * Cephe tasarım seçenekleri. Görseller daima hesaplanan mimari geometriden (kat yükseklikleri,
 * daire/oda pencereleri, balkonlar, çatı) türetilir; stiller yalnızca malzeme, renk ve detayı değiştirir.
 */
export const PRESETS = {
  modern: { label: 'Modern', wall: '#f2f1ed', accent: '#3b4250', frame: '#2b2f36', cladding: 'kompozit', railing: 'cam', roof: 'flat', cornice: false, bands: true, base: false },
  minimalist: { label: 'Minimalist', wall: '#ffffff', accent: '#d9d6cf', frame: '#9aa0a8', cladding: 'siva', railing: 'cam', roof: 'flat', cornice: false, bands: false, base: false },
  klasik: { label: 'Klasik', wall: '#efe3cc', accent: '#c9b28a', frame: '#ffffff', cladding: 'tas', railing: 'metal', roof: 'hip', cornice: true, bands: false, base: true },
  luks: { label: 'Lüks / Prestij', wall: '#e9e4da', accent: '#8a7a64', frame: '#1f2328', cladding: 'tas', railing: 'cam', roof: 'flat', cornice: false, bands: true, base: true },
  cagdas: { label: 'Çağdaş', wall: '#e7e4de', accent: '#a0704a', frame: '#3a3a3a', cladding: 'ahsap', railing: 'metal', roof: 'flat', cornice: false, bands: true, base: false },
  akdeniz: { label: 'Akdeniz', wall: '#fbf8f2', accent: '#c46b3c', frame: '#5d7f9c', cladding: 'siva', railing: 'metal', roof: 'gable', cornice: true, bands: false, base: false },
};
export const CLADDING = { siva: 'Sıva + boya', tas: 'Doğal taş', kompozit: 'Kompozit panel', ahsap: 'Ahşap kompozit', tugla: 'Klinker tuğla' };
export const RAILING = { cam: 'Cam korkuluk', metal: 'Metal korkuluk', beton: 'Dolu parapet' };
export const ROOF = { flat: 'Düz (teras) çatı', hip: 'Kırma çatı', gable: 'Beşik çatı' };

export function resolveFacade(f = {}) {
  const base = PRESETS[f.style] || PRESETS.modern;
  return { style: PRESETS[f.style] ? f.style : 'modern', balcony: f.balcony !== false, ...base, ...Object.fromEntries(Object.entries(f).filter(([k, v]) => v !== undefined && v !== null && v !== '' && k !== 'style')) };
}

/**
 * Bir cephedeki açıklıklar (kat bazında). side: 'S' (ön), 'N' (arka), 'W' (sol), 'E' (sağ).
 * Dönüş: [{ floor, a, b, kind: 'window'|'door'|'shop'|'entrance'|'wet' }] – a,b cephe boyunca soldan (dışarıdan bakışla) mesafe.
 */
export function facadeOpenings(floors, roomsByFloor, side, W, D) {
  const len = side === 'S' || side === 'N' ? W : D;
  // Dışarıdan bakan için soldan ölçü: S: x; N: W−x; W: D−y; E: y
  const tr = (p) => (side === 'S' ? p[0] : side === 'N' ? W - p[0] : side === 'W' ? D - p[1] : p[1]);
  const on = (p) => (side === 'S' ? Math.abs(p[1]) < 1e-6 : side === 'N' ? Math.abs(p[1] - D) < 1e-6 : side === 'W' ? Math.abs(p[0]) < 1e-6 : Math.abs(p[0] - W) < 1e-6);
  const out = [];
  floors.forEach((f, i) => {
    const rooms = roomsByFloor[i] || {};
    for (const u of f.units) {
      const res = rooms[u.no];
      if (u.commercial) {
        for (const r of u.pieces) {
          const a = [r[0], r[1]], b = [r[2], r[1]], c = [r[0], r[3]], d = [r[2], r[3]];
          const segs = [[a, b], [c, d], [a, c], [b, d]].filter(([p, q]) => on(p) && on(q));
          for (const [p, q] of segs) { const x0 = Math.min(tr(p), tr(q)), x1 = Math.max(tr(p), tr(q)); if (x1 - x0 > 1.5) out.push({ floor: i, a: x0 + 0.3, b: x1 - 0.3, kind: side === 'S' ? 'shop' : 'window' }); }
        }
        continue;
      }
      if (!res || !res.ok) continue;
      for (const r of res.rooms) {
        for (const w of r.windows || []) if (on(w.a) && on(w.b)) out.push({ floor: i, a: Math.min(tr(w.a), tr(w.b)), b: Math.max(tr(w.a), tr(w.b)), kind: w.high ? 'wet' : 'window' });
        if (r.outside && r.side === side) {
          const d0 = r.doors[0];
          out.push({ floor: i, a: Math.min(tr(d0.a), tr(d0.b)), b: Math.max(tr(d0.a), tr(d0.b)), kind: 'door' });
          const xs = side === 'S' || side === 'N' ? [r.rect[0], r.rect[2]] : [r.rect[1], r.rect[3]];
          const p0 = side === 'S' || side === 'N' ? [xs[0], 0] : [0, xs[0]], p1 = side === 'S' || side === 'N' ? [xs[1], 0] : [0, xs[1]];
          const ta = side === 'N' ? W - xs[1] : side === 'W' ? D - xs[1] : xs[0];
          out.push({ floor: i, a: ta, b: ta + (xs[1] - xs[0]), kind: 'balcony', depth: Math.min(r.w, r.d) });
          void p0; void p1;
        }
      }
    }
    for (const c of f.circulation) if (c.kind === 'entrance') {
      const r = c.rect;
      const pts = [[r[0], r[1]], [r[2], r[1]], [r[0], r[3]], [r[2], r[3]]].filter(on);
      if (pts.length >= 2) { const xs = pts.map(tr); const m = (Math.min(...xs) + Math.max(...xs)) / 2; out.push({ floor: i, a: m - 0.7, b: m + 0.7, kind: 'entrance' }); }
    }
  });
  return { len, openings: out };
}
