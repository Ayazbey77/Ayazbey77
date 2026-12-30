/** Mimari okuyucu: küçük, uydurma çizimler. Elle bilinen sonuçlar. */
import test from 'node:test';
import assert from 'node:assert/strict';
import { mimariOku, formulHesapla } from '../js/mimari/mimari.js';
import { katlariCoz, ALAN_RE } from '../js/mimari/pafta.js';
import { sade } from '../js/mimari/ortak.js';
import { KALEM } from '../js/core/kalemler.js';

/** İki odalı ev (cm): SALON 500×400, ODA 300×400; dış duvar 20, iç duvar 10. o: { alan, duvar, kisa: iç duvar boşlukları, k: ölçek, blok, y: kayma, katlar, kesit } */
function ev(o = {}) {
  const prims = [], inserts = [], k = o.k ?? 1, Y = o.y ?? 0, X = o.x ?? 0, t = (v) => v * k;
  const L = (x1, y1, x2, y2, layer = 'DUVAR') => prims.push({ t: 'L', layer, x1: t(x1 + X), y1: t(y1 + Y), x2: t(x2 + X), y2: t(y2 + Y), src: '' });
  const T = (s, x, y, h = 12, layer = 'YAZI', rot = 0) => prims.push({ t: 'T', layer, x: t(x + X), y: t(y + Y), s, h: t(h), rot, src: '' });
  const R = (a, b, c, d, layer) => prims.push({ t: 'P', layer, pts: [[a, b], [c, b], [c, d], [a, d]].map(([p, q]) => [t(p + X), t(q + Y)]), bulges: null, closed: true, src: '' });
  const D = (x, y1, y2) => prims.push({ t: 'D', layer: 'OLCU', val: t(y2 - y1), text: '', x1: t(x + X), y1: t(y1 + Y), x2: t(x + X), y2: t(y2 + Y), rot: 90, src: '' });
  // plan paftası 0..1600 × 0..1200, yapı 400..1250 × 400..840 (iç 420..920 | 930..1230 × 420..820)
  R(0, 0, 1600, 1200, 'CERCEVE'); T(o.baslik ?? 'ZEMİN KAT PLANI', 700, 60, 30);
  if (o.blok) T(`${o.blok} BLOK`, 700, 1000, 40);
  const [ax, ay, bx, by] = [400, 400, 1250, 840];
  L(ax, ay, 600, ay); L(700, ay, bx, ay); L(ax, by, 600, by); L(750, by, bx, by); L(ax, ay, ax, by); L(bx, ay, bx, by);
  L(420, 420, 600, 420); L(700, 420, 920, 420); L(420, 820, 600, 820); L(750, 820, 920, 820); L(420, 420, 420, 820);
  L(930, 420, 1230, 420); L(930, 820, 1230, 820); L(1230, 420, 1230, 820);
  for (const x of [920, 930]) { L(x, 420, x, 500); L(x, 590, x, 820); }
  L(920, 500, 930, 500); L(920, 590, 930, 590); L(600, 400, 600, 420); L(700, 400, 700, 420); L(600, 820, 600, 840); L(750, 820, 750, 840);
  const yay = (x, y, r, a0, s, tx, ty, ux, uy) => { prims.push({ t: 'A', layer: 'KAPI', x: t(x + X), y: t(y + Y), r: t(r), a0, a1: a0 + 90, src: '' }); L(x, y, x + ux * r, y + uy * r, 'KAPI'); T(s, tx, ty, 8); };
  yay(930, 500, 90, 0, 'K1 90/210', 945, 515, 1, 0); yay(600, 420, 100, 0, 'K2 100/220', 615, 435, 0, 1);
  for (const y of [820, 830, 840]) L(600, y, 750, y, 'PENCERE'); T('P1 150/120', 640, 850, 8); T('H=1.00', 640, 800, 8);
  const oda = (ad, x, alan, dos, duv, tav) => { T(ad, x, 700, 15); if (alan) T(alan, x, 675); if (dos) T(`DÖŞ.KAP.=${dos}`, x, 655, 8); if (duv) T(`DUV.KAP.=${duv}`, x, 640, 8); if (tav) T(`TAV.KAP.=${tav}`, x, 625, 8); };
  oda('SALON', 500, o.alan === undefined ? 'A:20.00 m²' : o.alan, 'PARKE', o.duvar ?? 'BADANA', 'BADANA'); oda('BANYO', 1000, 'A:12.00 m²', 'SERAMİK', 'SERAMİK', 'BADANA');
  T('+0.00', 550, 450, 10);
  if (o.kesit !== false) { // kesit paftası bitişik: 1600..3000
    const kot = (v) => 300 + v * 100; R(1600, 0, 3000, 1200, 'CERCEVE'); T('A-A KESİTİ 1/50', 2200, 60, 30);
    [[0, 'ZEMİN KAT DÖŞEME ÜSTÜ KOTU'], [3, '1. KAT DÖŞEME ÜSTÜ KOTU']].forEach(([v, ad]) => { T(`${v ? '+' : '±'}${v.toFixed(2)}`, 1650, kot(v) + 10, 10); T(ad, 1660, kot(v) - 5, 10); L(1640, kot(v), 1700, kot(v), 'KOT'); });
    D(2600, kot(3) - (o.olcuD ?? 15), kot(3)); D(2600, kot(0), kot(3) - (o.olcuD ?? 15)); D(2700, kot(0), kot(3)); D(2700, kot(0) - (o.olcuD ?? 15), kot(0)); D(2750, kot(0), kot(3));
    T(`${o.yaziD ?? 15} CM. B.A. DÖŞEME`, 2300, kot(3) - 40, 8); T('5 CM. ŞAP', 2300, kot(3) - 30, 8); T('2 CM. TAVAN SIVASI', 2300, kot(3) - 50, 8); T('3cm. İÇ SIVA', 2300, kot(1), 8);
  }
  return { prims, inserts };
}
const birlestir = (...l) => ({ prims: l.flatMap((f) => f.prims), inserts: [] });
const bul = (r, kalem, ad) => r.satirlar.find((s) => s.kalem === kalem && s.ad.startsWith(ad));
const yakin = (a, b, e = 0.02) => assert.ok(Math.abs(a - b) <= e, `${a} ≠ ${b}`);

function sozlesme(r) {
  const id = new Set();
  for (const s of r.satirlar) {
    assert.ok(!id.has(s.id), `aynı id: ${s.id}`); id.add(s.id);
    assert.equal(s.birim, KALEM.get(s.kalem)?.birim, s.kalem); assert.ok(s.kutu.length === 4 && s.kutu.every(Number.isFinite), s.id);
    assert.ok(['kesin', 'uyarili', 'belirsiz'].includes(s.durum)); if (s.durum !== 'kesin') assert.ok(s.neden, s.id); if (s.durum === 'belirsiz') assert.equal(s.miktar, null); else assert.ok(s.miktar > 0, s.id);
    if (s.miktar !== null) { assert.doesNotMatch(s.formul.replace(/\[[^\]]*\]/g, ''), /\./); yakin(formulHesapla(s.formul), s.miktar, 1e-3); }
    for (const q of s.secenekler || []) if (!q.yok) yakin(formulHesapla(q.formul), q.miktar, 1e-3);
  }
}

test('formül: virgül, çarpı, parantez ve köşeli açıklama', () => { yakin(formulHesapla('(18,00-1,00)×(3,00-0,15)-(2×0,90×2,10+1,50×1,20) [not]'), 17 * 2.85 - (2 * 0.9 * 2.1 + 1.8), 1e-9); assert.throws(() => formulHesapla('3,0×')); });
test('kat başlıkları', () => {
  assert.deepEqual(katlariCoz('ZEMİN KAT PLANI Ölçek:1/50').katlar, ['ZEMİN KAT']); assert.deepEqual(katlariCoz('1.KAT PLANI').katlar, ['1. KAT']); assert.equal(katlariCoz('1.2.3. NORMAL KAT PLANI').katlar.length, 3); assert.equal(katlariCoz('1-4. KAT PLANI').katlar.length, 4);
  assert.ok(katlariCoz('NORMAL KAT PLANI').kacKat); assert.ok(katlariCoz('ÇATI PLANI').cati); for (const s of ['VAZİYET PLANI', 'ZEMİN KAT KALIP PLANI', 'A-A KESİTİ', 'MERD. PLANI']) assert.equal(katlariCoz(s), null, s);
});
test('alan yazımları', () => { for (const [s, v] of [['A:4.25 m²', '4.25'], ['20 m²', '20'], ['S:20.00m2', '20.00'], ['12,50 M2', '12,50'], ['A12.00 m²', '12.00']]) assert.equal(ALAN_RE.exec(sade(s))?.[1], v, s); for (const s of ['150 M', 'BRÜT ALAN: 45,00 m²', '5 cm']) assert.equal(ALAN_RE.exec(sade(s)), null, s); });

test('iki odalı ev: alan, çevre, yükseklik; her satır sözleşmeye uyar', () => {
  const r = mimariOku(ev()); sozlesme(r); assert.deepEqual(r.sayim, { mahal: 2, kapi: 2, pencere: 1 }); assert.deepEqual(r.katlar, ['ZEMİN KAT']);
  const H = 2.85, s = bul(r, 'siva.duvar', 'SALON'), b = bul(r, 'duvar.seramik', 'BANYO');
  yakin(s.miktar, 18 * H - (0.9 * 2.1 + 1 * 2.2 + 1.5 * 1.2)); assert.equal(s.durum, 'kesin'); // her boşluk bir kez düşülür
  yakin(b.miktar, 14 * H - 0.9 * 2.1); yakin(bul(r, 'boya.duvar', 'SALON').miktar, s.miktar); yakin(bul(r, 'supurgelik', 'SALON').miktar, 18 - 1.9);
  assert.equal(bul(r, 'zemin.parke', 'SALON').miktar, 20); assert.equal(bul(r, 'zemin.seramik', 'BANYO').miktar, 12); yakin(r.satirlar.filter((q) => q.kalem === 'sap').reduce((t, q) => t + q.miktar, 0), 32);
  assert.ok(!bul(r, 'boya.duvar', 'BANYO') && !bul(r, 'supurgelik', 'BANYO'), 'seramik duvarda boya ve süpürgelik olmaz');
  yakin(bul(r, 'dograma.pencere', 'P1').miktar, 1.8); assert.equal(r.satirlar.filter((q) => q.kalem === 'dograma.icKapi').length, 1); assert.equal(r.satirlar.filter((q) => q.kalem === 'dograma.disKapi').length, 1);
  // duvar: orta çizgi boyu × net yükseklik - boşluk
  yakin(r.satirlar.filter((q) => q.kalem === 'duvar.dis').reduce((t, q) => t + q.miktar, 0), 2 * (8.3 + 4.2) * H - 2.2 - 1.8, 0.4); yakin(r.satirlar.filter((q) => q.kalem === 'duvar.ic').reduce((t, q) => t + q.miktar, 0), 4 * H - 1.89, 0.3);
  const p = r.planlar[0]; assert.equal(p.kat, 'ZEMİN KAT'); yakin(p.disAlan, 8.5 * 4.4, 0.4); yakin(p.disCevre, 25.8, 0.2); assert.equal(p.netYuk, 2.85);
});
test('çizim birimi sonucu değiştirmez; konumlar çizim biriminde döner', () => {
  const a = mimariOku(ev()); for (const k of [10, 0.01]) { const c = mimariOku(ev({ k })); assert.equal(c.satirlar.length, a.satirlar.length); a.satirlar.forEach((s, i) => { assert.equal(c.satirlar[i].id, s.id); yakin(c.satirlar[i].miktar, s.miktar, 0.005 * s.miktar); assert.equal(c.satirlar[i].durum, s.durum, s.id); }); const s = bul(c, 'sap', 'SALON'); yakin(s.kutu[0] / k, bul(a, 'sap', 'SALON').kutu[0], 0.5); assert.equal(c.planlar[0].birim, k); }
});
test('yazılı alan çizimle çelişiyor: yazı kullanılır, uyarılı, ölçülen alan seçenek', () => {
  const r = mimariOku(ev({ alan: 'A:26.00 m²' })); sozlesme(r);
  for (const k of ['zemin.parke', 'sap', 'siva.tavan', 'boya.tavan']) { const s = bul(r, k, 'SALON'); assert.equal(s.miktar, 26); assert.equal(s.durum, 'uyarili'); yakin(s.secenekler[0].miktar, 20, 0.05); assert.ok(s.sorunGrubu); }
  assert.equal(new Set(['zemin.parke', 'sap', 'siva.tavan', 'boya.tavan'].map((k) => bul(r, k, 'SALON').sorunGrubu)).size, 1, 'tek karar hepsini çözer'); assert.equal(bul(r, 'sap', 'BANYO').durum, 'kesin');
});
test('alanı yazılmamış mahal çizimden ölçülür ve her kalemde uyarılı yer alır', () => { const r = mimariOku(ev({ alan: '' })); sozlesme(r); for (const k of ['zemin.parke', 'sap', 'siva.tavan', 'boya.tavan', 'boya.duvar']) { const s = bul(r, k, 'SALON'); assert.equal(s.durum, 'uyarili', k); if (k !== 'boya.duvar') yakin(s.miktar, 20, 0.05); } });
test('tanınmayan duvar kaplaması boya sayılmaz, uyarı verilir', () => { const r = mimariOku(ev({ duvar: 'AHŞAP PANEL' })); sozlesme(r); assert.ok(!bul(r, 'boya.duvar', 'SALON')); assert.ok(bul(r, 'siva.duvar', 'SALON')); assert.ok(r.uyarilar.some((u) => /AHŞAP PANEL/.test(u.mesaj))); });
test('döşeme kalınlığı kesitte çelişiyor: yazı kullanılır, tek karar bütün duvarları çözer', () => {
  const r = mimariOku(ev({ yaziD: 12, olcuD: 15 })); sozlesme(r); const l = r.satirlar.filter((s) => /^(siva|boya)\.duvar|^duvar\./.test(s.kalem)); assert.ok(l.length >= 5);
  for (const s of l) { assert.equal(s.durum, 'uyarili'); assert.match(s.neden, /kesit yazısı 12 cm, ölçü çizgisi 15 cm/); assert.match(s.secenekler[0].etiket, /2,85/); } assert.equal(new Set(l.map((s) => s.sorunGrubu)).size, 1); yakin(bul(r, 'siva.duvar', 'BANYO').miktar, 14 * 2.88 - 1.89);
});
test('kesit yok: alanlar kesin kalır, duvar yüksekliği uydurulmaz ve tek ölçü istenir', () => { const r = mimariOku(ev({ kesit: false })); sozlesme(r); assert.equal(bul(r, 'zemin.parke', 'SALON').durum, 'kesin'); const s = bul(r, 'siva.duvar', 'SALON'); assert.equal(s.durum, 'belirsiz'); yakin(s.girdi.sabit + s.girdi.carpan * 2.85, 18 * 2.85 - 5.89); });
test('iki blok: aynı adlı katlar karışmaz; adı yazmayan tek takım elemeyle bulunur ve uyarılır', () => {
  const a = ev({ blok: 'A' }), b = ev({ y: 5000 }); const c = birlestir(a, b); c.prims.push({ t: 'T', layer: 'YAZI', x: -5000, y: -5000, s: 'B BLOK', h: 30, rot: 0, src: '' });
  const r = mimariOku(c); sozlesme(r); assert.deepEqual(r.bloklar, ['A', 'B']); for (const k of ['A', 'B']) yakin(r.satirlar.filter((s) => s.blok === k && s.kalem === 'sap').reduce((t, s) => t + s.miktar, 0), 32); assert.ok(r.uyarilar.some((u) => /B blok.*blok adı yazmıyor/.test(u.mesaj)));
});
test('aynı kat planı iki kez konmuş: bir kez sayılır', () => { const r = mimariOku(birlestir(ev(), ev({ y: 5000 }))); sozlesme(r); yakin(r.satirlar.filter((s) => s.kalem === 'sap').reduce((t, s) => t + s.miktar, 0), 32); assert.ok(r.uyarilar.some((u) => /iki kez/.test(u.mesaj))); });
test('etiketi iki yazımla konmuş kapı ve pencere bir kez sayılır; etiketi olmayan çizim uyarılıdır', () => {
  const f = ev(); f.prims.push({ t: 'T', layer: 'KAPEN', x: 640, y: 860, s: 'P:150/120', h: 8, rot: 0, src: '' }); const r = mimariOku(f); assert.equal(r.sayim.pencere, 1);
  const g = ev(); g.prims = g.prims.filter((p) => p.s !== 'K1 90/210'); const q = mimariOku(g), s = bul(q, 'dograma.icKapi', 'Ölçüsü'); assert.equal(s.durum, 'uyarili'); sozlesme(q);
});
test('plan yok: hata ve eksikler', () => { const r = mimariOku({ prims: [{ t: 'T', layer: '0', x: 0, y: 0, s: 'VAZİYET PLANI', h: 10, rot: 0, src: '' }], inserts: [] }); assert.equal(r.satirlar.length, 0); assert.ok(r.eksikler.length && r.uyarilar[0].seviye === 'hata'); });

/* ---------------- denetimde bulunan hatalar ---------------- */
import { ekOku } from '../js/mimari/ek.js';
/** Ev + sağda 150×200 balkon (korkuluk çizgisi 5 cm), eve P=100/220 yere inen pencereyle açılır */
function balkonlu(o = {}) {
  const f = ev(o), L = (x1, y1, x2, y2, layer = 'DUVAR') => f.prims.push({ t: 'L', layer, x1, y1, x2, y2, src: '' }), T = (s, x, y, h = 12, rot = 0) => f.prims.push({ t: 'T', layer: 'YAZI', x, y, s, h, rot, src: '' });
  f.prims = f.prims.filter((p) => !(p.t === 'L' && p.layer === 'DUVAR' && (p.x1 === 1230 || p.x1 === 1250) && p.x1 === p.x2));
  for (const x of [1230, 1250]) { L(x, x === 1230 ? 420 : 400, x, 550); L(x, 650, x, x === 1230 ? 820 : 840); } L(1230, 550, 1250, 550); L(1230, 650, 1250, 650);
  for (const x of [1230, 1240, 1250]) L(x, 550, x, 650, 'PENCERE'); T('P2 100/220', 1240, 560, 8, 90); T('H=0.00', 1215, 565, 8, 90);
  for (const [a, b, c, d] of [[1250, 500, 1400, 500], [1400, 500, 1400, 700], [1400, 700, 1250, 700], [1250, 505, 1395, 505], [1395, 505, 1395, 695], [1395, 695, 1250, 695]]) L(a, b, c, d, 'KORKULUK');
  T('BALKON', 1290, 640, 12); T('A:2.76 m²', 1290, 618, 10); T('DÖŞ.KAP.=SERAMİK', 1290, 600, 6); T(`DUV.KAP.=${o.balkonDuvar ?? 'BADANA'}`, 1290, 588, 6); T('TAV.KAP.=BADANA', 1290, 576, 6);
  if (o.boya) for (const [s, y] of [['3cm. DIŞ SIVA', 500], ['BOYA', 485], ['YALITIM MALZEMESİ', 470]]) T(s, 2300, y, 8);
  return f;
}
test('dış sıva: balkon kenarı bina çevresini eksiltmez, balkona açılan boşluk düşülür, balkon duvarı iki kez sayılmaz', () => {
  const r = mimariOku(balkonlu()); sozlesme(r); const s = r.satirlar.filter((q) => q.kalem === 'siva.dis'); assert.equal(s.length, 1);
  yakin(s[0].miktar, 25.8 * 3 - (1.5 * 1.2 + 1 * 2.2 + 1 * 2.2), 0.6);
  assert.ok(!r.satirlar.some((q) => /^BALKON/.test(q.ad) && /^(siva|boya)\.duvar/.test(q.kalem)), 'binanın dış duvarı yalnız cephededir'); assert.equal(bul(r, 'zemin.seramik', 'BALKON').miktar, 2.76); assert.ok(r.uyarilar.some((u) => /balkonun bütün duvarı/.test(u.mesaj)));
});
test('dış sıva, mantolama ve cephe boyası aynı alanı kullanır', () => {
  const f = balkonlu({ boya: true }), r = mimariOku(f), e = ekOku(f).satirlar.filter((s) => /^cephe\.(boya|mantolama)$/.test(s.kalem)); assert.ok(e.length === 2); const d = bul(r, 'siva.dis', 'Dış cephe'); for (const s of e) yakin(d.miktar, s.miktar, 0.006);
});

/** HOL 300×200 (solunda 100×200 merdiven), sağında asansör şaftı, onun arkasında BANYO; üstte ANTRE. */
function holluKat() {
  const f = { prims: ev().prims.filter((p) => (p.t === 'P' && p.layer === 'CERCEVE') || (p.x ?? p.x1 ?? 0) > 1600 || /PLANI/.test(p.s || '')), inserts: [] };
  const L = (x1, y1, x2, y2, layer = 'DUVAR') => f.prims.push({ t: 'L', layer, x1, y1, x2, y2, src: '' }), T = (s, x, y, h = 12) => f.prims.push({ t: 'T', layer: 'YAZI', x, y, s, h, rot: 0, src: '' });
  const R = (a, b, c, d) => { L(a, b, c, b); L(c, b, c, d); L(c, d, a, d); L(a, d, a, b); };
  R(400, 400, 1250, 840); R(830, 420, 1000, 620); R(1010, 420, 1230, 620); // dış yüz, şaft, banyo
  L(420, 420, 820, 420); L(420, 420, 420, 620); L(820, 420, 820, 465); L(820, 575, 820, 620); L(820, 465, 830, 465); L(820, 575, 830, 575); L(820, 465, 820, 575, 'KAPI');
  L(420, 620, 600, 620); L(690, 620, 820, 620); L(420, 630, 600, 630); L(690, 630, 1230, 630); L(600, 620, 600, 630); L(690, 620, 690, 630); L(1230, 630, 1230, 820); L(1230, 820, 420, 820); L(420, 820, 420, 630);
  f.prims.push({ t: 'A', layer: 'KAPI', x: 600, y: 630, r: 90, a0: 0, a1: 90, src: '' }); L(600, 630, 600, 720, 'KAPI'); T('K1 90/210', 615, 645, 8);
  T('SÜRGÜLÜ KAPI', 760, 530, 8); T('K3 100/210', 765, 515, 8); T('ASANSÖR', 880, 530); T('2.00 m²', 890, 505);
  for (let y = 420; y <= 620; y += 25) L(420, y, 520, y, 'MERDIVEN'); L(520, 420, 520, 620, 'MERDIVEN'); T('BETONARME MERDİVEN', 425, 560, 6); T('R:8*17/27', 430, 545, 6);
  const oda = (ad, x, y, a, d) => { T(ad, x, y, 12); T(a, x, y - 20, 10); T('DÖŞ.KAP.=FAYANS', x, y - 35, 6); T(`DUV.KAP.=${d}`, x, y - 45, 6); T('TAV.KAP.=BADANA', x, y - 55, 6); };
  oda('KAT HOLÜ', 600, 560, 'A:6.00 m²', 'BADANA'); oda('BANYO', 1100, 560, 'A:4.40 m²', 'BADANA'); oda('ANTRE', 850, 760, 'A:15.39 m²', 'BADANA'); T('+0.00', 700, 440, 10); return f;
}
test('kapı iki yanındaki mahalden de, asansör kapısı şaftın arkasındaki odadan değil holden düşülür; merdiven evi duvarı kaybolmaz', () => {
  const r = mimariOku(holluKat()); sozlesme(r); const H = 2.85, d = (ad) => bul(r, 'siva.duvar', ad);
  yakin(d('KAT HOLÜ').miktar, 8 * H - 0.9 * 2.1 - 1 * 2.1, 0.15); assert.match(d('KAT HOLÜ').neden, /Asansör kapısı boşluğu/); yakin(d('ANTRE').miktar, 20 * H - 0.9 * 2.1, 0.15); yakin(d('BANYO').miktar, 8.4 * H, 0.1); assert.doesNotMatch(d('BANYO').neden || '', /sansör/);
  const m = d('Merdiven evi duvarı'); yakin(m.miktar, 4 * 3, 0.15); yakin(bul(r, 'boya.duvar', 'Merdiven evi duvarı').miktar, m.miktar);
  assert.equal(r.satirlar.filter((s) => s.tur === 'kapi').length, 1); assert.ok(r.uyarilar.some((u) => /Islak hacim duvarında seramik yazmıyor, projede badana.*BANYO/.test(u.mesaj)));
});
test('balkon duvarına seramik yazılmışsa seramik olarak sayılır, uyarılıdır ve sayılmaması seçilebilir', () => {
  const r = mimariOku(balkonlu({ balkonDuvar: 'FAYANS' })); sozlesme(r); const l = r.satirlar.filter((s) => s.kalem === 'duvar.seramik' && /^BALKON/.test(s.ad)); assert.equal(l.length, 1);
  yakin(l[0].miktar, 1.9 * 2.85 - 1 * 2.2, 0.3); assert.equal(l[0].durum, 'uyarili'); assert.match(l[0].neden, /cephe mantolama\/boya alanında da var/); assert.ok(l[0].secenekler.some((q) => q.yok && q.etiket === 'Sayma'));
  assert.ok(!r.satirlar.some((q) => /^BALKON/.test(q.ad) && q.kalem === 'boya.duvar')); yakin(bul(r, 'siva.dis', 'Dış cephe').miktar, bul(mimariOku(balkonlu()), 'siva.dis', 'Dış cephe').miktar, 1e-6);
});

/* ---------------- hayalet kapı ve çift düşüm ---------------- */
test('çift kanat ve yazısından farklı çizilmiş kanat ikinci kapı sayılmaz; etiketi hiç olmayan kapı kalır', () => {
  const arc = (x, y, r, a0) => ({ t: 'A', layer: 'KAPI', x, y, r, a0, a1: a0 + 90, src: '' }), ln = (x1, y1, x2, y2) => ({ t: 'L', layer: 'KAPI', x1, y1, x2, y2, src: '' });
  const cift = (r1, r2, s) => { const f = ev(); f.prims = f.prims.filter((p) => p.s !== 'K2 100/220' && !(p.t === 'A' && p.r === 100) && !(p.t === 'L' && p.layer === 'KAPI' && p.x1 === 600)); f.prims.push(arc(600, 420, r1, 0), ln(600, 420, 600, 420 + r1), ln(600, 420, 700, 420), ln(600, 400, 700, 400), { t: 'T', layer: 'YAZI', x: 615, y: 435, s, h: 8, rot: 0, src: '' }); if (r2) f.prims.push(arc(700, 420, r2, 90), ln(700, 420, 700, 420 + r2)); return f; };
  for (const [a, b, s] of [[50, 50, 'K2 100/220'], [65, 35, 'K2 100/220'], [118, 0, 'K2 100/220']]) { const r = mimariOku(cift(a, b, s)); sozlesme(r); assert.equal(r.sayim.kapi, 2, `${a}/${b}`); assert.ok(!r.satirlar.some((q) => /Ölçüsü yazılmamış/.test(q.ad))); if (a === 118) assert.match(bul(r, 'dograma.disKapi', 'K2').neden, /çizilen kanat 118 cm/); }
  const f = ev(); f.prims.push(arc(1100, 820, 80, 180), ln(1100, 820, 1100, 740)); const r = mimariOku(f); assert.equal(r.sayim.kapi, 3); assert.equal(bul(r, 'dograma.icKapi', 'Ölçüsü').durum, 'uyarili');
});
test('eşya duvar sayılmaz, çevrede olmayan boşluk düşülmez, sözlükte olmayan mahal adı okunur', () => {
  // SALON–ODA arası kapısız geçiş (iki ucu duvara değen çizgilerle), pencere önünde katmansız kanepe
  const f = ev(); f.prims = f.prims.filter((p) => p.s !== 'K1 90/210' && !(p.t === 'A' && p.r === 90) && !(p.layer === 'KAPI' && p.x1 === 930)); for (const p of f.prims) if (p.s === 'SALON') p.s = 'BUZ PİSTİ';
  const L = (x1, y1, x2, y2) => f.prims.push({ t: 'L', layer: '0', x1, y1, x2, y2, src: '' }); L(920, 500, 920, 590); L(930, 500, 930, 590); L(590, 820, 590, 740); L(590, 740, 760, 740); L(760, 740, 760, 820);
  const r = mimariOku(f); sozlesme(r); const s = bul(r, 'siva.duvar', 'BUZ PİSTİ'); assert.ok(s, 'ad okunamadı');
  yakin(s.miktar, (18 - 0.9) * 2.85 - (1 * 2.2 + 1.5 * 1.2), 0.3); yakin(bul(r, 'supurgelik', 'BUZ PİSTİ').miktar, 18 - 0.9 - 1, 0.1); assert.doesNotMatch(s.neden || '', /adı planda okunamadı/);
});
