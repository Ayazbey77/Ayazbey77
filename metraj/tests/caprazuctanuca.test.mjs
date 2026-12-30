/** Mimari ek kalemler (ek.js) ve uçtan uca: statik + mimari dosya -> projeOku -> hesapla -> xlsx/pdf. Gerçek değerler üreteçten. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { yapi, mimari, diz, dxfYaz } from './yardim/uretec.mjs';
import { karsilastir, FIYAT } from './yardim/olc.mjs';
import { projeOku } from '../js/core/okuyucu.js';
import { hesapla } from '../js/core/hesap.js';
import { belgeModeli, xlsxYaz, pdfYaz } from '../js/core/disari.js';

const bina = (o = {}) => ({ X: [0, 5, 10.7], Y: [0, 4.4], cx: 0.4, cy: 0.4, bw: 0.25, bh: 0.5, d: 0.12, kot0: 0, dR: 0.5, tas: 0.5, katlar: [{ ad: 'ZEMİN KAT', on: 'Z', kot: 3 }, { ad: '1.NORMAL KAT', on: '1', kot: 6 }], ...o });
const ev = (o = {}) => ({ dy: 4, td: 0.2, ti: 0.1, H: 3, d: 0.12, hk: 2.2, kot0: 0, dkapi: 1, kapi: [0.9, 0.8], parapet: 0.9, cati: { tasma: 0.5, egim: 33 }, notlar: ['GROBETON (10 CM)', 'RADYE TEMEL', 'DIŞ CEPHE BOYASI', 'MANTOLAMA'], pencere: [{ w: 1.8, h: 1.5 }, { w: 1.5, h: 1.5 }, { w: 0.6, h: 0.6 }], planlar: ['ZEMİN KAT PLANI', '1. NORMAL KAT PLANI'],
  odalar: [{ ad: 'SALON', w: 5, zemin: 'PARKE', duvar: 'BOYA' }, { ad: 'YATAK ODASI', w: 3.5, zemin: 'PARKE', duvar: 'BOYA' }, { ad: 'BANYO', w: 2, zemin: 'SERAMİK', duvar: 'SERAMİK' }], ...o });
const dosya = (ad, y, k) => ({ ad, bytes: dxfYaz(diz(y.sayfalar, { ara: 0.2 }), { k }) });
const kabul = (k, id, pay = 0.005) => { const v = k.kalem.get(id); assert.ok(v, `${id}: satır da eksik de yok`); assert.notEqual(v.durum, 'belirsiz', `${id}: ${v.nedenler[0]}`); assert.ok(Math.abs(v.sapma) <= pay, `${id}: ${v.durum} ${v.okunan.toFixed(3)} ≠ ${v.gercek.toFixed(3)} (${v.nedenler[0] || ''})`); };
const mim = async (m, st, k = 100) => { const y = mimari(m, st), P = await projeOku([dosya('m.dxf', y, k)], undefined, { cizimli: false }); return { y, P, k: karsilastir(P, y.gercek) }; };

/* ---- ek kalemler ---- */
for (const [ad, k] of [['santimetre', 100], ['metre', 1]]) {
  test(`denizlik, eşik (${ad})`, async () => { const { k: c } = await mim(ev(), {}, k); for (const id of ['denizlik', 'esik']) kabul(c, id); });
  test(`eğimli çatı alanı ve oluk (${ad})`, async () => { const { k: c } = await mim(ev(), {}, k); kabul(c, 'cati.ortu', 0.01); kabul(c, 'cati.oluk', 0.01); });
}
test('balkon korkuluğu: dışa açık üç kenar', async () => { const { k } = await mim(ev({ balkon: { w: 3, h: 1.2 } })); kabul(k, 'korkuluk', 0.03); });
test('basamak ve merdiven korkuluğu', async () => { const { k } = await mim(ev({ basamak: { n: 15, g: 0.3, w: 1.2 } })); kabul(k, 'basamak', 0.01); kabul(k, 'korkuluk', 0.01); });
test('grobeton kalınlığı yazılı, temel alanı yok: uydurulmaz', async () => { const { P } = await mim(ev()), l = P.satirlar.filter((s) => s.kalem === 'beton.grobeton'); assert.ok(l.length); assert.ok(l.every((s) => s.durum === 'belirsiz' && s.neden)); });
test('çatı eğimi yazmıyorsa çatı örtüsü kapanır', async () => { const y = mimari(ev()); const S = y.sayfalar.find((q) => q.ad === 'cati').sayfa; S.e = S.e.filter((e) => !/EĞİM/.test(e.s || '')); const P = await projeOku([dosya('m.dxf', y, 100)], undefined, { cizimli: false }), l = P.satirlar.filter((s) => s.kalem === 'cati.ortu'); assert.ok(l.length && l.every((s) => s.durum === 'belirsiz')); });

test('az yazılı çatı planı (8 yazı) sessizce atlanmaz', async () => { const y = mimari(ev()); const S = y.sayfalar.find((q) => q.ad === 'cati').sayfa; S.e = S.e.filter((e) => !/PROJE|PAFTA NO|TARİH|ONAY|ÇİZEN/.test(e.s || '')).filter((e, i, l) => !(/OLUĞU/.test(e.s || '') && l.slice(0, i).filter((q) => /OLUĞU/.test(q.s || '')).length > 1)); const P = await projeOku([dosya('m.dxf', y, 100)], undefined, { cizimli: false }); assert.ok(P.satirlar.some((s) => s.kalem === 'cati.ortu') || P.eksikler.some((q) => q.kalem === 'cati.ortu')); });
test('projede hiç olmayan iş (asma tavan, ıslak hacim yalıtımı) genel toplamı kapatmaz', async () => { const { P } = await mim(ev()), e = hesapla(P.satirlar, FIYAT, P).engeller.map((q) => q.id); assert.ok(!e.includes('tavan.asma') && !e.includes('yalitim.suIslak'), e.join(', ')); });

/* ---- uçtan uca ---- */
let bellek; const tum = () => (bellek ??= (async () => {
  const s = yapi(bina()), m = mimari(ev()), g = { ...s.gercek }; for (const id in m.gercek) g[id] = (g[id] || 0) + m.gercek[id];
  const Rw = 10.7 + 0.4 + 1, Rd = 4.4 + 0.4 + 1; g['beton.grobeton'] = Rw * Rd * 0.1;
  const P = await projeOku([dosya('statik.dxf', s, 1), dosya('mimari.dxf', m, 100)], undefined, { cizimli: false }); return { P, g, s, k: karsilastir(P, g) };
})());
test('uçtan uca: iki dosya tek projede birleşir, statik kalemler birebir', async () => { const { P, k, s } = await tum(); assert.deepEqual(P.dosyalar.map((d) => d.tur), ['statik', 'mimari']); for (const id in s.gercek) if (s.gercek[id]) kabul(k, id); assert.equal(P.sayim.kolon, s.sayim.kolon); assert.equal(P.sayim.kiris, s.sayim.kiris); });
test('uçtan uca: grobeton statik radye alanıyla', async () => { const { k } = await tum(); kabul(k, 'beton.grobeton'); });
test('uçtan uca: mimari kalemler', async () => { const { k } = await tum(); for (const id of ['zemin.parke', 'zemin.seramik', 'sap', 'siva.tavan', 'boya.tavan', 'siva.duvar', 'boya.duvar', 'duvar.seramik', 'supurgelik', 'dograma.pencere', 'dograma.icKapi', 'dograma.disKapi']) kabul(k, id); });
test('uçtan uca: dosya sırası sonucu değiştirmez', async () => { const { P } = await tum(), s = yapi(bina()), m = mimari(ev()), Q = await projeOku([dosya('mimari.dxf', m, 100), dosya('statik.dxf', s, 1)], undefined, { cizimli: false }); const t = (p) => hesapla(p.satirlar, FIYAT, p).kalemler.map((q) => [q.id, q.miktar, q.durum]); assert.deepEqual(t(Q), t(P)); });

function ac(b) { const d = new DataView(b.buffer, b.byteOffset), o = {}, t = new TextDecoder(); let i = 0; while (d.getUint32(i, true) === 0x04034b50) { const n = d.getUint16(i + 26, true), e = d.getUint16(i + 28, true), z = d.getUint32(i + 18, true); o[t.decode(b.subarray(i + 30, i + 30 + n))] = t.decode(b.subarray(i + 30 + n + e, i + 30 + n + e + z)); i += 30 + n + e + z; } return o; }
const belge = async (P, ad) => { const { bosProje, gorunum, fiyatla } = await import('../js/ui/durum.js'), p = bosProje(ad); p.dosyalar = P.dosyalar; let n = 0; p.fiyatlar = Object.fromEntries(Object.keys(FIYAT).map((id) => [id, { deger: 101.37 + 13 * n++ }])); const g = gorunum(p), h = fiyatla(p, g); return { p, h, m: belgeModeli({ ad: p.ad, dosyalar: p.dosyalar }, g, h) }; };
test('uçtan uca: xlsx satırları, formülleri ve toplamı hesapla() ile aynı', async () => {
  const { P } = await tum(), { p, h, m } = await belge(P, 'Çapraz deneme'), f = Object.fromEntries(Object.entries(p.fiyatlar).map(([a, b]) => [a, b.deger])), H = hesapla(P.satirlar, f, { eksikler: P.eksikler, sorular: P.sorular });
  assert.deepEqual(h.kalemler.map((k) => [k.id, k.miktar, k.tutar]), H.kalemler.map((k) => [k.id, k.miktar, k.tutar])); assert.equal(Math.round(h.toplam * 100), Math.round(H.araToplam * 100)); assert.equal(h.tam, H.genelToplam !== null);
  const x = ac(xlsxYaz(m))['xl/worksheets/sheet1.xml'], hucre = new Map([...x.matchAll(/<c r="([A-Z]+\d+)"[^>]*>(?:<f>([^<]*)<\/f>)?<v>([^<]*)<\/v>/g)].map((q) => [q[1], { f: q[2], v: Number(q[3]) }]));
  let top = 0, say = 0; for (const [a, c] of hucre) { const q = /^ROUND\(C(\d+)\*F\1,2\)$/.exec(c.f || ''); if (!q) continue; const v = Math.round(hucre.get('C' + q[1]).v * hucre.get('F' + q[1]).v * 100 + 1e-6) / 100; assert.ok(Math.abs(v - c.v) < 0.011, `${a}: ${v} ≠ ${c.v}`); top += c.v; say++; }
  assert.equal(say, H.kalemler.filter((k) => k.tutar !== null).length); const T = [...hucre.values()].find((c) => /^SUM/.test(c.f || '')); assert.ok(Math.abs(T.v - top) < 0.01 && Math.abs(T.v - h.toplam) < 0.01);
});
let pdfVar = true; try { execFileSync('pdftotext', ['-v'], { stdio: 'ignore' }); } catch { pdfVar = false; }
test('uçtan uca: pdf metnindeki toplam ve tutarlar hesapla() ile aynı', pdfVar ? {} : { skip: 'pdftotext yok' }, async () => {
  const { P } = await tum(), { h, m } = await belge(P, 'Deneme'), V = new URL('../vendor/', import.meta.url); globalThis.self ??= globalThis; await import(new URL('pdf-lib/fontkit.umd.min.js', V)); const PDFLib = await import(new URL('pdf-lib/pdf-lib.esm.min.js', V));
  const b = await pdfYaz(m, { PDFLib, fontkit: globalThis.fontkit, duz: readFileSync(new URL('fonts/DejaVuSansCondensed.ttf', V)), kalin: readFileSync(new URL('fonts/DejaVuSansCondensed-Bold.ttf', V)) }), d = mkdtempSync(join(tmpdir(), 'pdf-'));
  try { writeFileSync(join(d, 'a.pdf'), b); const t = execFileSync('pdftotext', ['-layout', join(d, 'a.pdf'), '-']).toString(), n = (v) => new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v); assert.ok(t.includes(n(h.toplam)), `toplam ${n(h.toplam)} PDF'te yok`); for (const k of h.kalemler) if (k.tutar !== null) assert.ok(t.includes(n(k.tutar)), `${k.id} ${n(k.tutar)}`); } finally { rmSync(d, { recursive: true }); }
});
