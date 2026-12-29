import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { belgeModeli, xlsxYaz, pdfYaz, dosyaAdi } from '../js/core/disari.js';
import { bosProje, gorunum, fiyatla } from '../js/ui/durum.js';

const satir = (id, kalem, o = {}) => ({ id: `k:${id}`, dosya: 'k', kalem, ad: id, tur: 'kolon', kat: 'ZEMİN KAT', blok: null, miktar: 2, birim: kalem.startsWith('kalip') ? 'm²' : 'm³', formul: '(1+1)×1', durum: 'kesin', kutu: null, ...o });
const GIZLI = 987654.25;
function kur() {
  const p = bosProje('=2+2 <Şantiye & Ğ>');
  p.dosyalar = [{ anahtar: 'k', sha: 's', ad: 'a.dwg', tur: 'statik', blok: 'C', adet: 1, satirlar: [satir('S1', 'beton.kolon'), satir('S2', 'beton.kolon', { miktar: 1.333, durum: 'uyarili', neden: 'çelişki', secenekler: [{ etiket: 'diğer', miktar: 9, formul: 'x' }] }), satir('=CMD()', 'kalip.kolon', { miktar: 5 }), satir('P1', 'beton.perde', { durum: 'belirsiz', miktar: null, neden: 'yazmıyor' }), satir('P2', 'beton.perde'), satir('D1', 'beton.doseme')], uyarilar: [{ seviye: 'uyari', mesaj: 'not' }], eksikler: [], sayim: {}, katlar: [], bloklar: [], alanlar: [{ blok: 'C', alan: 100 }, { blok: 'A', alan: 150 }] }];
  p.fiyatlar = { 'beton.kolon': { deger: 1500.5 }, 'kalip.kolon': { deger: 100 }, 'beton.perde': { deger: GIZLI }, 'beton.doseme': { deger: GIZLI } }; p.haric = ['beton.doseme']; p.kdv = 20;
  const g = gorunum(p), h = fiyatla(p, g); return { p, h, m: belgeModeli({ ad: p.ad, dosyalar: p.dosyalar }, g, h) };
}
function ac(b) { const d = new DataView(b.buffer), o = {}, t = new TextDecoder(); let i = 0; while (d.getUint32(i, true) === 0x04034b50) { const n = d.getUint16(i + 26, true), z = d.getUint32(i + 18, true); o[t.decode(b.subarray(i + 30, i + 30 + n))] = t.decode(b.subarray(i + 30 + n, i + 30 + n + z)); i += 30 + n + z; } return o; }

test('eksik ve hariç kalemin fiyatı hiçbir yere yazılmaz', () => {
  const { m } = kur(), hepsi = Object.values(ac(xlsxYaz(m))).join('\n');
  assert.ok(!hepsi.includes('987654')); assert.ok(!JSON.stringify(m).includes('987654'));
});
test('toplam ekranla aynı, tutarlar gerçek formül', () => {
  const { m, h } = kur(), x = ac(xlsxYaz(m))['xl/worksheets/sheet1.xml'];
  assert.equal(m.toplam, h.toplam); assert.equal(m.toplam, Math.round(m.kalemler.reduce((t, k) => t + (k.tutar || 0), 0) * 100) / 100); assert.equal(m.kdvliToplam, h.kdvliToplam);
  assert.match(x, /<f>ROUND\(C\d+\*F\d+,2\)<\/f><v>4996\.67<\/v>/); assert.match(x, /<f>SUM\(G\d+,G\d+\)<\/f><v>5496\.67<\/v>/);
});
test('eşittirle başlayan yazı formül olmaz, özel karakterler kaçırılır', () => {
  const f = ac(xlsxYaz(kur().m)), x = Object.values(f).join('\n'); assert.ok(!/<f>=|<f>CMD|<f>2\+2/.test(x)); assert.ok(x.includes('>=CMD()</t>')); assert.ok(x.includes('=2+2 &lt;Şantiye &amp; Ğ&gt;'));
});
test('hatalar, eksikler ve yaklaşık metraj ayrı sayfalarda', () => {
  const { m } = kur(), f = ac(xlsxYaz(m)); for (const ad of ['Özet', 'Kat dökümü', 'Eleman listesi', 'Eksik ölçüler', 'Projede görülen hatalar', 'Yaklaşık metraj']) assert.ok(f['xl/workbook.xml'].includes(`name="${ad}"`), ad);
  assert.equal(m.uyarililar.length, 1); assert.match(m.uyarililar[0].secenek, /diğer: 9,00 m³/); assert.ok(!/<f>|₺/.test(f['xl/worksheets/sheet6.xml'])); assert.match(f['xl/worksheets/sheet6.xml'], /Yaklaşık, statik proje yok, fiyat verilmez/);
});
test('dosya adı güvenli', () => assert.match(dosyaAdi('a/b:c*"d', 'pdf'), /^Ayaz Metraj - a b c d - \d{4}-\d\d-\d\d\.pdf$/));
test('PDF üretilir, fontta olmayan karakter hata vermez', async () => {
  const V = new URL('../vendor/', import.meta.url); globalThis.self ??= globalThis; await import(new URL('pdf-lib/fontkit.umd.min.js', V)); const PDFLib = await import(new URL('pdf-lib/pdf-lib.esm.min.js', V)), { m } = kur(); m.ad += ' 漢 😀';
  const b = await pdfYaz(m, { PDFLib, fontkit: globalThis.fontkit, duz: readFileSync(new URL('fonts/DejaVuSansCondensed.ttf', V)), kalin: readFileSync(new URL('fonts/DejaVuSansCondensed-Bold.ttf', V)) });
  assert.equal(String.fromCharCode(...b.slice(0, 5)), '%PDF-'); assert.ok((await PDFLib.PDFDocument.load(b)).getPageCount() >= 2);
});
