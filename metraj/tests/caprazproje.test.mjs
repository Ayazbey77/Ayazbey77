/**
 * Çapraz proje testi: kullanıcının projesinden bağımsız, uydurma ve çözümü elle bilinen projeler (yardim/uretec.mjs).
 * Kural: kesin kalem gerçekten en çok %0,5 sapar; çelişki 'uyarili' olur; projede olmayan değer 'belirsiz' kalır ve genel toplamı kapatır; hiçbir eleman sessizce kaybolmaz.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { yapi, mimari, diz, dxfYaz } from './yardim/uretec.mjs';
import { statikOku, karsilastir, ihlaller } from './yardim/olc.mjs';
import { parseDxf, flatten } from '../js/core/dxf.js';

const Z = { ad: 'ZEMİN KAT', on: 'Z', kot: 3 }, N1 = { ad: '1.NORMAL KAT', on: '1', kot: 6 }, N2 = { ad: '2.NORMAL KAT', on: '2', kot: 9 };
const bina = (o = {}) => ({ X: [0, 5, 9.5], Y: [0, 4, 8.5], cx: 0.4, cy: 0.4, bw: 0.25, bh: 0.5, d: 0.12, kot0: 0, dR: 0.5, tas: 0.5, katlar: [Z], ...o });
const pafta = (y, ad) => y.sayfalar.find((s) => s.ad === ad).sayfa;
const yazi = (S, re) => S.e.find((e) => e.t === 'T' && re.test(e.s));
const oku = async (y, dizim, dxf) => { const r = await statikOku(dxfYaz(diz(y.sayfalar, dizim), dxf)); return { r, k: karsilastir(r, y.gercek) }; };
const BETON = ['beton.kolon', 'beton.kiris', 'beton.doseme', 'beton.temel', 'kalip.kolon', 'kalip.kiris', 'kalip.doseme', 'kalip.temel'], DEMIR = ['demir.ince', 'demir.kalin'];
/** Verilen kalemler okunmuş (kesin/uyarılı), fiyatlanmış ve gerçekle aynı olmalı */
function dogru(k, kalemler, durumlar = ['kesin']) {
  assert.deepEqual(ihlaller(k), []);
  for (const id of kalemler) { const v = k.kalem.get(id); assert.ok(v, `${id} hiç yok`); assert.ok(durumlar.includes(v.durum), `${id} ${v.durum}: ${v.nedenler[0]}`); assert.ok(Math.abs(v.sapma) <= 0.005, `${id}: ${v.okunan} ≠ ${v.gercek}`); assert.ok(v.tutar > 0, id); }
}
const kapali = (k, id) => { const v = k.kalem.get(id); assert.ok(v && v.durum === 'belirsiz' && v.tutar === null, `${id}: ${v?.durum}, okunan ${v?.okunan}, gerçek ${v?.gercek}`); assert.equal(k.genelToplam, null); };
const sayimAyni = (r, y) => { for (const t of ['kolon', 'perde', 'bodrumPerde', 'kiris', 'doseme', 'temel']) assert.equal(r.sayim[t] || 0, y.sayim[t], `${t} sayısı`); };

/* ---------------------------------------------------------------- sağlam projeler */
test('üreteç: elle hesaplanan kolon ve radye', () => {
  const g = yapi(bina()).gercek;
  assert.ok(Math.abs(g['beton.kolon'] - 9 * 0.16 * 3) < 1e-9); assert.ok(Math.abs(g['beton.temel'] - 10.9 * 9.9 * 0.5) < 1e-9);
  // döşeme + kiriş + kolon başı = dış sınır alanı × d (kolon taşmaları dahil)
  assert.ok(Math.abs(g['beton.doseme'] - (4.75 + 4.25) * (3.75 + 4.25) * 0.12 + 16 * 0.075 ** 2 * 0.12 - 0.25 * (3 * 8.7 + 3 * 7.7) * 0.12) < 1e-9);
});
test('a) Sta4CAD benzeri, 2 kat', async () => { const y = yapi(bina({ katlar: [Z, N1] })), { r, k } = await oku(y); dogru(k, [...BETON, ...DEMIR]); sayimAyni(r, y); assert.ok(k.genelToplam > 0); });
test('b) aynı yapı: santimetre, başka katman adları, eski DXF (windows-1254)', async () => {
  const y = yapi(bina({ katlar: [Z, N1] }), { cap: '%%c', dolgu: 'ÿÿÿ', katman: { KOLON: 'S-COL', KIRIS: 'S-BEAM', YAZI: 'TEXT1', DONATI: 'ST-REBAR', CIZGI: '0', PERDE: 'S-WALL', AXIS: 'GRID AXIS', OLCU: 'DIMS', CERCEVE: 'FRAME' } });
  const { r, k } = await oku(y, {}, { k: 100, surum: 'AC1015' }); dogru(k, [...BETON, ...DEMIR]); sayimAyni(r, y);
});
test('b2) milimetre çizim', async () => { const y = yapi(bina()), { k } = await oku(y, {}, { k: 1000 }); dogru(k, [...BETON, ...DEMIR]); });
const ide = { on1: { ...Z, on: '1' }, on2: { ...N1, on: '2' } };
test('c) ideCAD/ProtaStructure yazımı: "K101 25/50", "S101 30/60", "D101 h=12"', async () => { const y = yapi(bina({ cx: 0.3, cy: 0.6, bw: 0.25, katlar: [ide.on1, ide.on2] }), { olcu: 'ciplak', doseme: 'tek', cap: '%%c' }), { r, k } = await oku(y, {}, { k: 100 }); dogru(k, [...BETON, ...DEMIR]); sayimAyni(r, y); });
test('c2) kiriş/kolon ölçüsü ayrı yazıda', async () => { const y = yapi(bina({ katlar: [ide.on1, ide.on2] }), { olcu: 'ayri', doseme: 'tek' }), { r, k } = await oku(y); dogru(k, [...BETON, ...DEMIR]); sayimAyni(r, y); });
test('d) paftalar blok, kalıp planı 90° dönük yerleştirilmiş', async () => { const y = yapi(bina({ katlar: [Z, N1] })), { r, k } = await oku(y, { blok: true, dik: ['kalip1'] }); dogru(k, BETON); sayimAyni(r, y); });
test('d2) dönük kiriş açılım paftası: okunamıyorsa iki demir kalemi de kapanır', async () => { const { k } = await oku(yapi(bina({ katlar: [Z, N1] })), { dik: ['kiris0'] }); assert.deepEqual(ihlaller(k), []); });
test('d3) bütün paftalar blok olarak iki kez konmuş: ikiye katlanmaz ya da sorulur', async () => {
  const { dosyaOku, birlestir } = await import('../js/core/okuyucu.js'), { hesapla } = await import('../js/core/hesap.js'), { FIYAT } = await import('./yardim/olc.mjs');
  const y = yapi(bina()), a = diz(y.sayfalar, { blok: true }), D = await dosyaOku({ ad: 'kopya.dxf', bytes: dxfYaz([...a, ...a.map((q) => ({ ...q, y: q.y + 200 }))]) }), P = birlestir([D]);
  assert.equal(hesapla(P.satirlar, FIYAT, { eksikler: P.eksikler, sorular: P.sorular }).genelToplam, null); // kopya mı, ikinci blok mu sorusu yanıtsız
  const kiris = P.satirlar.filter((s) => s.kalem === 'beton.kiris' && s.durum !== 'belirsiz').reduce((t, s) => t + s.miktar, 0); assert.ok(kiris <= y.gercek['beton.kiris'] * 1.005, `kiriş ${kiris} > ${y.gercek['beton.kiris']}`);
});
test('e) bodrum perdeleri (boşluklu), L çekirdek, galeri boşluğu', async () => {
  const y = yapi(bina({ X: [0, 5, 9.5, 14], kot0: -3.2, katlar: [{ ad: 'BODRUM KAT', on: 'B', kot: 0, bodrum: true }, Z], pano: { '1,0': 'galeri' }, cekirdek: '2,1', perdeBosluk: { w: 1, h: 0.6 } })), { r, k } = await oku(y);
  dogru(k, [...BETON, 'beton.perde', 'kalip.perde', 'beton.bodrumPerde', 'kalip.bodrumPerde']); sayimAyni(r, y); kapali(k, 'demir.ince'); // perde donatısı projede hiç gösterilmedi
});
test('e2) konsol döşeme ve galeri', async () => { const y = yapi(bina({ konsol: 1.2, pano: { '1,1': 'galeri' } })), { r, k } = await oku(y); dogru(k, BETON); sayimAyni(r, y); });
test('e3) merdiven: kalınlığı hiçbir yerde yazmıyorsa merdiven betonu uydurulmaz', async () => { const y = yapi(bina({ pano: { '1,1': 'merdiven' } })), { k } = await oku(y); dogru(k, BETON); kapali(k, 'beton.merdiven'); });

/* ---------------------------------------------------------------- hatalı projeler */
test('f1) kesit planda yok, açılımda (25/50) yazıyor: açılımdan okunur', async () => { const { k } = await oku(yapi(bina({ olcusuz: ['KZ03'] }))); dogru(k, ['beton.kiris', 'kalip.kiris', 'beton.doseme', 'kalip.kolon'], ['kesin', 'uyarili']); });
test('f2) kesit hiçbir yerde yok: uydurulmaz', async () => { const { k } = await oku(yapi(bina({ olcusuz: ['KZ03'], detayOlcusuz: true }))); assert.deepEqual(ihlaller(k), []); kapali(k, 'beton.kiris'); });
for (const [ad, s] of [['"ZEMİN KAT"', {}], ['"1. KAT"', { baslik: (_, t) => ({ kalip: '1. KAT KALIP PLANI 1/50', kolon: '1. KAT KOLON APLİKASYON PLANI', kiris: '1. KAT KİRİŞ AÇILIMLARI', temel: 'RADYE TEMEL UYGULAMA PLANI 1/50', dusey: 'KOLON DÜŞEY AÇILIMLARI' })[t] }]])
  test(`f3) kiriş boyu planda 460, açılımda 490 (${ad}): uyarılı ve fiyatlı`, async () => {
    const { r, k } = await oku(yapi(bina({ acilimHata: { KZ03: 30 } }), s)), z = r.satirlar.find((q) => q.kalem === 'beton.kiris' && q.ad === 'KZ03');
    assert.equal(z.durum, 'uyarili', `${z.durum}: ${z.neden}`); assert.match(z.neden, /4,90|490/); assert.ok([4.6, 4.9].some((L) => Math.abs(z.miktar - 0.25 * 0.38 * L) < 0.003), `miktar ${z.miktar}`); assert.ok(k.kalem.get('beton.kiris').tutar > 0);
  });
test('f4) l=-4 yazılmış, çubuk ve kenar ölçüsü çizili: ölçülen boyla uyarılı', async () => { const { r, k } = await oku(yapi(bina({ boyHata: { KZ02: -4 } }))); assert.ok(r.satirlar.some((s) => s.kalem === 'demir.ince' && s.durum === 'uyarili' && /-4/.test(s.neden))); dogru(k, DEMIR, ['kesin', 'uyarili']); });
test('f5) ara katın kalıp planı yok, diğer paftaları var', async () => { const y = yapi(bina({ katlar: [Z, N1, N2] })); y.sayfalar = y.sayfalar.filter((s) => s.ad !== 'kalip1'); const { k } = await oku(y); assert.deepEqual(ihlaller(k), []); for (const id of ['beton.kiris', 'beton.doseme', 'kalip.doseme', 'demir.ince']) kapali(k, id); });
test('f6) ara katın hiçbir paftası yok (ad sırası ve düşey açılım söylüyor)', async () => { const y = yapi(bina({ katlar: [Z, N1, N2] })); y.sayfalar = y.sayfalar.filter((s) => !/1$/.test(s.ad)); const { k } = await oku(y); assert.deepEqual(ihlaller(k), []); });
test('f7) kiriş açılımı veya temel paftası yok: iki demir kalemi de kapanır', async () => { for (const p of ['kiris0', 'temel']) { const y = yapi(bina()); y.sayfalar = y.sayfalar.filter((s) => s.ad !== p); const { k } = await oku(y); assert.deepEqual(ihlaller(k), [], p); } });
test('f8) aynı kat planı patlatılmış kopya olarak iki kez çizilmiş', async () => { const y = yapi(bina({ katlar: [Z, N1] })); y.sayfalar.push({ ad: 'kopya', sayfa: pafta(y, 'kalip1') }); const { k } = await oku(y); assert.deepEqual(ihlaller(k), []); });
test('f9) "1.2.3. NORMAL KAT" tek pafta: üç kat sayılır ya da kapanır', async () => {
  const s = { baslik: (kt, t) => ({ kalip: `${kt === N1.ad ? '1.2.3. NORMAL KAT' : kt} KALIP PLANI 1/50`, kolon: `${kt} KOLON APLİKASYON PLANI`, kiris: `${kt} KİRİŞ AÇILIMLARI`, temel: 'RADYE TEMEL UYGULAMA PLANI', dusey: 'KOLON DÜŞEY AÇILIMLARI' })[t] };
  const y = yapi(bina({ katlar: [Z, N1] }), s), z = yapi(bina()).gercek; for (const id of BETON) if (!/temel/.test(id)) y.gercek[id] = z[id] + 3 * (y.gercek[id] - z[id]);
  const { k } = await oku(y); assert.deepEqual(ihlaller(k).filter((q) => !/^demir/.test(q)), []);
});

/* ---------------------------------------------------------------- sessiz kayıp */
test('s1) dairesel kolon sessizce kaybolmaz', async () => { const y = yapi(bina()), S = pafta(y, 'kalip0'), c = S.e.filter((e) => e.l === 'KOLON')[4], [a, , b] = c.p; S.e.splice(S.e.indexOf(c), 1); S.C((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, 0.2, 'KOLON'); yazi(S, /^SZ05/).s = 'SZ05 (%%c40)'; y.gercek['beton.kolon'] += (Math.PI * 0.04 - 0.16) * 3; const { k } = await oku(y); assert.deepEqual(ihlaller(k).filter((q) => q.startsWith('beton.kolon')), []); });
test('s2) eğik yerleştirilmiş kolon sessizce kaybolmaz', async () => { const y = yapi(bina()), c = pafta(y, 'kalip0').e.filter((e) => e.l === 'KOLON')[8], m = [(c.p[0][0] + c.p[2][0]) / 2, (c.p[0][1] + c.p[2][1]) / 2], C = Math.cos(0.5), Q = Math.sin(0.5); c.p = c.p.map(([x, z]) => [m[0] + (x - m[0]) * C - (z - m[1]) * Q, m[1] + (x - m[0]) * Q + (z - m[1]) * C]); const { k } = await oku(y); assert.deepEqual(ihlaller(k).filter((q) => q.startsWith('beton.kolon')), []); });
test('s3) tek kirişin yazımı farklı ("KZ04 25/50")', async () => { const y = yapi(bina()); yazi(pafta(y, 'kalip0'), /^KZ04 /).s = 'KZ04 25/50'; const { k } = await oku(y); dogru(k, ['beton.kiris', 'kalip.kiris'], ['kesin', 'uyarili']); });
test('s4) çizgisi var, adı yazılmamış kiriş: açılımda KZ04 var', async () => { const y = yapi(bina()), S = pafta(y, 'kalip0'); S.e = S.e.filter((e) => !(e.t === 'T' && /^KZ04/.test(e.s))); const { k } = await oku(y); assert.deepEqual(ihlaller(k), []); });
test('s5) çap işareti Φ (U+03A6) ve ∅ (U+2205) okunur', async () => { for (const cap of ['Φ', '∅']) { const { k } = await oku(yapi(bina(), { cap })); dogru(k, DEMIR); } });
test('s6) kapalı katmandaki kiriş: kalem kapanır', async () => { const y = yapi(bina()); pafta(y, 'kalip0').e.filter((e) => e.l === 'KIRIS').slice(0, 2).forEach((e) => { e.l = 'KAPALI'; }); const { k } = await oku(y, {}, { kapaliKatman: ['KAPALI'] }); kapali(k, 'beton.kiris'); kapali(k, 'beton.doseme'); });

test('s7) aynı dosyada iki ayrı blok (temelleriyle)', async () => { const a = yapi(bina()), b = yapi(bina({ X: [0, 6, 11] })), g = { ...a.gercek }; for (const k in b.gercek) g[k] += b.gercek[k]; const { k } = await oku({ sayfalar: [...a.sayfalar, ...b.sayfalar], gercek: g }); assert.deepEqual(ihlaller(k), []); });
test('s8) plandaki çizgi ve yazılar üst üste iki kez (başlık dahil): ikiye katlanmaz', async () => { const y = yapi(bina()), S = pafta(y, 'kalip0'); S.e.push(...S.e.slice()); const { k } = await oku(y); for (const id of ['beton.kolon', 'beton.kiris', 'beton.doseme', 'kalip.doseme', 'demir.ince']) assert.ok(k.kalem.get(id).okunan <= y.gercek[id] * 1.005, `${id}: ${k.kalem.get(id).okunan} > ${y.gercek[id]}`); });
test('u1) döşeme donatısı 99 adet yazılmış, 20 cm aralık 5 m\'ye sığmaz: uyarısız geçmez', async () => { const y = yapi(bina()), e = yazi(pafta(y, 'kalip0'), /8\/20 l=/); e.s = e.s.replace(/^\d+/, '99'); const { r } = await oku(y); const z = r.satirlar.find((s) => /^99/.test(s.yazi || '')); assert.equal(z?.durum, 'uyarili'); });
test('u2) döşeme kalınlığı 1 cm yazılmış: uyarısız geçmez', async () => { const y = yapi(bina()); yazi(pafta(y, 'kalip0'), /^d=/).s = 'd=1cm'; const { k } = await oku(y); assert.notEqual(k.kalem.get('beton.doseme').durum, 'kesin'); });
test('u3) kiriş planda 25/60, kendi açılımında 25/50: açılım değeriyle uyarılı', async () => { const y = yapi(bina()); yazi(pafta(y, 'kalip0'), /^KZ03/).s = 'KZ03 (25/60)'; const { k } = await oku(y); dogru(k, ['beton.kiris', 'kalip.kiris'], ['uyarili']); });
test('rastgele) 25 uydurma bina: hiçbir kalem uyarısız yanlış değil', async () => {
  let s = 12345; const R = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648, sec = (...a) => a[(R() * a.length) | 0], aks = (n) => { const o = [0]; while (o.length <= n) o.push(+(o.at(-1) + 3 + Math.round(R() * 70) / 20).toFixed(2)); return o; };
  for (let i = 0; i < 25; i++) {
    const bod = R() < 0.4, katlar = bod ? [{ ad: 'BODRUM KAT', on: 'B', kot: 0, bodrum: true }] : []; katlar.push({ ad: 'ZEMİN KAT', on: 'Z', kot: sec(3, 3.2, 3.5) }); if (R() < 0.5) katlar.push({ ad: '1.NORMAL KAT', on: '1', kot: +(katlar.at(-1).kot + sec(2.9, 3)).toFixed(2) });
    const b = bina({ X: aks(sec(2, 3, 4)), Y: aks(sec(2, 3)), cx: sec(0.3, 0.4, 0.5, 0.6), cy: sec(0.3, 0.4, 0.6), bw: sec(0.25, 0.3), bh: sec(0.5, 0.6, 0.7), d: sec(0.12, 0.15, 0.2), kot0: bod ? -3 : 0, dR: sec(0.4, 0.5, 0.8), katlar, pano: R() < 0.3 ? { '1,1': 'galeri' } : {} }), k = sec(1, 100, 1000);
    const y = yapi(b, { olcu: sec('parantez', 'ayri'), doseme: sec('iki', 'tek'), cap: sec('ƒ', '%%c') }), { r, k: c } = await oku(y, {}, { k }); assert.deepEqual(ihlaller(c), [], `bina ${i}`); sayimAyni(r, y); dogru(c, BETON);
  }
});

/* ---------------------------------------------------------------- mimari */
const VAR = existsSync(new URL('../js/mimari/mimari.js', import.meta.url)), M = VAR ? {} : { skip: 'js/mimari/mimari.js henüz yok' };
const ev = (o = {}) => ({ dy: 4, td: 0.2, ti: 0.1, H: 3, d: 0.12, hk: 2.2, kot0: 0, dkapi: 1, kapi: [0.9, 0.8], pencere: [{ w: 1.8, h: 1.5 }, { w: 1.5, h: 1.5 }, { w: 0.6, h: 0.6 }],
  odalar: [{ ad: 'SALON', w: 5, zemin: 'PARKE', duvar: 'BOYA' }, { ad: 'YATAK ODASI', w: 3.5, zemin: 'PARKE', duvar: 'BOYA' }, { ad: 'BANYO', w: 2, zemin: 'SERAMİK', duvar: 'SERAMİK' }], ...o });
const mimOku = async (y, dxf, dizim) => { delete y.gercek.esik; // ek.js kalemi, caprazuctanuca'da denenir
  const { mimariOku } = await import('../js/mimari/mimari.js'), r = await mimariOku(flatten(parseDxf(dxfYaz(diz(y.sayfalar, dizim), dxf)), { dedupe: false })); return { r, k: karsilastir(r, y.gercek) }; };
const MKALEM = ['zemin.parke', 'zemin.seramik', 'sap', 'siva.tavan', 'boya.tavan', 'siva.duvar', 'boya.duvar', 'duvar.seramik', 'supurgelik', 'dograma.pencere', 'dograma.icKapi', 'dograma.disKapi'];
const BITISIK = { ara: 0.2 }, KU = ['kesin', 'uyarili'];
test('g) üç odalı mimari plan, santimetre; kesit paftası bitişik', M, async () => { const { r, k } = await mimOku(mimari(ev()), { k: 100 }, BITISIK); dogru(k, MKALEM, KU); assert.deepEqual([r.sayim.mahal, r.sayim.kapi, r.sayim.pencere], [3, 3, 3]); });
test('g1) kesit paftası plandan 5 m uzakta: yükseklik yine okunur', M, async () => { const { k } = await mimOku(mimari(ev()), { k: 100 }); for (const id of ['siva.duvar', 'boya.duvar', 'duvar.seramik']) assert.notEqual(k.kalem.get(id)?.durum, 'belirsiz', k.kalem.get(id)?.nedenler[0]); });
test('g2) "1.2.3. NORMAL KAT PLANI": alanlar üç katla çarpılır', M, async () => { const y = mimari(ev({ planlar: ['1.2.3. NORMAL KAT PLANI'] })); for (const id in y.gercek) y.gercek[id] *= 3; const { k } = await mimOku(y, { k: 100 }, BITISIK); dogru(k, ['zemin.parke', 'zemin.seramik', 'sap', 'siva.tavan', 'boya.tavan', 'dograma.pencere', 'dograma.icKapi'], KU); });
test('g3) iç ve dış duvar alanı (orta çizgi boyu × net yükseklik - boşluk), en çok %3 sapma', M, async () => { const { k } = await mimOku(mimari(ev()), { k: 100 }, BITISIK); for (const id of ['duvar.ic', 'duvar.dis']) assert.ok(Math.abs(k.kalem.get(id).sapma) < 0.03, `${id}: ${k.kalem.get(id).okunan} ≠ ${k.kalem.get(id).gercek}`); });
test('g4) aynı plan cm, mm ve m birimiyle aynı sonucu verir', M, async () => { const y = () => mimari(ev()), a = (await mimOku(y(), { k: 100 }, BITISIK)).k.kalem; for (const b of [1000, 1]) { const c = (await mimOku(y(), { k: b }, BITISIK)).k.kalem; for (const [id, v] of a) assert.ok(Math.abs((c.get(id)?.okunan ?? 0) - v.okunan) <= 0.005 * v.okunan, `${id}: k=100 ${v.okunan}, k=${b} ${c.get(id)?.okunan}`); } });
test('h) metre, başka yazım, bir odanın alanı yazmıyor: kaplaması yazılı oda sessizce kaybolmaz', M, async () => {
  const e = ev(); e.odalar[1].alanYaz = false; const { k } = await mimOku(mimari(e, { alan: (a) => `A=${a.toFixed(2)} m2`, zemin: 'ZEMİN KAPLAMA :', duvar: 'DUVAR KAPLAMA :', tavan: 'TAVAN KAPLAMA :', katman: { DUVAR: 'A-WALL', KAPI: 'A-DOOR', PENCERE: 'A-GLAZ' } }), { k: 1 }, BITISIK); assert.deepEqual(ihlaller(k), []);
});
test('h2) yazılı alan çizimle çelişiyor (20 yerine 26 m²): uyarısız geçmez', M, async () => { const e = ev(); e.odalar[0].alanYaz = 26; const { k } = await mimOku(mimari(e), { k: 100 }, BITISIK); for (const id of ['zemin.parke', 'sap', 'boya.tavan']) assert.notEqual(k.kalem.get(id)?.durum, 'kesin', id); });
test('h3) alan yazımları: "20 m²", "S:20.00m2", "20.00 m%%178"', M, async () => { for (const alan of [(a) => `${a} m²`, (a) => `S:${a.toFixed(2)}m2`, (a) => `${a.toFixed(2)} m%%178`]) { const { k } = await mimOku(mimari(ev(), { alan }), { k: 100 }, BITISIK); dogru({ kalem: new Map([['zemin.parke', k.kalem.get('zemin.parke')]]) }, ['zemin.parke'], KU); } });
test('h4) duvar kâğıdı yazan oda boya sayılmaz', M, async () => { const e = ev(); e.odalar[1].duvar = 'DUVAR KAĞIDI'; const { r } = await mimOku(mimari(e), { k: 100 }, BITISIK); assert.ok(!r.satirlar.some((s) => s.kalem === 'boya.duvar' && /YATAK/.test(s.ad) && s.durum === 'kesin')); assert.ok(r.uyarilar.some((u) => /KAĞIDI/.test(u.mesaj)) || r.satirlar.some((s) => /KAĞIDI/.test(s.neden || '')), 'uyarı yok'); });
test('m) az odalı küçük ev de dosya olarak kabul edilir', M, async () => { const { dosyaOku } = await import('../js/core/okuyucu.js'), D = await dosyaOku({ ad: 'ev.dxf', bytes: dxfYaz(diz(mimari(ev()).sayfalar), { k: 100 }) }); assert.equal(D.tur, 'mimari', D.uyarilar[0]?.mesaj); });
