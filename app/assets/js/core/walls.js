/**
 * Duvar grafiği: mahal sınırlarından tekil duvar parçaları çıkarır; kapı ve pencereleri bulundukları duvara bağlar.
 * Dönüş: [{ axis:'x'|'y', pos, lo, hi, t, kind:'dis'|'komsu'|'cekirdek'|'daire'|'bolme', openings:[{lo,hi,z0,z1,kind,door|window,no}] }]
 * axis 'x' → duvar x = pos doğrusunda (y boyunca uzanır); axis 'y' → y = pos doğrusunda.
 */
const E = 1e-3;
export function wallGraph(f, rooms, rules) {
  const cells = [];
  const add = (r, o) => cells.push({ r, ...o });
  for (const u of f.units) {
    const res = rooms && rooms[u.no];
    if (res && res.ok) for (const q of res.rooms) { if (!q.outside) for (const p of q.pieces) add(p, { id: `${u.no}|${q.id}`, unit: 'u' + u.no, room: q }); }
    else for (const p of u.pieces) add(p, { id: 'u' + u.no, unit: 'u' + u.no });
  }
  for (const c of f.circulation) add(c.rect, { id: 'ortak', unit: 'ortak' });
  for (const p of f.coreParts) add(p.rect, { id: 'core' + p.label + p.rect[0].toFixed(2), unit: 'core', core: true });
  const T = { dis: rules.get('unit.exteriorWall'), komsu: rules.get('unit.exteriorWall'), cekirdek: rules.get('core.wallThickness'), daire: rules.get('unit.partyWall'), bolme: 0.1 };
  const bl = f.blind || {}, fy = f.terrace ? f.terrace[3] : 0;
  const out = [];
  for (const c of [0, 1]) { // c=0: x sabit
    const a = 1 - c, lines = new Map();
    for (const q of cells) for (const s of [0, 2]) { const v = q.r[c + s], k = v.toFixed(2); if (!lines.has(k)) lines.set(k, v); }
    for (const v of lines.values()) {
      const L = cells.filter((q) => Math.abs(q.r[c + 2] - v) < 0.012), R = cells.filter((q) => Math.abs(q.r[c] - v) < 0.012);
      const cut = [...new Set([...L, ...R].flatMap((q) => [q.r[a], q.r[a + 2]]).map((x) => Math.round(x * 1000) / 1000))].sort((p, q) => p - q);
      let cur = null;
      for (let i = 0; i + 1 < cut.length; i++) {
        if (cut[i + 1] - cut[i] < 0.005) continue;
        const m = (cut[i] + cut[i + 1]) / 2, l = L.find((q) => q.r[a] < m && q.r[a + 2] > m), r = R.find((q) => q.r[a] < m && q.r[a + 2] > m);
        let kind = null;
        if (l && r) kind = l.id === r.id ? null : l.core || r.core ? 'cekirdek' : l.unit !== r.unit ? 'daire' : 'bolme';
        else if (l || r) kind = c === 0 && ((v < 0.02 && bl.left) || (v > f.W - 0.02 && bl.right)) ? 'komsu' : 'dis';
        if (!kind) { cur = null; continue; }
        if (cur && cur.kind === kind && Math.abs(cur.hi - cut[i]) < E) cur.hi = cut[i + 1];
        else { cur = { axis: c === 0 ? 'x' : 'y', pos: v, lo: cut[i], hi: cut[i + 1], kind, t: T[kind], out: kind === 'dis' || kind === 'komsu' ? (l ? 1 : -1) : 0, openings: [] }; out.push(cur); }
      }
    }
  }
  void fy;
  const attach = (o, z0, z1, kind, extra) => {
    const c = Math.abs(o.a[0] - o.b[0]) < E ? 0 : 1, a = 1 - c, lo = Math.min(o.a[a], o.b[a]), hi = Math.max(o.a[a], o.b[a]);
    const w = out.find((q) => q.axis === (c === 0 ? 'x' : 'y') && Math.abs(q.pos - o.a[c]) < 0.03 && q.lo <= lo + 0.02 && q.hi >= hi - 0.02);
    if (w && !w.openings.some((x) => Math.abs(x.lo - lo) < 0.05 && x.kind === kind)) w.openings.push({ lo, hi, z0, z1, kind, ...extra });
    return !!w;
  };
  const dh = rules.get('qty.doorHeight'); let lost = 0;
  for (const u of f.units) {
    const res = rooms && rooms[u.no]; if (!res || !res.ok) continue;
    for (const r of res.rooms) {
      for (const d of r.doors || []) if (!attach(d, 0, r.outside ? 2.2 : dh, 'door', { label: r.outside ? 'Balkon kapısı' : 'Kapı ' + r.label })) lost++;
      if (r.entrance && !attach(r.entrance, 0, dh, 'door', { label: 'Daire giriş kapısı ' + u.no })) lost++;
    }
    for (const r of res.rooms) for (const w of r.windows || []) {
      // Balkon kapısıyla aynı yerdeki pencere, kapıyı içeren tek doğramadır
      if (!attach(w, w.high ? 1.6 : 0.9, w.high ? 2.2 : 2.4, 'window', { label: 'Pencere ' + r.label })) lost++;
    }
  }
  for (const w of out) { // çakışan açıklıklar: kapı korunur, pencere kalan en geniş parçaya daraltılır
    const doors = w.openings.filter((o) => o.kind === 'door');
    w.openings = w.openings.flatMap((o) => { if (o.kind === 'door') return [o]; let parts = [[o.lo, o.hi]]; for (const d of doors) parts = parts.flatMap(([p, q]) => (d.hi <= p || d.lo >= q ? [[p, q]] : [[p, d.lo], [d.hi, q]])); return parts.filter(([p, q]) => q - p > 0.35).map(([p, q]) => ({ ...o, lo: p, hi: q })); });
  }
  out.lost = lost;
  return out;
}
