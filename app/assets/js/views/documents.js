import { esc, fmt, toast } from '../ui/dom.js';
import { extractText, thumbnail } from '../services/extract.js';
import { parseZoningText, parseTrNumber, learnLabel, FIELD_DEFS } from '../core/docparse.js';
import { parseGeoJSON, parseKML, parseCoordinateText, lonLatToLocal } from '../core/geoimport.js';
import { learnedLabels, addLearned, learnedCount, learnedList, clearLearned } from '../services/docprofiles.js';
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
  netArea: 'parcel.docArea', basements: 'zoning.basementCount',
};
const KIND = Object.fromEntries(FIELD_DEFS.map((d) => [d.key, d.kind]));
const parseDoc = (text, method) => parseZoningText(text, { method, learned: learnedLabels() });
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
function methodLabel(m) { return { 'pdf-text': 'PDF metin katmanı', 'pdf+ocr': 'PDF metni + OCR', ocr: 'Yerel OCR', 'manual-text': 'Metin', geojson: 'GeoJSON', kml: 'KML', coords: 'Koordinat listesi' }[m] || m; }

function inputFor(k, f) {
  const cur = f.status === 'conflict' ? '' : f.value === null || f.value === undefined ? '' : (typeof f.value === 'number' ? String(f.value).replace('.', ',') : String(f.value));
  if (k === 'nizam') return `<select class="inp inp-sm" data-exf="nizam"><option value="">—</option>${Object.entries(NIZAM_LABEL).map(([v, l]) => `<option value="${v}" ${f.value === v ? 'selected' : ''}>${l}</option>`).join('')}</select>`;
  const num = KIND[k] !== 'text' && KIND[k] !== 'code';
  return `<input class="inp inp-sm" data-exf="${k}" value="${esc(cur)}" ${num ? 'inputmode="decimal"' : ''} placeholder="${f.status === 'missing' ? 'belgede bulunamadı' : 'seçin / yazın'}" aria-label="${esc(f.label)}">`;
}

function reviewHtml(p, ex) {
  const order = ['belediye', 'il', 'ilce', 'mahalle', 'pafta', 'ada', 'parsel', 'parcelArea', 'netArea', 'terkArea', 'use', 'nizam', 'taks', 'kaks', 'maxFloors', 'hmax', 'basements', 'front', 'side', 'rear', 'roadWidth', 'frontage', 'depth'];
  const keys = order.filter((k) => ex.fields[k]).concat(Object.keys(ex.fields).filter((k) => !order.includes(k)));
  const rows = keys.map((k) => {
    const f = ex.fields[k];
    const path = MAP[k];
    const cur = path ? getPath(p, path) : null;
    const applied = cur && (cur.src === 'doc' || cur.src === 'user') && f.value !== null && cur.v === f.value;
    const st = f.status === 'missing' ? '<span class="chip chip-missing">Belgede yok</span>' : f.status === 'conflict' ? '<span class="chip chip-st-conflict">Çelişkili – seçin</span>' : `<span class="chip chip-conf-${CONF_CLASS[f.confidence] || 'warn'}">Güven: ${esc(f.confidence)}</span>`;
    const alts = f.status === 'conflict' ? f.alternatives : (f.others || []);
    const altHtml = alts.length ? `<div class="alt-picks">${f.status === 'conflict' ? '' : '<span class="muted">diğer okunan: </span>'}${alts.map((a) => `<button class="btn btn-xs" data-pick="${esc(k)}" data-val="${esc(typeof a.value === 'number' ? String(a.value).replace('.', ',') : a.value)}" title="${esc(a.snippet || '')}">${esc(displayValue(k, a.value))}</button>`).join(' ')}</div>` : '';
    return `<tr class="${esc(f.status)}${path ? '' : ' info-row'}"><td>${esc(f.label)}${path ? '' : '<div class="muted xs">bilgi</div>'}</td><td>${inputFor(k, f)}${altHtml}</td><td>${st}${f.how ? `<div class="muted xs">${esc(f.how)}</div>` : ''}</td><td class="snip">${f.snippet ? '“' + esc(f.snippet) + '”' : ''}</td><td>${applied ? '<span class="ok-t">Aktarıldı</span>' : ''}</td></tr>`;
  }).join('');
  const found = Object.values(ex.fields).filter((f) => f.status !== 'missing').length;
  const fr = ex.fields.frontage && ex.fields.frontage.value, dp = ex.fields.depth && ex.fields.depth.value;
  const nLearn = learnedCount();
  return `<div class="box review">
    <div class="box-head"><h3>Okunan bilgiler <span class="muted">– ${esc(ex.docName || '')} (${esc(methodLabel(ex.method))})</span></h3>
      <div><button class="btn btn-primary" id="btnApply">Bilgileri projeye aktar ve hesapla</button></div></div>
    <p class="muted">Belgeden <b>${found}</b> bilgi okundu. Yanlış veya eksik olanları <b>bu tabloda düzeltin</b>; aktarınca imar hesabı (TAKS, emsal, kat, daire sayısı) bu değerlerle yapılır.
      Düzelttiğiniz değeri sistem belgede arar ve <b>bu belediyenin etiketini öğrenir</b> – aynı formattaki sonraki belgeler otomatik okunur.</p>
    <div class="tbl-wrap"><table class="tbl review-tbl"><thead><tr><th>Bilgi</th><th>Değer</th><th>Durum</th><th>Belgedeki satır</th><th></th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="muted xs">${nLearn ? `Bu cihazda öğrenilmiş ${nLearn} belge etiketi var. <button class="btn btn-xs" id="btnLearnList">Göster</button> <button class="btn btn-xs btn-danger-ghost" id="btnLearnClear">Sıfırla</button>` : 'Henüz öğrenilmiş belediye etiketi yok.'}</div>
    ${ex.notes && ex.notes.length ? `<ul class="notes">${ex.notes.map((n) => `<li class="note note-warn"><span class="note-ic">⚠</span><span>${esc(n)}</span></li>`).join('')}</ul>` : ''}
    ${ex.coordinates && ex.coordinates.length >= 3 ? `<div class="box inner"><b>Belgede ${ex.coordinates.length} köşe koordinatı bulundu</b> (Y = doğu, X = kuzey${ex.crs ? ' · ' + esc(ex.crs) : ''}):
      <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Nokta</th><th>Y</th><th>X</th></tr></thead><tbody>${ex.coordinates.map((c) => `<tr><td>${esc(c.id)}</td><td>${fmt(c.y, 3)}</td><td>${fmt(c.x, 3)}</td></tr>`).join('')}</tbody></table></div>
      <div class="muted">Bu koordinatlarla hesaplanan alan: <b>${fmt(G.area(ex.coordinates.map((c) => [c.y, c.x])), 2)} m²</b></div>
      <div class="row-end"><button class="btn" id="btnUseCoords">Koordinatları parsel geometrisi olarak kullan</button></div></div>` : ''}
    ${ex.geoCoordinates && ex.geoCoordinates.length >= 3 ? `<div class="box inner"><b>Belgede ${ex.geoCoordinates.length} enlem/boylam köşe noktası bulundu</b>
      <div class="tbl-wrap"><table class="tbl compact"><thead><tr><th>Nokta</th><th>Enlem</th><th>Boylam</th></tr></thead><tbody>${ex.geoCoordinates.map((c) => `<tr><td>${esc(c.id)}</td><td>${c.lat.toFixed(7)}</td><td>${c.lon.toFixed(7)}</td></tr>`).join('')}</tbody></table></div>
      <div class="row-end"><button class="btn" id="btnUseGeo">Parsel geometrisi olarak kullan</button></div></div>` : ''}
    ${!(ex.coordinates && ex.coordinates.length >= 3) && !(ex.geoCoordinates && ex.geoCoordinates.length >= 3) && fr && dp ? `<div class="box inner">Belgede koordinat yok; cephe <b>${fmt(fr)} m</b> × derinlik <b>${fmt(dp)} m</b> okundu. <button class="btn btn-sm" id="btnUseRect">Dikdörtgen parsel oluştur</button></div>` : ''}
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
    const parsed = parseDoc(ext.text, ext.method);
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

/**
 * Okunan (ve kullanıcının tabloda düzelttiği) değerleri projeye aktarır.
 * edits: { alan: metin } – tablodaki giriş değerleri. Belgeden farklı girilen değer "kullanıcı · teyitli" sayılır.
 * Dönüş: { n, learned: [etiket] }
 */
export function applyExtraction(d, edits = null, docText = '') {
  const ex = d.extraction;
  if (!ex) return { n: 0, learned: [] };
  let n = 0; const learned = [];
  const bel = (edits && edits.belediye) || (ex.fields.belediye && ex.fields.belediye.value) || [ex.fields.il && ex.fields.il.value, ex.fields.ilce && ex.fields.ilce.value].filter(Boolean).join('/') || 'Genel';
  const parseEdit = (k, raw) => {
    if (raw === undefined || raw === null) return undefined;
    const t = String(raw).trim();
    if (!t) return null;
    const kind = KIND[k];
    if (kind === 'text' || kind === 'code' || kind === 'enum') return t;
    let v = parseTrNumber(t.replace(/\s*(m2|m²|m)$/i, ''), kind === 'int' ? 'int' : kind);
    if (v !== null && kind === 'ratio' && v > 1 && k === 'taks' && v <= 100) v = v / 100;
    return v;
  };
  const hasNet = () => { const e = edits ? parseEdit('netArea', edits.netArea) : undefined; return e !== undefined ? e !== null : ex.fields.netArea && ex.fields.netArea.value !== null; };
  for (const [k, f] of Object.entries(ex.fields)) {
    const edited = edits ? parseEdit(k, edits[k]) : undefined;
    const docVal = f.status === 'conflict' ? null : f.value;
    // Kullanıcı tablodaki değeri değiştirdiyse etiketi öğren (bilgi satırları dahil)
    if (edited !== undefined && edited !== null && !(typeof edited === 'number' && typeof docVal === 'number' ? Math.abs(edited - docVal) < 1e-9 : edited === docVal) && docText) {
      const lab = learnLabel(docText, k, edited);
      if (lab && addLearned(k, lab, bel)) learned.push(lab);
    }
    let path = MAP[k];
    if (!path) continue;
    if (k === 'parcelArea' && hasNet()) continue; // net imar parseli alanı esas alınır
    if (edited !== undefined) {
      if (edited === null) continue;
      const same = typeof edited === 'number' && typeof docVal === 'number' ? Math.abs(edited - docVal) < 1e-9 : edited === docVal;
      if (same) setPath(d, path, { v: edited, src: SRC.DOC, st: ST.UNVERIFIED, snippet: f.snippet, confidence: f.confidence, docId: ex.docId });
      else setPath(d, path, { v: edited, src: SRC.USER, st: ST.VERIFIED, snippet: f.snippet || null, docId: ex.docId });
      n++;
      continue;
    }
    if (f.status === 'missing') continue;
    if (f.status === 'conflict') setPath(d, path, { v: null, src: SRC.DOC, st: ST.CONFLICT, alternatives: f.alternatives, snippet: f.snippet, docId: ex.docId });
    else setPath(d, path, { v: f.value, src: SRC.DOC, st: ST.UNVERIFIED, snippet: f.snippet, confidence: f.confidence, docId: ex.docId });
    n++;
  }
  if (ex.planNotes && ex.planNotes.length) d.zoning.planNotes = ex.planNotes;
  return { n, learned };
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
    if (t.dataset.pick) { const inp = el.querySelector(`[data-exf="${t.dataset.pick}"]`); if (inp) { inp.value = t.dataset.val; inp.focus(); } return; }
    if (t.id === 'btnApply') {
      const edits = {};
      el.querySelectorAll('[data-exf]').forEach((i) => { edits[i.dataset.exf] = i.value; });
      const ex = ctx.p.extraction;
      const doc = ctx.p.documents.find((x) => x.id === ex.docId);
      let res = { n: 0, learned: [] };
      ctx.store.update((d) => { res = applyExtraction(d, edits, doc && doc.text ? doc.text : ''); }, { label: 'belgeden aktar' });
      toast(`${res.n} bilgi projeye aktarıldı; imar hesabı güncellendi.${res.learned.length ? ` Öğrenilen belediye etiketi: ${res.learned.join(', ')}.` : ''}`, 'ok', 6000);
      ctx.go('imar');
      return;
    }
    if (t.id === 'btnLearnList') {
      const L = learnedList();
      const lbl = Object.fromEntries(FIELD_DEFS.map((x) => [x.key, x.label]));
      import('../ui/dom.js').then(({ modal }) => modal({ title: 'Öğrenilmiş belge etiketleri', body: `<p class="muted">Düzelttiğiniz değerlerden öğrenilen, belediyeye özgü etiketler. Bu cihazın tarayıcısında saklanır.</p><table class="tbl compact"><thead><tr><th>Bilgi</th><th>Belgedeki etiket</th><th>Kaynak</th></tr></thead><tbody>${L.map((x) => `<tr><td>${esc(lbl[x.key] || x.key)}</td><td><code>${esc(x.label)}</code></td><td>${esc(x.src)}</td></tr>`).join('')}</tbody></table>` }));
      return;
    }
    if (t.id === 'btnLearnClear') { clearLearned(); ctx.rerender(); toast('Öğrenilmiş etiketler silindi.', 'ok'); return; }
    if (t.id === 'btnUseGeo') {
      const ex = ctx.p.extraction;
      const ll = ex.geoCoordinates.map((c) => [c.lon, c.lat]);
      const pts = G.ensureCCW(lonLatToLocal(ll, ll[0])).map(([x, y]) => [Math.round(x * 1000) / 1000, Math.round(y * 1000) / 1000]);
      ctx.store.update((d) => useParcel(d, pts, `Belge enlem/boylam koordinatları (${ex.docName})`), { label: 'koordinat' });
      toast('Parsel geometrisi enlem/boylam koordinatlarından oluşturuldu.', 'ok');
      ctx.go('parsel');
      return;
    }
    if (t.id === 'btnUseRect') {
      const ex = ctx.p.extraction;
      ctx.store.update((d) => { d.parcel.method = 'rect'; d.parcel.input.rect = { w: ex.fields.frontage.value, d: ex.fields.depth.value }; d.parcel.points = G.rectangle(ex.fields.frontage.value, ex.fields.depth.value); d.parcel.frontEdges = [0]; d.parcel.edgeOverrides = {}; d.parcel.source = `Belgedeki cephe × derinlik (${ex.docName})`; }, { label: 'parsel' });
      toast('Dikdörtgen parsel oluşturuldu.', 'ok');
      ctx.go('parsel');
      return;
    }
    if (t.id === 'btnParsePaste') {
      const txt = el.querySelector('#pasteText').value;
      if (!txt.trim()) return;
      const parsed = parseDoc(txt, 'manual-text');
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
      if (doc && doc.text) { const parsed = parseDoc(doc.text, doc.method); ctx.store.update((d) => { d.extraction = { docId: doc.id, docName: doc.name, ...parsed }; }); }
    }
    if (t.dataset.showtext) {
      const doc = ctx.p.documents.find((x) => x.id === t.dataset.showtext);
      import('../ui/dom.js').then(({ modal }) => modal({ title: doc.name, body: `<pre class="doc-text">${esc(doc.text)}</pre>`, wide: true }));
    }
    if (t.dataset.deldoc) ctx.store.update((d) => { d.documents = d.documents.filter((x) => x.id !== t.dataset.deldoc); if (d.extraction && d.extraction.docId === t.dataset.deldoc) d.extraction = null; });
  });
}
