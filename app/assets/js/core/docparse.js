/**
 * AYAZ STUDIO – İmar belgesi metin ayrıştırıcı (biçimden bağımsız)
 *
 * Her belediyenin imar durumu belgesi farklı düzendedir: "TAKS: 0,30" gibi satır içi yazım, etiketin altında
 * değer (tablo), etiketlerin bir satırda değerlerin alt satırda olduğu sütun tabloları, plan lejantı
 * ("A-4", "E=1.50", "Z+3"), birleşik yazımlar ("TAKS/KAKS: 0.30/1.50", "Ön/Yan/Arka: 5/3/3") ve OCR hataları.
 * Bu modül tüm bu biçimleri birden fazla stratejiyle tarar, her aday değere puan verir ve en güçlü adayı seçer.
 *
 * İlkeler:
 *  - Belgede bulunmayan hiçbir değer varsayılmaz.
 *  - Eşit güçte farklı değerler "çelişkili" olarak işaretlenir.
 *  - Her bulgu, metindeki kaynak satırıyla (snippet) birlikte döndürülür.
 *  - Kullanıcının düzelttiği değerlerden belediyeye özgü etiketler öğrenilebilir (learnLabels).
 */

/* ───────────────────────── Metin hazırlama ───────────────────────── */

/** Türkçe büyük harfe çevirir; düzen (boşluklar) korunur */
export function normalizeText(t) {
  return String(t || '')
    .replace(/\r\n?/g, '\n')
    .replace(/\t/g, '    ')
    .replace(/[   ]/g, ' ')
    .replace(/[“”„]/g, '"').replace(/[‘’´`]/g, "'")
    .replace(/[–—−]/g, '-')
    .replace(/i/g, 'İ').replace(/ı/g, 'I')
    .toUpperCase()
    .replace(/İ̇/g, 'İ')
    .replace(/Â/g, 'A').replace(/Î/g, 'İ').replace(/Û/g, 'U');
}

/** OCR'nin sık yaptığı hataları sayı bağlamında düzeltir (satır uzunluğunu değiştirmeden) */
export function fixOcr(t) {
  return t
    .replace(/(?<=\d)[OQD](?=[\d.,])/g, '0')
    .replace(/(?<=\d)[OQD](?=[\d.,])/g, '0')
    .replace(/(?<=[\d.,])O(?![A-ZÇĞİÖŞÜ])/g, '0')
    .replace(/(?<=[\s:=(])[O](?=[.,]\d)/g, '0')
    .replace(/(?<=\d)[I|L](?=\d)/g, '1')
    .replace(/(\d) ([.,])(\d+)/g, '$1$2$3 ').replace(/(\d)([.,]) (\d{2})\b/g, '$1$2$3 ') // "0 ,30" / "0, 30"
    .replace(/M\s?²|M\s2\b|M\^2/g, (m) => 'M2'.padEnd(m.length, ' '))
    .replace(/²/g, '2');
}

/** Türkçe sayı ayrıştırma. kind: 'ratio' | 'length' | 'area' | 'int' */
export function parseTrNumber(raw, kind = 'length') {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim().replace(/\s/g, '').replace(/[Oo]/g, '0');
  if (!/^[\d.,]+$/.test(s)) return null;
  if (s.includes('.') && s.includes(',')) {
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
  s = s.replace(/[.,]$/, '');
  const v = Number(s);
  if (!Number.isFinite(v)) return null;
  if (kind === 'int') return Number.isInteger(v) ? v : null;
  return v;
}

const L = 'A-ZÇĞİÖŞÜ';
const NUM_RE = /%?\s?(\d{1,3}(?:\.\d{3})+(?:,\d+)?|\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:[.,]\d+)?)\s?%?/g;

/* ───────────────────────── Alan tanımları ───────────────────────── */

/**
 * labels: etiket desenleri (büyük harf metin üzerinde, regex kaynağı). w: etiketin özgüllüğü (0–1).
 * Sıra önemlidir: daha özgül etiketler önce.
 */
export const FIELD_DEFS = [
  { key: 'belediye', label: 'Belediye', kind: 'text', labels: [] },
  { key: 'il', label: 'İl', kind: 'text', labels: [{ re: 'İL[İI]?', w: 0.9, sep: true }] },
  { key: 'ilce', label: 'İlçe', kind: 'text', labels: [{ re: 'İLÇE(?:S[İI])?', w: 0.95 }] },
  { key: 'mahalle', label: 'Mahalle / Köy', kind: 'text', labels: [{ re: 'MAHALLE(?:S[İI])?|MAH\\.|KÖY(?:Ü)?|SEMT[İI]?', w: 0.9 }] },
  { key: 'pafta', label: 'Pafta', kind: 'code', labels: [{ re: '(?:İMAR\\s*)?PAFTA(?:\\s*NO)?', w: 0.9 }] },
  { key: 'ada', label: 'Ada', kind: 'int', range: [1, 1000000], labels: [{ re: 'ADA(?:\\s*NO)?', w: 0.95 }] },
  { key: 'parsel', label: 'Parsel', kind: 'int', range: [1, 1000000], labels: [{ re: '(?<!ADA\\s*[\\/\\-]\\s*)PARSEL(?:\\s*NO)?(?!\\s*(?:ALAN|YÜZ|CEPHE|DERİN|ENİ|BOYU))', w: 0.95 }] },
  { key: 'parcelArea', label: 'Parsel alanı (m²)', kind: 'area', range: [10, 10000000], labels: [
    { re: 'PARSEL\\s*ALANI|TAPU\\s*ALANI|TAPU\\s*YÜZÖLÇÜMÜ|YÜZÖLÇÜM(?:Ü)?|KADASTRAL\\s*ALAN(?:I)?|PARSEL(?:İN)?\\s*YÜZÖLÇÜMÜ|ZEMİN\\s*ALANI', w: 0.95 },
    { re: '(?<!(?:TERK|NET|DOP|YOL|İNŞAAT|TABAN|EMSAL|KAT|OTOPARK|KALAN|YEŞİL|BAHÇE|BODRUM|TİCARİ|TİCARET|KONUT|PARSELİ|KULLANIM|İNŞAAT\\s*TOPLAM|ÇEKME)\\s{0,3})(?:TOPLAM\\s*ALAN(?:I)?|ALAN(?:I)?\\s*\\(M2\\)|ALAN(?:I)?|MİKTARI|MİKTAR)', w: 0.55 },
  ] },
  { key: 'netArea', label: 'Net imar parseli alanı (m²)', kind: 'area', range: [10, 10000000], labels: [
    { re: '(?:NET\\s*)?İMAR\\s*PARSEL(?:İ)?\\s*ALANI|NET\\s*(?:PARSEL\\s*)?ALAN(?:I)?|TERK(?:TEN)?\\s*SONRA(?:KI)?\\s*(?:KALAN\\s*)?ALAN(?:I)?|KALAN\\s*ALAN|DOP\\s*SONRASI\\s*ALAN', w: 0.95 },
  ] },
  { key: 'terkArea', label: 'Terk / DOP alanı (m²)', kind: 'area', range: [0.5, 10000000], labels: [
    { re: '(?:YOLA\\s*)?TERK(?:\\s*EDİLECEK)?\\s*ALAN(?:I)?|TERK\\s*MİKTARI|DOP\\s*ALANI|DÜZENLEME\\s*ORTAKLIK\\s*PAYI(?:\\s*ALANI)?|YOLA\\s*TERK', w: 0.9 },
  ] },
  { key: 'taks', label: 'TAKS', kind: 'ratio', range: [0.01, 1], labels: [
    { re: 'T\\.?\\s?A\\.?\\s?K\\.?\\s?S\\.?|TABAN\\s*ALANI\\s*KATSAYISI|TABAN\\s*ALANI\\s*ORANI', w: 1 },
  ] },
  { key: 'kaks', label: 'KAKS / Emsal', kind: 'ratio', range: [0.05, 20], labels: [
    { re: 'K\\.?\\s?A\\.?\\s?K\\.?\\s?S\\.?|KAT\\s*ALANI\\s*KATSAYISI|(?:İNŞAAT\\s*)?EMSAL(?:İ|\\s*DEĞERİ)?|İNŞAAT\\s*ALANI\\s*KATSAYISI', w: 1 },
    { re: 'E', w: 0.75, strict: true },
  ] },
  { key: 'hmax', label: 'Yençok / Hmax (m)', kind: 'length', range: [2.5, 400], labels: [
    { re: 'H\\s?\\.?\\s?MAX\\.?|H\\s?\\.?\\s?MAKS\\.?|HMAKS|YENÇOK|YEN\\s*ÇOK|YENCOK|YENÇOK\\s*YÜKSEKLİK|(?:MAKS(?:İMUM)?\\.?|MAX\\.?|AZAMİ|EN\\s*FAZLA)\\s*(?:BİNA\\s*)?YÜKSEKLİ(?:K|Ğİ)|BİNA\\s*YÜKSEKLİĞİ|YAPI\\s*YÜKSEKLİĞİ|SAÇAK\\s*(?:SEVİYESİ|YÜKSEKLİĞİ)', w: 0.95 },
    { re: 'H', w: 0.7, strict: true },
  ] },
  { key: 'maxFloors', label: 'Kat adedi', kind: 'int', range: [1, 100], labels: [
    { re: '(?<!BODRUM\\s*)(?:MAKS(?:İMUM)?\\.?\\s*|AZAMİ\\s*|İZİN\\s*VERİLEN\\s*)?KAT\\s*(?:ADED[İI]|SAYISI|ADET[İI])|KAT\\s*ADEDİ\\s*\\(?MAX\\.?\\)?|KAT\\s*YÜKSEKLİĞİ\\s*\\(?ADET\\)?', w: 0.95 },
  ] },
  { key: 'basements', label: 'Bodrum kat adedi', kind: 'int', range: [0, 10], labels: [
    { re: 'BODRUM\\s*KAT\\s*(?:ADED[İI]|SAYISI)', w: 0.9 },
  ] },
  { key: 'front', label: 'Ön bahçe mesafesi (m)', kind: 'length', range: [0, 100], labels: [
    { re: 'ÖN\\s*BAHÇE(?:\\s*MESAFES[İI])?|ÖN\\s*(?:CEPHE\\s*)?ÇEKME(?:\\s*MESAFES[İI])?|ÖN\\s*(?:YAPI\\s*)?YAKLAŞMA(?:\\s*MESAFES[İI])?|YOLA\\s*(?:OLAN\\s*)?ÇEKME(?:\\s*MESAFES[İI])?|YOLDAN\\s*ÇEKME', w: 0.95 },
    { re: 'ÖN', w: 0.7, strict: true },
  ] },
  { key: 'side', label: 'Yan bahçe mesafesi (m)', kind: 'length', range: [0, 100], labels: [
    { re: 'YAN\\s*BAHÇE(?:\\s*MESAFES[İI])?|YAN\\s*ÇEKME(?:\\s*MESAFES[İI])?|YAN\\s*(?:YAPI\\s*)?YAKLAŞMA(?:\\s*MESAFES[İI])?|KOMŞU(?:YA|LARA|\\s*PARSELE?)?\\s*ÇEKME', w: 0.95 },
    { re: 'YAN(?:LAR)?', w: 0.7, strict: true },
  ] },
  { key: 'rear', label: 'Arka bahçe mesafesi (m)', kind: 'length', range: [0, 100], labels: [
    { re: 'ARKA\\s*BAHÇE(?:\\s*MESAFES[İI])?|ARKA\\s*ÇEKME(?:\\s*MESAFES[İI])?|ARKA\\s*(?:YAPI\\s*)?YAKLAŞMA(?:\\s*MESAFES[İI])?', w: 0.95 },
    { re: 'ARKA', w: 0.7, strict: true },
  ] },
  { key: 'roadWidth', label: 'Cephe aldığı yol (m)', kind: 'length', range: [2, 120], labels: [
    { re: '(?:CEPHE\\s*ALDIĞI\\s*)?YOL\\s*GENİŞLİĞİ|YOL\\s*(?:ENİ|KESİTİ)|CEPHE\\s*ALDIĞI\\s*YOL', w: 0.9 },
  ] },
  { key: 'frontage', label: 'Parsel cephe uzunluğu (m)', kind: 'length', range: [2, 2000], labels: [
    { re: '(?:PARSEL\\s*)?CEPHE\\s*(?:UZUNLUĞU|GENİŞLİĞİ)|YOL\\s*CEPHESİ\\s*(?:UZUNLUĞU)?|PARSEL\\s*CEPHESİ|PARSEL\\s*ENİ', w: 0.9 },
  ] },
  { key: 'depth', label: 'Parsel derinliği (m)', kind: 'length', range: [2, 2000], labels: [
    { re: 'PARSEL\\s*DERİNLİĞİ|PARSEL\\s*BOYU|DERİNLİK', w: 0.8 },
  ] },
  { key: 'nizam', label: 'Yapı nizamı', kind: 'enum', labels: [], map: { 'AYRIK': 'ayrik', 'BİTİŞİK': 'bitisik', 'İKİZ': 'ikiz', 'BLOK': 'blok', 'SERBEST': 'serbest', 'A': 'ayrik', 'B': 'bitisik', 'BL': 'blok', 'İ': 'ikiz', 'İK': 'ikiz' } },
  { key: 'use', label: 'Kullanım amacı', kind: 'text', labels: [{ re: 'PLANDAKİ\\s*KONUMU|PLAN(?:DAKİ)?\\s*KULLANIM(?:I)?|KULLANIM\\s*(?:AMACI|KARARI|ALANI|TÜRÜ)|PLAN\\s*(?:FONKSİYONU|KARARI|KULLANIMI)|FONKSİYON(?:U)?|İMAR\\s*DURUMU\\s*\\(?KULLANIM\\)?|ALAN\\s*KULLANIMI|LEJANT', w: 0.9 }] },
];
const DEF = Object.fromEntries(FIELD_DEFS.map((d) => [d.key, d]));

/** Bir değerden önce dolgu olarak kabul edilmeyecek (başka alana ait) kelimeler */
const STOP = new RegExp(`(?:^|[^${L}])(?:TAKS|KAKS|EMSAL|HMAX|HMAKS|YENÇOK|KAT\\s*ADED|ÖN\\s*BAHÇE|YAN\\s*BAHÇE|ARKA\\s*BAHÇE|ÖN|YAN|ARKA|ADA|PARSEL|PAFTA|TERK|YOL|BODRUM|ALAN)(?![${L}])`);

/* ───────────────────────── Yardımcılar ───────────────────────── */

function lineStarts(text) { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1); return s; }
function lineOf(starts, idx) { let lo = 0, hi = starts.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (starts[m] <= idx) lo = m; else hi = m - 1; } return lo; }

function snippetOf(line, col = 0, len = 100) {
  let s = line.replace(/\s{2,}/g, '  ').trim();
  if (s.length <= len) return s;
  const raw = line.slice(Math.max(0, col - 40), col + 70).replace(/\s{2,}/g, '  ').trim();
  return '…' + raw.slice(0, len) + '…';
}

/** Satırdaki sayı belirteçleri: { raw, start, end, pct } */
function numbersIn(s) {
  const out = []; let m; NUM_RE.lastIndex = 0;
  while ((m = NUM_RE.exec(s)) !== null) {
    const raw = m[1]; const start = m.index + m[0].indexOf(raw);
    out.push({ raw, start, end: start + raw.length, pct: m[0].includes('%') });
  }
  return out;
}

/** Ham sayı metnini alan türüne göre değere çevirir; OCR ondalık kaybını düzeltir */
function toValue(def, tok) {
  let v = parseTrNumber(tok.raw, def.kind);
  if (v === null) return null;
  let fix = null;
  if (def.kind === 'ratio') {
    if (tok.pct && v > 1 && v <= 100) { v = v / 100; }
    else if (def.key === 'taks' && /^0\d{2}$/.test(tok.raw)) { v = v / 100; fix = 'ondalık ayırıcı okunamadı'; }
    else if (def.key === 'taks' && v > 1 && v <= 100 && Number.isInteger(v)) { v = v / 100; fix = 'yüzde olarak yorumlandı'; }
    else if (def.key === 'kaks' && /^\d{3}$/.test(tok.raw) && v >= 5 && v <= 999) { v = v / 100; fix = 'ondalık ayırıcı okunamadı'; }
  }
  if (def.kind === 'int' && !Number.isInteger(v)) return null;
  if (def.range && (v < def.range[0] || v > def.range[1])) return null;
  return { v: Math.round(v * 10000) / 10000, fix };
}

function labelRegex(src, strict) {
  // strict: tek harfli/çok genel etiketler yalnızca ":" veya "=" ile değer bekler
  return new RegExp(`(?<![${L}0-9])(?:${src})(?![${L}])${strict ? '(?=\\s*[:=])' : ''}`, 'g');
}

/* ───────────────────────── Aday toplama ───────────────────────── */

/**
 * Bir alan için tüm stratejilerle adayları toplar.
 * Strateji puanları: satır içi 1.0 · etiketin altındaki sütun 0.85 · sonraki satır 0.75
 */
function collectNumeric(def, ctx, extraLabels = []) {
  const { lines } = ctx;
  const cands = [];
  const labels = [...extraLabels, ...def.labels];
  for (const lab of labels) {
    const re = labelRegex(lab.re, lab.strict);
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li];
      re.lastIndex = 0; let m;
      while ((m = re.exec(line)) !== null) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        const end = m.index + m[0].length;
        const pre = line.slice(0, m.index);
        if (/[\/]\s*$/.test(pre)) continue; // birleşik başlık ("TAKS/KAKS") – kalıp stratejisi çözer
        if (/\d ?(?:NO'?LU|NOLU|NUMARALI)? ?$/.test(pre) && /^(?:ADA|PARSEL)/.test(m[0])) continue; // "1254 ADA 17 PARSEL"
        // 1) Satır içi: etiket → (dolgu) → sayı
        const rest = line.slice(end);
        const nums = numbersIn(rest);
        let took = false;
        if (nums.length) {
          const n0 = nums[0];
          const filler = rest.slice(0, n0.start);
          const fillerTight = filler.replace(/\s+/g, ' ').trim();
          const gap = filler.length;
          const okFiller = fillerTight.length <= 24 && !STOP.test(' ' + fillerTight.replace(/\(M2\)|M2/g, '') + ' ') && !/\d/.test(fillerTight);
          if (okFiller && (gap <= 60 || /^[\s.:=_-]*$/.test(filler))) {
            const val = toValue(def, n0);
            if (val) { cands.push({ ...val, score: lab.w * (gap > 25 ? 0.95 : 1), strat: 'satır', li, col: end + n0.start }); took = true; }
            // birleşik değer: "TAKS/KAKS: 0.30/1.50" yalnızca sonraki strateji ile çözülür
          }
        }
        if (took) continue;
        const restTrim = rest.trim();
        const restIsEmptyish = !numbersIn(rest).length && restTrim.length <= 30;
        // 2) Sütun: etiketin hemen altındaki satırlarda aynı sütunda sayı
        const c0 = m.index, c1 = end;
        for (let k = 1; k <= 3 && li + k < lines.length; k++) {
          const nl = lines[li + k];
          if (!nl.trim()) continue;
          const nn = numbersIn(nl).filter((t) => t.end >= c0 - 4 && t.start <= c1 + 6);
          if (nn.length) {
            const best = nn.sort((a, b) => Math.abs((a.start + a.end) / 2 - (c0 + c1) / 2) - Math.abs((b.start + b.end) / 2 - (c0 + c1) / 2))[0];
            if (new RegExp(`[${L}]{2,}`).test(cellBefore(nl, best.start).replace(/M2|\(M2\)/g, ''))) break; // değer hücresi değil, başka bir etiketin satırı
            const val = toValue(def, best);
            if (val) { cands.push({ ...val, score: lab.w * 0.85, strat: 'tablo', li: li + k, col: best.start }); took = true; }
            break;
          }
          if (/[0-9]/.test(nl) === false && nl.trim().length > 0 && k === 1 && !restIsEmptyish) break;
        }
        if (took) continue;
        // 3) Sonraki satır: etiket satır sonunda, değer alt satırın başında
        if (restIsEmptyish) {
          for (let k = 1; k <= 2 && li + k < lines.length; k++) {
            const nl = lines[li + k].trim();
            if (!nl) continue;
            const nn = numbersIn(nl);
            if (nn.length && nn[0].start <= 3) {
              const val = toValue(def, nn[0]);
              if (val) cands.push({ ...val, score: lab.w * 0.75, strat: 'alt satır', li: li + k, col: 0 });
            }
            break;
          }
        }
      }
    }
  }
  return cands;
}

let _anyLabel = null;
/** Herhangi bir alan etiketi (tablo başlık satırı tespiti için) */
function anyLabel() {
  if (!_anyLabel) _anyLabel = new RegExp(`(?<![${L}])(?:${FIELD_DEFS.flatMap((d) => d.labels.filter((l) => l.w >= 0.9).map((l) => l.re)).concat(['NİZAM(?:I)?']).join('|')})(?![${L}])`);
  return _anyLabel;
}

/** Sütun düzenli satırda, verilen konumdan önceki aynı hücrenin metni */
function cellBefore(line, pos) {
  const pre = line.slice(0, pos);
  if (/\s{2,}$/.test(pre) || !pre.trim()) return '';
  const i = pre.lastIndexOf('  ');
  return (i < 0 ? pre : pre.slice(i)).trim();
}

/** Alt satırda, [c0,c1] sütun aralığıyla örtüşen hücre metni */
function cellBelow(line, c0, c1) {
  const cells = []; const re = /\S+(?: \S+)*/g; let m;
  while ((m = re.exec(line)) !== null) cells.push({ s: m[0], a: m.index, b: m.index + m[0].length });
  const hit = cells.filter((c) => c.b >= c0 - 4 && c.a <= c1 + 4);
  if (!hit.length) return null;
  const mid = (c0 + c1) / 2;
  return hit.sort((x, y) => Math.abs((x.a + x.b) / 2 - mid) - Math.abs((y.a + y.b) / 2 - mid))[0].s;
}

function collectText(def, ctx, extraLabels = []) {
  const { lines } = ctx;
  const cands = [];
  for (const lab of [...extraLabels, ...def.labels]) {
    const re = new RegExp(`(?<![${L}])(?:${lab.re})(?![${L}])\\s*[:=\\-]?\\s*`, 'g');
    for (let li = 0; li < lines.length; li++) {
      const line = lines[li]; re.lastIndex = 0; let m;
      while ((m = re.exec(line)) !== null) {
        if (m[0].length === 0) { re.lastIndex++; continue; }
        const sepOk = /[:=]/.test(m[0]);
        let rest = line.slice(m.index + m[0].length);
        let src = li;
        const lead = rest.match(/^\s*/)[0].length + m[0].match(/\s*$/)[0].length;
        if (!rest.trim() || (!sepOk && lead >= 3 && anyLabel().test(rest))) { // tablo: değer alt satırda, etiketle aynı sütunda
          const nl = (lines[li + 1] || '');
          const lbEnd = m.index + m[0].replace(/\s+$/, '').length;
          const cell = cellBelow(nl, m.index, lbEnd);
          if (!cell) continue;
          rest = cell; src = li + 1;
        } else if (!sepOk && (def.key === 'il' || def.key === 'ilce' || def.key === 'mahalle' || def.key === 'pafta')) continue;
        let val = rest.split(/\s{3,}|\s+\/\s+|\|/)[0].trim();
        if (def.key === 'il') val = val.split(/\s+(?=İLÇE|MAH|ADA|PARSEL|PAFTA|KÖY|SEMT)/)[0];
        if (def.key === 'ilce') val = val.split(/\s+(?=MAH|ADA|PARSEL|PAFTA|KÖY|İL\b|SEMT)/)[0];
        if (def.key === 'mahalle') val = val.split(/\s+(?=ADA|PARSEL|PAFTA|İLÇE|SOKAK|CADDE|SK\.|CD\.)/)[0].replace(/\s*MAH(?:ALLES[İI])?\.?$/, '');
        if (def.key === 'use') val = val.replace(/[.;,]+$/, '');
        val = val.replace(/^[:=\-.\s]+/, '').replace(/[:\-]+$/, '').trim();
        if (def.kind === 'code') { val = val.split(/\s+/)[0]; if (!/^[A-Z0-9][A-Z0-9\-./]{1,19}$/.test(val) || !/\d/.test(val)) continue; }
        else {
          if (val.length < 3 || val.length > 60 || /\d{3,}/.test(val) || !new RegExp(`^[${L}]`).test(val)) continue;
          if (def.key === 'il' && val.split(' ').length > 2) continue;
        }
        cands.push({ v: def.kind === 'code' ? val : titleCaseTr(val), score: lab.w * (sepOk || src !== li ? 1 : 0.6), strat: src === li ? 'satır' : 'alt satır', li: src, col: m.index });
      }
    }
  }
  return cands;
}

/* Özel desenler: belge biçimine göre değişen yazımlar */
function collectSpecial(ctx, add) {
  const { lines, text } = ctx;
  lines.forEach((line, li) => {
    let m;
    // "1254 ADA 17 PARSEL" / "1254 ADA, 17 PARSEL"
    const reAP = /(?<!\d)(\d{1,7})\s*(?:NO'?LU|NOLU|NUMARALI)?\s*ADA[,\s]+(?:(?:NO'?LU|NOLU)\s*)?(\d{1,6})\s*(?:NO'?LU|NOLU|NUMARALI)?\s*PARSEL/g;
    while ((m = reAP.exec(line)) !== null) { add('ada', { v: +m[1], score: 0.95, strat: 'kalıp', li, col: m.index }); add('parsel', { v: +m[2], score: 0.95, strat: 'kalıp', li, col: m.index }); }
    // "1.120,00 M2 YÜZÖLÇÜMLÜ" – değer etiketten önce
    const reAr = /(\d{1,3}(?:\.\d{3})*(?:,\d+)?|\d+(?:[.,]\d+)?)\s*M2\s*(?:YÜZÖLÇÜMLÜ|ALANLI|BÜYÜKLÜĞÜNDEKİ|YÜZÖLÇÜMÜNDEKİ)/g;
    while ((m = reAr.exec(line)) !== null) { const v = toValue(DEF.parcelArea, { raw: m[1] }); if (v) add('parcelArea', { ...v, score: 0.95, strat: 'kalıp', li, col: m.index }); }
    // "BURSA İLİ NİLÜFER İLÇESİ ... MAHALLESİ"
    const reIl = new RegExp(`(?<![${L}])([${L}]{3,})\\s+İLİ[,\\s]+([${L}]{3,})\\s+İLÇESİ`, 'g');
    while ((m = reIl.exec(line)) !== null) { add('il', { v: titleCaseTr(m[1]), score: 0.9, strat: 'kalıp', li, col: m.index }); add('ilce', { v: titleCaseTr(m[2]), score: 0.9, strat: 'kalıp', li, col: m.index }); }
    const reMh = new RegExp(`(?<![${L}])([${L}]{3,}(?: [${L}]{3,})?)\\s+MAHALLESİ(?![${L}])`, 'g');
    while ((m = reMh.exec(line)) !== null) if (!/İLÇESİ|İLİ|ADA|PARSEL/.test(m[1])) add('mahalle', { v: titleCaseTr(m[1]), score: 0.8, strat: 'kalıp', li, col: m.index });
    // "ADA/PARSEL: 1254/17"
    const reAP2 = /ADA\s*\/\s*PARSEL(?:\s*NO)?\s*[:=]?\s*(\d{1,7})\s*\/\s*(\d{1,6})/g;
    while ((m = reAP2.exec(line)) !== null) { add('ada', { v: +m[1], score: 1, strat: 'kalıp', li, col: m.index }); add('parsel', { v: +m[2], score: 1, strat: 'kalıp', li, col: m.index }); }
    // "TAKS/KAKS: 0,30/1,50" veya "TAKS-EMSAL 0.30 - 1.50"
    const reTK = /T\.?A\.?K\.?S\.?\s*[\/\-]\s*(?:K\.?A\.?K\.?S\.?|EMSAL|E)\s*[:=]?\s*(\d+[.,]\d+)\s*[\/\-]\s*(\d+(?:[.,]\d+)?)/g;
    while ((m = reTK.exec(line)) !== null) {
      const t = toValue(DEF.taks, { raw: m[1] }), k = toValue(DEF.kaks, { raw: m[2] });
      if (t) add('taks', { ...t, score: 1, strat: 'kalıp', li, col: m.index });
      if (k) add('kaks', { ...k, score: 1, strat: 'kalıp', li, col: m.index });
    }
    // "ÖN/YAN/ARKA (BAHÇE) : 5/3/3" ve "ÇEKME MESAFELERİ 5-3-3"
    const reSB = /(?:ÖN\s*[\/\-]\s*YAN\s*[\/\-]\s*ARKA[^0-9\n]{0,30}|(?:BAHÇE|ÇEKME|YAKLAŞMA)\s*MESAFELERİ?[^0-9\n]{0,20})(\d+(?:[.,]\d+)?)\s*[\/\-]\s*(\d+(?:[.,]\d+)?)\s*[\/\-]\s*(\d+(?:[.,]\d+)?)/g;
    while ((m = reSB.exec(line)) !== null) {
      ['front', 'side', 'rear'].forEach((k, i) => { const v = toValue(DEF[k], { raw: m[i + 1] }); if (v) add(k, { ...v, score: 0.95, strat: 'kalıp', li, col: m.index }); });
    }
    // Kat: "Z+3", "B+Z+4", "ZEMİN + 3 NORMAL KAT", "BODRUM+ZEMİN+2"
    const reZ = /(?:(\d)\s*B\s*\+\s*|B(?:ODRUM)?\s*\+\s*)?Z(?:EMİN)?(?:\s*KAT)?\s*\+\s*(\d{1,2})(?:\s*(?:NORMAL\s*)?KAT)?(?![\d.,])/g;
    while ((m = reZ.exec(line)) !== null) {
      add('maxFloors', { v: +m[2] + 1, score: 0.85, strat: 'Z+n', li, col: m.index });
      if (m[1]) add('basements', { v: +m[1], score: 0.8, strat: 'Z+n', li, col: m.index });
    }
    // "5 KAT", "5 KATLI", "(5) KAT" – kat adedi yazısız
    const reK = /(?<![\d.,])\(?(\d{1,2})\)?\s*(?:\([A-ZÇĞİÖŞÜ]+\)\s*)?KAT(?:LI)?(?![A-ZÇĞİÖŞÜ])(?!\s*(?:ADED|SAYI|ALAN|YÜKSEK|KARŞILI|MÜLKİY|İRTİFAK|BAHÇE|PLANI|NİZAM))/g;
    while ((m = reK.exec(line)) !== null) {
      const before = line.slice(Math.max(0, m.index - 12), m.index);
      if (/BODRUM|\+\s*$/.test(before)) continue;
      add('maxFloors', { v: +m[1], score: 0.7, strat: 'n KAT', li, col: m.index });
    }
    // "2 BODRUM KAT"
    const reB = /(\d)\s*(?:ADET\s*)?BODRUM\s*KAT/g;
    while ((m = reB.exec(line)) !== null) add('basements', { v: +m[1], score: 0.75, strat: 'kalıp', li, col: m.index });
    // Plan lejantı: "A-4", "B-3", "BL-5", "AYRIK 4 KAT"
    const reLeg = /(?<=^|\s)(A|B|BL|İ|İK)\s*-\s*(\d{1,2})(?=\s|$)/g;
    while ((m = reLeg.exec(line)) !== null) {
      if (/PAFTA|ADA|PARSEL|SOKAK|CADDE|NO/.test(line.slice(Math.max(0, m.index - 14), m.index))) continue;
      add('nizam', { v: DEF.nizam.map[m[1]], score: 0.6, strat: 'lejant', li, col: m.index });
      add('maxFloors', { v: +m[2], score: 0.6, strat: 'lejant', li, col: m.index });
    }
    // Nizam yazısı
    const reN = /\b(AYRIK|BİTİŞİK|İKİZ|BLOK|SERBEST)\s*(?:NİZAM|DÜZEN)/g;
    while ((m = reN.exec(line)) !== null) add('nizam', { v: DEF.nizam.map[m[1]], score: 1, strat: 'satır', li, col: m.index });
    const reN2 = /(?:YAPI\s*)?(?:NİZAM(?:I)?|YAPILAŞMA\s*DÜZENİ|DÜZEN(?:İ)?)\s*[:=\-]?\s*(AYRIK|BİTİŞİK|İKİZ|BLOK|SERBEST|A|B|BL)(?![A-ZÇĞİÖŞÜ])/g;
    while ((m = reN2.exec(line)) !== null) add('nizam', { v: DEF.nizam.map[m[1]], score: 1, strat: 'satır', li, col: m.index });
    // Nizam tablo: "NİZAM" başlığı altında
    const reN3 = /(?:YAPI\s*)?NİZAM(?:I)?|YAPILAŞMA\s*DÜZENİ/g;
    while ((m = reN3.exec(line)) !== null) {
      const after = line.slice(m.index + m[0].length);
      if (/^\s*[:=]/.test(after) || !(after.trim() === '' || /^\s{3,}/.test(after))) continue;
      const cell = cellBelow(lines[li + 1] || '', m.index, m.index + m[0].length);
      if (cell && DEF.nizam.map[cell.split(' ')[0]] && cell.split(' ')[0].length > 2) add('nizam', { v: DEF.nizam.map[cell.split(' ')[0]], score: 0.9, strat: 'tablo', li: li + 1, col: m.index });
    }
    // Kullanım: tanınan fonksiyon adları
    const reU = /(?<![A-ZÇĞİÖŞÜ])((?:(?:KONUT|TİCARET|TİCARİ)\s*\+\s*(?:KONUT|TİCARET|TURİZM)|TİCARET\s*-\s*KONUT|KONUT\s*-\s*TİCARET|MERKEZİ\s*İŞ|KONUT\s*DIŞI\s*KENTSEL\s*ÇALIŞMA|GELİŞME\s*KONUT|YERLEŞİK\s*KONUT|YERLEŞİK\s*MESKUN|MESKUN|KONUT|TİCARET|TURİZM(?:\s*\+\s*TİCARET)?|SANAYİ|KÜÇÜK\s*SANAYİ|KARMA\s*KULLANIM|KARMA)\s*(?:ALANI|ALANLARI|BÖLGESİ))(?![A-ZÇĞİÖŞÜ])/g;
    while ((m = reU.exec(line)) !== null) add('use', { v: titleCaseTr(m[1].replace(/\s+/g, ' ')), score: 0.7, strat: 'fonksiyon', li, col: m.index });
  });
  // Belediye adı: "T.C. KARTAL BELEDİYE BAŞKANLIĞI", "İZMİR BÜYÜKŞEHİR BELEDİYESİ"
  const reBel = new RegExp(`(?:T\\.?\\s?C\\.?\\s*\\n?\\s*)?([${L}]{3,}(?: [${L}]{3,})?)\\s+(?:BÜYÜKŞEHİR\\s+)?BELEDİYE(?:Sİ|\\s*BAŞKANLIĞI)`, 'g');
  let mb; const seen = new Set();
  while ((mb = reBel.exec(text)) !== null) {
    const name = mb[1].replace(/^T\s?C\s+/, '').trim();
    if (/ÖRNEK|^İMAR|^FEN/.test(name) || seen.has(name)) continue;
    seen.add(name);
    const li = lineOf(ctx.starts, mb.index + mb[0].length - 1);
    add('belediye', { v: titleCaseTr(name) + (/BÜYÜKŞEHİR/.test(mb[0]) ? ' Büyükşehir' : '') + ' Belediyesi', score: seen.size === 1 ? 0.9 : 0.55, strat: 'başlık', li, col: 0 });
  }
}

/* ───────────────────────── Ana ayrıştırma ───────────────────────── */

/**
 * method: 'pdf-text' | 'ocr' | 'manual-text'
 * learned: { [alan]: [etiket metni, ...] } – kullanıcı düzeltmelerinden öğrenilen belediyeye özgü etiketler
 * Dönüş: { fields, coordinates, geoCoordinates, crs, notes, planNotes, keywordLines, method, charCount }
 */
export function parseZoningText(rawText, { method = 'pdf-text', learned = null } = {}) {
  let text = normalizeText(rawText);
  if (/ocr/.test(method)) text = fixOcr(text);
  else text = text.replace(/M\s?²/g, (m) => 'M2'.padEnd(m.length, ' ')).replace(/²/g, '2');
  const lines = text.split('\n');
  const ctx = { text, lines, starts: lineStarts(text) };
  const all = {};
  // PDF metni + OCR birleşik ise OCR kısmındaki adaylar daha düşük puan alır (metin katmanı esastır)
  const ocrFrom = lines.findIndex((l) => l.trim() === '=====OCR=====');
  const add = (k, c) => { if (ocrFrom >= 0 && c.li > ocrFrom) c = { ...c, score: c.score * 0.88 }; (all[k] = all[k] || []).push(c); };

  for (const def of FIELD_DEFS) {
    const extra = learned && learned[def.key] ? learned[def.key].map((s) => ({ re: escRe(normalizeText(s)).replace(/\s+/g, '\\s*'), w: 1.05 })) : [];
    if (def.kind === 'text' || def.kind === 'code') { if (def.labels.length || extra.length) collectText(def, ctx, extra).forEach((c) => add(def.key, c)); }
    else if (def.kind !== 'enum') collectNumeric(def, ctx, extra).forEach((c) => add(def.key, c));
  }
  collectSpecial(ctx, add);

  const fields = {};
  const baseConf = method === 'ocr' ? 2 : 3;
  // Kat adedi adayları Hmax ile tutarlı olmalı (kat başına en az 2,4 m)
  const hm = (all.hmax || []).filter((c) => c.score >= 0.9).map((c) => c.v);
  if (hm.length && all.maxFloors) all.maxFloors = all.maxFloors.filter((c) => c.v * 2.4 <= Math.max(...hm) + 3.5);
  for (const def of FIELD_DEFS) {
    const cs = all[def.key] || [];
    if (!cs.length) { fields[def.key] = { value: null, status: 'missing', label: def.label }; continue; }
    // Değere göre grupla
    const groups = [];
    for (const c of cs) {
      let g = groups.find((x) => sameVal(x.v, c.v));
      if (!g) { g = { v: c.v, best: c, n: 0, fix: c.fix }; groups.push(g); }
      g.n++;
      if (c.score > g.best.score) g.best = c;
    }
    for (const g of groups) g.score = g.best.score + Math.min(0.15, 0.05 * (g.n - 1));
    groups.sort((a, b) => b.score - a.score);
    const top = groups[0];
    const rivals = groups.filter((g) => g !== top && g.score >= top.score - 0.08 && g.best.score >= 0.75);
    const snip = (c) => snippetOf(lines[c.li] || '', c.col);
    if (rivals.length) {
      const alts = [top, ...rivals];
      fields[def.key] = { value: null, status: 'conflict', confidence: 'düşük', label: def.label, alternatives: alts.map((g) => ({ value: g.v, snippet: snip(g.best) })), snippet: snip(top.best) };
      continue;
    }
    let lvl = top.score >= 0.9 ? 3 : top.score >= 0.72 ? 2 : 1;
    if (top.fix) lvl = 1;
    lvl = Math.min(lvl, baseConf);
    if (method === 'manual-text') lvl = Math.min(lvl, top.score >= 0.9 ? 3 : 2);
    const confidence = ['düşük', 'düşük', 'orta', 'yüksek'][lvl];
    const others = groups.slice(1, 4).map((g) => ({ value: g.v, snippet: snip(g.best) }));
    fields[def.key] = { value: top.v, status: 'unverified', confidence, label: def.label, snippet: snip(top.best), occurrences: top.n, how: top.best.strat, ...(top.fix ? { fix: top.fix } : {}), ...(others.length ? { others } : {}) };
  }

  // "Serbest" değerler (ör. "Hmax: Serbest", "Emsal: Serbest")
  const notes = [];
  for (const [k, re] of [['hmax', /(?:HMAX|HMAKS|YENÇOK)\s*[:=]?\s*SERBEST/], ['kaks', /(?:EMSAL|KAKS)\s*[:=]?\s*SERBEST/], ['maxFloors', /KAT\s*ADED[İI]\s*[:=]?\s*SERBEST/]]) {
    if (fields[k].status === 'missing' && re.test(text)) notes.push(`${DEF[k].label}: belgede "serbest" yazıyor – sayısal sınır yok, ilgili yönetmelik ve plan notlarına göre belirleyiniz.`);
  }
  // Sayısal olmayan bahçe/çekme ifadeleri
  for (const [k, re] of [['front', /ÖN\s*BAHÇE[^\n]{0,25}?(RUHSATLI\s*TEŞEKKÜL|MEVCUT\s*(?:DOKU|TEŞEKKÜL|YAPI)|TEŞEKKÜL|YÖNETMELİK|PLAN\s*NOTU)/], ['rear', /ARKA\s*BAHÇE[^\n]{0,25}?(RUHSATLI\s*TEŞEKKÜL|MEVCUT\s*(?:DOKU|TEŞEKKÜL|YAPI)|TEŞEKKÜL|YÖNETMELİK|PLAN\s*NOTU)/], ['side', /YAN\s*BAHÇE[^\n]{0,25}?(RUHSATLI\s*TEŞEKKÜL|MEVCUT|YÖNETMELİK|PLAN\s*NOTU)/]]) {
    const m = text.match(re);
    if (m && fields[k].status === 'missing') notes.push(`${DEF[k].label}: belgede "${titleCaseTr(m[1])}" yazıyor – sayısal değer yok. ${/TEŞEKKÜL|MEVCUT/.test(m[1]) ? 'Mesafe, ruhsatlı komşu yapıların oluşturduğu hatta (mevcut doku) göre belirlenir; komşu yapı hattını ölçüp giriniz.' : 'İlgili imar yönetmeliğindeki asgari mesafeyi giriniz.'}`);
  }
  if (fields.nizam.value === 'bitisik' && fields.side.status === 'missing') notes.push('Bitişik nizam: yan bahçe mesafesi 0 alınır (komşu parsellere bitişik). Köşe parsel veya plan notu farklı diyorsa düzeltiniz.');
  if (fields.kaks.status === 'missing' && fields.taks.status === 'missing') notes.push(`Belgede emsal (KAKS) ve TAKS yok${fields.hmax.value ? `; yapılaşma Hmax ${fields.hmax.value} m` : ''}${fields.nizam.value ? `, ${({ ayrik: 'ayrık', bitisik: 'bitişik', blok: 'blok', ikiz: 'ikiz', serbest: 'serbest' })[fields.nizam.value]} nizam` : ''} ve çekme/bina derinliği sınırlarıyla belirlenir. Sistem bu durumda hesabı kat sayısı ve yapılaşma alanına göre yapar; plan notlarında emsal varsa giriniz.`);
  // Yan bahçe formülü: "H/2"
  if (/YAN\s*BAHÇE[^\n]{0,40}H\s*\/\s*2/.test(text)) notes.push('Yan bahçe mesafesi "H/2" formülüyle verilmiş: bina yüksekliğinin yarısı (yönetmelikteki asgari değerden az olmamak üzere). Değeri bina yüksekliğine göre giriniz.');
  for (const f of Object.values(fields)) if (f.fix) notes.push(`${f.label}: "${f.snippet}" satırındaki değer ${f.fix} (${f.value}). Lütfen teyit ediniz.`);

  // Çapraz kontroller
  const V = (k) => fields[k].value;
  if (V('taks') !== null && V('kaks') !== null && V('kaks') < V('taks')) notes.push('KAKS (emsal) değeri TAKS\'tan küçük okundu – değerleri kontrol ediniz.');
  if (V('taks') !== null && V('kaks') !== null && V('maxFloors') !== null && V('kaks') / V('taks') > V('maxFloors') + 1.5) notes.push(`Emsal / TAKS oranı (${(V('kaks') / V('taks')).toFixed(1)}) kat adedinden (${V('maxFloors')}) belirgin büyük – kat adedini veya emsali kontrol ediniz.`);
  if (V('maxFloors') !== null && V('hmax') !== null && V('hmax') / V('maxFloors') < 2.4) notes.push('Yençok ile kat adedi uyumsuz görünüyor – kontrol ediniz.');
  if (V('maxFloors') === null && V('hmax') !== null) notes.push(`Kat adedi belgede yok; Hmax ${V('hmax')} m'ye göre yaklaşık ${Math.max(1, Math.floor((V('hmax') + 0.3) / 3.05))} kat sığar (konut kat yüksekliği ≈ 3,05 m). Kat adedini teyit ederek giriniz.`);
  if (V('terkArea') !== null && V('parcelArea') !== null && V('netArea') === null) {
    const net = Math.round((V('parcelArea') - V('terkArea')) * 100) / 100;
    notes.push(`Terk/DOP alanı ${V('terkArea')} m² bulundu: net imar parseli ≈ ${net} m². Emsal ve TAKS net alan üzerinden uygulanır – parsel geometrisini terk sonrası sınıra göre düzenleyiniz.`);
  } else if (V('netArea') !== null) notes.push(`Net imar parseli alanı ${V('netArea')} m² okundu; emsal/TAKS bu alan üzerinden hesaplanmalıdır.`);

  const co = parseCoordinateBlock(rawText, method);
  const coordinates = co.points;
  if (coordinates.length) {
    notes.push(`${coordinates.length} köşe koordinatı bulundu${co.crs ? ` (${co.crs})` : ''}. Koordinat sırasını ve sistemini kontrol ediniz.`);
    const a = polyArea(coordinates.map((c) => [c.y, c.x]));
    const docA = V('netArea') ?? V('parcelArea');
    if (docA) {
      const d = Math.abs(a - docA) / docA;
      if (d <= 0.02) notes.push(`Koordinatlardan hesaplanan alan (${a.toFixed(2)} m²) belgedeki alanla uyumlu (%${(d * 100).toFixed(1)} fark).`);
      else notes.push(`Koordinatlardan hesaplanan alan (${a.toFixed(2)} m²) belgedeki alandan (${docA} m²) %${(d * 100).toFixed(1)} farklı – koordinat sırasını/eksik noktayı kontrol ediniz.`);
    }
  }
  if (co.geo.length) notes.push(`${co.geo.length} coğrafi (enlem/boylam) köşe koordinatı bulundu.`);
  if (co.warn) notes.push(co.warn);

  const planNotes = extractPlanNotes(text);
  const misc = [];
  for (const kw of ['BODRUM', 'ÇATI', 'OTOPARK', 'SIĞINAK', 'ÇIKMA', 'ASANSÖR', 'TİCARİ', 'ZEMİN KAT', 'BİNA DERİNLİĞİ', 'SAÇAK', 'SERBEST']) {
    const re = new RegExp('[^\\n]*\\b' + kw + '[^\\n]*', 'g');
    let m; while ((m = re.exec(text)) !== null) { const line = m[0].replace(/\s{2,}/g, '  ').trim(); if (line.length > 8 && !misc.includes(line)) misc.push(line); }
  }
  return { fields, coordinates, geoCoordinates: co.geo, crs: co.crs, notes, planNotes, keywordLines: misc.slice(0, 30), method, charCount: text.length };
}

function escRe(s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }
function sameVal(a, b) { return typeof a === 'number' && typeof b === 'number' ? Math.abs(a - b) < 1e-9 : a === b; }
function polyArea(p) { let s = 0; for (let i = 0; i < p.length; i++) { const a = p[i], b = p[(i + 1) % p.length]; s += a[0] * b[1] - b[0] * a[1]; } return Math.abs(s) / 2; }

export function titleCaseTr(s) {
  return s.toLocaleLowerCase('tr-TR').replace(/(^|[\s\-\/(])([a-zçğıöşü])/g, (m, p, c) => p + c.toLocaleUpperCase('tr-TR'));
}

function extractPlanNotes(text) {
  const notLines = [];
  text.split('\n').forEach((l, idx, arr) => {
    const t = l.replace(/\s{2,}/g, '  ').trim();
    const m = t.match(/^NOT\s*\d*\s*[:.]\s*(.+?)(?:\s{2,}|$)/);
    if (m) {
      let note = m[1].trim();
      for (let k = idx + 1; k < Math.min(arr.length, idx + 4); k++) { const n = arr[k].replace(/\s{2,}/g, '  ').trim().split('  ')[0]; if (!n || /^NOT\b/.test(n) || n.length < 6) break; if (/^[A-ZÇĞİÖŞÜ(]/.test(n) && note.length < 400) note += ' ' + n; }
      if (note.length > 8) notLines.push(note.slice(0, 500));
    }
  });
  const main = planNotesBlock(text);
  return [...main, ...notLines.filter((n) => !main.some((x) => x.includes(n.slice(0, 30))))].slice(0, 40);
}

function planNotesBlock(text) {
  const i = text.search(/(?:^|\n)\s*(?:PLAN\s*NOTLARI|ÖZEL\s*HÜKÜMLER|AÇIKLAMALAR|UYGULAMA\s*HÜKÜMLERİ|PLAN\s*HÜKÜMLERİ)\s*:?\s*(?:\n|$)/);
  if (i < 0) return [];
  const chunk = text.slice(i).split('\n').slice(1, 80);
  const out = [];
  for (const l of chunk) {
    const line = l.replace(/\s{2,}/g, ' ').trim();
    if (!line) continue;
    if (/KOORDİNAT|^NOKTA\s/.test(line)) break;
    if (/^\d{1,2}[.)-]\s*/.test(line) || out.length === 0) out.push(line);
    else if (out.length) out[out.length - 1] += ' ' + line;
    if (out.length >= 40) break;
  }
  return out.map((s) => s.slice(0, 500));
}

/* ───────────────────────── Koordinatlar ───────────────────────── */

const isY = (v) => v >= 100000 && v <= 900000; // doğu (TM/UTM)
const isX = (v) => v >= 3900000 && v <= 4700000; // kuzey (Türkiye)

function coordTokens(line) {
  // "412.345,67" (Türkçe binlik) | "412345.67" | "412345,67" | "412 345.67" (OCR boşluk)
  const fixed = line.replace(/(?<=\d) (?=\d{3}[.,]\d)/g, '');
  const toks = [];
  const re = /(?<![\d.,])(\d{1,3}(?:\.\d{3}){1,2},\d{1,4}|\d{6,7}(?:[.,]\d{1,4})?|\d{1,3}[.,]\d{4,9})(?![\d])/g;
  let m;
  while ((m = re.exec(fixed)) !== null) toks.push({ raw: m[1], v: parseTrNumber(m[1], 'length'), i: m.index });
  return { toks, fixed };
}

/** Düzlem (Y/X) ve coğrafi (enlem/boylam) köşe koordinatlarını bulur */
export function parseCoordinateBlock(raw, method = 'pdf-text') {
  const lines = String(raw || '').replace(/\r/g, '').split('\n');
  const pts = []; const seen = new Set();
  const geo = []; const gseen = new Set();
  let swapped = 0;
  const ys = [], xs = [];
  const UU = String(raw || '').toUpperCase();
  const iE = UU.search(/ENLEM|LAT(?:ITUDE)?\b|\bN\b/), iB = UU.search(/BOYLAM|LON(?:GITUDE)?\b|\bE\b/);
  const lonFirst = iB >= 0 && iE >= 0 && iB < iE;
  for (const line of lines) {
    const { toks, fixed } = coordTokens(/ocr/.test(method) ? line.replace(/(?<=\d)[Oo](?=\d)/g, '0') : line);
    toks.forEach((t) => { if (t.v !== null) { if (isY(t.v)) ys.push(t.v); else if (isX(t.v)) xs.push(t.v); } });
    let pair = null;
    for (let i = 0; i < toks.length - 1 && !pair; i++) {
      const a = toks[i].v, b = toks[i + 1].v;
      if (a === null || b === null) continue;
      if (isY(a) && isX(b)) pair = { y: a, x: b, i };
      else if (isX(a) && isY(b)) { pair = { y: b, x: a, i }; swapped++; }
    }
    if (pair) {
      const k = pair.y.toFixed(3) + ',' + pair.x.toFixed(3);
      if (seen.has(k)) continue;
      seen.add(k);
      const before = fixed.slice(0, toks[pair.i].i).trim().split(/\s+/).pop() || '';
      const id = /^[A-Za-z]{0,3}\d{1,5}[.)]?$/.test(before) ? before.replace(/[.)]$/, '') : String(pts.length + 1);
      pts.push({ id, y: pair.y, x: pair.x });
      continue;
    }
    // Coğrafi: ondalık derece (enlem 35–43, boylam 25–45) veya derece-dakika-saniye
    const dd = [...line.matchAll(/(?<![\d.])(\d{2}[.,]\d{5,})(?!\d)/g)].map((m) => Number(m[1].replace(',', '.')));
    const dms = [...line.matchAll(/(\d{2})\s*°\s*(\d{1,2})\s*['’′]\s*(\d{1,2}(?:[.,]\d+)?)\s*(?:"|''|″)?/g)].map((m) => +m[1] + +m[2] / 60 + Number(m[3].replace(',', '.')) / 3600);
    const g = dd.length >= 2 ? dd : dms.length >= 2 ? dms : null;
    if (g) {
      const [a, b] = g;
      let lat = null, lon = null;
      const latOk = (v) => v >= 35.5 && v <= 42.5, lonOk = (v) => v >= 25.5 && v <= 45;
      if (latOk(a) && lonOk(b) && (!latOk(b) || !lonOk(a) || !lonFirst)) { lat = a; lon = b; }
      else if (latOk(b) && lonOk(a)) { lat = b; lon = a; }
      if (lat !== null) {
        const k = lat.toFixed(7) + ',' + lon.toFixed(7);
        if (!gseen.has(k)) { gseen.add(k); geo.push({ id: String(geo.length + 1), lat, lon }); }
      }
    }
  }
  let warn = null;
  // Y ve X sütunları ayrı bloklar halinde okunduysa (OCR) sırayla eşleştir
  if (pts.length < 3 && ys.length >= 3 && ys.length === xs.length) {
    pts.length = 0;
    ys.forEach((y, i) => pts.push({ id: String(i + 1), y, x: xs[i] }));
    warn = 'Koordinat sütunları ayrı ayrı okundu ve sırayla eşleştirildi – nokta sırasını mutlaka kontrol ediniz.';
  }
  if (swapped && swapped >= pts.length / 2) warn = (warn ? warn + ' ' : '') + 'Belgede X (kuzey) sütunu Y\'den önce yazılmış; sütunlar otomatik olarak Y = doğu, X = kuzey düzenine çevrildi.';
  const U = String(raw || '').toUpperCase();
  const crsParts = [];
  if (/ITRF\s*-?\s*96|ITRF/.test(U)) crsParts.push('ITRF96'); else if (/ED\s*-?\s*50/.test(U)) crsParts.push('ED50'); else if (/WGS\s*-?\s*84/.test(U)) crsParts.push('WGS84');
  const dom = U.match(/D\.?O\.?M\.?\s*[:=]?\s*(\d{2})|ORTA\s*MERİDYEN\s*[:=]?\s*(\d{2})/);
  if (dom) crsParts.push(`DOM ${dom[1] || dom[2]}°`);
  if (/3\s*°|3\s*DERECE/.test(U)) crsParts.push('3° dilim'); else if (/6\s*°|6\s*DERECE|UTM/.test(U)) crsParts.push('6° dilim (UTM)');
  return { points: pts.length >= 3 ? pts : [], geo: geo.length >= 3 ? geo : [], crs: crsParts.join(', ') || null, warn: pts.length >= 3 ? warn : null };
}

/** Geriye dönük uyumluluk: yalnızca düzlem koordinatlar */
export function parseCoordinateLines(raw) { return parseCoordinateBlock(raw).points; }

/* ───────────────────────── Öğrenme (belediyeye özgü etiketler) ───────────────────────── */

/** Bir sayının belgede yazılabileceği biçimler */
function numberForms(v) {
  const out = new Set();
  const fixed = [0, 1, 2, 3];
  for (const d of fixed) {
    const s = v.toFixed(d);
    if (Number(s) !== Number(v.toFixed(4))) continue;
    out.add(s); out.add(s.replace('.', ','));
    if (v >= 1000) {
      const [i, f] = s.split('.');
      const g = i.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      out.add(f ? g + ',' + f : g);
    }
  }
  return [...out].sort((a, b) => b.length - a.length);
}

/**
 * Kullanıcının doğruladığı/düzelttiği değeri belgede bulur ve önündeki etiketi döndürür.
 * Örn. belge "YAPILAŞMA KATSAYISI .... 1,50" ve kullanıcı KAKS=1.5 girdi → "YAPILAŞMA KATSAYISI"
 */
export function learnLabel(rawText, key, value) {
  const def = DEF[key];
  if (!def || value === null || value === undefined || value === '' || def.kind === 'enum') return null;
  const text = normalizeText(rawText);
  const lines = text.split('\n');
  const forms = typeof value === 'number' ? numberForms(value) : [normalizeText(String(value))];
  for (let li = 0; li < lines.length; li++) {
    const line = lines[li];
    for (const f of forms) {
      const re = new RegExp(`(?<![\\d.,${L}])${escRe(f)}(?![\\d${L}]|[.,]\\d)`);
      const m = re.exec(line);
      if (!m) continue;
      const before = line.slice(0, m.index).replace(/[\s:=.\-_(]+$/, '');
      const words = before.split(/\s{2,}/).pop().trim().split(/\s+/).filter((w) => new RegExp(`^[${L}()./]+$`).test(w));
      let label = words.slice(-4).join(' ').replace(/^[()./]+|[()./]+$/g, '');
      if (!label && li > 0) { // etiket üst satırda (tablo)
        const up = lines[li - 1];
        const seg = up.slice(Math.max(0, m.index - 6), m.index + f.length + 20).trim().split(/\s{2,}/)[0];
        label = seg && new RegExp(`^[${L} ()./]+$`).test(seg) ? seg.trim() : '';
      }
      if (label && label.replace(/[^A-ZÇĞİÖŞÜ]/g, '').length >= 2 && label.length <= 40) return label;
    }
  }
  return null;
}
