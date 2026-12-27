import { esc, fmt, toast, download, slug } from '../ui/dom.js';
import { technicalModel, computeZoning, compliance, projectQuantities, ledgerOf } from '../engine.js';
import { countLevels, LEVELS } from '../core/compliance.js';
import { basementRooms } from '../core/basement.js';
import { drawBasement } from '../ui/basement.js';
import { kot, floorCode } from '../core/schedule.js';
import { layerFor, fileName, EMSAL_LAYERS } from '../core/dijital.js';
import { unionPolygon } from '../core/floorplan.js';
import { SvgView } from '../ui/svgview.js';
import { drawSite, drawFloor } from '../ui/draw.js';
import { overlayPlan, thickWalls, SIDE_LABEL } from '../ui/technical.js';
import { drawTechnical } from './kesit.js';
import { sectionHead, NIZAM_OPTIONS } from './common.js';
import { val } from '../core/fields.js';

const KUNYE = [['owner', 'Yapı sahibi'], ['architect', 'Mimar (proje müellifi)'], ['license', 'Oda sicil / büro tescil no'], ['authority', 'İlgili idare (belediye)'], ['projectCode', 'Proje kodu (6 hane, idare verir)']];
let busy = false, scalePlan = 100;

const place = (p) => [val(p.location.il), val(p.location.ilce), val(p.location.mahalle)].filter(Boolean).join(' / ');
const parcelNo = (p) => [val(p.location.ada), val(p.location.parsel), val(p.location.pafta)].map((x) => x ?? '—').join(' / ');

/** Aynı plan tekrar eden katlar tek paftada toplanır */
function uniqueFloors(m) {
  const out = [];
  m.floors.forEach((f, i) => { const k = JSON.stringify(f.units.map((u) => [u.type, u.pieces.flat().map((v) => v.toFixed(2)), Object.values(m.roomsOf(i)[u.no] ? m.roomsOf(i)[u.no].rooms || [] : []).map((r) => r.pieces.flat().map((v) => v.toFixed(2)))])) + (i === 0) + !!f.penthouse; const e = out.find((x) => x.k === k); if (e) e.idx.push(i); else out.push({ k, idx: [i] }); });
  return out.map((x) => ({ idx: x.idx, title: x.idx.length > 1 ? `${x.idx[0]}.–${x.idx[x.idx.length - 1]}. normal kat planı`.replace(/^(\d+)\.–(\d+)\. normal/, (s, a, b) => (x.idx.length === b - a + 1 ? s : x.idx.join(', ') + '. normal')) : `${m.floors[x.idx[0]].name} planı` }));
}

export function sheetList(p, m) {
  const L = [{ id: 'kapak', title: 'Kapak, künye ve imar özeti', kind: 'cover', tur: 'GN' }, { id: 'vaziyet', title: 'Vaziyet planı', kind: 'site', scale: 200, tur: 'PL', tip: 'VAZ' }];
  if (m.basement && m.basement.ok) m.basement.levels.slice().reverse().forEach((l) => L.push({ id: 'bod' + l.index, title: `${l.name} planı (otopark${l.rooms.some((x) => x.kind === 'siginak') ? ', sığınak' : ''})`, kind: 'basement', k: l.index - 1, scale: scalePlan, tur: 'PL', kat: floorCode(-l.index) }));
  uniqueFloors(m).forEach((u, k) => L.push({ id: 'kat' + k, title: u.title, kind: 'floor', i: u.idx[0], idx: u.idx, scale: scalePlan, tur: 'PL', kat: floorCode(u.idx[0]) }));
  L.push({ id: 'cati', title: 'Çatı planı', kind: 'tech', t: 'cati', scale: scalePlan, tur: 'PL', tip: 'CAT', el: 'CATI' }, { id: 'kes-a', title: 'A-A kesiti', kind: 'tech', t: 'a', scale: scalePlan, tur: 'KS' }, { id: 'kes-b', title: 'B-B kesiti', kind: 'tech', t: 'b', scale: scalePlan, tur: 'KS' });
  for (const s of ['S', 'N', 'W', 'E']) L.push({ id: 'gor-' + s, title: SIDE_LABEL[s].replace('cephe', 'cephe görünüşü'), kind: 'tech', t: s, scale: scalePlan, tur: 'GR', el: 'CEPH' });
  L.push({ id: 'dograma', title: 'Kapı ve pencere çizelgesi', kind: 'openings', tur: 'LS', el: 'DOGR' }, { id: 'alan', title: 'Bağımsız bölüm m² cetveli', kind: 'areas', tur: 'LS' }, { id: 'hesap', title: 'Emsal, otopark ve sığınak hesabı', kind: 'calc', tur: 'HS', tip: 'MIR', el: 'EMSL' }, { id: 'mahal', title: 'Mahal listesi', kind: 'rooms', tur: 'LS', tip: 'MHL' }, { id: 'denetim', title: 'Denetim çizelgesi', kind: 'check', tur: 'RP', tip: 'MIR' });
  return L.map((s, i) => ({ ...s, code: 'MIM-' + String(i).padStart(2, '0') }));
}

export function render(ctx) {
  const p = ctx.p, m = technicalModel(p);
  const head = sectionHead('Pafta seti ve dışa aktarma', 'Ekrandaki model ölçekli paftalara dizilir; antet künyeden dolar. Bir ölçüyü değiştirince bütün paftalar değişir.');
  if (!m) return `${head}<div class="empty">${p.buildingType === 'villa' ? 'Pafta seti şimdilik apartman ve ticari yapılar içindir.' : 'Önce <a href="#/kurgu">yapı kurgusunu</a> tamamlayın.'}</div>`;
  const c = countLevels(compliance(p)), L = sheetList(p, m), sel = (p.kunye && p.kunye.skip ? p.kunye.skip.split(',') : []);
  const off = sel.length ? new Set(sel) : new Set();
  const cur = ctx.route.params.s || 'kat1';
  return `${head}
  ${c.ihlal || c.eksik ? `<div class="box note-warn"><b>Denetimde ${[c.ihlal && c.ihlal + ' ihlal', c.eksik && c.eksik + ' eksik bilgi'].filter(Boolean).join(', ')} var.</b> <a href="#/denetim">Denetime git</a></div>` : ''}
  <h3 class="h3">Proje künyesi (antet)</h3>
  <div class="grid2">${KUNYE.map(([k, l]) => `<label class="lbl">${l}<input class="inp" data-kunye="${k}" maxlength="${k === 'projectCode' ? 6 : 120}" ${k === 'projectCode' ? 'inputmode="numeric" pattern="\\d{6}"' : ''} value="${esc((p.kunye || {})[k] || '')}"></label>`).join('')}</div>
  <h3 class="h3">Paftalar</h3>
  <div class="scale-row"><label class="muted">Plan, kesit ve görünüş ölçeği <select class="inp" data-scale>${[50, 100].map((s) => `<option value="${s}" ${scalePlan === s ? 'selected' : ''}>1/${s}</option>`).join('')}</select></label> <span class="hint">Kâğıt boyu ölçeğe göre seçilir (A3–A0).</span></div>
  <ul class="sheet-list">${L.map((s) => `<li class="${cur === s.id ? 'cur' : ''}"><label class="chk"><input type="checkbox" data-sheet="${s.id}" ${off.has(s.id) ? '' : 'checked'}> <b class="mono">${s.code}</b></label><button class="link" data-prev="${s.id}" ${['site', 'floor', 'basement', 'tech'].includes(s.kind) ? '' : 'disabled'}>${esc(s.title)}</button><small>${s.scale ? '1/' + s.scale : 'liste'}</small></li>`).join('')}</ul>
  <div class="exp-grid">
    <button class="btn btn-primary" data-exp="pdf" ${busy ? 'disabled' : ''}>${busy ? 'Hazırlanıyor…' : 'Pafta seti (PDF)'}</button>
    <button class="btn" data-exp="dxf">Paftalar (DXF, ZIP)</button>
    <button class="btn" data-exp="ifc">BIM modeli (IFC 4.3)</button>
    <button class="btn" data-exp="xlsx">Listeler (Excel)</button>
  </div>
  <details class="box"><summary><b>Dosyalar neye uyuyor?</b></summary><ul class="hint">
    <li><b>PDF:</b> gerçek ölçekli, vektörel. Yazdırırken “gerçek boyut / %100” seçin. PDF/A sertifikalı değildir.</li>
    <li><b>DXF:</b> birim metre, her pafta ayrı dosya. Katman, dosya ve mahal adları 05.08.2026 tarihli dijital proje yönetmeliğinin EK-2, EK-3 ve EK-4 şablonlarındadır (yürürlük 01.09.2027). Her programla açılır; DWG kapalı biçim olduğu için DXF verilir.</li>
    <li><b>IFC:</b> duvar, döşeme, kapı, pencere, mahal, merdiven, çatı ve temel. Kolon ve kiriş yoktur; statik proje ekler.</li></ul></details>
  <details class="box"><summary><b>Ruhsat mimari projesi için ayrıca gerekenler</b> <span class="muted">(PAİY m.57)</span></summary><ul class="hint">
    ${m.basement.ok ? '' : '<li>Bodrum kat planı (otopark, sığınak yerleşimi): <a href="#/bodrum">bodrum ekranında</a> kurulunca sete eklenir</li>'}<li>Toprak kazı hesabı ve ağaç hesabı</li><li>Kat irtifakına esas paylaşım (arsa payı) tablosu</li><li>Aplikasyon krokisi, kot-kesit tutanağı, zemin etüdü</li><li>Statik, mekanik, elektrik, asansör avan, ısı ve su yalıtım projeleri</li><li>Yetkili mimarın kontrolü ve imzası</li></ul></details>
  <p class="hint">Set bir ön etüt çıktısıdır; her paftada bu yazar. Ruhsat projesini yetkili mimar hazırlar ve imzalar.</p>`;
}

export function mount(ctx, el) {
  el.addEventListener('change', (e) => {
    const t = e.target;
    if (t.dataset.kunye) ctx.store.update((d) => { d.kunye = { ...(d.kunye || {}), [t.dataset.kunye]: t.value.trim().slice(0, 120) }; }, { label: 'künye' });
    if (t.dataset.scale !== undefined) { scalePlan = Number(t.value) === 50 ? 50 : 100; ctx.rerender(); }
    if (t.dataset.sheet) { const s = new Set(((ctx.p.kunye || {}).skip || '').split(',').filter(Boolean)); if (t.checked) s.delete(t.dataset.sheet); else s.add(t.dataset.sheet); ctx.store.update((d) => { d.kunye = { ...(d.kunye || {}), skip: [...s].join(',') }; }, { label: 'pafta seçimi' }); }
  });
  el.addEventListener('click', async (e) => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.prev) { ctx.go('pafta', { s: t.dataset.prev }); return; }
    if (!t.dataset.exp || busy) return;
    busy = true; t.disabled = true; const old = t.textContent; t.textContent = 'Hazırlanıyor…';
    await new Promise((r) => setTimeout(r, 30));
    try { await EXPORT[t.dataset.exp](ctx); } catch (err) { console.error(err); toast('Dosya hazırlanamadı: ' + err.message, 'error', 6000); }
    busy = false; t.disabled = false; t.textContent = old;
  });
}

/** Pafta çizimini verilen SvgView'e çizer (ekran önizlemesi, PDF ve DXF aynı yolu kullanır) */
function drawSheet(v, p, m, s, nums) {
  if (s.kind === 'site') {
    const r = m.r, b = drawSite(v, { points: p.parcel.points, roles: r.roles, edgeSetbacks: r.edgeSetbacks, buildablePolygons: r.buildablePolygons, footprint: r.footprint.world, showGrid: false, north: (p.design.sun || {}).north || 0 });
    return { bounds: b, title: 'Vaziyet planı' };
  }
  if (s.kind === 'basement') return { ...drawBasement(v, m, s.k, { numbers: nums }), title: s.title };
  if (s.kind === 'floor') {
    const f = m.floors[s.i], fs = Math.max(0.42, Math.max(m.W, m.D) / 30);
    const res = drawFloor(v, f, m.core, { rooms: f.commercial ? null : m.roomsOf(s.i), showFurniture: true });
    thickWalls(v, m, s.i);
    overlayPlan(v, m, s.i, fs, { numbers: nums });
    return { bounds: { ...res.bounds, maxX: m.W + fs * 7, maxY: m.D + fs * 5 }, title: s.title };
  }
  return drawTechnical(v, m, s.t, p);
}
const offscreen = () => new SvgView(document.createElement('div'), { hiddenLayers: ['grid'] });

export function draw(ctx, v) {
  const m = technicalModel(ctx.p);
  if (!m) { v.clear(); return { bounds: { minX: 0, minY: 0, maxX: 20, maxY: 20 }, title: 'Pafta' }; }
  const L = sheetList(ctx.p, m), s = L.find((x) => x.id === ctx.route.params.s && ['site', 'floor', 'basement', 'tech'].includes(x.kind)) || L.find((x) => x.id === 'kat1') || L.find((x) => x.kind === 'floor');
  return { ...drawSheet(v, ctx.p, m, s, m.rooms().map), title: `${s.code} · ${s.title}`, fitKey: 'pafta' + s.id };
}

function data(p, m) {
  const r = m.r, led = ledgerOf(p, m.alt);
  const units = m.floors.flatMap((f, i) => f.units.map((u) => ({ f, i, u })));
  const areas = units.map(({ f, u }) => { const res = m.roomsOf(f.index ?? 0)[u.no]; const bal = res && res.balcony ? res.balcony.area : 0; return [String(u.no), f.name, u.commercial ? 'Dükkan' : u.type, u.net, bal, u.gross, u.commonShare, u.grossWithCommon]; });
  return { led, areas, rooms: m.rooms(), op: m.openings(), items: compliance(p) };
}
const n2 = (v) => fmt(v, 2);
const floorsOf = (o, m) => Object.entries(o.floors).map(([i, n]) => `${floorCode(Number(i))}: ${n}`).join(', ');
const LV = Object.fromEntries(LEVELS);

const EXPORT = {
  async pdf(ctx) {
    const p = ctx.p, m = technicalModel(p), K = p.kunye || {}, skip = new Set((K.skip || '').split(',')), d = data(p, m), nums = d.rooms.map, r = m.r;
    const { PdfSet, pickPaper } = await import('../services/pdfset.js');
    const base = document.querySelector('meta[name="app-base"]').content;
    const L = sheetList(p, m).filter((s) => !skip.has(s.id));
    if (!L.length) { toast('En az bir pafta seçin.', 'warn'); return; }
    // Çizimler önce hazırlanır: kâğıt boyu ve tablo devam sayfaları bilinince numaralar kesinleşir
    const pages = [];
    const cols = {
      openings: [[{ t: 'Tip', w: 1 }, { t: 'Yer', w: 3 }, { t: 'Genişlik (cm)', w: 1.5, a: 'r' }, { t: 'Yükseklik (cm)', w: 1.5, a: 'r' }, { t: 'Denizlik (cm)', w: 1.4, a: 'r' }, { t: 'Adet', w: 1, a: 'r' }, { t: 'Alan (m²)', w: 1.3, a: 'r' }, { t: 'Katlara göre', w: 4 }, { t: 'Malzeme (öneri)', w: 3.4 }], [...d.op.doors, ...d.op.windows].map((o) => [o.code, o.place, fmt(o.w * 100, 0), fmt(o.h * 100, 0), o.sill !== undefined ? fmt(o.sill * 100, 0) : '—', String(o.count), n2(o.total), floorsOf(o, m), o.material])],
      areas: [[{ t: 'B.B. no', w: 1 }, { t: 'Kat', w: 1.8 }, { t: 'Tip', w: 1 }, { t: 'Net (m²)', w: 1.2, a: 'r' }, { t: 'Balkon (m²)', w: 1.2, a: 'r' }, { t: 'Brüt (m²)', w: 1.2, a: 'r' }, { t: 'Ortak alan payı (m²)', w: 1.6, a: 'r' }, { t: 'Genel brüt (m²)', w: 1.4, a: 'r' }], [...d.areas.map((x) => x.map((v, i) => (i > 2 ? n2(v) : v))), { b: 1, c: ['Toplam', '', String(d.areas.length), ...[3, 4, 5, 6, 7].map((i) => n2(d.areas.reduce((a, x) => a + x[i], 0)))] }]],
      calc: [[{ t: 'Kalem', w: 3.4 }, { t: 'Alan (m²)', w: 1, a: 'r' }, { t: 'Açıklama', w: 5 }], [['dahil', 'Emsale dahil'], ['harici', 'Emsal harici (%30 sınırı içinde – PAİY m.5/8, m.22)'], ['bodrum', 'Bodrumda zorunlu alanlar']].flatMap(([g, t]) => { const xs = d.led.items.filter((x) => x.group === g); return xs.length ? [{ b: 1, c: [t, '', ''] }, ...xs.map((x) => [x.label, n2(x.area), x.note || ''])] : []; }).concat([{ b: 1, c: ['Kontrol', '', ''] }, ['Parsel alanı', n2(r.parcelArea), ''], ['Taban alanı / TAKS', n2(r.footprintArea), `${n2(r.footprintArea / r.parcelArea)} (imar durumu: ${val(p.zoning.taks) ?? 'yok'})`], ['Emsal / KAKS', n2(d.led.emsalArea), `${n2(d.led.emsalArea / r.parcelArea)} (imar durumu: ${val(p.zoning.kaks) ?? 'yok'})`], ['Emsal harici toplam / sınır', n2(d.led.cappedSum), `en çok ${n2(d.led.cap)} m²`], ['Otopark', n2(d.led.parking.area), `${d.led.parking.cars} araç gerekli${d.led.parking.placed === null ? '' : `, planda ${d.led.parking.placed} yer`} (Otopark Yön. Ek-1; belediye artırabilir)`], ['Sığınak (net)', n2(d.led.shelter.net), d.led.shelter.required ? `${d.led.shelter.persons} kişi` : 'gerekmiyor']])],
      rooms: [[{ t: 'Mahal no', w: 2 }, { t: 'Kat', w: 1.6 }, { t: 'B.B.', w: 1 }, { t: 'Tip', w: 1 }, { t: 'Mahal', w: 3 }, { t: 'Kısaltma', w: 1 }, { t: 'Net alan (m²)', w: 1.4, a: 'r' }], d.rooms.list.map((x) => [x.no, x.floor, String(x.unit), x.type, x.label, x.abbr, n2(x.net)])],
      check: [[{ t: 'Sonuç', w: 1 }, { t: 'Bölüm', w: 1.8 }, { t: 'Denetim', w: 3.4 }, { t: 'Açıklama', w: 6 }, { t: 'Dayanak', w: 2 }], d.items.map((x) => [LV[x.level], x.group, x.title, x.detail, x.ref])],
    };
    for (const s of L) {
      if (['site', 'floor', 'basement', 'tech'].includes(s.kind)) {
        const v = offscreen(), { bounds: b } = drawSheet(v, p, m, s, nums);
        let scale = s.scale, paper = pickPaper(b.maxX - b.minX, b.maxY - b.minY, scale);
        while (!paper && scale < 1000) { scale = { 50: 100, 100: 200, 200: 250, 250: 500, 500: 1000 }[scale]; paper = pickPaper(b.maxX - b.minX, b.maxY - b.minY, scale); }
        if (!paper) { toast(`${s.title}: A0'a sığmadı, sete alınmadı.`, 'warn', 6000); continue; }
        pages.push({ s, scale, paper, v, b });
      } else if (s.kind === 'cover') pages.push({ s, paper: 'A3' });
      else { let rows = cols[s.kind][1]; const per = 41; do { pages.push({ s, paper: 'A3', rows: rows.slice(0, per), cont: pages.length && pages[pages.length - 1].s === s }); rows = rows.slice(per); } while (rows.length); }
    }
    const set = await PdfSet.create(base, { project: p.name, owner: K.owner, architect: K.architect, license: K.license, authority: K.authority, place: place(p), parcel: parcelNo(p), date: new Date().toLocaleDateString('tr-TR') });
    pages.forEach((g, i) => {
      const pg = set.page({ code: g.s.code, title: g.s.title + (g.cont ? ' (devam)' : ''), scale: g.scale, paper: g.paper, no: i + 1, total: pages.length });
      if (g.v) { set.drawing(pg, g.v.svg, g.b, g.scale); set.scaleBar(pg, g.scale); if (g.s.kind === 'floor') planTables(set, pg, g.s, m, d); if (g.s.kind === 'basement') basementTables(set, pg, g, m); }
      else if (g.s.kind === 'cover') cover(set, pg, p, m, d, pages);
      else set.table(pg, g.s.title, cols[g.s.kind][0], g.rows);
    });
    download(`${slug(p.name)}-pafta-seti.pdf`, await set.save(), 'application/pdf');
    toast(`${pages.length} sayfalık pafta seti hazır.`, 'ok');
  },
  async dxf(ctx) {
    const p = ctx.p, m = technicalModel(p), K = p.kunye || {}, skip = new Set((K.skip || '').split(',')), nums = m.rooms().map;
    const [{ svgToDxf }, { zip }] = await Promise.all([import('../ui/dxf.js'), import('../services/zip.js')]);
    const files = [], cnt = {};
    for (const s of sheetList(p, m).filter((x) => !skip.has(x.id) && ['site', 'floor', 'basement', 'tech'].includes(x.kind))) {
      const v = offscreen(); drawSheet(v, p, m, s, nums);
      const f = s.kind === 'floor' ? m.floors[s.i] : null;
      // EK-4 m.4.12.2: emsale dahil / hariç alanlar ayrı katmanlarda kapalı çoklu çizgi
      const rect = (r) => [[r[0], r[1]], [r[2], r[1]], [r[2], r[3]], [r[0], r[3]]];
      const areas = f ? [...f.units.flatMap((u) => { const g = u.polygon || unionPolygon(u.pieces); return g ? [{ layer: EMSAL_LAYERS.dahil, pts: g }] : u.pieces.map((q) => ({ layer: EMSAL_LAYERS.dahil, pts: rect(q) })); }), ...f.circulation.map((c) => ({ layer: EMSAL_LAYERS.dahil, pts: rect(c.rect) })), ...f.coreParts.map((c) => ({ layer: EMSAL_LAYERS.haric, pts: rect(c.rect) }))] : s.kind === 'basement' ? [{ layer: EMSAL_LAYERS.haric, pts: m.basement.levels[s.k].poly }] : [];
      const o = { code: K.projectCode, el: s.el, tur: s.tur, tip: s.tip, kat: s.kat || 'NNN' }, k = JSON.stringify(o); cnt[k] = (cnt[k] || 0) + 1;
      files.push({ name: fileName({ ...o, sira: cnt[k] }) + '.dxf', data: svgToDxf(v.svg, { layer: layerFor, areas }), title: s.title });
    }
    files.push({ name: 'OKUBENI.txt', data: `AYAZ STUDIO - ${p.name}\r\nBirim: metre. Ön etüt çizimidir, ruhsat projesi yerine geçmez.\r\n\r\n${files.map((f) => `${f.name}  ${f.title}`).join('\r\n')}\r\n\r\nKatman, dosya ve mahal adları: Mimarlık ve Mühendislik Projelerinin Dijital Olarak Hazırlanması Hakkında Yönetmelik (RG 05.08.2026-33331) EK-2, EK-3, EK-4.\r\n${K.projectCode ? '' : 'Proje kodu girilmediği için dosya adları 000000 ile başlar; kodu idare verir.\r\n'}` });
    download(`${slug(p.name)}-dxf.zip`, zip(files), 'application/zip');
  },
  async ifc(ctx) {
    const p = ctx.p, m = technicalModel(p), { buildIfc } = await import('../core/ifc.js');
    const name = fileName({ code: (p.kunye || {}).projectCode, tur: 'MD' }) + '.ifc';
    const { text, count } = buildIfc(m, { project: p.name, place: place(p), architect: (p.kunye || {}).architect, date: new Date().toISOString(), parcel: p.parcel.points, origin: m.r.footprint.world[0], angle: m.r.footprint.frameAngle, numbers: m.rooms().map, file: name });
    download(name, text, 'application/x-step');
    toast(`IFC hazır: ${count.walls} duvar, ${count.doors} kapı, ${count.windows} pencere, ${count.spaces} mahal.`, 'ok', 5000);
  },
  async xlsx(ctx) {
    const p = ctx.p, m = technicalModel(p), d = data(p, m), q = projectQuantities(p), { xlsx } = await import('../services/zip.js'), R = (v) => Math.round(v * 100) / 100;
    download(`${slug(p.name)}-listeler.xlsx`, xlsx([
      { name: 'Bağımsız bölümler', widths: [10, 18, 10, 12, 12, 12, 20, 16], rows: [['B.B. no', 'Kat', 'Tip', 'Net (m²)', 'Balkon (m²)', 'Brüt (m²)', 'Ortak alan payı (m²)', 'Genel brüt (m²)'], ...d.areas.map((x) => x.map((v, i) => (i > 2 ? R(v) : v)))] },
      { name: 'Mahal listesi', widths: [16, 18, 10, 10, 26, 10, 14], rows: [['Mahal no', 'Kat', 'B.B.', 'Tip', 'Mahal', 'Kısaltma', 'Net alan (m²)'], ...d.rooms.list.map((x) => [x.no, x.floor, String(x.unit), x.type, x.label, x.abbr, x.net])] },
      { name: 'Kapı ve pencere', widths: [8, 24, 12, 12, 12, 8, 12, 34, 34], rows: [['Tip', 'Yer', 'Genişlik (m)', 'Yükseklik (m)', 'Denizlik (m)', 'Adet', 'Alan (m²)', 'Katlara göre', 'Malzeme (öneri)'], ...[...d.op.doors, ...d.op.windows].map((o) => [o.code, o.place, o.w, o.h, o.sill ?? '', o.count, o.total, floorsOf(o, m), o.material])] },
      { name: 'Emsal hesabı', widths: [16, 50, 14, 70], rows: [['Grup', 'Kalem', 'Alan (m²)', 'Açıklama'], ...d.led.items.map((x) => [{ dahil: 'Emsale dahil', harici: 'Emsal harici', bodrum: 'Bodrum' }[x.group], x.label, x.area, x.note || ''])] },
      { name: 'Denetim', widths: [12, 24, 44, 70, 26], rows: [['Sonuç', 'Bölüm', 'Denetim', 'Açıklama', 'Dayanak'], ...d.items.map((x) => [LV[x.level], x.group, x.title, x.detail, x.ref])] },
      ...(q ? [{ name: 'Metraj', widths: [44, 14, 10], rows: [['Kalem', 'Miktar', 'Birim'], ...q.items.map((x) => [x.label, R(x.qty), x.unit])] }] : []),
    ]), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  },
};

/** Kat planı paftasında alan tablosu: çizimin solunda yer varsa */
function planTables(set, pg, s, m, d) {
  const f = m.floors[s.i], w = 62;
  const free = (pg.area.w - ((m.W + 12) * 1000) / s.scale) / 2;
  if (free < w + 4) return;
  const rows = f.units.map((u) => [String(u.no), u.commercial ? 'Dükkan' : u.type, n2(u.net), n2(u.gross)]);
  set.table(pg, 'Alanlar (m²)', [{ t: 'B.B.', w: 1 }, { t: 'Tip', w: 1.2 }, { t: 'Net', w: 1.2, a: 'r' }, { t: 'Brüt', w: 1.2, a: 'r' }], [...rows, { b: 1, c: ['Toplam', '', n2(f.units.reduce((a, u) => a + u.net, 0)), n2(f.unitSum)] }, ['Ortak', '', '', n2(f.commonArea)], { b: 1, c: ['Kat', '', '', n2(f.floorArea)] }], { x: pg.area.x, y: pg.area.y + 6, w, h: pg.area.h * 0.7 });
  void d;
}

/** Bodrum paftası: hacim ve otopark tablosu – çizimin solunda yer varsa */
function basementTables(set, pg, g, m) {
  const P = m.basement, l = P.levels[g.s.k], w = 66;
  if ((pg.area.w - ((g.b.maxX - g.b.minX) * 1000) / g.scale) / 2 < w + 2) return;
  const n = (k) => String(l.stalls.filter((s) => s.kind === k).length);
  const t = set.table(pg, 'Hacimler (m²)', [{ t: 'Mahal', w: 2.4 }, { t: 'Net', w: 1, a: 'r' }], [...basementRooms(l, P).filter((r) => r.kind !== 'siginak-ic').map((r) => [r.label, n2(r.net)]), { b: 1, c: ['Kat alanı', n2(l.area)] }], { x: pg.area.x, y: pg.area.y + 6, w, h: pg.area.h * 0.55 });
  set.table(pg, 'Otopark', [{ t: 'Tür', w: 2.4 }, { t: 'Adet', w: 1, a: 'r' }], [['Binek 2,40 × 4,90 m', n('binek')], ['Elektrikli araç', n('elektrikli')], ['Engelli', n('engelli')], { b: 1, c: ['Bu kat', String(l.stalls.length)] }, { b: 1, c: ['Zorunlu (bina)', String(P.need.cars)] }], { x: pg.area.x, y: t.y + 8, w, h: pg.area.h * 0.3 });
}

function cover(set, pg, p, m, d, pages) {
  const { area: a } = pg, r = m.r, c = countLevels(d.items);
  set.text(pg.pg, p.name, a.x, a.y + 12, 22, { bold: true, max: a.w * 0.9 });
  set.text(pg.pg, `${place(p) || 'Yer bilgisi girilmedi'}  ·  Ada / parsel / pafta: ${parcelNo(p)}`, a.x, a.y + 20, 10);
  const half = a.w / 2 - 6, seen = [];
  for (const g of pages) if (!seen.some((x) => x.s === g.s)) seen.push(g);
  set.table(pg, 'Pafta listesi', [{ t: 'No', w: 1 }, { t: 'Pafta', w: 4 }, { t: 'Ölçek', w: 1 }, { t: 'Kâğıt', w: 0.8 }], seen.map((g) => [g.s.code, g.s.title, g.scale ? '1/' + g.scale : '—', g.paper]), { x: a.x, y: a.y + 26, w: half, h: a.h - 30 });
  const z = p.zoning, v = (f, u = '') => { const x = val(f); return x === null || x === undefined ? 'EKSİK' : (typeof x === 'number' ? fmt(x, 2) : x) + u; };
  const t = set.table(pg, 'İmar durumu ve proje', [{ t: 'Bilgi', w: 2.2 }, { t: 'İmar durumu', w: 1.4, a: 'r' }, { t: 'Proje', w: 1.4, a: 'r' }], [
    ['Parsel alanı (m²)', v(p.parcel.docArea), n2(r.parcelArea)], ['TAKS', v(z.taks), n2(r.footprintArea / r.parcelArea)], ['KAKS (emsal)', v(z.kaks), n2(d.led.emsalArea / r.parcelArea)],
    ['Kat adedi', String(val(z.maxFloors) ?? 'EKSİK'), String(m.floors.length)], ['Bina yüksekliği (m)', v(z.hmax), n2(m.levels.top)], ['Ön / yan / arka bahçe (m)', `${v(z.front)} / ${v(z.side)} / ${v(z.rear)}`, (d.items.find((x) => x.id === 'yaklasma') || {}).level === 'uygun' ? 'yaklaşma sınırı içinde' : 'AŞIYOR'], ['Yapı nizamı', (NIZAM_OPTIONS.find(([k]) => k === val(z.nizam)) || [0, 'EKSİK'])[1], ''],
    ['Taban alanı (m²)', '', n2(r.footprintArea)], ['Emsale esas alan (m²)', '', n2(d.led.emsalArea)], ['Toplam inşaat alanı, bodrum dahil (m²)', '', n2(m.alt.totals.floorArea + (m.basement.ok ? m.basement.area : r.basementArea || 0))], ['Bağımsız bölüm', '', String(d.areas.length)], ['Otopark (araç)', `en az ${d.led.parking.cars}`, d.led.parking.placed === null ? '—' : String(d.led.parking.placed)], ['Sığınak net (m²)', d.led.shelter.required ? `en az ${n2(d.led.shelter.net)}` : 'gerekmiyor', m.basement.shelterRoom ? n2(m.basement.shelterRoom.net) : '—'], ['±0.00 / saçak / temel altı', '', `${kot(0)} / ${kot(m.levels.top)} / ${kot(m.levels.list[0].z)}`],
  ], { x: a.x + half + 12, y: a.y + 26, w: half, h: 90 });
  set.table(pg, 'Denetim özeti', LEVELS.map(([, l]) => ({ t: l, w: 1 })), [LEVELS.map(([k]) => String(c[k]))], { x: a.x + half + 12, y: t.y + 6, w: half, h: 20 });
  ['Bu set, imar bilgileri ve kat planı modelinden otomatik üretilmiş ön etüt çizimleridir.', 'Ruhsat projesi yerine geçmez. İmar durumu, belediye yönetmeliği ve plan notları ile teyit edilmelidir.', 'Kolonlar ve akslar öneridir; taşıyıcı sistem statik projede belirlenir. Arazi düz kabul edilmiştir.'].forEach((l, i) => set.text(pg.pg, l, a.x + half + 12, t.y + 34 + i * 5, 8));
}
