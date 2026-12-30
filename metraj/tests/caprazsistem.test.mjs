/**
 * Yapı sistemleri: tekil/sürekli temel, asmolen döşeme, plak kalınlığı yazılı merdiven, perde donatısı.
 * Kabul: (a) gerçekle aynı, (b) 'uyarili' ve nedeni sistemi adıyla anıyor, (c) kalem kapalı ve nedeni sistemi adıyla anıyor. Sessiz yanlış hiçbir yazımda kabul edilmez.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { yapi, diz, dxfYaz, temelDegistir, asmolenYap } from './yardim/uretec.mjs';
import { statikOku, karsilastir } from './yardim/olc.mjs';

const bina = (o = {}) => ({ X: [0, 5, 9.5], Y: [0, 4, 8.5], cx: 0.4, cy: 0.4, bw: 0.25, bh: 0.5, d: 0.12, kot0: 0, dR: 0.5, tas: 0.5, katlar: [{ ad: 'ZEMİN KAT', on: 'Z', kot: 3 }], ...o });
const oku = async (y, k = 1) => { const r = await statikOku(dxfYaz(diz(y.sayfalar), { k })); return { r, k: karsilastir(r, y.gercek) }; };
/** izin: kabul edilen diğer doğru değerler (ölçü kuralı farkı) */
function kabul(k, id, sistem, izin = []) {
  const v = k.kalem.get(id); assert.ok(v, `${id}: satır da eksik de yok (sessiz kayıp)`);
  if (v.durum !== 'belirsiz' && [v.gercek, ...izin].some((g) => Math.abs(v.okunan - g) <= 0.005 * g)) return 'aynı';
  assert.notEqual(v.durum, 'kesin', `${id}: kesin ${v.okunan.toFixed(3)}, gerçek ${v.gercek.toFixed(3)}`);
  assert.ok(v.nedenler.some((n) => sistem.test(n)), `${id}: ${v.durum} ${v.okunan.toFixed(3)} (gerçek ${v.gercek.toFixed(3)}), neden sistemi söylemiyor: ${v.nedenler[0]}`);
  if (v.durum === 'belirsiz') { assert.equal(v.tutar, null); assert.equal(k.genelToplam, null); }
  return v.durum;
}
const yanBozulma = (k, liste) => { for (const id of liste) { const v = k.kalem.get(id); assert.ok(v.durum !== 'belirsiz' && Math.abs(v.sapma) <= 0.005, `${id}: ${v.durum} ${v.okunan} ≠ ${v.gercek} ${v.nedenler[0] || ''}`); } };
const UST = ['beton.kolon', 'kalip.kolon', 'beton.kiris', 'kalip.kiris', 'beton.doseme', 'kalip.doseme'];
const cm = (v) => Math.round(v * 100);

/* ---- tekil temel ---- */
const TEKIL = [
  ['T1 150/180/50', 'TEMEL UYGULAMA PLANI 1/50', (ad, a, b, h) => `${ad} ${cm(a)}/${cm(b)}/${cm(h)}`, (k) => `BK${String(k).padStart(2, '0')} (25/50)`],
  ['T1 (150x180x50)', 'TEKİL TEMEL PLANI', (ad, a, b, h) => `${ad} (${cm(a)}x${cm(b)}x${cm(h)})`, (k) => `BK${k} 25/50`],
  ['T1 (150/180) h=50', 'TEMEL KALIP PLANI 1/50', (ad, a, b, h) => `${ad} (${cm(a)}/${cm(b)}) h=${cm(h)}`, (k) => `BH${k} (25/50)`],
  ['T-1 1.50x1.80 H=0.50', 'TEMEL APLİKASYON PLANI', (ad, a, b, h) => `${ad.replace('T', 'T-')} ${a.toFixed(2)}x${b.toFixed(2)} H=${h.toFixed(2)}`, (k) => `BAĞ KİRİŞİ ${k} (25/50)`],
];
for (const [ad, baslik, etiket, bag] of TEKIL) test(`1) tekil temel ve bağ kirişi: ${ad}, "${baslik}"`, async () => {
  const b = bina(), y = yapi(b), { temas } = temelDegistir(y, b, { tur: 'tekil', baslik, etiket, bag, demir: true, tekTip: true }), { k } = await oku(y);
  // bağ kirişi ayrı kalemde (kiriş) verilirse temel miktarı onsuz da doğrudur; temas yüzü düşülmüş/düşülmemiş kabul
  const n = b.X.length * b.Y.length, t = /tekil|bağ kiriş|münferit/i; kabul(k, 'beton.temel', t, [n * 1.5 * 1.8 * 0.5]); kabul(k, 'kalip.temel', t, [n * 6.6 * 0.5, k.kalem.get('kalip.temel')?.gercek - temas]);
  kabul(k, 'demir.kalin', /T1|adet/i); // tip detayı × adet
  for (const id of UST) { const v = k.kalem.get(id); assert.ok(v && (v.durum !== 'kesin' || Math.abs(v.sapma) <= 0.005), `${id}: ${v?.durum} ${v?.okunan} ≠ ${v?.gercek}`); }
});

/* ---- sürekli temel ---- */
for (const [ad, baslik, etiket] of [['ST1 (100/40)', 'SÜREKLİ TEMEL PLANI 1/50', (a, g, _, h) => `${a} (${cm(g)}/${cm(h)})`], ['ST1 100x40', 'TEMEL UYGULAMA PLANI', (a, g, _, h) => `${a} ${cm(g)}x${cm(h)}`], ['SÜREKLİ TEMEL b=100 h=40', 'TEMEL PLANI', (a, g, _, h) => `SÜREKLİ TEMEL b=${cm(g)} h=${cm(h)}`]])
  test(`2) sürekli temel: ${ad}`, async () => { const b = bina(), y = yapi(b); temelDegistir(y, b, { tur: 'surekli', baslik, etiket }); const { k } = await oku(y); for (const id of ['beton.temel', 'kalip.temel']) kabul(k, id, /sürekli/i); yanBozulma(k, UST); });

/* ---- asmolen ---- */
const ASM = [['DZ01 / ASMOLEN h=32 / diş 12/32', (a) => [a, 'h=32cm', 'ASMOLEN 12/32']], ['DZ01 / d=32cm, not: ASMOLEN DÖŞEME', (a) => [a, 'd=32cm', null], 'ASMOLEN DÖŞEME DETAYI 7+25'], ['DZ01 h=32 (7+25)', (a) => [`${a} h=32 (7+25)`, null, null]], ['DZ01 / NERVÜRLÜ d=7+25', (a) => [a, 'd=7+25', 'NERVÜR 12/32']], ['DZ01 / d=7cm (yalnız plak), dişler çizili', (a) => [a, 'd=7cm', 'N12/32 a=52']]];
for (const [ad, st, not] of ASM) test(`3) asmolen döşeme: ${ad}`, async () => {
  const b = bina(), y = yapi(b), { doluBeton } = asmolenYap(y, b, st); if (not) y.sayfalar[0].sayfa.T(not, 4, 1, 0.2); const { k } = await oku(y), s = /asmolen|nerv|diş/i, v = k.kalem.get('beton.doseme');
  kabul(k, 'beton.doseme', s); assert.ok(!(v.durum === 'kesin' && Math.abs(v.okunan - doluBeton) < 0.02 * doluBeton), 'asmolen dolu döşeme sayıldı');
});

/* ---- merdiven ---- */
const kol = (yaz, dm = 0.15) => bina({ X: [0, 5, 11.5], pano: { '1,1': 'merdiven' }, kol: { n: 18, t: 0.3, g: 1.2, dm, yaz } });
for (const yaz of ['MERDİVEN PLAK KALINLIĞI 15 cm', 'PLAK d=15cm', 'd=15cm', 'h=15']) test(`4) merdiven, plak kalınlığı yazılı: "${yaz}"`, async () => {
  const b = kol(yaz), y = yapi(b), g = y.gercek, { k } = await oku(y), bir = (id) => g[id] * 17 / 18; // n ya da n-1 basamak kabulü
  for (const id of ['beton.merdiven', 'kalip.merdiven']) { const v = k.kalem.get(id); assert.notEqual(v?.durum, 'belirsiz', `${id}: ${v?.nedenler[0]}`); assert.ok([g[id], bir(id)].some((q) => Math.abs(v.okunan - q) <= 0.01 * q), `${id}: ${v.okunan} ≠ ${g[id]}`); }
  yanBozulma(k, UST);
});
test('4b) plak kalınlığı hiç yazmıyorsa beton kapalı ve tek sayı ister', async () => { const { r, k } = await oku(yapi(kol(null))), s = r.satirlar.find((q) => q.kalem === 'beton.merdiven'); assert.equal(s.miktar, null); assert.equal(s.girdi?.birim, 'cm'); assert.ok(Math.abs(s.girdi.sabit + s.girdi.carpan * 15 - 18 * 1.2 * 0.3 * (0.16667 / 2 + 0.15 * Math.hypot(0.16667, 0.3) / 0.3)) < 0.01); assert.equal(k.genelToplam, null); });

/* ---- bodrum perdesi ve çekirdek donatısı ---- */
test('5) bodrum perdesi ve çekirdek donatısı', async () => {
  const y = yapi(bina({ X: [0, 5, 9.5, 14], kot0: -3.2, katlar: [{ ad: 'BODRUM KAT', on: 'B', kot: 0, bodrum: true }, { ad: 'ZEMİN KAT', on: 'Z', kot: 3 }], cekirdek: '2,1', perdeBosluk: { w: 1, h: 0.6 }, perdeDonati: true })), { k } = await oku(y);
  for (const id of ['demir.ince', 'demir.kalin']) { const v = k.kalem.get(id); assert.notEqual(v.durum, 'belirsiz', `${id}: ${v.nedenler[0]}`); assert.ok(Math.abs(v.sapma) <= 0.005, `${id}: ${v.okunan} ≠ ${v.gercek}`); }
  yanBozulma(k, [...UST, 'beton.bodrumPerde', 'beton.perde']);
});
test('5c) yalnız bodrum perdesi donatısı', async () => { const { k } = await oku(yapi(bina({ X: [0, 5, 9.5, 14], kot0: -3.2, katlar: [{ ad: 'BODRUM KAT', on: 'B', kot: 0, bodrum: true }], perdeDonati: true }))); for (const id of ['demir.ince', 'demir.kalin']) { const v = k.kalem.get(id); assert.ok(v.durum !== 'belirsiz' && Math.abs(v.sapma) <= 0.005, `${id}: ${v.durum} ${v.okunan} ≠ ${v.gercek} ${v.nedenler[0] || ''}`); } });
test('5b) bir perdenin donatısı projede yoksa demir kapanır', async () => { const y = yapi(bina({ X: [0, 5, 9.5, 14], kot0: -3.2, katlar: [{ ad: 'BODRUM KAT', on: 'B', kot: 0, bodrum: true }], perdeDonati: true })), S = y.sayfalar.find((q) => q.ad === 'dusey').sayfa; const i = S.e.findIndex((e) => e.t === 'T' && /^PB03 /.test(e.s)); S.e.splice(i, 6); const { k } = await oku(y); assert.equal(k.kalem.get('demir.ince').tutar, null); });

/* ---- adsız döşeme ---- */
for (const [ad, re] of [['adı yok, d=12cm yazısı var', /^DZ02$/], ['adı da kalınlığı da yok', /^(DZ02|silinecek)$/]]) test(`6) döşeme alanının ${ad}: sessizce düşmez`, async () => {
  const y = yapi(bina()), S = y.sayfalar[0].sayfa, e = S.e.find((q) => q.t === 'T' && /^DZ02$/.test(q.s)), alt = S.e.find((q) => q.t === 'T' && /^d=/.test(q.s) && Math.abs(q.p[0][0] - e.p[0][0]) < 1e-6 && Math.abs(e.p[0][1] - q.p[0][1] - 0.22) < 1e-6); if (/silinecek/.test(re.source)) alt.s = 'silinecek'; S.e = S.e.filter((q) => !(q.t === 'T' && re.test(q.s)));
  const { k } = await oku(y); for (const id of ['beton.doseme', 'kalip.doseme']) { const v = k.kalem.get(id); assert.ok(v.durum !== 'kesin' || Math.abs(v.sapma) <= 0.005, `${id}: kesin ${v.okunan} ≠ ${v.gercek}`); if (v.durum === 'uyarili') assert.ok(Math.abs(v.sapma) <= 0.01 || v.nedenler.some((n) => /ad[ıi]|etiket/i.test(n)), v.nedenler[0]); }
});
