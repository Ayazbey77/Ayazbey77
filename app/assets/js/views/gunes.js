import { esc, fmt } from '../ui/dom.js';
import { computeZoning, technicalModel } from '../engine.js';
import { val } from '../core/fields.js';
import * as G from '../core/geometry.js';
import { PROVINCES, provinceOf, sunPosition, shadowPolygon, facadeHours, dayLabel, hhmm, DAYS } from '../core/sun.js';
import { drawSite } from '../ui/draw.js';
import { sectionHead } from './common.js';

const SIDES = [['S', 'Ön cephe', 0], ['E', 'Sağ yan', 1], ['N', 'Arka cephe', 2], ['W', 'Sol yan', 3]];
/** Kullanıcı ayarı yoksa il adından konum alınır; il de yoksa kullanıcıdan istenir */
export function sunState(p) {
  const s = p.design.sun, pr = provinceOf(val(p.location.il));
  return { lat: pr ? pr.lat : 41, lon: pr ? pr.lon : 29, north: 0, day: 172, hour: 14, ...(s || {}), known: !!(s || pr) };
}
const outward = (w, i) => { const q = G.ensureCCW(w), d = G.norm(G.sub(q[(i + 1) % 4], q[i])); return [d[1], -d[0]]; };
const WIND = ['kuzey', 'kuzeydoğu', 'doğu', 'güneydoğu', 'güney', 'güneybatı', 'batı', 'kuzeybatı'];

export function render(ctx) {
  const p = ctx.p, z = computeZoning(p), s = sunState(p);
  const head = sectionHead('Güneş ve gölge', 'Binanın gölgesi, her cephenin günde kaç saat doğrudan güneş aldığı. Konum il adından, tarih ve saat kaydırıcıdan gelir.');
  if (!z.ok || !z.results.footprint) return `${head}<div class="empty">Önce <a href="#/imar">imar hesabını</a> tamamlayın.</div>`;
  const w = z.results.footprint.world, pos = sunPosition(s.lat, s.lon, s.day, s.hour);
  const prov = Object.entries(PROVINCES).find(([, [a, b]]) => a === s.lat && b === s.lon);
  const row = (d) => SIDES.map(([, , i]) => { const h = facadeHours(s.lat, s.lon, d, outward(w, i), s.north); return `<td>${h.hours ? `<b>${fmt(h.hours, 1)}</b> sa<br><small class="muted">${hhmm(h.from)}–${hhmm(h.to)}</small>` : '<span class="bad-t">0</span>'}</td>`; }).join('');
  const face = (i) => { const n = outward(w, i), a = (Math.atan2(n[0], n[1]) * 180 / Math.PI + s.north + 360) % 360; return WIND[Math.round(a / 45) % 8]; };
  return `${head}
  ${s.known ? '' : '<div class="box note-warn"><b>İl bilinmiyor.</b> Hesap İstanbul için yapıldı; ilinizi seçin.</div>'}
  <div class="grid2"><label class="lbl">İl<select class="inp" data-prov><option value="">Seçin</option>${Object.keys(PROVINCES).sort((a, b) => a.localeCompare(b, 'tr')).map((k) => `<option ${prov && prov[0] === k ? 'selected' : ''}>${esc(k)}</option>`).join('')}</select></label>
    <label class="lbl">Çizimde yukarı yön, kuzeyden kaç derece sapıyor?<input class="inp" type="number" min="-180" max="180" step="1" data-sun="north" value="${esc(s.north)}"></label></div>
  <p class="hint">Koordinatla veya paftadan girilen parsellerde yukarısı kuzeydir (0°). Ölçüyle girdiyseniz ön cephenizin baktığı yöne göre düzeltin: şu an ön cephe <b>${face(0)}</b> yönüne bakıyor.</p>
  <label class="lbl"><span>Tarih: <b>${esc(dayLabel(s.day))}</b></span><input type="range" min="1" max="365" value="${s.day}" data-sun="day"></label>
  <div class="tabs">${Object.entries(DAYS).map(([d, l]) => `<button class="tab ${Number(d) === s.day ? 'active' : ''}" data-day="${d}">${l}</button>`).join('')}</div>
  <label class="lbl"><span>Saat: <b>${hhmm(s.hour)}</b> · güneş ${pos.alt > 0 ? `ufkun ${fmt(pos.alt, 0)}° üstünde, ${WIND[Math.round(pos.az / 45) % 8]} yönünde` : 'ufkun altında'}</span><input type="range" min="5" max="21" step="0.25" value="${s.hour}" data-sun="hour"></label>
  <h3 class="h3">Cephelerin güneşlenme süresi</h3>
  <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Gün</th>${SIDES.map(([, l, i]) => `<th>${l}<br><small>${face(i)}</small></th>`).join('')}</tr></thead><tbody>
    ${[...new Set([s.day, 355, 80, 172])].map((d) => `<tr class="${d === s.day ? 'hl' : ''}"><td>${esc(dayLabel(d))}</td>${row(d)}</tr>`).join('')}</tbody></table></div>
  <p class="hint">Süreler çevrede engel yokken geçerlidir; komşu binaların gölgesi hesaba katılmaz. Aynı güneş, Sonuç → Cephe → 3D görünümde de kullanılır.</p>
  <div class="row-end"><a class="btn" href="#/sonuc?tab=cephe&cv=3d">3D'de gör →</a></div>`;
}
export function mount(ctx, el) {
  const set = (o) => ctx.store.update((d) => { const s = sunState(d); delete s.known; d.design.sun = { ...s, ...o }; }, { label: 'güneş' });
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.prov !== undefined && PROVINCES[t.value]) set({ lat: PROVINCES[t.value][0], lon: PROVINCES[t.value][1] });
    if (t.dataset.sun) { const v = Number(String(t.value).replace(',', '.')); if (Number.isFinite(v)) set({ [t.dataset.sun]: v }); }
  });
  el.addEventListener('click', (e) => { const b = e.target.closest('[data-day]'); if (b) set({ day: Number(b.dataset.day) }); });
}
export function draw(ctx, v) {
  const p = ctx.p, z = computeZoning(p), r = z.results || {}, s = sunState(p);
  if (!r.footprint) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, title: 'Gölge' }; }
  const b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: null, footprint: r.footprint.world, north: s.north });
  const m = technicalModel(p), H = m ? m.levels.list[m.levels.list.length - 1].z : r.buildingHeight, pos = sunPosition(s.lat, s.lon, s.day, s.hour);
  const sh = shadowPolygon(r.footprint.world, H, pos.alt, pos.az, s.north);
  const L = v.layer('golge', 'Gölge');
  if (sh) { v.poly(L, sh, { fill: 'rgba(20,28,48,.32)', stroke: '#33415c', 'stroke-width': 1, 'stroke-dasharray': '5 3' }); v.root.insertBefore(L, v.layers.oturum || null); }
  return { bounds: b, title: `${dayLabel(s.day)} ${hhmm(s.hour)} – ${sh ? `gölge boyu ${fmt(H / Math.tan(pos.alt * Math.PI / 180), 1)} m` : 'güneş batmış'}`, fitKey: 'gunes' };
}
