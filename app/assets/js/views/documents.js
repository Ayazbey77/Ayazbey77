import { esc, fmt, toast } from '../ui/dom.js';
import { extractText, thumbnail } from '../services/extract.js';
import { parseZoningText } from '../core/docparse.js';
import { parseGeoJSON, parseKML, parseCoordinateText } from '../core/geoimport.js';
import { uid } from '../state/store.js';
import { SRC, ST } from '../core/fields.js';
import { api } from '../services/api.js';
import { sectionHead, getPath, setPath } from './common.js';
import * as G from '../core/geometry.js';

const MAP = {
  il: 'location.il', ilce: 'location.ilce', mahalle: 'location.mahalle', pafta: 'location.pafta', ada: 'location.ada', parsel: 'location.parsel',
  parcelArea: 'parcel.docArea',
  taks: 'zoning.taks', kaks: 'zoning.kaks', maxFloors: 'zoning.maxFloors', hmax: 'zoning.hmax',
  front: 'zoning.front', side: 'zoning.side', rear: 'zoning.rear', nizam: 'zoning.nizam', use: 'zoning.use',
};
const CONF_CLASS = { 'yüksek': 'ok', orta: 'warn', 'düşük': 'bad' };
const MAX_SIZE = 20 * 1024 * 1024;

let busy = null; // { name, status, progress }
let geoCandidates = null;

export function render(ctx) {
  const p = ctx.p;
  const ex = p.extraction;
  return `
  ${sectionHead('Belge ve parsel verisi aktarımı', 'Belediyeden aldığınız imar durumu, imar çapı, aplikasyon/kadastro krokisi veya TKGM Parsel Sorgu dosyanızı yükleyin. Sistem okuyabildiği bilgileri düzenlenebilir bir forma aktarır; <b>hiçbir değer teyidiniz olmadan kesin kabul edilmez</b> ve belgede bulunmayan bilgi varsayılmaz.')}
  <div class="drop" id="drop" tabindex="0" role="button" aria-label="Dosya yükle">
    <div class="drop-ic">⤓</div>
    <div><b>Dosyayı sürükleyip bırakın</b> veya <u>seçmek için tıklayın</u></div>
    <div class="muted">PDF (metin veya taranmış), JPG/PNG fotoğraf, TKGM GeoJSON, KML, koordinat listesi (TXT) · en fazla 20 MB</div>
    <input type="file" id="fileIn" accept=".pdf,.jpg,.jpeg,.png,.webp,.txt,.csv,.geojson,.json,.kml" hidden>
  </div>
  ${busy ? `<div class="progress"><div class="progress-label">${esc(busy.name)} – ${esc(busy.status)}</div><div class="bar"><span style="width:${Math.round((busy.progress || 0) * 100)}%"></span></div><div class="muted">Belge tamamen tarayıcınızda işleniyor; dışarıya gönderilmiyor.</div></div>` : ''}

  <details class="box" ${p.documents.length ? '' : 'open'}>
    <summary>Metin yapıştırarak aktar (e-İmar sayfası, e-posta vb.)</summary>
    <textarea id="pasteText" rows="6" class="inp mono" placeholder="Örn: TAKS: 0,30  KAKS: 1,50  Kat Adedi: 5  Ön Bahçe: 5 m …"></textarea>
    <div class="row-end"><button class="btn" id="btnParsePaste">Metni ayrıştır</button></div>
  </details>

  ${geoCandidates ? geoHtml(geoCandidates) : ''}
  ${ex ? reviewHtml(p, ex) : ''}

  <h3 class="h3">Yüklenen belgeler</h3>
  ${p.documents.length ? `<div class="docs">${p.documents.map((d) => `
    <div class="doc">
      ${d.thumb ? `<img src="${esc(d.thumb)}" alt="">` : `<div class="doc-ph">${esc((d.name.split('.').pop() || '').toUpperCase())}</div>`}
      <div class="doc-info"><b>${esc(d.name)}</b>
        <div class="muted">${esc(methodLabel(d.method))} · ${fmt(d.size / 1024, 0)} KB · ${esc(new Date(d.addedAt).toLocaleString('tr-TR'))}${d.serverId ? ' · sunucuda' : ''}</div>
        ${d.warnings && d.warnings.length ? `<div class="muted warn-t">${d.warnings.map(esc).join(' ')}</div>` : ''}
        <div class="doc-actions">${d.text ? `<button class="btn btn-xs" data-reparse="${d.id}">Yeniden ayrıştır</button> <button class="btn btn-xs" data-showtext="${d.id}">Metni göster</button>` : ''} <button class="btn btn-xs btn-danger-ghost" data-deldoc="${d.id}">Kaldır</button></div>
      </div>
    </div>`).join('')}</div>` : '<div class="empty">Henüz belge yüklenmedi. Belgeniz yoksa <a href="#/parsel">parsel</a> ve <a href="#/imar">imar</a> bilgilerini elle girebilirsiniz.</div>'}
  <div class="row-end"><a class="btn btn-primary" href="#/parsel">Parsel geometrisine geç →</a></div>`;
}

const NIZAM_LABEL = { ayrik: 'Ayrık', bitisik: 'Bitişik', ikiz: 'İkiz', blok: 'Blok', serbest: 'Serbest' };
function displayValue(k, v) {
  if (k === 'nizam') return NIZAM_LABEL[v] || v;
  if (k === 'ada' || k === 'parsel' || k === 'maxFloors') return String(v);
  if (typeof v === 'number') return fmt(v, Number.isInteger(v) && k === 'parcelArea' ? 0 : 2);
  return String(v);
}
function methodLabel(m) { return { 'pdf-text': 'PDF metin katmanı', ocr: 'Yerel OCR', 'manual-text': 'Metin', geojson: 'GeoJSON', kml: 'KML', coords: 'Koordinat listesi' }[m] || m; }

function reviewHtml(p, ex) {
  const rows = Object.entries(ex.fields).map(([k, f]) => {
    const path = MAP[k];
    const cur = path ? getPath(p, path) : null;
    const applied = cur && cur.src === 'doc' && (cur.v === f.value || (f.status === 'conflict' && cur.st === 'conflict'));
    let val = '—';
    if (f.status === 'conflict') val = `<span class="bad-t">Çelişkili: ${f.alternatives.map((a) => esc(String(a.value))).join(' / ')}</span>`;
    else if (f.value !== null) val = `<b>${esc(displayValue(k, f.value))}</b>`;
    const st = f.status === 'missing' ? '<span class="chip chip-missing">Belgede yok</span>' : f.status === 'conflict' ? '<span class="chip chip-st-conflict">Çelişkili</span>' : `<span class="chip chip-conf-${CONF_CLASS[f.confidence] || 'warn'}">Güven: ${esc(f.confidence)}</span>`;
    return `<tr class="${esc(f.status)}"><td>${esc(f.label)}</td><td>${val}</td><td>${st}</td><td class="snip">${f.snippet ? '“' + esc(f.snippet) + '”' : ''}</td><td>${applied ? '<span class="ok-t">Aktarıldı</span>' : ''}</td></tr>`;
  }).join('');
  const found = Object.values(ex.fields).filter((f) => f.status !== 'missing').length;
  return `<div class="box review">
    <div class="box-head"><h3>Okunan bilgiler <span class="muted">– ${esc(ex.docName || '')} (${esc(methodLabel(ex.method))})</span></h3>
      <div><button class="btn btn-primary" id="btnApply" ${found ? '' : 'disabled'}>Okunan ${found} bilgiyi projeye aktar</button></div></div>
    <p class="muted">Aktarılan değerler <b>“Belgeden · Teyit bekliyor”</b> olarak işaretlenir. İmar ve parsel ekranlarında her birini teyit etmeniz veya düzeltmeniz gerekir. Belgede bulunamayan alanlar boş bırakılır.</p>
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>Bilgi</th><th>Okunan değer</th><th>Durum</th><th>Belgedeki satır</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    ${ex.notes && ex.notes.length ? `<ul class="notes">${ex.notes.map((n) => `<li class="note note-warn"><span class="note-ic">⚠</span><span>${esc(n)}</span></li>`).join('')}</ul>` : ''}
    ${ex.coordinates && ex.coordinates.length >= 3 ? `<div class="box inner"><b>Belgede ${ex.coordinates.length} köşe koordinatı bulundu</b> (Y = doğu, X = kuzey):
      <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Nokta</th><th>Y</th><th>X</th></tr></thead><tbody>${ex.coordinates.map((c) => `<tr><td>${esc(c.id)}</td><td>${fmt(c.y, 3)}</td><td>${fmt(c.x, 3)}</td></tr>`).join('')}</tbody></table></div>
      <div class="muted">Bu koordinatlarla hesaplanan alan: <b>${fmt(G.area(ex.coordinates.map((c) => [c.y, c.x])), 2)} m²</b></div>
      <div class="row-end"><button class="btn" id="btnUseCoords">Koordinatları parsel geometrisi olarak kullan</button></div></div>` : ''}
    ${ex.planNotes && ex.planNotes.length ? `<details class="box inner"><summary>Plan notları (${ex.planNotes.length}) – otomatik yorumlanmaz, okuyarak değerlendiriniz</summary><ol class="plan-notes">${ex.planNotes.map((n) => `<li>${esc(n)}</li>`).join('')}</ol></details>` : ''}
    ${ex.keywordLines && ex.keywordLines.length ? `<details class="box inner"><summary>Bodrum / çatı / otopark / ticari ile ilgili satırlar (${ex.keywordLines.length})</summary><ul class="plan-notes">${ex.keywordLines.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></details>` : ''}
  </div>`;
}

function geoHtml(g) {
  return `<div class="box review"><div class="box-head"><h3>Koordinat dosyası: ${esc(g.name)}</h3><button class="btn btn-ghost btn-sm" id="btnGeoClose">Kapat</button></div>
    ${g.errors.length ? `<ul class="notes">${g.errors.map((e) => `<li class="note note-warn"><span class="note-ic">⚠</span><span>${esc(e)}</span></li>`).join('')}</ul>` : ''}
    <div class="tbl-wrap"><table class="tbl"><thead><tr><th>#</th><th>Ada/Parsel</th><th>Konum</th><th>Köşe</th><th>Geometrik alan</th><th>Belge alanı</th><th></th></tr></thead><tbody>
    ${g.parcels.map((pc, i) => `<tr><td>${i + 1}</td><td>${esc(pc.props.ada ?? '—')}/${esc(pc.props.parsel ?? '—')}</td><td>${esc([pc.props.il, pc.props.ilce, pc.props.mahalle].filter(Boolean).join(' / ') || pc.props.name || '—')}</td><td>${pc.points.length}</td><td>${fmt(pc.area)} m²</td><td>${pc.props.parcelArea ? fmt(pc.props.parcelArea) + ' m²' : '—'}</td><td><button class="btn btn-sm btn-primary" data-usegeo="${i}">Parsel olarak kullan</button></td></tr>`).join('')}
    </tbody></table></div><div class="muted">Dönüşüm: ${esc(g.parcels[0]?.crs || '')}. Koordinatlar metre tabanlı yerel sisteme çevrilir; ilk köşe orijindir.</div></div>`;
}

function setProgress(ctx, name, status, progress) { busy = { name, status, progress }; ctx.rerender(); }

async function handleFile(ctx, file) {
  if (file.size > MAX_SIZE) { toast('Dosya 20 MB sınırını aşıyor.', 'error'); return; }
  const name = file.name.toLowerCase();
  // Koordinat dosyaları
  if (name.endsWith('.geojson') || name.endsWith('.json') || name.endsWith('.kml')) {
    const text = await file.text();
    const res = name.endsWith('.kml') ? parseKML(text) : parseGeoJSON(text);
    geoCandidates = { name: file.name, ...res, method: name.endsWith('.kml') ? 'kml' : 'geojson' };
    ctx.store.update((d) => { d.documents.push({ id: uid('doc'), name: file.name, size: file.size, method: geoCandidates.method, addedAt: new Date().toISOString(), warnings: res.errors }); }, { label: 'belge' });
    if (!res.parcels.length) toast(res.errors.join(' '), 'error');
    return;
  }
  try {
    setProgress(ctx, file.name, 'hazırlanıyor', 0.02);
    const [ext, thumb] = await Promise.all([
      extractText(file, (s, pr) => { busy = { name: file.name, status: s, progress: pr }; const bar = document.querySelector('.progress .bar span'); const lbl = document.querySelector('.progress-label'); if (bar) bar.style.width = Math.round(pr * 100) + '%'; if (lbl) lbl.textContent = `${file.name} – ${s}`; }),
      thumbnail(file),
    ]);
    const parsed = parseZoningText(ext.text, { method: ext.method });
    const docId = uid('doc');
    let serverId = null;
    if (ctx.user) { try { const up = await api.uploadDocument(file, ctx.p.serverId, 'imar'); serverId = up.document && up.document.id; } catch (e) { toast('Belge sunucuya yüklenemedi (yerel işleme devam ediyor): ' + e.message, 'warn'); } }
    busy = null;
    ctx.store.update((d) => {
      d.documents.push({ id: docId, name: file.name, size: file.size, type: file.type, method: ext.method, pages: ext.pages, addedAt: new Date().toISOString(), thumb, text: ext.text.slice(0, 60000), warnings: ext.warnings, serverId });
      d.extraction = { docId, docName: file.name, ...parsed };
    }, { label: 'belge' });
    const n = Object.values(parsed.fields).filter((f) => f.status !== 'missing').length;
    toast(n ? `${n} bilgi okundu. Lütfen kontrol edip projeye aktarın.` : 'Belgeden imar bilgisi okunamadı. Bilgileri elle girebilirsiniz.', n ? 'ok' : 'warn', 5000);
  } catch (e) {
    busy = null;
    ctx.rerender();
    toast('Belge işlenemedi: ' + e.message, 'error', 6000);
  }
}

export function applyExtraction(d) {
  const ex = d.extraction;
  if (!ex) return 0;
  let n = 0;
  for (const [k, f] of Object.entries(ex.fields)) {
    const path = MAP[k];
    if (!path || f.status === 'missing') continue;
    if (f.status === 'conflict') setPath(d, path, { v: null, src: SRC.DOC, st: ST.CONFLICT, alternatives: f.alternatives, snippet: f.snippet, docId: ex.docId });
    else setPath(d, path, { v: f.value, src: SRC.DOC, st: ST.UNVERIFIED, snippet: f.snippet, confidence: f.confidence, docId: ex.docId });
    n++;
  }
  if (ex.planNotes && ex.planNotes.length) d.zoning.planNotes = ex.planNotes;
  return n;
}

function useParcel(d, pts, source, props = {}) {
  d.parcel.points = pts;
  d.parcel.method = 'coords';
  d.parcel.input.coordText = pts.map((q, i) => `${i + 1} ${q[0].toFixed(3)} ${q[1].toFixed(3)}`).join('\n');
  d.parcel.input.coordOrder = 'EN';
  d.parcel.source = source;
  d.parcel.frontEdges = [0];
  d.parcel.edgeOverrides = {};
  const set = (path, v) => { if (v !== null && v !== undefined && v !== '') setPath(d, path, { v, src: SRC.DOC, st: ST.UNVERIFIED, snippet: source }); };
  set('location.il', props.il); set('location.ilce', props.ilce); set('location.mahalle', props.mahalle);
  set('location.ada', props.ada); set('location.parsel', props.parsel); set('location.pafta', props.pafta);
  set('parcel.docArea', props.parcelArea);
}

export function mount(ctx, el) {
  const fileIn = el.querySelector('#fileIn');
  const drop = el.querySelector('#drop');
  drop.addEventListener('click', () => fileIn.click());
  drop.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fileIn.click(); } });
  drop.addEventListener('dragover', (e) => { e.preventDefault(); drop.classList.add('over'); });
  drop.addEventListener('dragleave', () => drop.classList.remove('over'));
  drop.addEventListener('drop', (e) => { e.preventDefault(); drop.classList.remove('over'); const f = e.dataTransfer.files[0]; if (f) handleFile(ctx, f); });
  fileIn.addEventListener('change', () => { const f = fileIn.files[0]; if (f) handleFile(ctx, f); });
  el.addEventListener('click', (e) => {
    const t = e.target.closest('button');
    if (!t) return;
    if (t.id === 'btnApply') {
      let n = 0;
      ctx.store.update((d) => { n = applyExtraction(d); }, { label: 'belgeden aktar' });
      toast(`${n} bilgi projeye aktarıldı. İmar ekranında teyit ediniz.`, 'ok');
    }
    if (t.id === 'btnParsePaste') {
      const txt = el.querySelector('#pasteText').value;
      if (!txt.trim()) return;
      const parsed = parseZoningText(txt, { method: 'manual-text' });
      const docId = uid('doc');
      ctx.store.update((d) => { d.documents.push({ id: docId, name: 'Yapıştırılan metin', size: txt.length, method: 'manual-text', addedAt: new Date().toISOString(), text: txt.slice(0, 60000) }); d.extraction = { docId, docName: 'Yapıştırılan metin', ...parsed }; });
    }
    if (t.id === 'btnUseCoords') {
      const ex = ctx.p.extraction;
      const r = parseCoordinateText(ex.coordinates.map((c) => `${c.id} ${c.y} ${c.x}`).join('\n'), 'YX');
      ctx.store.update((d) => useParcel(d, r.points, `Belge koordinatları (${ex.docName})`), { label: 'koordinat' });
      toast('Parsel geometrisi belge koordinatlarından oluşturuldu.', 'ok');
      ctx.go('parsel');
    }
    if (t.id === 'btnGeoClose') { geoCandidates = null; ctx.rerender(); }
    if (t.dataset.usegeo !== undefined) {
      const pc = geoCandidates.parcels[+t.dataset.usegeo];
      ctx.store.update((d) => useParcel(d, pc.points, `${geoCandidates.name} (${pc.crs})`, pc.props), { label: 'geojson' });
      geoCandidates = null;
      toast('Parsel geometrisi koordinat dosyasından oluşturuldu.', 'ok');
      ctx.go('parsel');
    }
    if (t.dataset.reparse) {
      const doc = ctx.p.documents.find((x) => x.id === t.dataset.reparse);
      if (doc && doc.text) { const parsed = parseZoningText(doc.text, { method: doc.method }); ctx.store.update((d) => { d.extraction = { docId: doc.id, docName: doc.name, ...parsed }; }); }
    }
    if (t.dataset.showtext) {
      const doc = ctx.p.documents.find((x) => x.id === t.dataset.showtext);
      import('../ui/dom.js').then(({ modal }) => modal({ title: doc.name, body: `<pre class="doc-text">${esc(doc.text)}</pre>`, wide: true }));
    }
    if (t.dataset.deldoc) ctx.store.update((d) => { d.documents = d.documents.filter((x) => x.id !== t.dataset.deldoc); if (d.extraction && d.extraction.docId === t.dataset.deldoc) d.extraction = null; });
  });
}
