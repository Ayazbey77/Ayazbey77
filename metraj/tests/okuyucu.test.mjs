import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { projeOku, dosyaOku, birlestir, dosyaReddi, onayImza, katSirasi, katNorm, blokNorm, _sha256js } from '../js/core/okuyucu.js';
import { bosProje, gorunum, fiyatla, elemanSay, ortakSecenekler, ortakGirdi, sorunGruplari, yedekYaz, yedekOku } from '../js/ui/durum.js';
import { sayiOku } from '../js/ui/sayi.js';

const te = new TextEncoder();
const yazi = (s, x, y, h = 10) => `0\nTEXT\n8\n0\n10\n${x}\n20\n${y}\n40\n${h}\n1\n${s}\n`;
const kutu = (x, y, X, Y) => `0\nLWPOLYLINE\n8\n0\n70\n1\n10\n${x}\n20\n${y}\n10\n${X}\n20\n${y}\n10\n${X}\n20\n${Y}\n10\n${x}\n20\n${Y}\n`;
const dxf = (ic) => te.encode(`0\nSECTION\n2\nENTITIES\n${ic}0\nENDSEC\n0\nEOF\n`);
const statikDxf = (blok, ek = '') => dxf(kutu(0, 0, 1000, 1000) + yazi('ZEMİN KAT KALIP PLANI 1/50', 100, 100) + (blok ? yazi(`${blok} BLOK`, 1500, 100) : '') + ek);
const mimariDxf = (ek = '') => dxf(Array.from({ length: 25 }, (_, i) => yazi('SALON', i * 50, 0)).join('') + ek);
const satir = (o = {}) => ({ id: 'a', kalem: 'beton.kolon', ad: 'S1', tur: 'kolon', kat: 'ZEMİN KAT', miktar: 2, birim: 'm³', formul: '1×2', durum: 'kesin', kutu: [0, 0, 1, 1], ...o });
const okuyucu = (tur, id, kalemler, satirlar, ek = {}) => ({ id, ad: id, tur, kalemler, al: async () => () => ({ satirlar, uyarilar: [], eksikler: [], sayim: {}, katlar: [], bloklar: [], ...ek }) });
const ops = (satirlar, ek) => ({ okuyucular: [okuyucu('statik', 'beton', ['beton.kolon', 'beton.kiris', 'beton.perde'], satirlar, ek)] });
const oku = (ad, bytes, o) => projeOku([{ ad, bytes }], () => {}, o);

test('PDF, ZIP ve tanınmayan dosya açık bir mesajla reddedilir', () => {
  assert.match(dosyaReddi('a.pdf', te.encode('%PDF-1.7')), /PDF okunmaz/);
  assert.match(dosyaReddi('a.dwg', te.encode('%PDF-1.7')), /PDF okunmaz/);
  assert.match(dosyaReddi('a.dwg', te.encode('PK\u0003\u0004')), /ZIP/);
  assert.match(dosyaReddi('a.dwg', te.encode('merhaba')), /DWG veya DXF değil/);
  assert.match(dosyaReddi('a.dwg', new Uint8Array()), /boş/);
  assert.equal(dosyaReddi('a.dwg', te.encode('AC1032xxxx')), null);
  assert.equal(dosyaReddi('a.dxf', statikDxf('A')), null);
});

test('statik dosyada blok adı yazıdan bulunur, satır kimliği dosyaya özeldir', async () => {
  const r = await oku('x.dxf', statikDxf('C'), ops([satir()]));
  assert.equal(r.dosyalar[0].tur, 'statik'); assert.equal(r.dosyalar[0].blok, 'C'); assert.equal(r.satirlar[0].blok, 'C');
  assert.ok(r.satirlar[0].id.startsWith(r.dosyalar[0].anahtar + ':'));
  const f = await oku('D_BLOK_STATIK.dxf', statikDxf(null), ops([satir()])); assert.equal(f.dosyalar[0].blok, 'D');
});

test('taşıyıcı kalem çıkmazsa eksik, diğer kalem yalnız bilgi olur', async () => {
  const r = await oku('x.dxf', statikDxf('C'), ops([satir()]));
  assert.ok(r.eksikler.some((e) => e.kalem === 'beton.kiris')); assert.ok(!r.eksikler.some((e) => e.kalem === 'beton.perde'));
  assert.ok(r.uyarilar.some((u) => u.seviye === 'bilgi' && /Projede bulunamayan kalemler/.test(u.mesaj)));
});

test('hata veren okuyucu sessizce atlanmaz', async () => {
  const r = await oku('x.dxf', statikDxf('C'), { okuyucular: [{ id: 'b', ad: 'Beton', tur: 'statik', kalemler: ['beton.kolon'], al: async () => () => { throw new Error('patladı'); } }] });
  assert.ok(r.uyarilar.some((u) => u.seviye === 'hata' && /patladı/.test(u.mesaj))); assert.equal(r.eksikler[0].kalem, 'beton.kolon');
});

test('tanınmayan çizim hata ve toplam engeli üretir', async () => {
  const r = await oku('x.dxf', dxf(yazi('merhaba', 0, 0)), ops([]));
  assert.equal(r.dosyalar[0].tur, 'taninmadi'); assert.ok(r.eksikler.some((e) => e.kalem === 'dosya'));
});

test('küçük ev: tek oda yazısı veya plan başlığı yeter, tür elle seçilebilir, boş DXF anlatılır', async () => {
  const o = { okuyucular: [okuyucu('mimari', 'mimari', [], [])] };
  for (const t of ['SALON', 'ZEMİN KAT PLANI']) assert.equal((await oku('ev.dxf', dxf(yazi(t, 0, 0)), o)).dosyalar[0].tur, 'mimari', t);
  assert.equal((await oku('x.dxf', dxf(yazi('merhaba', 0, 0)), { ...o, tur: 'mimari' })).dosyalar[0].tur, 'mimari');
  assert.match((await oku('x.dxf', dxf(''), o)).dosyalar[0].uyarilar[0].mesaj, /hasarlı/);
});

test('mimari önce okunsa da temel satırları statikten ulaşır', async () => {
  const gelen = [], ek = { id: 'ek', ad: 'ek', tur: 'mimari', baglamli: true, kalemler: [], al: async () => (f, c) => { gelen.push(c.beton?.satirlar.length ?? 0); return { satirlar: [] }; } };
  const o = { okuyucular: [okuyucu('statik', 'beton', ['beton.temel'], [satir({ kalem: 'beton.temel', tur: 'temel' })]), ek] };
  const r = await projeOku([{ ad: 'm.dxf', bytes: mimariDxf() }, { ad: 's.dxf', bytes: statikDxf('C') }], () => {}, o); assert.deepEqual(gelen, [0, 1]); assert.equal(r.dosyalar.length, 2);
});

test('bozuk ve yinelenen satır belirsiz olur, kimlikler tekil kalır', async () => {
  const r = await oku('x.dxf', statikDxf('C'), ops([satir(), satir(), satir({ id: 'b', miktar: NaN }), satir({ id: 'c', durum: 'uyarili', neden: 'x' })]));
  assert.equal(new Set(r.satirlar.map((s) => s.id)).size, 4); assert.deepEqual(r.satirlar.map((s) => s.durum), ['kesin', 'belirsiz', 'belirsiz', 'uyarili']);
});

test('aynı dosya iki kez ve aynı blok iki dosyada: ikinci kez toplanmaz', async () => {
  const o = ops([satir()]), b = statikDxf('C');
  const r = await projeOku([{ ad: 'a.dxf', bytes: b.slice() }, { ad: 'b.dxf', bytes: b.slice() }], () => {}, o);
  assert.equal(r.satirlar.length, 1); assert.ok(r.uyarilar.some((u) => /kopyası/.test(u.mesaj)));
  const q = await projeOku([{ ad: 'a.dxf', bytes: statikDxf('C') }, { ad: 'b.dxf', bytes: statikDxf('C', yazi('x', 1, 1)) }], () => {}, o);
  assert.equal(q.satirlar.length, 1); assert.equal(q.cakismalar.length, 1); assert.ok(q.eksikler.some((e) => e.kilit && e.kalem === 'beton.kolon'));
  const w = await projeOku([{ ad: 'a.dxf', bytes: statikDxf('C') }, { ad: 'b.dxf', bytes: statikDxf('D') }], () => {}, o); assert.equal(w.satirlar.length, 2);
});

test('blok adedi: kopya pafta bir kez sayılır ve uyarılır, adet girilince çarpan', async () => {
  const D = (await oku('x.dxf', statikDxf('C'), ops([satir()]))).dosyalar[0]; D.kopyaPafta = 6; D.adet = null;
  let r = birlestir([D]); assert.equal(r.sorular.length, 0); assert.ok(r.uyarilar.some((u) => /6 pafta iki kez konmuş/.test(u.mesaj))); assert.equal(r.satirlar[0].miktar, 2);
  D.adet = 3; r = birlestir([D]); assert.equal(r.sorular.length, 0); assert.equal(r.satirlar[0].miktar, 6); assert.match(r.satirlar[0].formul, /×3 blok/); assert.equal(D.satirlar[0].miktar, 2);
});

test('onay yalnız imzası tutuyorsa uygulanır; düşen onay bildirilir', async () => {
  const D = (await oku('x.dxf', statikDxf('C'), ops([satir({ durum: 'belirsiz', neden: 'n', miktar: 5 })]))).dosyalar[0], s = D.satirlar[0];
  const o = { [s.id]: { miktar: 7, not: 'ölçtüm', tarih: 1, imza: onayImza(D.sha, s) } };
  let r = birlestir([D], o); assert.equal(r.satirlar[0].miktar, 7); assert.equal(r.satirlar[0].durum, 'onayli'); assert.equal(r.satirlar[0].asil.miktar, 5); assert.equal(r.dusenOnaylar.length, 0);
  s.miktar = 6; r = birlestir([D], o); assert.equal(r.satirlar[0].durum, 'belirsiz'); assert.deepEqual(r.dusenOnaylar, [s.id]);
  s.miktar = 5; r = birlestir([D], { [s.id]: { ...o[s.id], miktar: 0, yok: true } }); assert.equal(r.satirlar.length, 0); assert.equal(r.yoklar.length, 1);
});

test('grup kararı sıra numarasıyla uygulanır, seçeneksiz satır dışarıda kalır', async () => {
  const q = (n) => [{ etiket: `${n} adet`, miktar: n, formul: 'f' }, { etiket: `${n}+${n} adet`, miktar: 2 * n, formul: '(f)+f' }];
  const r = await oku('x.dxf', statikDxf('C'), ops([satir({ id: '1', durum: 'uyarili', neden: 'n', sorunGrubu: 'g', secenekler: q(2) }), satir({ id: '2', durum: 'belirsiz', neden: 'n', sorunGrubu: 'g', secenekler: q(3) }), satir({ id: '3', durum: 'belirsiz', neden: 'n', sorunGrubu: 'g', girdi: { etiket: 'Kalınlık', birim: 'cm', sabit: 0, carpan: 0.5, formul: '{d}×0,5' } })]));
  const [g] = [...sorunGruplari(r.satirlar).values()]; assert.equal(g.length, 3);
  const o = ortakSecenekler(g); assert.deepEqual(o.map((x) => [x.eslesen.length, x.etki.get('beton.kolon')]), [[2, 5], [2, 10]]);
  const k = ortakGirdi(g, 15); assert.equal(k.eslesen.length, 1); assert.equal(k.eslesen[0][1].miktar, 7.5); assert.equal(k.eslesen[0][1].formul, '15×0,5');
});

test('fiyat: uyarılı satır fiyatlanır, belirsiz kalem fiyatlanmaz, elle giriş eksiği giderir', async () => {
  const p = bosProje('x'); p.dosyalar = (await oku('x.dxf', statikDxf('C'), ops([satir({ durum: 'uyarili', neden: 'çelişki' }), satir({ id: 'k', kalem: 'beton.perde', tur: 'perde', durum: 'belirsiz', neden: 'yok', miktar: null })]))).dosyalar;
  p.fiyatlar = { 'beton.kolon': { deger: 100, tarih: 1 }, 'beton.perde': { deger: 9, tarih: 1 }, 'beton.kiris': { deger: 10, tarih: 1 } };
  let g = gorunum(p), h = fiyatla(p, g); assert.equal(h.toplam, 200); assert.equal(h.tam, false); assert.equal(h.kalemler.find((k) => k.id === 'beton.perde').tutar, null); assert.equal(h.uyarili, 1);
  const e = g.eksikler.find((x) => x.kalem === 'beton.kiris'); p.elle.push({ id: 'elle:1', kalem: 'beton.kiris', ad: 'E', miktar: 4, not: 'n', tarih: 1 }); p.cozum[e.id] = 'elle:1'; p.haric = ['beton.perde'];
  h = fiyatla(p, g = gorunum(p)); assert.ok(!g.eksikler.some((x) => x.kalem === 'beton.kiris')); assert.equal(h.kalemler.find((k) => k.id === 'beton.kiris').tutar, 40);
  p.elle = []; assert.ok(gorunum(p).eksikler.some((x) => x.kalem === 'beton.kiris'));
});

test('eksikler olmadan hesapla: kullanıcı kararı fiyatı açar, kaydı kalır, geri alınır', async () => {
  const p = bosProje('x'); p.dosyalar = (await oku('x.dxf', statikDxf('C'), ops([satir(), satir({ id: 'b', durum: 'belirsiz', neden: 'n', miktar: null })]))).dosyalar; p.fiyatlar = { 'beton.kolon': { deger: 10, tarih: 1 } };
  const k = () => { const g = gorunum(p), h = fiyatla(p, g); return [g, h.kalemler.find((x) => x.id === 'beton.kolon')]; };
  assert.equal(k()[1].tutar, null); p.eksiksiz = ['beton.kolon']; const [g, q] = k(); assert.equal(q.tutar, 20); assert.equal(q.eksiksiz, 1); assert.equal(g.yoklar.length, 1); assert.ok(g.uyarilar.some((u) => /hesaba katılmadı/.test(u.mesaj)));
  p.eksiksiz = []; assert.equal(k()[1].tutar, null);
});

test('yaklaşık metraj ayrı kalır; bloğun statik dosyası gelince kaybolur', async () => {
  const M = (await projeOku([{ ad: 'm.dxf', bytes: mimariDxf() }], () => {}, { okuyucular: [] })).dosyalar[0]; M.alanlar = [{ blok: 'A', alan: 200, katlar: [] }, { blok: 'C', alan: 100, katlar: [] }];
  const st = async (b) => (await oku(`${b}.dxf`, statikDxf(b), ops([satir()]))).dosyalar[0];
  const p = bosProje('x'); p.dosyalar = [await st('C'), M]; p.dosyalar[0].adet = 3; p.fiyatlar = { 'beton.kolon': { deger: 10, tarih: 1 } };
  let g = gorunum(p), h = fiyatla(p, g); assert.equal(g.yaklasik.ref.blok, 'C'); assert.deepEqual(g.yaklasik.bloklar.map((b) => [b.blok, b.kalemler[0].miktar]), [['A', 4]]);
  assert.equal(h.toplam, 60); assert.match(g.kapsam, /yalnız C blok/); assert.ok(!/fiyat|tutar/i.test(JSON.stringify(g.yaklasik.bloklar)));
  p.dosyalar.push(await st('A')); g = gorunum(p); assert.equal(g.yaklasik, null);
});

test('eleman sayımı yalnız demiri olan katı saymaz', () => {
  const s = [satir(), satir({ id: '2', kalem: 'kalip.kolon' }), satir({ id: '9', kalem: 'yalitim.suPerde', tur: 'perde' }), satir({ id: '8', kalem: 'esik', tur: 'kapi' }), satir({ id: '3', kalem: 'demir.ince', kat: 'TEMEL' }), satir({ id: '4', kalem: 'demir.ince' }), satir({ id: '5', kalem: 'demir.kalin' })];
  assert.deepEqual(elemanSay(s).map((e) => [e.kat, e.tur, e.n]), [['ZEMİN KAT', 'kolon', 1]]);
});

test('sayı okuma', () => {
  for (const [m, d] of [['1.500', 1500], ['1.500,50', 1500.5], ['1500,5', 1500.5], ['1500.50', 1500.5], ['1500', 1500], ['0,125', 0.125], ['0.125', 0.125], ['1.234.567,8', 1234567.8], [' 1 500 ₺', 1500], ['2,88', 2.88], ['12.5', 12.5]]) assert.deepEqual(sayiOku(m), { deger: d, hata: null }, m);
  for (const m of ['1,500', '1e3', '-5', 'abc', '1.50.0', '1,500.50', '12,3,4', '0', '..', '1.500.5']) { const r = sayiOku(m); assert.equal(r.deger, null, m); assert.ok(r.hata, m); }
  assert.deepEqual(sayiOku(''), { deger: null, hata: null });
});

test('yedek gidip gelir; yabancı alan ve kötü değer alınmaz', async () => {
  const p = bosProje('Proje'); p.dosyalar = (await oku('x.dxf', statikDxf('C'), ops([satir({ durum: 'uyarili', neden: 'n', secenekler: [{ etiket: 'e', miktar: 3, formul: 'f' }] })]))).dosyalar.map(({ cizim, ...d }) => d); p.fiyatlar = { 'beton.kolon': { deger: 5, tarih: 1 } };
  const [q] = yedekOku(yedekYaz([p])); assert.equal(fiyatla(q, gorunum(q)).toplam, 10); assert.equal(q.dosyalar[0].satirlar[0].secenekler[0].miktar, 3);
  const j = JSON.parse(yedekYaz([p])); j.projeler[0].zararli = 1; j.projeler[0].fiyatlar['beton.kolon'].deger = '5'; const [z] = yedekOku(JSON.stringify(j)); assert.equal(z.zararli, undefined); assert.deepEqual(z.fiyatlar, {});
  assert.throws(() => yedekOku('{'), /JSON/); assert.throws(() => yedekOku('{"a":1}'), /yedeği değil/);
});

test('durdurulan okuma AbortError verir; parmak izi ve sıralama doğru', async () => {
  await assert.rejects(dosyaOku({ ad: 'x.dxf', bytes: statikDxf('C') }, () => {}, { durdu: () => true }), { name: 'AbortError' });
  for (const n of [0, 3, 55, 56, 64, 1000]) { const b = new Uint8Array(n).fill(97); assert.equal(_sha256js(b), createHash('sha256').update(b).digest('hex')); }
  assert.deepEqual(['ÇATI KAT', '2.NORMAL KAT', 'TEMEL', 'BODRUM KAT', '2.BODRUM KAT', 'ZEMİN KAT'].sort((a, b) => katSirasi(a) - katSirasi(b)), ['TEMEL', '2.BODRUM KAT', 'BODRUM KAT', 'ZEMİN KAT', '2.NORMAL KAT', 'ÇATI KAT']);
  assert.deepEqual(['1.NORMAL KAT', '1. KAT', '2. NORMAL KAT', 'Bodrum Kat', '1. BODRUM KAT', '2.BODRUM', 'ZEMİN KATI', 'ÇATI', 'TEMEL', 'KULE'].map(katNorm), ['1. NORMAL KAT', '1. NORMAL KAT', '2. NORMAL KAT', 'BODRUM KAT', 'BODRUM KAT', '2. BODRUM KAT', 'ZEMİN KAT', 'ÇATI KATI', 'TEMEL', 'KULE']);
  assert.equal(blokNorm('c blok'), blokNorm('C'));
});

test('özet sayımı: iç ve dış kapı toplanır, birleşik döşeme ad sayısı kadar sayılır', () => {
  const t = { blok: 'X', kat: '1. KAT' };
  const r = elemanSay([{ ...t, kalem: 'dograma.icKapi', tur: 'kapi', ad: 'K1', birim: 'adet', miktar: 3 }, { ...t, kalem: 'dograma.disKapi', tur: 'kapi', ad: 'K3', birim: 'adet', miktar: 2 },
    { ...t, kalem: 'beton.doseme', tur: 'doseme', ad: 'D1, D2, D3', birim: 'm³', miktar: 4 }, { ...t, kalem: 'kalip.doseme', tur: 'doseme', ad: 'D1, D2, D3', birim: 'm²', miktar: 9 }]);
  assert.equal(r.find((e) => e.tur === 'kapi').n, 5); assert.equal(r.find((e) => e.tur === 'doseme').n, 3);
});
