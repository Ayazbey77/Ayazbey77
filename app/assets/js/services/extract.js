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
  return T.createWorker('tur', 1, {
    workerPath: V + 'tesseract/worker.min.js',
    corePath: V + 'tesseract/core',
    langPath: V + 'tesseract/lang',
    gzip: true,
    workerBlobURL: false,
    cacheMethod: 'none',
    logger: (m) => { if (onProgress && m.status) onProgress(m.status, m.progress || 0); },
  });
}

/** Sayfa metin öğelerini satırlara dönüştürür */
function itemsToLines(items) {
  const rows = [];
  for (const it of items) {
    if (!it.str || !it.str.trim()) continue;
    const y = Math.round(it.transform[5]);
    const x = it.transform[4];
    let row = rows.find((r) => Math.abs(r.y - y) <= 2);
    if (!row) { row = { y, parts: [] }; rows.push(row); }
    row.parts.push({ x, s: it.str, w: it.width || 0 });
  }
  rows.sort((a, b) => b.y - a.y);
  return rows.map((r) => {
    r.parts.sort((a, b) => a.x - b.x);
    let line = '', lastEnd = null;
    for (const p of r.parts) {
      if (lastEnd !== null && p.x - lastEnd > 12) line += '   ';
      else if (lastEnd !== null) line += ' ';
      line += p.s; lastEnd = p.x + p.w;
    }
    return line.replace(/\s+$/, '');
  }).join('\n');
}

/**
 * Dosyadan metin çıkarır.
 * Dönüş: { text, method: 'pdf-text'|'ocr', pages, warnings }
 */
export async function extractText(file, onProgress = () => {}) {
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
    if (text.replace(/\s/g, '').length >= 40) return { text, method: 'pdf-text', pages: maxPages, warnings };
    // Metin katmanı yok → taranmış belge: sayfaları görüntüye çevirip OCR uygula
    warnings.push('PDF\'de metin katmanı bulunamadı (taranmış belge). Yerel OCR uygulandı; sonuçları dikkatle teyit ediniz.');
    const worker = await ocrWorker(onProgress);
    let ocrText = '';
    try {
      for (let i = 1; i <= Math.min(maxPages, 6); i++) {
        const page = await doc.getPage(i);
        const vp = page.getViewport({ scale: 2.2 });
        const canvas = document.createElement('canvas');
        canvas.width = vp.width; canvas.height = vp.height;
        await page.render({ canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
        onProgress(`OCR – sayfa ${i}`, 0.5);
        const { data: res } = await worker.recognize(canvas);
        ocrText += res.text + '\n\n';
      }
    } finally { await worker.terminate(); }
    return { text: ocrText, method: 'ocr', pages: maxPages, warnings };
  }
  if (/^image\/(png|jpe?g|webp)$/.test(file.type) || /\.(png|jpe?g|webp)$/.test(name)) {
    warnings.push('Görüntü dosyası yerel OCR ile okundu; okunan değerleri dikkatle teyit ediniz.');
    const worker = await ocrWorker(onProgress);
    try {
      const { data: res } = await worker.recognize(file);
      return { text: res.text, method: 'ocr', pages: 1, warnings };
    } finally { await worker.terminate(); }
  }
  if (/\.(txt|csv)$/.test(name) || file.type.startsWith('text/')) {
    return { text: await file.text(), method: 'manual-text', pages: 1, warnings };
  }
  throw new Error('Desteklenmeyen dosya türü. PDF, JPG, PNG veya TXT yükleyiniz.');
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
