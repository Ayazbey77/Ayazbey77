/**
 * Belge metni çıkarma – tamamen tarayıcıda, yerel kütüphanelerle (harici servis / API anahtarı yok).
 * - PDF metin katmanı: pdf.js
 * - Taranmış PDF / fotoğraf: Tesseract OCR (Türkçe dil verisi yerel)
 */
const BASE = (document.querySelector('meta[name="app-base"]')?.content || './').replace(/\/?$/, '/');
const V = BASE + 'assets/vendor/';

let pdfjsPromise = null;
async function pdfjs() {
  if (!pdfjsPromise) {
    pdfjsPromise = import(/* @vite-ignore */ V + 'pdfjs/pdf.min.mjs').then((m) => {
      m.GlobalWorkerOptions.workerSrc = V + 'pdfjs/pdf.worker.min.mjs';
      return m;
    });
  }
  return pdfjsPromise;
}

let tessPromise = null;
function loadTesseract() {
  if (!tessPromise) {
    tessPromise = new Promise((res, rej) => {
      if (window.Tesseract) return res(window.Tesseract);
      const s = document.createElement('script');
      s.src = V + 'tesseract/tesseract.min.js';
      s.onload = () => res(window.Tesseract);
      s.onerror = () => rej(new Error('OCR kütüphanesi yüklenemedi'));
      document.head.appendChild(s);
    });
  }
  return tessPromise;
}

async function ocrWorker(onProgress) {
  const T = await loadTesseract();
  const w = await T.createWorker('tur', 1, {
    workerPath: V + 'tesseract/worker.min.js',
    corePath: V + 'tesseract/core',
    langPath: V + 'tesseract/lang',
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m) => { if (onProgress && m.status) onProgress(m.status, m.progress || 0); },
  });
  try { await w.setParameters({ preserve_interword_spaces: '1' }); } catch { /* isteğe bağlı */ }
  return w;
}

/**
 * Sayfa metin öğelerini, sütun düzeni korunarak satırlara dönüştürür (pdftotext -layout benzeri).
 * Boşluk sayısı x konumuyla orantılıdır; böylece tablo başlığı ile altındaki değer aynı sütuna düşer.
 */
function itemsToLines(items) {
  const its = items.filter((it) => it.str && it.str.trim());
  if (!its.length) return '';
  const cw = [];
  for (const it of its) if (it.width > 0 && it.str.length) cw.push(it.width / it.str.length);
  cw.sort((a, b) => a - b);
  const charW = Math.max(1, cw.length ? cw[Math.floor(cw.length / 2)] : 5);
  const minX = Math.min(...its.map((it) => it.transform[4]));
  const rows = [];
  for (const it of its) {
    const y = it.transform[5];
    const h = Math.abs(it.transform[3]) || Math.abs(it.height) || 8;
    let row = rows.find((r) => Math.abs(r.y - y) <= Math.max(2, Math.min(h, r.h) * 0.45));
    if (!row) { row = { y, h, parts: [] }; rows.push(row); }
    row.parts.push({ x: it.transform[4], s: it.str, w: it.width || it.str.length * charW });
  }
  rows.sort((a, b) => b.y - a.y);
  return layoutRows(rows.map((r) => r.parts), minX, charW);
}

/** [{x, s, w}] satırlarını orantılı boşluklarla metne çevirir */
function layoutRows(rows, minX, charW) {
  return rows.map((parts) => {
    parts.sort((a, b) => a.x - b.x);
    let line = '', lastEnd = null;
    for (const p of parts) {
      const col = Math.min(400, Math.round((p.x - minX) / charW));
      if (lastEnd !== null) {
        const gap = p.x - lastEnd;
        if (line.length < col && gap > charW * 0.8) line = line.padEnd(Math.max(col, line.length + 1), ' ');
        else if (gap > charW * 0.25) line += ' ';
      } else if (col > 0) line = ' '.repeat(col);
      line += p.s; lastEnd = p.x + p.w;
    }
    return line.replace(/\s+$/, '');
  }).join('\n');
}

/** Tesseract çıktısını sütun düzeniyle metne çevirir (kelime kutuları varsa) */
function ocrLayout(data) {
  const lines = (data.lines && data.lines.length ? data.lines : null);
  if (!lines || !lines.some((l) => l.words && l.words.length)) return data.text || '';
  const words = lines.flatMap((l) => l.words || []);
  const cw = words.filter((w) => w.text && w.text.length).map((w) => (w.bbox.x1 - w.bbox.x0) / w.text.length).sort((a, b) => a - b);
  const charW = Math.max(1, cw[Math.floor(cw.length / 2)] || 10);
  const minX = Math.min(...words.map((w) => w.bbox.x0));
  // Aynı yükseklikteki satırları (iki ayrı sütun bloğu) birleştir
  const rows = [];
  for (const l of lines) {
    const cy = (l.bbox.y0 + l.bbox.y1) / 2, h = l.bbox.y1 - l.bbox.y0;
    let row = rows.find((r) => Math.abs(r.cy - cy) <= Math.min(h, r.h) * 0.5);
    if (!row) { row = { cy, h, parts: [] }; rows.push(row); }
    for (const w of l.words || []) if (w.text && w.text.trim()) row.parts.push({ x: w.bbox.x0, s: w.text, w: w.bbox.x1 - w.bbox.x0 });
  }
  rows.sort((a, b) => a.cy - b.cy);
  return layoutRows(rows.map((r) => r.parts), minX, charW);
}

const KEYWORDS = /TAKS|KAKS|EMSAL|PARSEL|ADA\b|İMAR|IMAR|BAHÇE|BAHCE|YENÇOK|HMAX|KAT ADED|NİZAM|NIZAM|YÜZÖLÇ|ALANI|ÇEKME|KOORDİNAT/gi;
/** Metnin imar belgesi olarak "okunabilirlik" puanı */
export function textScore(t) {
  const s = String(t || '');
  const kw = new Set((s.match(KEYWORDS) || []).map((k) => k.toUpperCase())).size;
  const letters = (s.match(/[A-Za-zÇĞİÖŞÜçğıöşü0-9]/g) || []).length;
  const junk = (s.match(/[^\sA-Za-zÇĞİÖŞÜçğıöşü0-9.,:;()\/%+\-=²'"°]/g) || []).length;
  return { kw, letters, junkRatio: letters ? junk / (letters + junk) : 1 };
}

/** Görüntüyü OCR için hazırlar: uygun ölçek, gri ton, kontrast germe, isteğe bağlı döndürme */
function prepCanvas(src, w, h, rot = 0) {
  const target = 2600;
  const k = Math.min(3, Math.max(1, target / Math.max(w, h)));
  const W = Math.round(w * k), H = Math.round(h * k);
  const c = document.createElement('canvas');
  const sw = rot % 180 ? H : W, sh = rot % 180 ? W : H;
  c.width = sw; c.height = sh;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, sw, sh);
  g.translate(sw / 2, sh / 2); g.rotate((rot * Math.PI) / 180);
  g.imageSmoothingQuality = 'high';
  g.drawImage(src, -W / 2, -H / 2, W, H);
  try {
    const img = g.getImageData(0, 0, sw, sh); const d = img.data;
    const hist = new Uint32Array(256);
    for (let i = 0; i < d.length; i += 4) { const y = (d[i] * 299 + d[i + 1] * 587 + d[i + 2] * 114) / 1000 | 0; d[i] = y; hist[y]++; }
    const n = d.length / 4; let lo = 0, hi = 255, acc = 0;
    for (let i = 0; i < 256; i++) { acc += hist[i]; if (acc > n * 0.01) { lo = i; break; } }
    acc = 0; for (let i = 255; i >= 0; i--) { acc += hist[i]; if (acc > n * 0.01) { hi = i; break; } }
    const span = Math.max(30, hi - lo);
    for (let i = 0; i < d.length; i += 4) { const v = Math.max(0, Math.min(255, ((d[i] - lo) * 255) / span)); d[i] = d[i + 1] = d[i + 2] = v; }
    g.putImageData(img, 0, 0);
  } catch { /* gri tonlama isteğe bağlı */ }
  return c;
}

/** Tek görüntü için OCR; belge yan dönmüşse 90°/270° de denenir ve en iyi sonuç seçilir */
async function ocrImage(worker, src, w, h, onProgress, label) {
  let best = null;
  for (const rot of [0, 90, 270, 180]) {
    if (best && (best.score.kw >= 3 || rot === 180 && best.score.kw >= 1)) break;
    if (rot) onProgress(`${label} – belge döndürülerek tekrar okunuyor (${rot}°)`, 0.6);
    const { data } = await worker.recognize(prepCanvas(src, w, h, rot));
    const text = ocrLayout(data);
    const score = textScore(text);
    if (!best || score.kw > best.score.kw || (score.kw === best.score.kw && (data.confidence || 0) > best.conf)) best = { text, score, conf: data.confidence || 0, rot };
  }
  return best;
}

/**
 * Dosyadan metin çıkarır.
 * opts.forceOcr: PDF metin katmanı olsa bile OCR uygula (ör. plan paftası, eğri olarak çizilmiş yazılar)
 * Dönüş: { text, method: 'pdf-text'|'ocr'|'pdf+ocr', pages, warnings }
 */
export async function extractText(file, onProgress = () => {}, opts = {}) {
  const warnings = [];
  const name = file.name.toLowerCase();
  const isPdf = file.type === 'application/pdf' || name.endsWith('.pdf');
  if (isPdf) {
    onProgress('PDF açılıyor', 0.05);
    const lib = await pdfjs();
    const data = new Uint8Array(await file.arrayBuffer());
    const doc = await lib.getDocument({ data, isEvalSupported: false, disableFontFace: true }).promise;
    const maxPages = Math.min(doc.numPages, 15);
    if (doc.numPages > 15) warnings.push(`Belge ${doc.numPages} sayfa; ilk 15 sayfa işlendi.`);
    let text = '';
    for (let i = 1; i <= maxPages; i++) {
      const page = await doc.getPage(i);
      const tc = await page.getTextContent();
      text += itemsToLines(tc.items) + '\n\n';
      onProgress(`PDF metni okunuyor (${i}/${maxPages})`, 0.05 + (0.4 * i) / maxPages);
    }
    const sc = textScore(text);
    const goodText = text.replace(/\s/g, '').length >= 40 && sc.junkRatio < 0.25;
    if (goodText && sc.kw >= 2 && !opts.forceOcr) return { text, method: 'pdf-text', pages: maxPages, warnings };
    // Metin katmanı yok, bozuk kodlanmış veya imar bilgisi içermiyor → sayfaları görüntüye çevirip OCR
    if (!goodText) warnings.push(text.replace(/\s/g, '').length < 40 ? 'PDF\'de metin katmanı yok (taranmış belge). Yerel OCR uygulandı; sonuçları dikkatle teyit ediniz.' : 'PDF metin katmanı bozuk kodlanmış. Yerel OCR uygulandı; sonuçları dikkatle teyit ediniz.');
    else warnings.push('PDF metninde imar bilgisi az bulundu; sayfalar ayrıca OCR ile okundu.');
    const worker = await ocrWorker(onProgress);
    let ocrText = '';
    try {
      for (let i = 1; i <= Math.min(maxPages, 6); i++) {
        const page = await doc.getPage(i);
        const vp0 = page.getViewport({ scale: 1 });
        const scale = Math.min(4, Math.max(2, 2600 / Math.max(vp0.width, vp0.height)));
        const vp = page.getViewport({ scale });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        onProgress(`OCR – sayfa ${i}`, 0.5);
        const r = await ocrImage(worker, canvas, canvas.width, canvas.height, onProgress, `OCR – sayfa ${i}`);
        if (r.rot) warnings.push(`Sayfa ${i} ${r.rot}° döndürülerek okundu.`);
        ocrText += r.text + '\n\n';
      }
    } finally { await worker.terminate(); }
    if (goodText) return { text: text + '\n\n=====OCR=====\n' + ocrText, method: 'pdf+ocr', pages: maxPages, warnings };
    return { text: ocrText, method: 'ocr', pages: maxPages, warnings };
  }
  if (/^image\/(png|jpe?g|webp|heic|heif)$/.test(file.type) || /\.(png|jpe?g|webp|heic|heif)$/.test(name)) {
    warnings.push('Görüntü dosyası yerel OCR ile okundu; okunan değerleri dikkatle teyit ediniz.');
    let bmp;
    try { bmp = await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch { throw new Error('Görüntü açılamadı. iPhone HEIC fotoğrafıysa JPG olarak kaydedip (veya ekran görüntüsü alıp) yükleyiniz.'); }
    const worker = await ocrWorker(onProgress);
    try {
      const r = await ocrImage(worker, bmp, bmp.width, bmp.height, onProgress, 'OCR');
      if (r.rot) warnings.push(`Görüntü ${r.rot}° döndürülerek okundu.`);
      if (r.conf && r.conf < 55) warnings.push(`OCR güveni düşük (%${Math.round(r.conf)}). Fotoğrafı düz, net ve gölgesiz çekmeniz okuma kalitesini artırır.`);
      return { text: r.text, method: 'ocr', pages: 1, warnings };
    } finally { await worker.terminate(); if (bmp.close) bmp.close(); }
  }
  if (/\.(txt|csv)$/.test(name) || file.type.startsWith('text/')) {
    return { text: await file.text(), method: 'manual-text', pages: 1, warnings };
  }
  throw new Error('Desteklenmeyen dosya türü. PDF, JPG, PNG veya TXT yükleyiniz.');
}

/**
 * Paftadan parsel çıkarmak için belgenin ilk sayfasını yüksek çözünürlükte görüntüye çevirir.
 * Dönüş: { canvas, w, h, pxPerMm (PDF'de kağıt ölçüsü biliniyor; fotoğrafta null) }
 */
export async function renderPlanPage(file, pageNo = 1) {
  const name = file.name.toLowerCase();
  if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
    const lib = await pdfjs();
    const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false, disableFontFace: true }).promise;
    const page = await doc.getPage(Math.min(pageNo, doc.numPages));
    const vp0 = page.getViewport({ scale: 1 });
    const scale = Math.min(300 / 72, 3600 / Math.max(vp0.width, vp0.height));
    const vp = page.getViewport({ scale });
    const c = document.createElement('canvas'); c.width = Math.round(vp.width); c.height = Math.round(vp.height);
    const g = c.getContext('2d', { willReadFrequently: true });
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await page.render({ canvasContext: g, viewport: vp }).promise;
    return { canvas: c, w: c.width, h: c.height, pxPerMm: scale * 72 / 25.4 };
  }
  const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const k = Math.min(1, 4000 / Math.max(bmp.width, bmp.height));
  const c = document.createElement('canvas'); c.width = Math.round(bmp.width * k); c.height = Math.round(bmp.height * k);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.drawImage(bmp, 0, 0, c.width, c.height);
  if (bmp.close) bmp.close();
  return { canvas: c, w: c.width, h: c.height, pxPerMm: null };
}

/** Küçük görsel önizleme (veri URL) */
export async function thumbnail(file) {
  const name = file.name.toLowerCase();
  try {
    if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
      const lib = await pdfjs();
      const doc = await lib.getDocument({ data: new Uint8Array(await file.arrayBuffer()), isEvalSupported: false }).promise;
      const page = await doc.getPage(1);
      const vp = page.getViewport({ scale: 0.4 });
      const c = document.createElement('canvas'); c.width = vp.width; c.height = vp.height;
      await page.render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
      return c.toDataURL('image/jpeg', 0.7);
    }
    if (file.type.startsWith('image/')) {
      const url = URL.createObjectURL(file);
      const img = new Image();
      await new Promise((r, j) => { img.onload = r; img.onerror = j; img.src = url; });
      const k = 260 / Math.max(img.width, img.height);
      const c = document.createElement('canvas'); c.width = img.width * k; c.height = img.height * k;
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      return c.toDataURL('image/jpeg', 0.7);
    }
  } catch { /* önizleme isteğe bağlı */ }
  return null;
}
