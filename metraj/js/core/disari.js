/**
 * Belge çıktısı: ekranda görülen hesabın Excel (.xlsx) ve PDF hali.
 * KURAL: durumu 'tamam' olmayan kalemin fiyatı hiçbir sayfaya, hücreye veya formüle yazılmaz.
 */
import { kesinMi } from './hesap.js';
import { KALEM } from './kalemler.js';
import { katSirasi } from './okuyucu.js';

const nf = new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const nfa = new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 3 });
const mik = (v, b) => (v === null || !Number.isFinite(v) ? 'okunamadı' : b === 'adet' ? nfa.format(v) : nf.format(v));
export const DURUM_YAZI = { tamam: 'Tamam', fiyatsiz: 'Fiyat girilmedi', belirsiz: 'Kısmi, ölçüsü eksik', haric: 'Hesap dışı' };
export const kalemDurumu = (k) => (k.durum === 'belirsiz' && !k.miktar ? 'Ölçüsü eksik' : DURUM_YAZI[k.durum]) + (k.uyarili && k.durum !== 'haric' ? `, ${k.uyarili} uyarı` : '') + (k.eksiksiz && k.durum !== 'haric' ? `, ${k.eksiksiz} eksik kayıt hariç` : '');
export const satirDurumu = (s) => (s.eksikYok ? 'Eksik, hesaba katılmadı' : s.yok ? 'Kullanıcı: yok' : kesinMi(s) ? (s.elle ? 'Elle girildi' : s.durum === 'onayli' ? 'Kullanıcı onayı' : s.durum === 'uyarili' ? 'Uyarılı, projedeki değer' : 'Kesin') : 'Eksik ölçü');

/** proje + görünüm + hesap -> iki çıktının ortak modeli */
export function belgeModeli({ ad, dosyalar = [], tarih = Date.now() }, g, h, turAdi = (t) => t) {
  const kalemler = h.kalemler.map((k) => ({
    id: k.id, grup: k.grup, ad: k.ad, birim: k.birim, miktar: k.miktar, durum: k.durum, satir: k.satir, belirsiz: k.belirsiz, uyarili: k.uyarili, eksiksiz: k.eksiksiz || 0, nedenler: k.nedenler,
    birimFiyat: k.durum === 'tamam' ? k.birimFiyat : null, tutar: k.durum === 'tamam' ? k.tutar : null,
  }));
  const gSira = [...new Set(kalemler.map((k) => k.grup))]; kalemler.sort((a, b) => gSira.indexOf(a.grup) - gSira.indexOf(b.grup)); // aynı grup tek başlık altında
  const sira = new Map(kalemler.map((k, i) => [k.id, i])), kad = new Map(kalemler.map((k) => [k.id, k]));
  const satirlar = [...g.satirlar, ...(g.yoklar || [])].map((s) => ({ ...s, kalemAd: kad.get(s.kalem)?.ad ?? KALEM.get(s.kalem)?.ad ?? s.kalem, turAd: turAdi(s.tur), durumAd: satirDurumu(s), kesin: s.yok || kesinMi(s) }))
    .sort((a, b) => (sira.get(a.kalem) ?? 999) - (sira.get(b.kalem) ?? 999) || (a.blok || '').localeCompare(b.blok || '', 'tr') || katSirasi(a.kat) - katSirasi(b.kat) || a.tur.localeCompare(b.tur) || a.ad.localeCompare(b.ad, 'tr', { numeric: true }));
  const dm = new Map();
  for (const s of satirlar) { if (s.yok) continue; const a = [s.kalem, s.blok, s.kat, s.tur].join('|'); let o = dm.get(a); if (!o) dm.set(a, o = { kalem: s.kalem, kalemAd: s.kalemAd, blok: s.blok, kat: s.kat, turAd: s.turAd, birim: s.birim, satir: 0, miktar: 0, belirsiz: 0, uyarili: 0 }); o.satir++; if (s.durum === 'uyarili') o.uyarili++; if (s.kesin) o.miktar += s.miktar; else o.belirsiz++; }
  const kesinlesmeyen = [...satirlar.filter((s) => !s.kesin).map((s) => ({ kalemAd: s.kalemAd, yer: [s.blok && `${s.blok} blok`, s.kat, s.ad].filter(Boolean).join(', '), miktar: s.miktar, birim: s.birim, neden: s.neden || 'miktar okunamadı' })),
    ...g.eksikler.map((e) => ({ kalemAd: kad.get(e.kalem)?.ad ?? 'Dosya', yer: e.blok ? `${e.blok} blok` : '', miktar: null, birim: '', neden: e.neden }))];
  const uyarililar = satirlar.filter((s) => s.kesin && s.durum === 'uyarili').map((s) => ({ kalemAd: s.kalemAd, yer: [s.blok && `${s.blok} blok`, s.kat, s.ad].filter(Boolean).join(', '), miktar: s.miktar, birim: s.birim, neden: s.neden, secenek: (s.secenekler || []).map((q) => (q.yok ? q.etiket : `${q.etiket}: ${mik(q.miktar, s.birim)} ${s.birim}`)).join('; ') }));
  const dis = (d, ad) => { const l = kalemler.filter((k) => k.durum === d).map((k) => k.ad); return l.length ? [`${ad}: ${l.join(', ')}`] : []; };
  const disarida = [...dis('belirsiz', 'Ölçüsü eksik'), ...dis('fiyatsiz', 'Fiyatı girilmedi'), ...dis('haric', 'Hesap dışı bırakıldı'), ...h.engeller.filter((e) => !kad.has(e.id) && e.sebep !== 'soru').map((e) => e.ad)];
  return { ad, tarih, uyarililar, disarida, tam: h.tam, toplam: h.toplam, uyariliSayi: h.uyarili, dosyalar: dosyalar.map((d) => ({ ad: d.ad, tur: d.tur, blok: d.blok, adet: d.adet, sha: d.sha })), kalemler, dokum: [...dm.values()], satirlar, kesinlesmeyen, kapsam: g.kapsam || '', yaklasik: yaklasikModel(g.yaklasik), sorular: g.sorular.map((q) => q.mesaj), uyarilar: g.uyarilar.map((u) => ({ seviye: u.seviye, mesaj: u.mesaj })),
    kismi: h.kismi, kdvOrani: h.kdvOrani ?? null, kdvTutari: h.kdvTutari ?? null, kdvliToplam: h.kdvliToplam ?? null };
}
/** Yaklaşık bölüm: alanlar tek tek seçilir, fiyat taşıyabilecek hiçbir alan geçmez. */
const yaklasikModel = (y) => (y ? { ref: y.ref, neden: y.neden, okunamayan: (y.okunamayan || []).map((a) => ({ blok: a.blok, neden: a.neden || 'alan okunamadı' })), bloklar: y.bloklar.map((b) => ({ blok: b.blok, alan: b.alan, oran: b.oran, uyari: b.uyari, okunamayan: b.okunamayan || [], kalemler: b.kalemler.map((k) => ({ ad: k.ad, birim: k.birim, miktar: k.miktar, alt: k.alt })) })) } : null);
export const YAKLASIK_ETIKET = 'Yaklaşık, statik proje yok, fiyat verilmez';
export const yaklasikBaslik = (y) => `${y.ref ? `${y.ref.blok} Blok` : 'Blok'} referanslı yaklaşık metraj`;
export const yaklasikMiktar = (k) => (k.alt && !k.miktar ? 'okunamadı' : `${nfa.format(k.miktar)} ${k.birim}`);
const toplamAdi = (m) => (m.tam ? (m.kismi ? 'Genel toplam (hariç kalemler var)' : 'Genel toplam') : 'Toplam (bazı kalemler dahil değil)');
export const dosyaAdi = (ad, uz) => `Ayaz Metraj - ${String(ad).replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 60) || 'proje'} - ${new Date().toLocaleDateString('sv-SE')}.${uz}`;

/* ============ XLSX ============ */
const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let c = i; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[i] = c >>> 0; } return t; })();
const crc32 = (b) => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
/** Sıkıştırmasız (store) ZIP */
export function zipYaz(dosyalar) {
  const te = new TextEncoder(), par = [], mer = []; let o = 0;
  const z = new Date(), dt = ((z.getHours() << 11) | (z.getMinutes() << 5) | (z.getSeconds() >> 1)) & 65535, dg = (((z.getFullYear() - 1980) << 9) | ((z.getMonth() + 1) << 5) | z.getDate()) & 65535;
  for (const [ad, v] of dosyalar) {
    const n = te.encode(ad), b = typeof v === 'string' ? te.encode(v) : v, c = crc32(b);
    const bas = (merkez) => { const u = new Uint8Array((merkez ? 46 : 30) + n.length), d = new DataView(u.buffer); let i = 0; const s = (x) => { d.setUint16(i, x, true); i += 2; }, l = (x) => { d.setUint32(i, x, true); i += 4; };
      l(merkez ? 0x02014b50 : 0x04034b50); if (merkez) s(20); s(20); s(0x0800); s(0); s(dt); s(dg); l(c); l(b.length); l(b.length); s(n.length); s(0); if (merkez) { s(0); s(0); s(0); l(0); l(o); } u.set(n, i); return u; };
    mer.push(bas(true)); const y = bas(false); par.push(y, b); o += y.length + b.length;
  }
  const ml = mer.reduce((t, x) => t + x.length, 0), son = new Uint8Array(22), d = new DataView(son.buffer);
  d.setUint32(0, 0x06054b50, true); d.setUint16(8, mer.length, true); d.setUint16(10, mer.length, true); d.setUint32(12, ml, true); d.setUint32(16, o, true);
  const out = new Uint8Array(o + ml + 22); let i = 0; for (const x of [...par, ...mer, son]) { out.set(x, i); i += x.length; } return out;
}
const esc = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').slice(0, 32000);
const sut = (i) => (i < 26 ? String.fromCharCode(65 + i) : sut(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));
// Biçimler: 0 düz, 1 başlık, 2 sayı, 3 para, 4 kalın, 5 kalın para, 6 belirsiz, 7 proje adı, 8 kaydırmalı yazı
const ST = { duz: 0, bas: 1, say: 2, para: 3, kalin: 4, kpara: 5, kis: 6, ad: 7, sar: 8 };
const STYLES = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00\\ &quot;₺&quot;"/></numFmts><fonts count="4"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="16"/><name val="Calibri"/></font><font><i/><sz val="11"/><color rgb="FF7A3E00"/><name val="Calibri"/></font></fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E3EC"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF1DC"/></patternFill></fill></fills><borders count="2"><border/><border><bottom style="thin"><color rgb="FF0E1B22"/></bottom></border></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="9"><xf/><xf fontId="1" fillId="2" borderId="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment vertical="center" wrapText="1"/></xf><xf numFmtId="4" applyNumberFormat="1"/><xf numFmtId="164" applyNumberFormat="1"/><xf fontId="1" applyFont="1"/><xf numFmtId="164" fontId="1" applyNumberFormat="1" applyFont="1"/><xf fontId="3" fillId="3" applyFont="1" applyFill="1"/><xf fontId="2" applyFont="1"/><xf applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';

/** Hücre: null | yazı | sayı | {v, f?, s?}. Yazı her zaman yazı olarak saklanır; '=' ile başlasa da formül olmaz. */
function sayfaXml(satirlar, genislik, { dondur = 0, filtre = null } = {}) {
  let x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><sheetViews><sheetView workbookViewId="0">' + (dondur ? `<pane ySplit="${dondur}" topLeftCell="A${dondur + 1}" activePane="bottomLeft" state="frozen"/>` : '') + '</sheetView></sheetViews><cols>' + genislik.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols><sheetData>';
  const p = [];
  satirlar.forEach((r, i) => {
    let t = `<row r="${i + 1}">`;
    r.forEach((c, j) => {
      if (c === null || c === undefined || c === '') return;
      const o = typeof c === 'object' ? c : { v: c }, ref = `${sut(j)}${i + 1}`, s = o.s ? ` s="${o.s}"` : '';
      if (o.f) t += `<c r="${ref}"${s}><f>${esc(o.f)}</f><v>${o.v}</v></c>`;
      else if (typeof o.v === 'number' && Number.isFinite(o.v)) t += `<c r="${ref}"${s}><v>${o.v}</v></c>`;
      else if (o.v !== null && o.v !== undefined && o.v !== '') t += `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(o.v)}</t></is></c>`;
    });
    p.push(t + '</row>');
  });
  return x + p.join('') + '</sheetData>' + (filtre ? `<autoFilter ref="${filtre}"/>` : '') + '<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
}
export function xlsxYaz(m) {
  const B = (a) => a.map((v) => ({ v, s: ST.bas })), S = [];
  // 1. Özet
  const o = [[{ v: m.ad, s: ST.ad }], [`Metraj ve fiyat özeti, ${new Date(m.tarih).toLocaleDateString('tr-TR')}`], [`Dosyalar: ${m.dosyalar.map((d) => d.ad + (d.adet > 1 ? ` ×${d.adet} blok` : '')).join('; ') || 'yok'}`], [], B(['Grup', 'Kalem', 'Miktar', 'Birim', 'Durum', 'Birim fiyat', 'Tutar', 'Açıklama'])];
  const tutarlar = [];
  for (const k of m.kalemler) {
    const n = o.length + 1, bel = k.durum === 'belirsiz';
    const r = [k.grup, k.ad, bel && !k.miktar ? { v: 'okunamadı', s: ST.kis } : { v: k.miktar, s: ST.say }, k.birim, bel || k.uyarili || k.eksiksiz ? { v: kalemDurumu(k), s: ST.kis } : kalemDurumu(k)];
    if (k.durum === 'tamam') { r.push({ v: k.birimFiyat, s: ST.para }, { v: k.tutar, f: `ROUND(C${n}*F${n},2)`, s: ST.para }); tutarlar.push(`G${n}`); } else r.push(null, null);
    r.push(bel ? { v: `${k.belirsiz} kayıtta ölçü eksik: ${k.nedenler.slice(0, 3).join(' | ')}${k.nedenler.length > 3 ? ' | …' : ''}`, s: ST.sar } : k.durum === 'haric' ? 'Kullanıcı hesap dışı bıraktı' : null);
    o.push(r);
  }
  o.push([]); if (m.kapsam) o.push([null, `Kapsam. ${m.kapsam}`]);
  const sonK = 5 + m.kalemler.length;
  if (m.toplam !== null) {
    const n = o.length + 1; o.push([null, { v: toplamAdi(m), s: ST.kalin }, null, null, m.uyariliSayi ? { v: `${m.uyariliSayi} uyarı`, s: ST.kis } : null, null, { v: m.toplam, f: `SUM(${tutarlar.length > 200 ? `G6:G${sonK}` : tutarlar.join(',')})`, s: ST.kpara }]);
    if (m.kdvTutari !== null) o.push([null, `KDV %${nfa.format(m.kdvOrani)}`, null, null, null, null, { v: m.kdvTutari, f: `ROUND(G${n}*${m.kdvOrani}/100,2)`, s: ST.para }], [null, { v: 'KDV DAHİL TOPLAM', s: ST.kalin }, null, null, null, null, { v: m.kdvliToplam, f: `G${n}+G${n + 1}`, s: ST.kpara }]);
  } else o.push([null, { v: 'Henüz fiyat girilmedi', s: ST.kis }]);
  if (m.disarida.length) { o.push([], [null, { v: 'Toplama dahil olmayan kalemler', s: ST.kalin }]); for (const d of m.disarida) o.push([null, { v: d, s: ST.duz }]); }
  for (const q of m.sorular) o.push([null, { v: `Yanıt bekliyor: ${q}`, s: ST.kis }]);
  S.push(['Özet', sayfaXml(o, [14, 34, 14, 8, 28, 16, 18, 70], { dondur: 5 })]);
  // 2. Kat dökümü
  const d = [B(['Kalem', 'Blok', 'Kat', 'Eleman türü', 'Kayıt sayısı', 'Miktar', 'Birim', 'Uyarılı kayıt', 'Ölçüsü eksik kayıt'])];
  for (const r of m.dokum) d.push([r.kalemAd, r.blok, r.kat, r.turAd, r.satir, r.belirsiz && !r.miktar ? { v: 'okunamadı', s: ST.kis } : { v: Math.round(r.miktar * 1e6) / 1e6, s: ST.say }, r.birim, r.uyarili, r.belirsiz ? { v: `${r.belirsiz} (miktar kısmi)`, s: ST.kis } : 0]);
  S.push(['Kat dökümü', sayfaXml(d, [34, 8, 20, 18, 12, 15, 8, 14, 22], { dondur: 1, filtre: `A1:I${d.length}` })]);
  // 3. Eleman listesi
  const e = [B(['Kalem', 'Blok', 'Kat', 'Tür', 'Eleman', 'Miktar', 'Birim', 'Çap (mm)', 'Hesap', 'Durum', 'Neden / not'])];
  for (const s of m.satirlar) e.push([s.kalemAd, s.blok, s.kat, s.turAd, s.ad, s.miktar === null ? { v: 'okunamadı', s: ST.kis } : { v: Math.round(s.miktar * 1e6) / 1e6, s: ST.say }, s.birim, s.cap ?? null, s.formul, s.kesin && s.durum !== 'uyarili' ? s.durumAd : { v: s.durumAd, s: ST.kis }, s.kesin && s.durum !== 'uyarili' ? s.not || null : s.neden]);
  S.push(['Eleman listesi', sayfaXml(e, [32, 8, 18, 15, 14, 13, 8, 9, 52, 24, 60], { dondur: 1, filtre: `A1:K${e.length}` })]);
  // 4. Projede hiç yazmayan ölçüler
  const b = [B(['Kalem', 'Yer', 'Okunan miktar', 'Birim', 'Neden'])];
  for (const q of m.sorular) b.push(['Soru', null, null, null, { v: q, s: ST.sar }]);
  for (const r of m.kesinlesmeyen) b.push([r.kalemAd, r.yer, r.miktar === null ? 'okunamadı' : { v: r.miktar, s: ST.say }, r.birim, { v: r.neden, s: ST.sar }]);
  if (b.length === 1) b.push(['Eksik ölçü yok']);
  S.push(['Eksik ölçüler', sayfaXml(b, [34, 34, 14, 8, 100], { dondur: 1 })]);
  // 5. Uyarılar
  const u = [B(['Seviye', 'Görülen', 'Yer', 'Kullanılan miktar', 'Birim', 'Projedeki diğer okumalar'])]; for (const w of m.uyarilar) u.push([{ hata: 'Hata', uyari: 'Uyarı', bilgi: 'Bilgi' }[w.seviye] || 'Uyarı', { v: w.mesaj, s: ST.sar }]);
  for (const w of m.uyarililar) u.push(['Uyarı', { v: `${w.kalemAd}: ${w.neden}`, s: ST.sar }, w.yer, { v: w.miktar, s: ST.say }, w.birim, { v: w.secenek, s: ST.sar }]);
  if (u.length === 1) u.push(['Hata görülmedi']);
  S.push(['Projede görülen hatalar', sayfaXml(u, [10, 90, 34, 16, 8, 60], { dondur: 1 })]);

  // 6. Yaklaşık metraj: toplamlara bağlı değildir, fiyat sütunu yoktur
  if (m.yaklasik) {
    const y = m.yaklasik, a = [[{ v: yaklasikBaslik(y), s: ST.ad }], [{ v: YAKLASIK_ETIKET, s: ST.kis }], ['Miktarlar inşaat alanı oranıyla hesaplanmıştır. Genel toplama ve hiçbir tutara girmez.']];
    if (y.neden) a.push([{ v: y.neden, s: ST.kis }]);
    for (const o of y.okunamayan) a.push([`${o.blok} blok hesaplanamadı: ${o.neden}`]);
    for (const b of y.bloklar) {
      a.push([], [{ v: `${b.blok} blok`, s: ST.kalin }, `Alan ${nf.format(b.alan)} m², ${y.ref.blok} blok ${nf.format(y.ref.alan)} m², oran ${nfa.format(b.oran)}`]); if (b.uyari) a.push([{ v: b.uyari, s: ST.kis }]);
      a.push(B(['Kalem', 'Yaklaşık miktar', 'Birim', 'Durum'])); for (const k of b.kalemler) a.push([k.ad, k.alt && !k.miktar ? 'okunamadı' : { v: k.miktar, s: ST.say }, k.birim, k.alt ? { v: 'Yaklaşık ve eksik', s: ST.kis } : 'Yaklaşık']);
      for (const o of b.okunamayan) a.push([o, 'okunamadı', null, { v: 'Referans blokta yok', s: ST.kis }]);
    }
    S.push(['Yaklaşık metraj', sayfaXml(a, [36, 46, 10, 26])]);
  }

  const X = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', NS = 'http://schemas.openxmlformats.org/';
  return zipYaz([
    ['[Content_Types].xml', `${X}<Types xmlns="${NS}package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${S.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`],
    ['_rels/.rels', `${X}<Relationships xmlns="${NS}package/2006/relationships"><Relationship Id="rId1" Type="${NS}officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${X}<workbook xmlns="${NS}spreadsheetml/2006/main" xmlns:r="${NS}officeDocument/2006/relationships"><sheets>${S.map(([ad], i) => `<sheet name="${esc(ad)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${X}<Relationships xmlns="${NS}package/2006/relationships">${S.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${NS}officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rId${S.length + 1}" Type="${NS}officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES], ...S.map(([, x], i) => [`xl/worksheets/sheet${i + 1}.xml`, x]),
  ]);
}

/* ============ PDF ============ */
/** kit = { PDFLib, fontkit, duz: bytes, kalin: bytes } ; ilerleme(0..1). Yazdırma penceresi gerektirmez. */
export async function pdfYaz(m, { PDFLib, fontkit, duz, kalin }, ilerleme = () => {}, { ayrintili = true } = {}) {
  const { PDFDocument, rgb } = PDFLib, pdf = await PDFDocument.create(); pdf.registerFontkit(fontkit);
  const F = await pdf.embedFont(duz, { subset: true }), K = await pdf.embedFont(kalin, { subset: true });
  pdf.setTitle(`${m.ad} metraj`); pdf.setCreator('Ayaz Metraj'); pdf.setLanguage?.('tr');
  const kume = new Map([[F, new Set(F.getCharacterSet())], [K, new Set(K.getCharacterSet())]]), gen = new Map([[F, new Map()], [K, new Map()]]);
  const YER = { '’': "'", '‘': "'", '“': '"', '”': '"', '−': '-', '–': '-', '—': '-', '…': '...', '≤': '<=', '≥': '>=', '↔': '/', '→': '>', '≠': '!=', '≈': '~', '\t': ' ', '\n': ' ' };
  const temiz = (s, f) => { let o = ''; for (const c of String(s ?? '')) o += kume.get(f).has(c.codePointAt(0)) ? c : YER[c] ?? (c < ' ' ? '' : '?'); return o; };
  const w = (s, f, b) => { const g = gen.get(f); let t = 0; for (const c of s) { let x = g.get(c); if (x === undefined) g.set(c, x = f.widthOfTextAtSize(c, 1)); t += x; } return t * b; };
  const sar = (ham, f, b, en, azami = 99) => {
    const s = temiz(ham, f); if (!s) return ['']; const out = []; let l = '';
    for (const k of s.split(' ')) {
      let q = l ? l + ' ' + k : k;
      if (w(q, f, b) <= en) { l = q; continue; }
      if (l) out.push(l); l = k;
      while (w(l, f, b) > en) { let i = l.length - 1; while (i > 1 && w(l.slice(0, i), f, b) > en) i--; out.push(l.slice(0, i)); l = l.slice(i); }
    }
    out.push(l); if (out.length > azami) { out.length = azami; out[azami - 1] = out[azami - 1].slice(0, -3) + '...'; } return out;
  };
  const W = 595.28, H = 841.89, KN = 34, mur = rgb(.055, .106, .133), gri = rgb(.33, .39, .43), ince = rgb(.78, .82, .84), zemin = rgb(.88, .915, .94), kehr = rgb(.48, .24, 0), kzem = rgb(1, .95, .87);
  let pg, y; const sayfa = () => { pg = pdf.addPage([W, H]); y = H - KN; };
  const yaz = (s, x, yy, b, f = F, c = mur) => { if (s) pg.drawText(s, { x, y: yy, size: b, font: f, color: c }); };
  const paragraf = (s, b, f = F, c = mur, en = W - 2 * KN) => { for (const l of sar(s, f, b, en)) { if (y < KN + 30) sayfa(); y -= b * 1.35; yaz(l, KN, y, b, f, c); } };
  const baslik = (s, alt = 90) => { if (y < KN + alt) sayfa(); y -= 14; paragraf(s, 13, K); y -= 6; };
  // kol: [{ad, en, sag?}] ; satir: {h:[...], kisim?, kalin?, bant?}
  const tablo = async (kol, satirlar, b = 8) => {
    const x = []; kol.reduce((t, k) => (x.push(t), t + k.en), KN); const ld = b * 1.28;
    const bas = () => { const h = kol.map((k) => sar(k.ad, K, b, k.en - 6)); const n = Math.max(...h.map((q) => q.length)), yk = n * ld + 6; pg.drawRectangle({ x: KN, y: y - yk, width: W - 2 * KN, height: yk, color: zemin }); h.forEach((q, i) => q.forEach((l, j) => yaz(l, kol[i].sag ? x[i] + kol[i].en - 3 - w(l, K, b) : x[i] + 3, y - 3 - b - j * ld, b, K))); y -= yk; };
    if (y < KN + 60) sayfa(); bas();
    let i = 0;
    for (const r of satirlar) {
      const f = r.kalin ? K : F, h = r.bant ? [sar(r.bant, K, b, W - 2 * KN - 6)] : kol.map((k, j) => sar(r.h[j], f, b, k.en - 6, 9)), n = Math.max(...h.map((q) => q.length)), yk = n * ld + 5;
      if (y - yk < KN + (r.bant ? 40 : 16)) { sayfa(); bas(); }
      if (r.kisim || r.bant) pg.drawRectangle({ x: KN, y: y - yk, width: W - 2 * KN, height: yk, color: r.kisim ? kzem : rgb(.95, .965, .975) });
      h.forEach((q, j) => q.forEach((l, z) => yaz(l, !r.bant && kol[j].sag ? x[j] + kol[j].en - 3 - w(l, f, b) : x[j] + 3, y - 2 - b - z * ld, b, r.bant ? K : f, r.kisim ? kehr : mur)));
      y -= yk; pg.drawLine({ start: { x: KN, y }, end: { x: W - KN, y }, thickness: .4, color: ince });
      if (++i % 150 === 0) { ilerleme(Math.min(.9, .1 + .8 * i / (satirlar.length || 1))); await new Promise((q) => setTimeout(q, 0)); }
    }
    y -= 8;
  };
  sayfa();
  // antet
  const ab = sar(m.ad, K, 17, W - 2 * KN - 150, 2), ay = 30 + ab.length * 21;
  pg.drawRectangle({ x: KN, y: y - ay, width: W - 2 * KN, height: ay, borderColor: mur, borderWidth: 1.4 }); pg.drawLine({ start: { x: W - KN - 140, y }, end: { x: W - KN - 140, y: y - ay }, thickness: .8, color: mur });
  ab.forEach((l, i) => yaz(l, KN + 10, y - 24 - i * 21, 17, K)); yaz('Metraj ve fiyat dökümü', KN + 10, y - ay + 9, 9, F, gri);
  yaz('Ayaz Metraj', W - KN - 130, y - 20, 11, K); yaz(new Date(m.tarih).toLocaleDateString('tr-TR'), W - KN - 130, y - 35, 9, F, gri); y -= ay + 8;
  for (const d of m.dosyalar) paragraf(`Kaynak: ${d.ad}${d.blok ? `, ${d.blok} blok` : ''}${d.adet > 1 ? `, ×${d.adet} aynı blok` : ''}`, 8, F, gri);
  for (const q of m.sorular) paragraf(`Yanıt bekliyor: ${q}`, 9, F, kehr);
  baslik('Kalem özeti');
  const ok = [{ ad: 'Kalem', en: 158 }, { ad: 'Miktar', en: 74, sag: true }, { ad: 'Birim', en: 32 }, { ad: 'Birim fiyat', en: 78, sag: true }, { ad: 'Tutar', en: 92, sag: true }, { ad: 'Durum', en: W - 2 * KN - 434 }];
  const os = []; let gr = null;
  for (const k of m.kalemler) { if (k.grup !== gr) { gr = k.grup; os.push({ bant: gr }); } const t = k.durum === 'tamam'; os.push({ h: [k.ad, k.durum === 'belirsiz' && !k.miktar ? 'okunamadı' : mik(k.miktar, k.birim), k.birim, t ? nf.format(k.birimFiyat) + ' ₺' : '', t ? nf.format(k.tutar) + ' ₺' : '', kalemDurumu(k)], kisim: k.durum === 'belirsiz' }); }
  await tablo(ok, os, 8.5);
  if (m.toplam !== null) {
    const sat = [[toplamAdi(m), m.toplam]]; if (m.kdvTutari !== null) sat.push([`KDV %${nfa.format(m.kdvOrani)}`, m.kdvTutari], ['KDV dahil toplam', m.kdvliToplam]);
    for (const [a, v] of sat) { if (y < KN + 30) sayfa(); y -= 18; const s = nf.format(v) + ' ₺'; yaz(a, KN + 3, y, 12, K); yaz(s, W - KN - 3 - w(s, K, 12), y, 12, K); }
    y -= 8;
  } else paragraf('Henüz fiyat girilmedi.', 9.5, K, kehr);
  if (m.uyariliSayi) paragraf(`Toplamın içinde ${m.uyariliSayi} uyarılı satır var. Bunlarda projede yazan değer kullanıldı; listesi “Projede görülen hatalar” bölümünde.`, 9, F, kehr);
  if (m.disarida.length) paragraf('Toplama dahil olmayan kalemler', 9.5, K, kehr); for (const q of m.disarida) paragraf(q + '.', 9, F, kehr);
  if (m.kapsam) paragraf(`Kapsam. ${m.kapsam}`, 9, F, gri);
  if (m.dokum.length) {
    baslik('Kat ve eleman türü dökümü'); const ds = []; let kk = null;
    for (const r of m.dokum) { if (r.kalem !== kk) { kk = r.kalem; ds.push({ bant: r.kalemAd }); } ds.push({ h: [r.blok || '', r.kat || '', r.turAd, String(r.satir), r.belirsiz && !r.miktar ? 'okunamadı' : mik(r.miktar, r.birim) + ' ' + r.birim, [r.belirsiz && `${r.belirsiz} kayıt eksik, miktar kısmi`, r.uyarili && `${r.uyarili} uyarı`].filter(Boolean).join(', ')], kisim: r.belirsiz > 0 }); }
    await tablo([{ ad: 'Blok', en: 44 }, { ad: 'Kat', en: 120 }, { ad: 'Eleman türü', en: 100 }, { ad: 'Kayıt', en: 44, sag: true }, { ad: 'Miktar', en: 100, sag: true }, { ad: 'Not', en: W - 2 * KN - 408 }], ds);
  }
  if (m.kesinlesmeyen.length) { baslik('Ölçüsü eksik kayıtlar'); await tablo([{ ad: 'Kalem', en: 120 }, { ad: 'Yer', en: 120 }, { ad: 'Okunan miktar', en: 76, sag: true }, { ad: 'Neden', en: W - 2 * KN - 316 }], m.kesinlesmeyen.map((r) => ({ h: [r.kalemAd, r.yer, r.miktar === null ? 'okunamadı' : `${mik(r.miktar, r.birim)} ${r.birim}`, r.neden] }))); }
  if (m.uyarililar.length && !ayrintili) {
    const o = new Map(); for (const r of m.uyarililar) { const a = r.kalemAd + '|' + r.neden, q = o.get(a); if (q) q.push(r.yer); else o.set(a, [r.yer]); }
    baslik('Projede görülen hatalar'); await tablo([{ ad: 'Kalem', en: 110 }, { ad: 'Satır', en: 34, sag: true }, { ad: 'Yer', en: 140 }, { ad: 'Görülen', en: W - 2 * KN - 284 }], [...o].sort((a, b) => b[1].length - a[1].length).slice(0, 150).map(([a, l]) => { const i = a.indexOf('|'); return { h: [a.slice(0, i), String(l.length), l.slice(0, 2).join('; ') + (l.length > 2 ? ' ve diğerleri' : ''), a.slice(i + 1)] }; }), 7.5);
    paragraf('Uyarılı satırların ve bütün elemanların tam listesi Excel dosyasındadır.', 9, F, gri);
  } else if (m.uyarililar.length) { baslik('Projede görülen hatalar'); await tablo([{ ad: 'Kalem', en: 104 }, { ad: 'Yer', en: 104 }, { ad: 'Kullanılan', en: 70, sag: true }, { ad: 'Görülen', en: W - 2 * KN - 388 }, { ad: 'Diğer okumalar', en: 110 }], m.uyarililar.map((r) => ({ h: [r.kalemAd, r.yer, `${mik(r.miktar, r.birim)} ${r.birim}`, r.neden, r.secenek] })), 7.5); }
  if (m.uyarilar.length) { baslik('Okuma notları'); await tablo([{ ad: 'Seviye', en: 50 }, { ad: 'Uyarı', en: W - 2 * KN - 50 }], m.uyarilar.map((u) => ({ h: [{ hata: 'Hata', uyari: 'Uyarı', bilgi: 'Bilgi' }[u.seviye] || 'Uyarı', u.mesaj] }))); }
  if (m.satirlar.length && ayrintili) {
    baslik('Eleman listesi'); const es = []; let kk = null;
    for (const s of m.satirlar) { if (s.kalem !== kk) { kk = s.kalem; es.push({ bant: s.kalemAd }); } es.push({ h: [[s.blok, s.kat].filter(Boolean).join(' / '), s.ad, `${mik(s.miktar, s.birim)}${s.miktar === null ? '' : ' ' + s.birim}`, s.formul, s.durumAd], kisim: !s.kesin }); }
    await tablo([{ ad: 'Blok / kat', en: 92 }, { ad: 'Eleman', en: 60 }, { ad: 'Miktar', en: 74, sag: true }, { ad: 'Hesap', en: W - 2 * KN - 296 }, { ad: 'Durum', en: 70 }], es, 7.5);
  }
  if (m.yaklasik) {
    const q = m.yaklasik; sayfa(); paragraf(yaklasikBaslik(q), 15, K); y -= 4; paragraf(YAKLASIK_ETIKET, 11, K, kehr); paragraf('Miktarlar inşaat alanı oranıyla hesaplanmıştır. Genel toplama ve hiçbir tutara girmez.', 9, F, gri);
    if (q.neden) paragraf(q.neden, 9, F, kehr); for (const o of q.okunamayan) paragraf(`${o.blok} blok hesaplanamadı: ${o.neden}`, 9, F, kehr);
    for (const b of q.bloklar) {
      baslik(`${b.blok} blok`, 140); paragraf(`Alan ${nf.format(b.alan)} m², ${q.ref.blok} blok ${nf.format(q.ref.alan)} m², oran ${nfa.format(b.oran)}`, 9, F, gri); if (b.uyari) paragraf(b.uyari, 9, F, kehr); y -= 5;
      await tablo([{ ad: 'Kalem', en: 230 }, { ad: 'Yaklaşık miktar', en: 130, sag: true }, { ad: 'Durum', en: W - 2 * KN - 360 }], [...b.kalemler.map((k) => ({ h: [k.ad, yaklasikMiktar(k), k.alt ? 'Yaklaşık ve eksik' : 'Yaklaşık'], kisim: k.alt })), ...b.okunamayan.map((o) => ({ h: [o, 'okunamadı', 'Referans blokta yok'], kisim: true }))], 8.5);
    }
  }
  const hep = pdf.getPages(); hep.forEach((p, i) => { pg = p; const s = temiz(`Sayfa ${i + 1} / ${hep.length}`, F); yaz(s, W - KN - w(s, F, 8), 18, 8, F, gri); yaz(sar(m.ad, F, 8, 380, 1)[0], KN, 18, 8, F, gri); });
  ilerleme(.95); const b = await pdf.save(); ilerleme(1); return b;
}
