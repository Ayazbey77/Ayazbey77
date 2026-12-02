/**
 * AYAZ STUDIO – İmar belgesi metin ayrıştırıcı
 * PDF metin katmanından veya OCR çıktısından gelen metinden imar bilgilerini çıkarır.
 * İlke: Belgede açıkça bulunmayan hiçbir değer varsayılmaz. Çoklu farklı değerler "çelişkili" olarak işaretlenir.
 * Her bulgu, metindeki kaynak satırıyla (snippet) birlikte döndürülür.
 */

/** Türkçe büyük harfe çevirme + boşluk normalizasyonu */
export function normalizeText(t) {
  return String(t || '')
    .replace(/\r/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/[ ]{2,}/g, ' ')
    .replace(/i/g, 'İ').replace(/ı/g, 'I')
    .toUpperCase()
    .replace(/İ̇/g, 'İ');
}

/** Türkçe sayı ayrıştırma. kind: 'ratio' | 'length' | 'area' | 'int' */
export function parseTrNumber(raw, kind = 'length') {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().replace(/\s/g, '').replace(/[Oo]/g, '0');
  if (!/^[\d.,]+$/.test(s)) return null;
  if (s.includes('.') && s.includes(',')) {
    // Son ayırıcı ondalıktır
    if (s.lastIndexOf(',') > s.lastIndexOf('.')) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (s.includes(',')) {
    const parts = s.split(',');
    if (parts.length > 2) s = s.replace(/,/g, '');
    else s = s.replace(',', '.');
  } else if (s.includes('.')) {
    const parts = s.split('.');
    if (parts.length > 2) s = s.replace(/\./g, '');
    else if (kind === 'area' && /^\d{1,3}\.\d{3}$/.test(s)) s = s.replace('.', ''); // 1.250 m² → 1250
  }
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  if (kind === 'int') return Number.isInteger(v) ? v : null;
  return v;
}

const NUM = '(\\d{1,3}(?:[.,]\\d{3})*(?:[.,]\\d+)?|\\d+(?:[.,]\\d+)?)';

/** Alan tanımları: anahtar, etiket, desenler, tür, makul aralık */
export const FIELD_DEFS = [
  { key: 'il', label: 'İl', kind: 'text', patterns: [/(?:^|\n|\s)İL(?:İ)?\s*[:\-]\s*([A-ZÇĞİÖŞÜ]{3,}(?: (?!İLÇE|MAH|ADA|PARSEL|PAFTA|KÖY)[A-ZÇĞİÖŞÜ]+)?)/] },
  { key: 'ilce', label: 'İlçe', kind: 'text', patterns: [/İLÇE(?:Sİ)?\s*[:\-]\s*([A-ZÇĞİÖŞÜ]{3,}(?: (?!MAH|ADA|PARSEL|PAFTA|KÖY|İL\b)[A-ZÇĞİÖŞÜ]+)?)/] },
  { key: 'mahalle', label: 'Mahalle / Köy', kind: 'text', patterns: [/(?:MAHALLE(?:Sİ)?|MAH\.|KÖY(?:Ü)?)\s*[:\-]\s*([A-ZÇĞİÖŞÜ0-9 .]{3,40}?)(?=\s{2,}|\n|\s+(?:ADA|PAFTA|PARSEL|İLÇE)|$)/] },
  { key: 'pafta', label: 'Pafta', kind: 'code', patterns: [/PAFTA(?:\s*NO)?\s*[:\-]?\s*([A-Z0-9\-./]{2,20})/] },
  { key: 'ada', label: 'Ada', kind: 'int', range: [1, 1000000], patterns: [/\bADA(?:\s*NO)?\s*[:\-]?\s*(\d{1,7})\b/] },
  { key: 'parsel', label: 'Parsel', kind: 'int', range: [1, 1000000], patterns: [/\bPARSEL(?:\s*NO)?\s*[:\-]?\s*(\d{1,6})\b/] },
  { key: 'parcelArea', label: 'Parsel alanı (m²)', kind: 'area', range: [10, 10000000], patterns: [
    new RegExp('(?:PARSEL\\s*ALANI|YÜZÖLÇÜM(?:Ü)?|TAPU\\s*ALANI|ALANI?)\\s*(?:\\(M2\\)|\\(M²\\))?\\s*[:=\\-]?\\s*' + NUM + '\\s*(?:M2|M²|METREKARE)?'),
  ] },
  { key: 'taks', label: 'TAKS', kind: 'ratio', range: [0.01, 1], patterns: [new RegExp('T\\.?\\s?A\\.?\\s?K\\.?\\s?S\\.?\\s*[:=\\-]?\\s*' + NUM)] },
  { key: 'kaks', label: 'KAKS / Emsal', kind: 'ratio', range: [0.05, 20], patterns: [
    new RegExp('K\\.?\\s?A\\.?\\s?K\\.?\\s?S\\.?\\s*(?:\\(EMSAL\\))?\\s*[:=\\-]?\\s*' + NUM),
    new RegExp('EMSAL\\s*(?:\\(KAKS\\))?\\s*[:=\\-]?\\s*' + NUM),
    new RegExp('(?:^|\\s)E\\s*[:=]\\s*' + NUM),
  ] },
  { key: 'hmax', label: 'Yençok / Hmax (m)', kind: 'length', range: [2.5, 400], patterns: [
    new RegExp('(?:H\\s*\\.?\\s*MAX|HMAX|YENÇOK|YEN\\s*ÇOK|YENCOK|BİNA\\s*YÜKSEKLİĞİ|MAX\\.?\\s*YÜKSEKLİK)\\s*[:=\\-]?\\s*' + NUM + '\\s*(?:M|MT|METRE)?\\b'),
  ] },
  { key: 'maxFloors', label: 'Kat adedi', kind: 'int', range: [1, 100], patterns: [
    /(?:KAT\s*ADED[İI]|KAT\s*SAYISI|KAT\s*ADET[İI])\s*[:=\-]?\s*(\d{1,3})\b/,
    /\b(\d{1,2})\s*(?:\(\s*[A-ZÇĞİÖŞÜ]+\s*\)\s*)?KAT(?:LI)?\b(?!\s*(?:ADED|SAYI|ALAN|YÜKSEK|KARŞILI|MÜLKİY|İRTİFAK))/,
  ] },
  { key: 'front', label: 'Ön bahçe mesafesi (m)', kind: 'length', range: [0, 100], patterns: [
    new RegExp('ÖN\\s*BAHÇE(?:\\s*MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
    new RegExp('ÖN\\s*(?:ÇEKME|CEPHE\\s*ÇEKME)\\s*(?:MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
  ] },
  { key: 'side', label: 'Yan bahçe mesafesi (m)', kind: 'length', range: [0, 100], patterns: [
    new RegExp('YAN\\s*BAHÇE(?:\\s*MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
    new RegExp('YAN\\s*ÇEKME\\s*(?:MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
  ] },
  { key: 'rear', label: 'Arka bahçe mesafesi (m)', kind: 'length', range: [0, 100], patterns: [
    new RegExp('ARKA\\s*BAHÇE(?:\\s*MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
    new RegExp('ARKA\\s*ÇEKME\\s*(?:MESAFES[İI])?\\s*[:=\\-]?\\s*' + NUM),
  ] },
  { key: 'nizam', label: 'Yapı nizamı', kind: 'enum', patterns: [/\b(AYRIK|BİTİŞİK|İKİZ|BLOK|SERBEST)\s*(?:NİZAM|DÜZEN)/, /(?:YAPI\s*)?NİZAM(?:I)?\s*[:=\-]\s*(AYRIK|BİTİŞİK|İKİZ|BLOK|SERBEST)/],
    map: { 'AYRIK': 'ayrik', 'BİTİŞİK': 'bitisik', 'İKİZ': 'ikiz', 'BLOK': 'blok', 'SERBEST': 'serbest' } },
  { key: 'use', label: 'Kullanım amacı', kind: 'text', patterns: [
    /(?:KULLANIM\s*(?:AMACI|KARARI|ALANI)|PLAN\s*FONKSİYONU|İMAR\s*DURUMU)\s*[:=\-]\s*([A-ZÇĞİÖŞÜ +\/\-]{4,60}?)(?=\n|\s{2,}|$)/,
    /\b((?:KONUT|TİCARET|TİCARİ|KONUT\s*\+\s*TİCARET|TİCARET\s*\+\s*KONUT|KARMA)\s*ALANI)\b/,
  ] },
];

/** Metindeki satırı bulup kısa alıntı üretir */
function snippetAt(text, idx, len = 90) {
  const s = text.lastIndexOf('\n', idx) + 1;
  let e = text.indexOf('\n', idx);
  if (e < 0) e = text.length;
  let line = text.slice(s, e).trim();
  if (line.length > len) {
    const rel = idx - s;
    const a = Math.max(0, rel - len / 2);
    line = (a > 0 ? '…' : '') + line.slice(a, a + len) + '…';
  }
  return line;
}

/**
 * Ana ayrıştırma.
 * method: 'pdf-text' | 'ocr' | 'manual-text'
 * Dönüş: { fields: { key: { value, status, confidence, snippet, alternatives[] } }, coordinates: [...], notes: [...], planNotes: [...] }
 */
export function parseZoningText(rawText, { method = 'pdf-text' } = {}) {
  const text = normalizeText(rawText);
  const fields = {};
  const baseConf = method === 'ocr' ? 'orta' : 'yüksek';
  for (const def of FIELD_DEFS) {
    const found = [];
    for (const re of def.patterns) {
      const g = new RegExp(re.source, re.flags.includes('g') ? re.flags : re.flags + 'g');
      let m;
      while ((m = g.exec(text)) !== null) {
        const raw = m[1].trim();
        let value;
        if (def.kind === 'text') value = titleCaseTr(raw.replace(/\s+/g, ' ').trim());
        else if (def.kind === 'code') value = raw.replace(/\s+/g, '').trim();
        else if (def.kind === 'enum') value = def.map[raw] || null;
        else value = parseTrNumber(raw, def.kind);
        if (value === null || value === undefined || value === '') continue;
        if (def.range && (value < def.range[0] || value > def.range[1])) continue;
        found.push({ value, raw, snippet: snippetAt(text, m.index) });
        if (m[0].length === 0) g.lastIndex++;
      }
      if (found.length) break; // öncelikli desen bulunduysa diğerlerine bakma
    }
    if (!found.length) { fields[def.key] = { value: null, status: 'missing', label: def.label }; continue; }
    const distinct = [];
    for (const f of found) if (!distinct.some((d) => sameVal(d.value, f.value))) distinct.push(f);
    if (distinct.length > 1) {
      fields[def.key] = { value: null, status: 'conflict', confidence: 'düşük', label: def.label, alternatives: distinct.map((d) => ({ value: d.value, snippet: d.snippet })), snippet: distinct[0].snippet };
    } else {
      let conf = baseConf;
      if (def.kind === 'ratio' && /^\d+$/.test(distinct[0].raw)) conf = 'düşük'; // ondalıksız oran şüpheli
      fields[def.key] = { value: distinct[0].value, status: 'unverified', confidence: conf, label: def.label, snippet: distinct[0].snippet, occurrences: found.length };
    }
  }
  // Çapraz kontroller
  const notes = [];
  if (fields.taks.value !== null && fields.kaks.value !== null && fields.kaks.value < fields.taks.value) notes.push('KAKS değeri TAKS\'tan küçük okundu – değerleri kontrol ediniz.');
  if (fields.maxFloors.value !== null && fields.hmax.value !== null && fields.hmax.value / fields.maxFloors.value < 2.4) notes.push('Yençok ile kat adedi uyumsuz görünüyor – kontrol ediniz.');

  const coordinates = parseCoordinateLines(rawText);
  if (coordinates.length) notes.push(`${coordinates.length} köşe koordinatı bulundu. Koordinat sırasını ve sistemini (ITRF96 / ED50, dilim orta meridyeni) kontrol ediniz.`);
  const planNotes = extractPlanNotes(text);
  const misc = [];
  for (const kw of ['BODRUM', 'ÇATI', 'OTOPARK', 'SIĞINAK', 'ÇIKMA', 'ASANSÖR', 'TİCARİ', 'ZEMİN KAT']) {
    const re = new RegExp('[^\\n]*\\b' + kw + '[^\\n]*', 'g');
    let m; while ((m = re.exec(text)) !== null) { const line = m[0].trim(); if (line.length > 8 && !misc.includes(line)) misc.push(line); }
  }
  return { fields, coordinates, notes, planNotes, keywordLines: misc.slice(0, 30), method, charCount: text.length };
}

function sameVal(a, b) { return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b; }

export function titleCaseTr(s) {
  return s.toLocaleLowerCase('tr-TR').replace(/(^|[\s\-\/(])([a-zçğıöşü])/g, (m, p, c) => p + c.toLocaleUpperCase('tr-TR'));
}

function extractPlanNotes(text) {
  const i = text.search(/PLAN\s*NOTLARI|ÖZEL\s*HÜKÜMLER|AÇIKLAMALAR/);
  if (i < 0) return [];
  const chunk = text.slice(i).split('\n').slice(1, 60);
  const out = [];
  for (const l of chunk) {
    const line = l.trim();
    if (!line) continue;
    if (/^\d{1,2}[.)-]\s*/.test(line) || out.length === 0) out.push(line);
    else if (out.length) out[out.length - 1] += ' ' + line;
    if (out.length >= 40) break;
  }
  return out.map((s) => s.slice(0, 500));
}

/**
 * Koordinat satırları: "1  412345.67  4512345.89" (Nokta Y X) veya "Y: 412345,67 X: 4512345,89"
 * Türkiye'de Y = sağa (doğu), X = yukarı (kuzey). Dönüş: [{ id, y, x }]
 */
export function parseCoordinateLines(raw) {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  const out = [];
  const seen = new Set();
  for (const line of lines) {
    const toks = line.match(/[A-Za-z]{0,2}\d+(?:[.,]\d+)?/g);
    if (!toks) continue;
    let yi = -1;
    for (let i = 0; i < toks.length - 1; i++) {
      if (/^\d{6}(?:[.,]\d{1,4})?$/.test(toks[i]) && /^\d{7}(?:[.,]\d{1,4})?$/.test(toks[i + 1])) { yi = i; break; }
    }
    if (yi < 0) continue;
    const y = parseTrNumber(toks[yi], 'length'), x = parseTrNumber(toks[yi + 1], 'length');
    if (y === null || x === null || y < 100000 || y > 900000 || x < 3900000 || x > 4700000) continue; // Türkiye TM/UTM aralığı
    const k = y.toFixed(3) + ',' + x.toFixed(3);
    if (seen.has(k)) continue;
    seen.add(k);
    const id = yi > 0 && /^[A-Za-z]{0,2}\d{1,5}$/.test(toks[yi - 1]) ? toks[yi - 1] : String(out.length + 1);
    out.push({ id, y, x });
  }
  return out;
}
