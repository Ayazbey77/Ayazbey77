/**
 * Mimari projeden metraj: mahal listesi, kaplamalar, sıva/boya, kapı/pencere, duvar, dış sıva.
 * Alan = projede yazılı alan. Çevre = duvar çizgilerinden ölçülür, yazılı alanla karşılaştırılır.
 * Yükseklik = kesitteki yazılı kotlar - yazılı döşeme kalınlığı.
 * Projede yazılı ya da ölçülebilen her değer miktar verir; çelişki varsa satır 'uyarili' olur ve öbür okumalar 'secenekler'e yazılır.
 * Hiçbir yerde yazmayan ve ölçülemeyen değer 'belirsiz' kalır.
 */
import { sade, sy, yuv, icinde, formulHesapla } from './ortak.js';
import { paftalar } from './pafta.js';
import { kesitOku, netYukseklik, catiYukseklik } from './kesit.js';
import { planOku, birimBul, etiketler, esyaIsaretle, alanOlc, uzaklik, noktaIcinde, orta, cevredeki, BOSLUK, ACIK_MAHAL } from './plan.js';
import { olc } from './izgara.js';
import { cepheOku, cepheAnahtar } from './cephe.js';
export { formulHesapla, paftalar, kesitOku, netYukseklik, planOku, birimBul, etiketler };

const kutuGenis = (o, b) => { const r = (o.w / 2 + 10) * b; return [o.x - r, o.y - r, o.x + r, o.y + r]; };
const yaziKutu = (t, b) => { const h = t.h || 12 * b; return [t.x - 6 * h, t.y - 4 * h, t.x + 12 * h, t.y + 4 * h]; };
const primNokta = (p) => (p.t === 'P' ? p.pts[0] : p.t === 'L' || p.t === 'D' ? [p.x1, p.y1] : [p.x, p.y]);
const ETIKET = (l) => { const g = new Map(); for (const o of l) { const k = `${sy(o.w / 100)}×${sy(o.h / 100)}`; g.set(k, (g.get(k) || 0) + 1); } return [...g].map(([k, v]) => (v > 1 ? `${v}×${k}` : k)); };

/** Ortak hazırlık: paftalar, birim, kesitler, eşya işareti. Diğer mimari okuyucular da bunu kullanır. */
export function mimariHazirla(flat) {
  const P = paftalar(flat), PF = P.paftalar, planlar = PF.filter((p) => p.tur === 'plan');
  const kutular = PF.map((p) => p.kutu), icerik = PF.map(() => []), olculer = [];
  for (const p of flat.prims) { if (p.t === 'T') continue; if (p.t === 'D') { olculer.push(p); continue; } const [x, y] = primNokta(p); for (let i = 0; i < kutular.length; i++) if (icinde(kutular[i], x, y)) { icerik[i].push(p); break; } }
  PF.forEach((q, i) => { q.prims = icerik[i]; q.yazi = P.yazi.filter((t) => icinde(q.kutu, t.x, t.y)); });
  const say = new Map(); for (const p of planlar) { const u = birimBul(etiketler(p.yazi).kapi, p.prims.filter((q) => q.t === 'A')); if (u) say.set(u, (say.get(u) || 0) + 1); }
  const b = [...say].sort((p, q) => q[1] - p[1])[0]?.[0] || (planlar.length ? birimDene(planlar) : null);
  const kume = new Map(); for (const p of PF) (kume.get(p.kume) || kume.set(p.kume, []).get(p.kume)).push(p);
  const kesitler = new Map(); for (const [k, l] of kume) kesitler.set(k, kesitOku(l.filter((p) => p.tur === 'kesit'), P.yazi, olculer, b || 1));
  return { ...P, planlar, b, kume, kesitler, olculer, esya: esyaIsaretle(flat, b || 1) };
}

export function mimariOku(flat, hazir = mimariHazirla(flat)) {
  let cephe = null, cepheHata = null; try { cephe = cepheOku(flat); } catch (e) { cepheHata = String(e?.message || e); }
  const k = hazir.b; if (!k || k === 1) return okuCm(hazir, cephe, cepheHata);
  // çizim birimi ne olursa olsun hesap cm'de yapılır; konumlar sonra çizim birimine döndürülür
  const o = (v) => v / k, P = (p) => (p.t === 'P' ? { ...p, pts: p.pts.map(([x, y]) => [o(x), o(y)]) } : p.t === 'L' ? { ...p, x1: o(p.x1), y1: o(p.y1), x2: o(p.x2), y2: o(p.y2) } : p.t === 'D' ? { ...p, val: p.val === null ? null : o(p.val), x1: o(p.x1), y1: o(p.y1), x2: o(p.x2), y2: o(p.y2) } : p.t === 'T' ? { ...p, x: o(p.x), y: o(p.y), h: o(p.h) } : { ...p, x: o(p.x), y: o(p.y), r: o(p.r) });
  const R = okuCm({ ...mimariHazirla({ prims: flat.prims.map(P), inserts: flat.inserts }), b: 1 }, cephe, cepheHata), c = (l) => l.map((v) => v * k);
  for (const s of [...R.satirlar, ...R.uyarilar]) if (s.kutu) s.kutu = c(s.kutu);
  for (const p of R.planlar) { p.birim = k; p.kutu = c(p.kutu); p.disHat = p.disHat && p.disHat.map(c); for (const m of p.mahaller) { m.x *= k; m.y *= k; m.hat = m.hat && m.hat.map(c); } for (const a of p.aciklik) { a.x *= k; a.y *= k; } }
  return R;
}
function okuCm(hazir, cephe, cepheHata) {
  const R = { satirlar: [], uyarilar: [], eksikler: [], sayim: { mahal: 0, kapi: 0, pencere: 0 }, katlar: [], bloklar: [], planlar: [] };
  const uyar = (seviye, mesaj, kutu) => { if (!R.uyarilar.some((u) => u.mesaj === mesaj)) R.uyarilar.push(kutu ? { seviye, mesaj, kutu } : { seviye, mesaj }); };
  const eksik = (kalem, neden) => { if (!R.eksikler.some((q) => q.kalem === kalem && q.neden === neden)) R.eksikler.push({ kalem, neden }); };
  const { paftalar: PF, yazi, sorunlu, planlar, kume, kesitler, esya } = hazir; let b = hazir.b;
  if (!planlar.length) { uyar('hata', "Mimari kat planı bulunamadı ('... KAT PLANI' başlıklı pafta yok)."); for (const k of ['sap', 'siva.duvar', 'siva.tavan', 'dograma.pencere', 'dograma.icKapi']) eksik(k, 'Mimari kat planı bulunamadı'); return R; }
  for (const q of sorunlu) if (q.tur === 'plan') { uyar('hata', `'${q.baslik}' başlığının pafta çerçevesi bulunamadı; bu kat okunamadı.`); eksik('sap', `'${q.baslik}' okunamadı (pafta çerçevesi yok)`); }
  if (!PF.some((q) => q.tur === 'kesit')) for (const q of sorunlu) if (q.tur === 'kesit') uyar('uyari', `'${q.baslik}' paftasının çerçevesi bulunamadı; bu kesitteki kotlar okunamadı.`);
  const olcusuz = !b; if (!b) { b = 1; uyar('hata', 'Çizim birimi (cm/mm/m) kapı ölçülerinden ya da mahal alanlarından bulunamadı; çevre ve duvar ölçülemedi, yalnız yazılı alanlar alındı.'); }
  const planKume = [...kume.values()].filter((l) => l.some((p) => p.tur === 'plan'));
  for (const l of planKume) {
    const p = l[0]; if (p.blokEleme) uyar('uyari', `${p.blok} blok: paftalarında blok adı yazmıyor. Çizimde adı geçen ve başka paftası olmayan tek blok olduğu için ${p.blok} blok sayıldı; kontrol edin.`, p.kutu);
    if (!p.blok && planKume.length > 1) uyar('hata', `Bir pafta takımının blok adı bulunamadı${p.blokAday.length > 1 ? ' (birden çok ad: ' + p.blokAday.join(', ') + ')' : ''}; satırlar bloksuz yazıldı.`, p.kutu);
  }
  const gor = new Map(), imza = (p) => p.yazi.filter((t) => /M2|M²|KAP|^[KP]/.test(t.S)).map((t) => t.S).sort().join('|');
  const ortak = { asansor: 0, bosluk: new Map(), kisaDuvar: 0, icYazi: new Map(), islak: new Map(), balkonCephe: 0, supur: yazi.some((t) => /SUPURGELIK/.test(t.S)), merdiven: false };
  for (const p of [...planlar].sort((a, c) => (a.blok || '~').localeCompare(c.blok || '~') || a.kumeNo - c.kumeNo)) {
    const blokK = p.blok || (planKume.length > 1 ? 'K' + p.kumeNo : ''), kesit = kesitler.get(p.kume);
    if (p.cercevesiz) uyar('uyari', `'${p.baslik}' paftasının çerçevesi yok; sınır mahal yazılarından alındı.`, p.kutu);
    if (p.blok && !R.bloklar.includes(p.blok)) R.bloklar.push(p.blok);
    const S = planOku(p, p.yazi, olcusuz ? [] : p.prims, b, esya), e = S.etiket;
    if (!S.mahal.length) { if (!p.cati) { uyar('hata', `${p.blok ? p.blok + ' blok ' : ''}${p.katlar[0]}: planda alanı yazılı mahal bulunamadı.`, p.kutu); eksik('sap', `${p.katlar[0]}: alanı yazılı mahal bulunamadı`); } else if (S.aciklik.length) uyar('uyari', `${p.katlar[0]} planında alanı yazılı mahal yok, ama kapı/pencere etiketi var; sayılmadı.`, p.kutu); continue; }
    for (const kat of p.katlar) {
      const an = blokK + '|' + kat, on = (p.blok ? p.blok + ' blok ' : '') + kat; let ikinci = false;
      if (gor.has(an)) { if (gor.get(an) === imza(p)) { uyar('uyari', `${on} planı çizimde iki kez var ve yazıları aynı; bir kez sayıldı.`, p.kutu); continue; } ikinci = true; uyar('hata', `${on}: birbirinden farklı iki plan var. İlki sayıldı; ikincisinin satırları sizin kararınızı bekliyor.`, p.kutu); } else gor.set(an, imza(p));
      if (!R.katlar.includes(kat)) R.katlar.push(kat);
      const genel = p.kacKat ? ["Plan 'normal kat' için çizilmiş, kaç katta tekrarlandığı yazmıyor; bir kat sayıldı"] : [];
      /** nedenler -> uyarili; formül yoksa belirsiz */
      const ekle = ({ kalem, ad, tur, birim, no, kutu, formul = '', nedenler = [], secenekler, sorunGrubu, girdi, onay }) => {
        const n = [...new Set([...genel, ...nedenler].filter(Boolean))], s = { id: `mim|${an}${ikinci ? '|2' : ''}|${kalem}|${no}`, kalem, ad, tur, kat, blok: p.blok || null, miktar: formul ? yuv(formulHesapla(formul), 4) : null, birim, formul, durum: 'kesin', kutu: kutu.map((v) => yuv(v, 2)) };
        if (ikinci && s.miktar > 0) { secenekler = [{ etiket: 'Bu plan geçerli, say', miktar: s.miktar, formul }, { etiket: 'Bu plan geçersiz, sayma', yok: true }]; sorunGrubu = `ikinciPlan|${an}`; n.unshift('Aynı katın ikinci ve farklı planı; iki kez saymamak için bekletildi'); onay = true; }
        if (onay) { s.miktar = null; s.durum = 'belirsiz'; } else if (!(s.miktar > 0)) { s.miktar = null; s.formul = ''; s.durum = 'belirsiz'; if (!n.length) n.push('Miktar hesaplanamadı'); } else if (n.length) s.durum = 'uyarili';
        if (n.length) s.neden = n.join('. '); if (s.durum !== 'kesin') { if (secenekler?.length) { s.secenekler = secenekler; if (sorunGrubu) s.sorunGrubu = sorunGrubu; } if (girdi && s.miktar === null) { s.girdi = girdi; if (sorunGrubu && !s.sorunGrubu) s.sorunGrubu = sorunGrubu; } }
        R.satirlar.push(s);
      };
      const ozet = katYaz({ p, S, e, kat, kesit, b, ekle, uyar, on, ortak, R, an, cephe });
      if (!ikinci) R.planlar.push({ blok: p.blok || null, kat, kutu: p.kutu, birim: b, cati: !!p.cati, ...ozet });
    }
  }
  uyar('uyari', 'Kapı ve pencere yan yüzleri (söve içleri) çizimden ölçülemediği için sıva ve boya alanına eklenmedi; boşlukların tamamı düşüldü.');
  uyar('bilgi', 'Duvar yüksekliği: üst döşeme kotu - kat döşeme kotu - döşeme kalınlığı. Şap/kaplama kalınlığı ve kirişlerin alt yüzü hesaba katılmadı.');
  if (!ortak.supur) uyar('uyari', 'Projede süpürgelik yazmıyor. Duvarı seramik olmayan mahallerde çevreden kapı genişlikleri düşülerek boy verildi; yapılmayacaksa kalemi hesap dışı bırakın.');
  if (ortak.asansor) uyar('uyari', `${ortak.asansor} adet asansör (sürgülü) kapısı doğrama metrajına alınmadı; asansör işine dahil sayıldı.`);
  if (cepheHata) uyar('uyari', `Cephe ölçüsü okunamadı (${cepheHata}); dış sıva plan dış hattından hesaplandı.`);
  if (ortak.islak.size) uyar('uyari', `Islak hacim duvarında seramik yazmıyor, projede badana: ${[...ortak.islak].map(([a, m]) => `${a}: ${[...m].map(([x, n]) => (n > 1 ? `${n} ${x}` : x)).join(', ')}`).join('; ')}. Badana metrajı verildi, seramik metrajı çıkarılmadı.`);
  const liste = (m) => [...m].map(([a, n]) => (n > 1 ? `${a} (${n})` : a)).join(', ');
  if (ortak.balkonCephe) uyar('bilgi', `${ortak.balkonCephe} balkonun bütün duvarı binanın dış duvarıdır; cephe metrajında sayıldı, balkon için ayrıca duvar sıvası ve boyası verilmedi.`);
  if (ortak.bosluk.size) uyar('bilgi', `Kaplaması yazılmamış boşluk ve şaftlar metraja alınmadı: ${liste(ortak.bosluk)}.`);
  if (ortak.icYazi.size) uyar('bilgi', `Alanı yazılı bir mahallin içindeki şu yazılar ayrıca sayılmadı: ${liste(ortak.icYazi)}.`);
  if (ortak.kisaDuvar > 1) uyar('bilgi', `Kalınlığı düzensiz, toplam ${sy(ortak.kisaDuvar)} m kısa duvar parçası duvar boyuna alınmadı.`);
  if (ortak.merdiven) uyar('bilgi', 'Merdivenler mahal metrajına alınmadı; basamak kaplaması ayrı kalemdir.');
  R.sayim.kapi = R.satirlar.filter((s) => s.tur === 'kapi').length; R.sayim.pencere = R.satirlar.filter((s) => s.tur === 'pencere').length;
  return R;
}
/** Kapı yayı yoksa: mahal alanları hangi birimde tutuyorsa o */
function birimDene(planlar) {
  let en = null, enN = 1; for (const b of [1, 10, 0.01, 0.1]) { let n = 0; for (const p of planlar.slice(0, 3)) { const k = p.kutu, m = Math.max(k[2] - k[0], k[3] - k[1]) / b; if (m < 300 || m > 30000) continue; n += planOku(p, p.yazi, p.prims, b).mahal.filter((q) => q.iz).length; } if (n > enN || (n === 1 && !en)) { enN = n; en = b; } } return en;
}

const ZEMIN = [[/PARKE|LAMIN/, 'zemin.parke'], [/FAYANS/, 'zemin.fayans'], [/SERAMIK/, 'zemin.seramik']];
function katYaz({ p, S, e, kat, kesit, b, ekle, uyar, on, ortak, R, an, cephe }) {
  const iz = S.iz, sahipNo = (t) => { if (!iz) return 0; const x = iz.cx(t.x), y = iz.cy(t.y); return x >= 0 && y >= 0 && x < iz.w && y < iz.h ? iz.sahip[y * iz.w + x] : 0; };
  const dunya = (q) => q.map(([x, y]) => [yuv(iz.x0 + x * b, 3), yuv(iz.y0 + y * b, 3)]);
  const kutuP = (q) => { const l = dunya(q), X = l.map((v) => v[0]), Y = l.map((v) => v[1]); return [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)]; };
  const kutuM = (m) => { const q = (m.iz || m.kaba)?.p; return q ? kutuP(q) : yaziKutu(m.t, b); };
  // --- mahallin döşeme kotu
  let isaret = e.kot.map((q) => ({ ...q, n: sahipNo(q.t) }));
  { const l = isaret.filter((q) => (kesit?.kotlar || []).some((k) => Math.abs(k.kot - q.k) < 0.011)); if (l.length) isaret = l; } // kesitte de geçen kotlar (deniz kotu yazıları elenir)
  const icte = isaret.some((q) => q.n) ? isaret.filter((q) => q.n) : isaret, tum = [...new Set((icte.length ? icte : []).map((q) => q.k))];
  const adla = (() => { const s = sade(kat), no = /^(\d+)/.exec(s)?.[1]; return (kesit?.kotlar || []).filter((q) => [...q.adlar].some((a) => (no ? new RegExp(`(^|[^0-9])${no}\\s*\\.? ?(NORMAL )?KAT DOSEME`).test(a) : /ZEMIN/.test(s) ? /^ZEMIN KAT DOSEME/.test(a) : /BODRUM/.test(s) ? /BODRUM.*DOSEME/.test(a) : false))); })();
  const bellek = new Map();
  const yuk = (m) => {
    if (bellek.has(m)) return bellek.get(m); let k = null, ned = null, dig = [];
    if (p.cati) { const r = { ...catiYukseklik(kesit, null), grup: `cati|${p.blok || ''}` }; bellek.set(m, r); return r; }
    if (p.katlar.length === 1 && icte.length) {
      const o = [...new Set(icte.filter((q) => q.n === m?.no).map((q) => q.k))];
      if (o.length === 1) k = o[0]; else if (tum.length === 1) k = tum[0];
      else { const l = (o.length ? icte.filter((q) => q.n === m.no) : icte).map((q) => [m ? Math.hypot(q.t.x - m.t.x, q.t.y - m.t.y) : 0, q.k]).sort((x, y) => x[0] - y[0]); k = l[0][1]; dig = tum.filter((q) => q !== k); ned = `Bu katta birden çok döşeme kotu işaretli (${tum.map((v) => sy(v)).join(' / ')}); en yakın işaret ${sy(k)} kullanıldı`; }
    } else if (adla.length) { k = adla[0].kot; if (adla.length > 1) { ned = `Kesitte bu kat için birden çok kot var (${adla.map((q) => sy(q.kot)).join(' / ')}); ${sy(k)} kullanıldı`; dig = adla.slice(1).map((q) => q.kot); } }
    let r = k === null ? { aday: [], neden: 'Bu katın döşeme kotu planda ve kesitte yazılı değil' } : netYukseklik(kesit, k);
    if (r.aday.length) { const ek = dig.flatMap((q) => netYukseklik(kesit, q).aday.slice(0, 1)); r = { ...r, kot: k, aday: [...r.aday, ...ek].filter((q, i, l) => l.findIndex((x) => x.H === q.H) === i), neden: [ned, r.neden].filter(Boolean).join('. ') || null }; }
    if (r.aday.length) r.grup = dig.length || /birden çok/.test(r.neden || '') ? `kot|${an}|${r.aday.map((a) => a.H).join('/')}` : `doseme|${p.blok || ''}|${r.aday.map((a) => a.d).join('/')}`; // aynı kararla çözülen satırlar
    bellek.set(m, r); return r;
  };
  // --- yeri çizimden bulunamayan doğrama: en yakın mahallin boşluğu sayılır
  // asansör kapısı: şaftın arkasındaki odaya değil, sınırı kapıya en yakın hole/antreye aittir
  const yersiz = new Map(), sinirU = (m, t) => { const z = m.iz || m.kaba; if (!z || !iz) return Math.hypot(m.t.x - t.x, m.t.y - t.y) / b; const [x, y] = orta(t, b), X = (x - iz.x0) / b, Y = (y - iz.y0) / b; return noktaIcinde(z.p, X, Y) ? 0 : uzaklik(z.p, X, Y); };
  for (const o of S.aciklik) if (o.x === undefined) { let en = null, d = o.asansor ? 250 : 350; for (const m of S.mahal) { if (BOSLUK.test(m.S)) continue; const f = sinirU(m, o.t) + (o.asansor && !/HOL|ANTRE|KORIDOR|SAHANLIK|FUAYE|LOBI/.test(m.S) ? 150 : 0); if (f < d) { d = f; en = m; } } if (en) (yersiz.get(en.no) || yersiz.set(en.no, []).get(en.no)).push(o); }
  const sira = [...S.mahal].sort((m, n) => n.t.y - m.t.y || m.t.x - n.t.x), adSay = new Map(), adTop = new Map(), zemSay = new Map();
  for (const m of sira) { const a = sade(m.ad || 'Adsız mahal'); adTop.set(a, (adTop.get(a) || 0) + 1); for (const [r, k] of ZEMIN) if (r.test(m.dos || '')) zemSay.set(k, (zemSay.get(k) || 0) + 1); }
  for (const m of sira) { const ad = m.ad || 'Adsız mahal', a = sade(ad), n = (adSay.get(a) || 0) + 1; adSay.set(a, n); m.gorunen = adTop.get(a) > 1 ? `${ad} ${n}` : ad; m.anahtar = `${a}#${n}`; }
  const adi = (n) => S.mahal[n - 1]?.gorunen || 'dış/şaft', yaygin = [...zemSay].sort((q, r) => r[1] - q[1])[0]?.[0] || 'zemin.seramik';

  for (const m of sira) {
    const kutu = kutuM(m), A = m.A === null ? '?' : sy(m.A), ort = { ad: m.gorunen, tur: 'mahal', kutu, no: m.anahtar }, acik = ACIK_MAHAL.test(m.S), kaplamasiz = !m.dos && !m.duv && !m.tav;
    if (kaplamasiz && BOSLUK.test(m.S)) { if (/MERDIVEN/.test(m.S)) ortak.merdiven = true; else ortak.bosluk.set(m.S, (ortak.bosluk.get(m.S) || 0) + 1); continue; }
    if (m.A === null) { // kaplaması yazılı, alanı yazılmamış ve sınırı kapanmayan mahal
      R.sayim.mahal++; const g = { etiket: 'Mahal alanı', birim: 'm²', sabit: 0, carpan: 1, formul: '{d}' }, z0 = ZEMIN.find(([r]) => r.test(m.dos || ''))?.[1], l = ['sap', 'siva.tavan']; if (z0) l.push(z0); if (/BADANA|BOYA/.test(m.tav || '')) l.push('boya.tavan');
      for (const k of l) ekle({ ...ort, kalem: k, birim: 'm²', nedenler: ['Mahal alanı yazılmamış ve sınırı çizimde kapanmıyor'], girdi: g, sorunGrubu: `alanYok|${an}|${m.anahtar}` });
      for (const k of ['siva.duvar', /SERAMIK|FAYANS/.test(m.duv || '') ? 'duvar.seramik' : 'boya.duvar']) ekle({ ...ort, kalem: k, birim: 'm²', nedenler: ['Mahal sınırı çizimde kapanmıyor; duvar çevresi ölçülemedi'], girdi: { ...g, etiket: 'Net duvar alanı' } }); continue;
    }
    if (!m.ad && kaplamasiz && !m.iz) { uyar('uyari', `${on}: ${A} m² yazısının hangi mahalle ait olduğu bulunamadı (adı ve kaplaması yok); metraja alınmadı.`, kutu); continue; }
    if (/BAHCE/.test(m.S) && kaplamasiz) { uyar('uyari', `${on}: ${m.gorunen} (${A} m²) için hiçbir kaplama yazılmamış; toprak/bitki alanı kabul edilip metraja alınmadı.`, kutu); continue; }
    R.sayim.mahal++;
    const z = m.iz || m.kaba, alanF = `${A} [${m.alansiz ? 'çizimden ölçülen alan' : 'projede yazılı alan'}]`, fark = m.kaba && !m.iz && m.kaba.acik < 5 && Math.abs(m.kaba.alan - m.A) > 0.05;
    const adN = m.ad ? null : 'Mahallin adı planda okunamadı';
    const alanN = [adN, m.alansiz ? 'Mahallin alanı yazılmamış; çizimden ölçüldü' : null, fark ? `Yazılı alan ${A} m², duvar çizgilerinden ölçülen ${sy(m.kaba.alan)} m²; yazılı alan kullanıldı` : null], alanS = fark ? [{ etiket: `Ölçülen alan ${sy(m.kaba.alan)} m²`, miktar: yuv(m.kaba.alan), formul: `${sy(m.kaba.alan)} [çizimden ölçülen alan]` }] : undefined;
    const alanli = (kalem, nedenler = []) => ekle({ ...ort, kalem, birim: 'm²', formul: alanF, nedenler: [...alanN, ...nedenler], secenekler: alanS, sorunGrubu: alanS ? `alan|${an}|${m.anahtar}` : undefined });
    // yazılmamış kaplama: iş var, hangi kalem olduğu projede yok -> karar kullanıcıya
    const sor = (kalem, ne) => ekle({ ...ort, kalem, birim: 'm²', formul: alanF, nedenler: [`${ne} projede yazılmamış; kattaki yaygın kaplama kabul edildi`], sorunGrubu: `kaplamaYok|${an}|${kalem}`, secenekler: [{ etiket: 'Yapılmayacak / başka kaplama', yok: true }] });
    // zemin
    if (m.dos) { const s = ZEMIN.find(([r]) => r.test(m.dos)); if (s) alanli(s[1], ZEMIN.filter(([r]) => r.test(m.dos)).length > 1 ? [`Döşeme kaplaması '${m.dos}' yazılmış; ilk kaplama alındı`] : []); else uyar('uyari', `${on}: ${m.gorunen} döşeme kaplaması '${m.ham.dos}' uygulamadaki kalemlerde yok (${A} m²).`, kutu); }
    else sor(yaygin, 'Döşeme kaplaması');
    alanli('sap', [m.dos ? null : 'Döşeme kaplaması yazılmamış; şap yazılı alandan verildi', kesit?.sap ? null : 'Kesitte şap katmanı yazmıyor; yazılı alandan verildi']);
    // tavan
    alanli('siva.tavan', [kesit?.tavanSiva ? null : 'Kesitte tavan sıvası yazmıyor; yazılı alandan verildi']);
    if (!m.tav) sor('boya.tavan', 'Tavan kaplaması'); else if (/BADANA|BOYA/.test(m.tav)) alanli('boya.tavan'); else uyar('uyari', `${on}: ${m.gorunen} tavan kaplaması '${m.ham.tav}' uygulamadaki kalemlerde yok (${A} m²).`, kutu);
    // duvar: çevre
    const n1 = [adN, m.alansiz ? 'Mahallin alanı yazılmamış; çevre çizimden ölçüldü' : null], ys = yersiz.get(m.no) || [], kon = !!z && z.fark < 0.5;
    // boşluk ancak bulunduğu duvar parçası çevreye girmişse düşülür; çevrede olmayan boşluk ikinci kez düşülmez
    const cevrede = (o) => !kon || o.cx === undefined || cevredeki(iz, z, o) >= 0.5 * o.w, gO = (g) => { const [x0, y0, x1, y1] = g.kutu, yat = x1 - x0 >= y1 - y0; return { cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, ux: yat ? 1 : 0, uy: yat ? 0 : 1, w: g.en }; };
    const acT = S.aciklik.filter((o) => o.yan?.includes(m.no)), gecT = S.gecit.filter((g) => g.m.includes(m.no)), ac = acik ? [] : [...acT.filter(cevrede), ...ys], gec = gecT.filter((g) => cevrede(gO(g)));
    const isin = kon ? null : m.isin, olculur = kon || !!isin; let bosK = 0;
    if (isin) n1.push(`Mahal sınırı çizimde kapanmıyor; ölçülen ${sy(isin.en / 100)} m duvar aralığı ve yazılı alandan dikdörtgen çevre ${sy(isin.cevre / 100)} m alındı`);
    if (kon) {
      if (!m.iz) n1.push(`Yazılı alan ${A} m², ölçülen ${sy(z.alan)} m²; çevre çizimden ölçüldü`);
      bosK = acik ? Math.max(0, z.cevre * 100 - (z.kenar ? z.kenar.yanDis + z.kenar.yanBalkon : 0)) : z.acik; if (bosK < 5) bosK = 0; if (!acik) for (const g of gecT) if (!gec.includes(g)) bosK += Math.min(g.en, cevredeki(iz, z, gO(g))); // geçişin söveye yakın uçları
      if (bosK && !acik) n1.push(`Sınırın ${sy(bosK / 100)} m'sinde duvar çizgisi yok (merdiven, galeri, korkuluk); o kısım duvardan sayılmadı`);
    }
    if (kon && !acik) { const l = acT.filter((o) => !ac.includes(o)); if (l.length) n1.push(`${ETIKET(l).join(' + ')} boşluğun duvarı ölçülen çevrede yok; ayrıca düşülmedi`); }
    for (const o of ys) n1.push(o.asansor ? `Asansör kapısı boşluğu (${o.t.s}) en yakın hol olan bu mahalden düşüldü` : `'${o.t.s}' etiketinin duvardaki yeri bulunamadı; bu mahallin boşluğu sayıldı`);
    if (S.bosYay.some((q) => { const x = Math.round((q.x - iz.x0) / b), y = Math.round((q.y - iz.y0) / b); for (let d = -30; d <= 30; d += 5) for (let f = -30; f <= 30; f += 5) if (iz.sahip[(y + d) * iz.w + x + f] === m.no) return true; return false; })) n1.push('Ölçüsü yazılmamış bir kapı var; boşluğu düşülmedi');
    if (acik && kon) {
      const yanB = z.cevre * 100 - bosK; n1.push(`Balkonun binaya bitişik dış duvarı cephe metrajında; burada yalnız ${sy(yanB / 100)} m yan duvarı var, korkuluk/parapet kenarı sayılmadı`);
      if (/SERAMIK|FAYANS/.test(m.duv || '')) { // projede balkon duvarına seramik yazılmış: bina duvarı + yan duvar
        const h = yuk(m), a = h.aday[0], Ls = [z.kenar?.bina || 0, yanB].filter((v) => v > 0.5).map((v) => sy(v / 100)), C = Ls.length > 1 ? `(${Ls.join('+')})` : Ls[0], bl = S.aciklik.filter((o) => o.yan?.includes(m.no)), bos = ETIKET(bl), F = (q) => { const f = `${C}×${q.d ? `(${sy(q.kat)}-${sy(q.d)})` : sy(q.kat)}${bos.length ? `-(${bos.join('+')})` : ''} [balkon duvar boyu×net yükseklik${bos.length ? ' - kapı/pencere' : ''}]`; return formulHesapla(f) > 0 ? f : ''; };
        const f = C && a ? F(a) : '', top = bl.reduce((t, o) => t + (o.w * o.h) / 1e4, 0), L = Ls.reduce((t, v) => t + Number(v.replace(',', '.')), 0);
        ekle({ ...ort, kalem: 'duvar.seramik', birim: 'm²', formul: f, nedenler: ['Balkon duvarına projede seramik/fayans yazılmış. Bina dış duvarı; cephe mantolama/boya alanında da var, birini hesap dışı bırakabilirsiniz', h.neden], sorunGrubu: `balkonSeramik|${p.blok || ''}|${h.aday.length}`,
          secenekler: [{ etiket: 'Sayma', miktar: 0, yok: true }, ...h.aday.slice(1).map((q) => { const x = F(q); return x && { etiket: q.etiket, miktar: yuv(formulHesapla(x), 4), formul: x }; }).filter(Boolean)], girdi: a || !C ? undefined : { etiket: 'Net duvar yüksekliği', birim: 'm', sabit: -yuv(top, 4), carpan: yuv(L), formul: `${C}×{d}${top ? '-' + sy(top) : ''}` } });
      }
      if (yanB < 30) { ortak.balkonCephe++; continue; } // yan duvarı olmayan balkon: bütün duvarı cephede
    }
    if (/BANYO|\bWC\b|\bDUS\b|HAMAM/.test(m.S) && /BADANA|BOYA/.test(m.duv || '') && !/SERAMIK|FAYANS/.test(m.duv)) { const a = p.blok ? `${p.blok} blok` : on, q = ortak.islak.get(a) || ortak.islak.set(a, new Map()).get(a), x = sade(m.ad); q.set(x, (q.get(x) || 0) + 1); }
    const gN = gec.map((g) => `${adi(g.m[0])} - ${adi(g.m[1])} arasında ${sy(g.en / 100)} m kapısız, sıvasız parça açık geçiş sayıldı`), h = yuk(m), ilk = h.aday[0];
    const cevre0 = kon ? z.cevre : isin ? isin.cevre / 100 : 0, serb = kon ? z.serbest : [], cev = olculur ? yuv(cevre0) - yuv(bosK / 100) : 0, cevY = !olculur ? '' : [`${sy(cevre0)}${bosK ? '-' + sy(bosK / 100) : ''}`, ...serb.map((q) => sy(q.cevre))].join('+'), C = /[+-]/.test(cevY) ? `(${cevY})` : cevY;
    const F = (a, gecitli = true) => { const bos = ETIKET(ac), g = gecitli ? gec.map((q) => sy(q.en / 100)) : [], cc = g.length ? `(${cevY}-${g.join('-')})` : C; const f = `${cc}×${a.d ? `(${sy(a.kat)}-${sy(a.d)})` : sy(a.kat)}${bos.length ? `-(${bos.join('+')})` : ''} [(çevre${g.length ? ' - geçiş' : ''})×net yükseklik${bos.length ? ' - kapı/pencere' : ''}]`; return formulHesapla(f) > 0 ? f : ''; };
    const opsiyon = (f, a, g) => { const x = f(a, g); return x ? { miktar: yuv(formulHesapla(x), 4), formul: x } : null; };
    const formul = olculur && ilk ? F(ilk) : ''; let sec = null, grup;
    if (formul && h.aday.length > 1) { sec = h.aday.slice(1).map((a) => ({ etiket: a.etiket, ...opsiyon(F, a) })).filter((q) => q.miktar); grup = h.grup; }
    else if (formul && gec.length) { sec = [{ etiket: 'Geçiş değil, duvar', ...opsiyon(F, ilk, false) }]; grup = `gecit|${an}`; }
    let girdi, gGrup; if (olculur && !ilk) { const top = ac.reduce((t, o) => t + (o.w * o.h) / 1e4, 0), L = cev + serb.reduce((t, q) => t + q.cevre, 0) - gec.reduce((t, q) => t + q.en / 100, 0); girdi = { etiket: 'Net duvar yüksekliği', birim: 'm', sabit: -yuv(top, 4), carpan: yuv(L), formul: `${sy(L)}×{d}${top ? '-' + sy(top) : ''}` }; gGrup = `yukseklikYok|${an}`; } else if (!olculur && ilk) girdi = { etiket: 'Oda duvar çevresi', birim: 'm', sabit: -yuv(ac.reduce((t, o) => t + (o.w * o.h) / 1e4, 0), 4), carpan: ilk.H, formul: `{d}×${sy(ilk.H)}` };
    const dn = [...(olculur ? n1 : ['Mahal sınırı çizimde kapanmıyor; duvar çevresi ölçülemedi', ...n1]), ...gN, h.neden], duvarS = { ...ort, birim: 'm²', formul, secenekler: sec, sorunGrubu: sec ? grup : gGrup, girdi };
    ekle({ ...duvarS, kalem: 'siva.duvar', nedenler: [...dn, S.sivaVar || kesit?.icSiva ? null : 'Projede iç sıva yazmıyor; duvar yüzeyinden verildi'] });
    const seramik = /SERAMIK|FAYANS/.test(m.duv || ''), boya = /BADANA|BOYA/.test(m.duv || '');
    if (seramik && acik && kon) { /* balkon seramiği yukarıda yazıldı */ } else if (seramik) ekle({ ...duvarS, kalem: 'duvar.seramik', nedenler: [...dn, boya ? `Duvar kaplaması '${m.duv}'; seramik yüksekliği yazılmamış, tavana kadar alındı` : null] });
    else if (!m.duv || boya) ekle({ ...duvarS, kalem: 'boya.duvar', nedenler: [...dn, !m.duv ? 'Duvar kaplaması yazılmamış; boya kabul edilen duvar yüzeyi verildi' : null] });
    else uyar('uyari', `${on}: ${m.gorunen} duvar kaplaması '${m.ham.duv}' uygulamadaki kalemlerde yok${formul ? ` (${sy(formulHesapla(formul))} m²)` : ''}; boya sayılmadı.`, kutu);
    if (!seramik && !acik) {
      const inen = ac.filter((o) => o.tur === 'kapi' || (o.esik !== null && o.esik <= 0.05)).map((o) => sy(o.w / 100)).concat(gec.map((q) => sy(q.en / 100))), L = olculur ? `${C}${inen.length ? `-(${inen.join('+')})` : ''} [çevre${inen.length ? ' - kapı ve geçişler' : ''}]` : '';
      ekle({ ...ort, kalem: 'supurgelik', birim: 'm', formul: L && formulHesapla(L) > 0 ? L : '', nedenler: [...(olculur ? n1 : ['Mahal sınırı çizimde kapanmıyor; çevre ölçülemedi']), ...gN, ac.some((o) => o.tur === 'pencere' && o.esik === null) ? 'Bir pencerenin parapet yüksekliği yazmıyor; süpürgelik altından geçiyor sayıldı' : null], girdi: olculur ? undefined : { etiket: 'Süpürgelik boyu', birim: 'm', sabit: 0, carpan: 1, formul: '{d}' } });
    }
  }
  // --- alanı yazılmamış mahaller: çizimden ölçülür
  const olculen = [];
  for (const q of S.adsiz) {
    if (/MERDIVEN/.test(q.t.S)) { ortak.merdiven = true; continue; }
    if (BOSLUK.test(q.t.S)) continue;
    if (sahipNo(q.t) || sahipNo({ x: q.t.x + 3 * (q.t.h || 0), y: q.t.y })) { ortak.icYazi.set(q.t.s, (ortak.icYazi.get(q.t.s) || 0) + 1); continue; }
    const o = iz && alanOlc(iz, q.t, b), n = e.ad.filter((r) => r.t.S === q.t.S).indexOf(q) + 1;
    if (o && olculen.some((r) => Math.hypot(r[0] - o.p[0][0], r[1] - o.p[0][1]) < 3)) continue; if (o) olculen.push(o.p[0]);
    ekle({ kalem: 'sap', ad: q.t.s, tur: 'mahal', birim: 'm²', no: `${q.t.S}#A${n}`, kutu: o ? kutuP(o.p) : yaziKutu(q.t, b), formul: o ? `${sy(o.alan)} [çizimden ölçülen alan]` : '', nedenler: [`'${q.t.s}' mahallinin alanı ve kaplaması yazılmamış${o ? '; alan çizimden ölçüldü' : ' ve sınırı kapanmıyor'}`], girdi: o ? undefined : { etiket: 'Mahal alanı', birim: 'm²', sabit: 0, carpan: 1, formul: '{d}' } });
  }
  // --- kapı ve pencere
  const ds = new Map(), say = (k) => { const n = (ds.get(k) || 0) + 1; ds.set(k, n); return n; };
  for (const o of [...S.aciklik].sort((q, r) => r.t.y - q.t.y || q.t.x - r.t.x)) {
    if (o.asansor) { ortak.asansor++; continue; }
    const et = o.t.s, yer = o.yan && (o.yan[0] || o.yan[1]) ? ` (${o.yan.map(adi).join(' - ')})` : '', kutu = o.x === undefined ? yaziKutu(o.t, b) : kutuGenis(o, b), nd = o.kanit ? [] : [`'${et}' yazıyor ama yanında bu genişlikte ${o.tur === 'kapi' ? 'kapı' : 'pencere'} çizimi bulunamadı; yazı esas alındı`];
    if (o.tur === 'kapi') { if (o.w > 90 && o.w < 100) nd.push(`Kapı genişliği ${o.w} cm, iki kapı grubunun arasında; 90 cm grubuna yazıldı`); if (o.kanat) nd.push(`Yazıda ${o.w} cm, çizilen kanat ${o.kanat} cm; yazı esas alındı`); ekle({ kalem: o.w < 100 ? 'dograma.icKapi' : 'dograma.disKapi', ad: et + yer, tur: 'kapi', birim: 'adet', formul: '1', no: `${o.t.S}#${say(o.t.S)}`, kutu, nedenler: nd }); }
    else ekle({ kalem: 'dograma.pencere', ad: et + yer, tur: 'pencere', birim: 'm²', formul: `${sy(o.w / 100)}×${sy(o.h / 100)}`, no: `${o.t.S}#${say(o.t.S)}`, kutu, nedenler: nd });
  }
  S.bosYay.forEach((q, i) => { const w = Math.round(q.r / b); ekle({ kalem: w < 95 ? 'dograma.icKapi' : 'dograma.disKapi', ad: 'Ölçüsü yazılmamış kapı', tur: 'kapi', birim: 'adet', formul: '1', no: `YAY#${i + 1}`, kutu: [q.x - q.r, q.y - q.r, q.x + q.r, q.y + q.r], nedenler: [`Kapı çizilmiş ama ölçüsü yazılmamış; kanat çizimden ${w} cm ölçüldü`] }); });
  S.etiketsizPen?.forEach((q, i) => ekle({ kalem: 'dograma.pencere', ad: 'Ölçüsü yazılmamış pencere', tur: 'pencere', birim: 'm²', no: `PEN#${i + 1}`, kutu: [q.x - q.L * b, q.y - q.L * b, q.x + q.L * b, q.y + q.L * b], nedenler: [`Pencere çizilmiş (${Math.round(q.L)} cm) ama ölçüsü yazılmamış`], girdi: { etiket: 'Pencere yüksekliği', birim: 'm', sabit: 0, carpan: yuv(q.L / 100), formul: `${sy(q.L / 100)}×{d}` } }));
  // --- duvarlar: kalınlığa göre
  const grup = new Map(); let kalan = 0;
  for (const [k, v] of [...(S.boy || [])].sort((q, r) => r[1] - q[1])) { const [d, t] = k.split('|'); const g = [...grup.values()].find((q) => q.d === d && Math.abs(q.t - t) <= 2); if (g) g.L += v; else if (v < 100) kalan += v; else grup.set(k, { d, t: +t, L: v, ac: [] }); }
  ortak.kisaDuvar += kalan / 100;
  for (const o of S.aciklik) if (o.cx !== undefined && !o.asansor) { const g = [...grup.values()].filter((q) => (q.d === 'dis') === !!o.dis).sort((q, r) => Math.abs(q.t - (o.kal || 99)) - Math.abs(r.t - (o.kal || 99)))[0]; if (g) g.ac.push(o); }
  // kat geneli yükseklik: mahallerin çoğunluğunda kullanılan
  const oy = new Map(); for (const m of S.mahal) if (!BOSLUK.test(m.S)) { const h = yuk(m), k = h.aday[0]?.H ?? null; const o = oy.get(k) || oy.set(k, { h, A: 0 }).get(k); o.A += m.A; }
  const hK = [...oy.values()].sort((q, r) => r.A - q.A)[0]?.h || yuk(S.mahal[0]), hN = [oy.size > 1 ? `Katta farklı yükseklikler var; en büyük alandaki kullanıldı` : null, hK.neden], ilk = hK.aday[0];
  for (const g of [...grup.values()].sort((q, r) => q.d.localeCompare(r.d) || q.t - r.t)) {
    // bodrumda çevre duvarı betonarme perde olarak yazılmışsa tuğla duvar metrajına girmez
    const ba = /BODRUM/.test(sade(kat)) && g.d === 'dis' && (kesit?.baPerde || (p.yazi.some((t) => /(B\.? ?A\.?|BETONARME) PERDE/.test(t.S)) && { kal: null }));
    if (ba && (ba.kal ? Math.abs(g.t - ba.kal) <= 3 : g.t >= 20)) { uyar('bilgi', `${on}: ${sy(g.L / 100)} m boyunda ${g.t} cm çevre duvarı projede betonarme perde yazıldığı için duvar metrajına alınmadı; betonu ve kalıbı statik projeden gelir.`, p.kutu); continue; }
    const gw = g.ac.reduce((t, o) => t + o.w / 100, 0), dus = g.ac.filter((o) => (o.w * o.h) / 1e4 >= 0.1), bos = ETIKET(dus), L = `${sy(g.L / 100)}${gw ? '+' + sy(gw) : ''}`;
    const F = (a, k = 0) => { const y = [sy(a.kat), ...(a.d ? [sy(a.d)] : []), ...(k ? [sy(k)] : [])], f = `(${L})×${y.length > 1 ? `(${y.join('-')})` : y[0]}${bos.length ? `-(${bos.join('+')})` : ''} [(dolu boy${gw ? ' + boşluk genişliği' : ''})×yükseklik${bos.length ? ' - boşluklar' : ''}]`; return formulHesapla(f) > 0 ? f : ''; };
    const formul = ilk ? F(ilk) : '', kirisler = (hK.kiris || []).filter((k) => ilk && k / 100 < ilk.H / 2), op = (etiket, f) => f && { etiket, miktar: yuv(formulHesapla(f), 4), formul: f };
    // önce yükseklik seçenekleri (oda duvarlarıyla aynı sırada), sonra kiriş altı
    const sec = formul ? [...hK.aday.slice(1).map((a) => op(a.etiket, F(a))), ...kirisler.map((k) => op(`Kiriş altına kadar (döşeme altında ${k} cm kiriş)`, F(ilk, k / 100)))].filter(Boolean) : [];
    ekle({ kalem: g.d === 'dis' ? 'duvar.dis' : 'duvar.ic', ad: `${g.t} cm ${g.d === 'dis' ? 'dış' : 'iç'} duvar`, tur: 'duvar', birim: 'm²', no: `${g.d}${g.t}`, formul, kutu: p.kutu, secenekler: sec, sorunGrubu: !ilk ? `yukseklikYok|${an}` : hK.aday.length > 1 ? hK.grup : sec.length ? `kirisAlti|${p.blok || ''}` : undefined,
      nedenler: [p.cati ? 'Duvar boyu plandan ölçüldü (kolonlar hariç)' : `Duvar boyu plandan ölçüldü (kolonlar hariç) ve döşeme altına kadar alındı; ${kirisler.length ? 'kirişli duvarda miktar daha azdır' : 'kiriş altı yüksekliği mimaride yazmıyor'}`, S.perdeParca ? "'Betonarme perde' yazılı parçalar duvardan sayılmadı" : null, ...hN],
      girdi: ilk ? undefined : { etiket: 'Duvar yüksekliği', birim: 'm', sabit: -yuv(dus.reduce((t, o) => t + (o.w * o.h) / 1e4, 0), 4), carpan: yuv(g.L / 100 + gw), formul: `${sy(g.L / 100 + gw)}×{d}-boşluklar` } });
  }
  // --- dış cephe sıvası
  const dis = S.disHat ? olc(S.disHat) : null, ce = cephe?.cephe.get(cepheAnahtar(p.blok, kat)), balk = S.mahal.filter((m) => ACIK_MAHAL.test(m.S)).map((m) => m.iz || m.kaba).filter((z) => z?.kenar);
  if (!p.cati && !/BODRUM/.test(sade(kat)) && (ce?.miktar || dis)) {
    // balkonsuz bina çevresi = dış hat - balkonun dışa bakan kenarları + balkonun binaya bitişik kenarları
    const top = (f) => yuv(balk.reduce((t, z) => t + f(z.kenar), 0) / 100), cik = top((q) => q.acik + q.yanDis), gir = top((q) => q.bina), bos = ETIKET(S.aciklik.filter((o) => o.cx !== undefined && !o.asansor && o.dis && (o.yan[0] || o.yan[1])));
    const C = dis ? `(${sy(dis.cevre)}${cik ? '-' + sy(cik) : ''}${gir ? '+' + sy(gir) : ''})` : '', own = dis && ilk ? `${C}×${sy(ilk.kat)}${bos.length ? `-(${bos.join('+')})` : ''} [${cik || gir ? '(dış hat - balkon dış kenarı + balkon arkası bina duvarı)' : 'dış hat'}×kat yüksekliği${bos.length ? ' - cephe boşlukları' : ''}]` : '';
    const f = ce?.miktar ? ce.formul : own;
    ekle({ kalem: 'siva.dis', ad: 'Dış cephe', tur: 'duvar', birim: 'm²', no: 'cephe', formul: f && formulHesapla(f) > 0 ? f : '', kutu: S.disHat ? kutuP(S.disHat) : p.kutu, nedenler: ['Mantolama ve cephe boyasıyla aynı cephe alanı', ce?.neden || 'Balkonsuz bina çevresi × kat yüksekliği; görünüşlerle karşılaştırılmadı, söve, parapet ve çatı saçağı hariç', ...(ce?.miktar ? [] : [S.disFark > 0.03 ? `Ölçülen dış sınır alanı ${sy(dis.alan)} m², planda yazan brüt alan ${sy(S.brut)} m²` : null, ...(ilk ? [hN[0]] : hN)])], girdi: f ? undefined : { etiket: 'Kat yüksekliği', birim: 'm', sabit: 0, carpan: yuv(formulHesapla(C)), formul: `${C}×{d}` }, sorunGrubu: f ? undefined : `yukseklikYok|${an}` });
  }
  // --- merdiven evi: duvar yüzü ve kol altı
  const kollar = cephe?.basamak.get(cepheAnahtar(p.blok, kat)) || [], mAlan = S.mahal.filter((m) => /MERDIVEN/.test(m.S) && !m.dos && m.A > 0);
  if (!p.cati) S.merdiven?.forEach((q, i) => {
    const cok = S.merdiven.length > 1 ? ` ${i + 1}` : '', L = yuv(q.duvar - q.icDuvar), hol = S.mahal.filter((m) => q.ic.includes(m.no)), kutu = kutuP(q.p), duv = hol.map((m) => m.duv).find(Boolean), tav = hol.map((m) => m.tav).find(Boolean);
    const h = hol.length ? yuk(hol[0]) : hK, a = h.aday?.[0], ort = { ad: `Merdiven evi duvarı${cok}`, tur: 'merdiven', birim: 'm²', no: `merdivenEvi#${i + 1}`, kutu };
    if (L > 0.5 && L < 40) {
      const ac = S.aciklik.filter((o) => o.cx !== undefined && !o.asansor && !hol.some((m) => o.yan.includes(m.no)) && uzaklik(q.p, o.cx, o.cy) < 40), bos = ETIKET(ac), f = a ? `(${sy(q.duvar)}${q.icDuvar ? '-' + sy(q.icDuvar) : ''})×${sy(a.kat)}${bos.length ? `-(${bos.join('+')})` : ''} [(merdiven dahil duvar boyu${q.icDuvar ? ' - hol duvarı' : ''})×kat yüksekliği${bos.length ? ' - boşluklar' : ''}]` : '';
      const nedenler = [`Merdiven boşluğunun ${q.icDuvar ? 'hol/antre metrajına girmeyen ' : ''}duvarı; döşeme kesildiği için kat yüksekliğinin tamamı alındı`, ...(h.neden ? [h.neden] : [])], girdi = a ? undefined : { etiket: 'Kat yüksekliği', birim: 'm', sabit: 0, carpan: L, formul: `${sy(L)}×{d}` };
      ekle({ ...ort, kalem: 'siva.duvar', formul: f, nedenler, girdi }); if (!duv || /BADANA|BOYA/.test(duv)) ekle({ ...ort, kalem: 'boya.duvar', formul: f, nedenler, girdi }); else if (/SERAMIK|FAYANS/.test(duv)) ekle({ ...ort, kalem: 'duvar.seramik', formul: f, nedenler, girdi });
    }
  });
  if (S.merdivenYok?.length && !S.merdiven?.length && !p.cati) uyar('uyari', `${on}: merdiven evinin sınırı çizimde kapanmıyor; duvar sıvası ve boyası verilemedi.`, yaziKutu(S.merdivenYok[0], b));
  const R0 = /(\d+)×(\d+,\d+)\/(\d+(?:,\d+)?)/, sayiT = (v) => Number(v.replace(',', '.')); if (!p.cati) kollar.forEach((s, i) => {
    const r = R0.exec(s.ad), k = r ? yuv(Math.hypot(sayiT(r[2]), sayiT(r[3])) / sayiT(r[3]), 3) : null, y = kollar.length === mAlan.length ? mAlan[i] : null, kutu = S.merdiven?.[i] ? kutuP(S.merdiven[i].p) : p.kutu;
    const f = !k ? '' : y ? `${sy(y.A)}×${sy(k, 3)} [yazılı merdiven alanı × eğim katsayısı]` : s.miktar ? `${s.formul.replace(/\s*\[.*$/, '')}×${sy((sayiT(r[3]) * k) / 100, 3)} [basamak sayısı × kol genişliği × eğik basamak boyu]` : '';
    const nedenler = [y ? 'Merdiven kolunun eğik alt yüzü yazılı merdiven alanından hesaplandı' : 'Merdiven kolunun eğik alt yüzü basamak ölçüsünden hesaplandı; sahanlık altı dahil değil'], ort = { ad: `Merdiven altı${kollar.length > 1 ? ' ' + (i + 1) : ''}`, tur: 'merdiven', birim: 'm²', no: `merdivenAlti#${i + 1}`, kutu, formul: f, nedenler, girdi: f ? undefined : { etiket: 'Merdiven altı alanı', birim: 'm²', sabit: 0, carpan: 1, formul: '{d}' } };
    ekle({ ...ort, kalem: 'siva.tavan' }); ekle({ ...ort, kalem: 'boya.tavan' });
  });
  return {
    kot: hK.kot ?? null, katYuk: ilk?.kat ?? null, netYuk: ilk?.H ?? null, doseme: ilk?.d ?? null, disHat: S.disHat ? dunya(S.disHat) : null, disCevre: dis ? yuv(dis.cevre) : null, disAlan: dis ? yuv(dis.alan) : null, brutAlan: S.brut ?? null,
    mahaller: S.mahal.filter((m) => m.A !== null).map((m) => { const z = m.iz || m.kaba; return { no: m.no, ad: m.ad, gorunen: m.gorunen, alan: m.A, dos: m.dos || null, duv: m.duv || null, tav: m.tav || null, tutar: !!m.iz, cevre: z ? yuv(z.cevre) : null, acikKenar: z ? yuv(Math.max(z.acik, z.acikKenar || 0) / 100) : null, hat: z ? dunya(z.p) : null, x: m.t.x, y: m.t.y }; }),
    aciklik: S.aciklik.map((o) => ({ tur: o.tur, ad: o.t.s, w: o.w, h: o.h, esik: o.esik ?? null, dis: o.dis ?? null, yan: o.yan || null, asansor: !!o.asansor, x: o.x ?? o.t.x, y: o.y ?? o.t.y, yerli: o.x !== undefined })),
  };
}
