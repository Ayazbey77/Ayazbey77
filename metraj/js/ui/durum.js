/** Proje durumu (saf; DOM ve depolama bilmez). Ekranlar ve belge aynı görünümü kullanır, böylece rakamlar her yerde aynıdır. */
import { birlestir, katSirasi, blokNorm, secenekTemizle, girdiTemizle } from '../core/okuyucu.js';
import { referansMetraj } from '../core/referans.js';
import { hesapla, kesinMi } from '../core/hesap.js';
import { KALEM, KALEMLER } from '../core/kalemler.js';

export const TUR = { kolon: 'Kolon', perde: 'Perde', bodrumPerde: 'Bodrum perdesi', kiris: 'Kiriş', doseme: 'Döşeme', temel: 'Temel', merdiven: 'Merdiven', mahal: 'Mahal', kapi: 'Kapı', pencere: 'Pencere', duvar: 'Duvar', elle: 'Elle girilen' };
export const turAdi = (t) => (Object.hasOwn(TUR, t) ? TUR[t] : String(t || 'Diğer'));
export const kimlik = () => (globalThis.crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2, 10));
export const bosProje = (ad) => ({ id: kimlik(), ad, olusturma: Date.now(), degisme: Date.now(), dosyalar: [], onaylar: {}, elle: [], cozum: {}, ozelKalemler: [], fiyatlar: {}, haric: [], kdv: null, refBlok: null, eksiksiz: [] });
export const eksikAnahtar = (e) => [e.dosya, e.kalem, e.neden].join('|');

/** Projeye özel kalemleri kataloğa tanıtır; başka projeninkileri çıkarır. */
export function kalemleriKur(p) {
  for (const id of [...KALEM.keys()]) if (id.startsWith('ozel.')) KALEM.delete(id);
  for (const k of p.ozelKalemler) KALEM.set(k.id, { id: k.id, grup: 'Diğer işler', ad: k.ad, birim: k.birim });
}
/** Onaylar, elle girişler ve eksik çözümleri uygulanmış birleşik satırlar */
export function gorunum(p) {
  kalemleriKur(p);
  const b = birlestir(p.dosyalar, p.onaylar);
  for (const e of p.elle) b.satirlar.push({ id: e.id, dosya: null, kalem: e.kalem, ad: e.ad, tur: e.tur || 'elle', kat: e.kat || null, blok: e.blok || null, miktar: e.miktar, birim: KALEM.get(e.kalem)?.birim ?? '', formul: `elle girildi: ${e.not}`, durum: 'onayli', elle: true, not: e.not, tarih: e.tarih, kutu: null });
  const elleVar = new Set(p.elle.map((e) => e.id));
  b.eksikler = b.eksikler.map((e) => ({ ...e, id: eksikAnahtar(e) })).filter((e) => e.kilit || !elleVar.has(Object.hasOwn(p.cozum, e.id) ? p.cozum[e.id] : null));
  // Kullanıcı "eksikler olmadan hesapla" dediyse ölçüsüz satırlar hesap dışına alınır; kararı belgede yazar
  b.eksiksiz = {};
  for (const id of p.eksiksiz || []) {
    if (!b.satirlar.some((s) => s.kalem === id && kesinMi(s))) continue;
    const e = b.satirlar.filter((s) => s.kalem === id && !kesinMi(s)), q = b.eksikler.filter((x) => x.kalem === id && !x.kilit); if (!e.length && !q.length) continue;
    const at = new Set(e); b.satirlar = b.satirlar.filter((s) => !at.has(s)); b.eksikler = b.eksikler.filter((x) => !q.includes(x));
    for (const s of e) b.yoklar.push({ ...s, yok: true, eksikYok: true, miktar: 0, formul: `ölçüsü eksik, kullanıcı kararıyla hesaba katılmadı: ${s.neden || ''}` });
    b.eksiksiz[id] = e.length + q.length; b.uyarilar.push({ seviye: 'uyari', mesaj: `${KALEM.get(id)?.ad ?? id}: ölçüsü eksik ${e.length + q.length} kayıt kullanıcı kararıyla hesaba katılmadı${q.length ? ` (${q.map((x) => x.neden).slice(0, 3).join('; ')})` : ''}.` });
  }
  b.katlar = [...new Set(b.satirlar.map((s) => s.kat).filter(Boolean))].sort((x, y) => katSirasi(x) - katSirasi(y) || x.localeCompare(y, 'tr'));
  b.bloklar = [...new Set(b.satirlar.map((s) => s.blok).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr'));
  b.yaklasik = yaklasik(p, b); b.kapsam = kapsam(b);
  return b;
}
const KABA = /^(beton|kalip|demir)\.(?!grobeton)/;
/**
 * Statik projesi olmayan bloklar için referans bloktan oranlanan YAKLAŞIK metraj. Satır değildir: hesapla() görmez, fiyat alanı yoktur.
 * -> null | { ref, secenekler, bloklar, neden }
 */
export function yaklasik(p, b) {
  const st = b.satirlar.filter((s) => !s.elle && KABA.test(s.kalem)), norm = new Set(st.map((s) => blokNorm(s.blok)).filter(Boolean));
  const statikli = b.alanlar.filter((a) => norm.has(blokNorm(a.blok))), statiksiz = b.alanlar.filter((a) => !norm.has(blokNorm(a.blok)));
  if (!st.length || !statiksiz.length) return null;
  const secenekler = statikli.filter((a) => a.alan).map((a) => a.blok), ref = secenekler.includes(p.refBlok) ? p.refBlok : secenekler[0];
  if (!ref) return { ref: null, secenekler, bloklar: [], neden: norm.size ? 'Statik projesi yüklenen bloğun inşaat alanı mimari projeden okunamadı.' : 'Statik dosyanın blok adını yazın; referans ancak o zaman belirlenir.', okunamayan: statiksiz };
  // Blok adedi çarpanı geri alınır: alan tek bloğa aittir
  const satir = st.filter((s) => blokNorm(s.blok) === blokNorm(ref)).map((s) => ({ ...s, blok: ref, miktar: s.carpan ? s.birBlok : s.miktar }));
  const r = referansMetraj(satir, b.alanlar, ref, statikli.map((a) => a.blok));
  const eksik = b.eksikler.filter((e) => KABA.test(e.kalem) && (!e.blok || blokNorm(e.blok) === blokNorm(ref))), ek = new Set(eksik.map((e) => e.kalem));
  for (const x of r.bloklar) {
    for (const k of x.kalemler) if (ek.has(k.id)) k.alt = true;
    x.okunamayan = [...ek].filter((id) => KALEM.has(id) && !x.kalemler.some((k) => k.id === id)).map((id) => KALEM.get(id).ad);
  }
  return { ref: r.ref, secenekler, bloklar: r.bloklar, neden: r.neden || null, okunamayan: statiksiz.filter((a) => !a.alan) };
}
/** Toplamın hangi blokları kapsadığı */
function kapsam(b) {
  const ad = (f) => [...new Set(b.satirlar.filter((s) => f(s.kalem) && s.blok).map((s) => s.blok))].sort((x, y) => x.localeCompare(y, 'tr'));
  const kaba = ad((k) => KABA.test(k)), ince = ad((k) => !KABA.test(k)), hepsi = new Set([...b.alanlar.map((a) => blokNorm(a.blok)), ...[...kaba, ...ince].map(blokNorm)]);
  const yaz = (is, l) => l.length && `${is}: ${l.length < hepsi.size ? 'yalnız ' : ''}${l.join(', ')} blok`;
  return [yaz('Kaba iş', kaba), yaz('Mimari işler', ince)].filter(Boolean).join('. ');
}
export function fiyatla(p, g) {
  const f = {}; for (const [k, v] of Object.entries(p.fiyatlar)) f[k] = v.deger;
  const h = hesapla(g.satirlar, f, { haric: p.haric, eksikler: g.eksikler, sorular: g.sorular });
  const kdv = Number.isFinite(p.kdv) && p.kdv > 0 ? p.kdv : null;
  const yuv = (v) => Math.round(v * 100 + 1e-7) / 100;
  // Gösterilen toplam: eksik yoksa genel toplam, varsa fiyatı çıkan kalemlerin toplamı
  for (const k of h.kalemler) k.eksiksiz = g.eksiksiz?.[k.id] || 0;
  h.tam = h.genelToplam !== null; h.toplam = h.tam ? h.genelToplam : h.kalemler.some((k) => k.tutar !== null) ? h.araToplam : null;
  h.kdvOrani = kdv; h.kdvTutari = kdv && h.toplam !== null ? yuv(h.toplam * kdv / 100) : null;
  h.kdvliToplam = h.kdvTutari !== null ? yuv(h.toplam + h.kdvTutari) : null;
  h.uyarili = h.kalemler.reduce((t, k) => t + (k.durum === 'tamam' ? k.uyarili : 0), 0);
  return h;
}
export const kesin = kesinMi;
/** 'kesin' | 'uyarili' (fiyatlanır, uyarısı gösterilir) | 'belirsiz' (ölçü eksik) */
export const seviye = (s) => (s.yok ? 'kesin' : !kesinMi(s) ? 'belirsiz' : s.durum === 'uyarili' ? 'uyarili' : 'kesin');
export const kalemSeviye = (k) => (k.belirsiz ? 'belirsiz' : k.uyarili ? 'uyarili' : 'kesin');

export const sorunAnahtar = (s) => (s.sorunGrubu ? `${s.dosya}|${s.sorunGrubu}` : null);
/** Aynı sorundan kaynaklanan uyarılı veya eksik satırlar: Map<anahtar, Satir[]> */
export function sorunGruplari(satirlar) {
  const m = new Map(); for (const s of satirlar) { const k = seviye(s) !== 'kesin' && sorunAnahtar(s); if (k) m.has(k) ? m.get(k).push(s) : m.set(k, [s]); }
  return m;
}
const secim = (etiket) => ({ etiket, farkli: false, eslesen: [], etki: new Map() });
const secimeEkle = (o, s, q) => { if (o.etiket !== q.etiket) o.farkli = true; o.eslesen.push([s, q]); o.etki.set(s.kalem, (o.etki.get(s.kalem) || 0) + q.miktar * (s.carpan || 1)); };
/** Bir sorun grubunda seçenek sırası sabittir; karar sıra numarasıyla uygulanır. Seçeneği olmayan satırlar belirsiz kalır. */
export function ortakSecenekler(satirlar) {
  const o = [];
  for (const s of satirlar) (s.secenekler || []).forEach((q, i) => secimeEkle(o[i] ??= secim(q.etiket), s, q));
  return o;
}
/** Satırın istediği tek ölçü girilince çıkan seçenek; sonuç pozitif değilse null */
export function girdiSecenek(s, d) {
  const g = s.girdi, miktar = Math.round((g.sabit + g.carpan * d) * 1e6) / 1e6, yazi = d.toLocaleString('tr-TR', { maximumFractionDigits: 3 });
  return miktar > 0 ? { etiket: `${g.etiket}: ${yazi} ${g.birim}`, miktar, formul: g.formul.replaceAll('{d}', yazi) } : null;
}
export function ortakGirdi(satirlar, d) { const l = satirlar.filter((s) => s.girdi).map((s) => [s, girdiSecenek(s, d)]).filter(([, q]) => q); if (!l.length) return null; const o = secim(l[0][1].etiket); for (const [s, q] of l) secimeEkle(o, s, q); return o; }

/** Kat × tür eleman sayısı. Bir eleman birçok kalemde satır verir; sayı, o türün en çok satırlı kaleminden alınır (demir hariç). İç ve dış kapı ayrı kalemdir, toplanır. Birleşik yazılan döşeme ("D201, D203") ad sayısı kadar sayılır. */
/** Her tür yalnız kendi işinin satırlarından sayılır: perde yalıtımı perde, çatı örtüsü döşeme, eşik kapı sayılmaz */
const SAYIM_KALEMI = { kapi: /^dograma\./, pencere: /^dograma\./, duvar: /^duvar\.(ic|dis)$/, mahal: /./ };
export function elemanSay(satirlar) {
  const m = new Map();
  for (const s of satirlar) {
    if (s.elle || !(SAYIM_KALEMI[s.tur] || KABA).test(s.kalem)) continue;
    const a = `${s.blok || ''}|${s.kat || ''}|${s.tur}`; let o = m.get(a);
    if (!o) m.set(a, o = { blok: s.blok, kat: s.kat, tur: s.tur, k: new Map() });
    const c = s.kalem.startsWith('demir') ? '~demir' : s.kalem;
    let q = o.k.get(c); if (!q) o.k.set(c, q = { n: 0, ad: new Set() });
    const parca = s.tur === 'doseme' ? s.ad.split(/\s*[,+]\s*/).filter(Boolean).length || 1 : 1;
    q.n += (s.birim === 'adet' && Number.isFinite(s.miktar) ? s.miktar : (s.carpan || 1) * parca); q.ad.add(s.ad);
  }
  // Betonu okunan türde yalnız demiri olan kat (ör. temeldeki filizler) ayrı eleman sayılmaz
  const govdeli = new Set([...m.values()].filter((o) => [...o.k.keys()].some((c) => c !== '~demir')).map((o) => `${o.blok || ''}|${o.tur}`));
  return [...m.values()].filter((o) => !govdeli.has(`${o.blok || ''}|${o.tur}`) || [...o.k.keys()].some((c) => c !== '~demir')).map(({ k, ...o }) => {
    const d = [...k].filter(([c]) => c !== '~demir'); const n = d.length ? (o.tur === 'kapi' ? d.reduce((t, [, q]) => t + q.n, 0) : Math.max(...d.map(([, q]) => q.n))) : k.get('~demir').ad.size;
    return { ...o, n };
  });
}
export const kalemListesi = (p) => [...KALEMLER, ...p.ozelKalemler.map((k) => ({ ...k, grup: 'Diğer işler' }))];

/* ---- yedek ---- */
export const yedekYaz = (projeler) => JSON.stringify({ uygulama: 'ayaz-metraj', surum: 1, tarih: new Date().toISOString(), projeler });
const yazi = (v, n = 200) => (typeof v === 'string' ? v : v == null ? '' : String(v)).slice(0, n);
const sayi = (v) => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const dizi = (v) => (Array.isArray(v) ? v : []);
const nesne = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? v : {});
/** Yedek dosyası dışarıdan gelir: yalnız tanınan alanlar, doğru türlerle alınır. */
export function yedekOku(metin) {
  let j; try { j = JSON.parse(metin); } catch { throw new Error('Yedek dosyası okunamadı: JSON değil.'); }
  if (j?.uygulama !== 'ayaz-metraj' || !Array.isArray(j.projeler)) throw new Error('Bu dosya bir Ayaz Metraj yedeği değil.');
  const es = (o, f) => { const c = {}; for (const [k, v] of Object.entries(nesne(o))) if (k !== '__proto__') { const x = f(v); if (x !== undefined) c[k] = x; } return c; };
  const dz = (v) => dizi(v).map((x) => yazi(x)).filter(Boolean);
  const ekAlan = (s) => { const q = secenekTemizle(s.secenekler), g = girdiTemizle(s.girdi); return { ...(s.sorunGrubu ? { sorunGrubu: yazi(s.sorunGrubu, 300) } : {}), ...(q ? { secenekler: q } : {}), ...(g ? { girdi: g } : {}) }; };
  const satir = (s) => ({ id: yazi(s.id, 300), dosya: yazi(s.dosya), kalem: yazi(s.kalem), ad: yazi(s.ad), tur: yazi(s.tur), kat: s.kat ? yazi(s.kat) : null, blok: s.blok ? yazi(s.blok) : null, miktar: sayi(s.miktar), birim: yazi(s.birim), formul: yazi(s.formul, 2000), ...(sayi(s.cap) ? { cap: s.cap } : {}), durum: ['kesin', 'uyarili'].includes(s.durum) && s.miktar > 0 ? s.durum : 'belirsiz', neden: yazi(s.neden, 1000) || (s.durum === 'kesin' && s.miktar > 0 ? undefined : 'miktar okunamadı'), kutu: dizi(s.kutu).length === 4 && s.kutu.every(Number.isFinite) ? s.kutu.map(Number) : null, ...ekAlan(s) });
  const uySeviye = (v) => (['hata', 'uyari', 'bilgi'].includes(v) ? v : 'uyari');
  return j.projeler.map((q) => { const p = nesne(q); return {
    ...bosProje(yazi(p.ad) || 'Adsız proje'), id: yazi(p.id, 60) || kimlik(), olusturma: sayi(p.olusturma) || Date.now(), degisme: sayi(p.degisme) || Date.now(),
    dosyalar: dizi(p.dosyalar).map(nesne).map((d) => ({ anahtar: yazi(d.anahtar, 40), sha: yazi(d.sha, 64), ad: yazi(d.ad), boyut: sayi(d.boyut) || 0, tur: yazi(d.tur, 20), blok: d.blok ? yazi(d.blok, 40) : null, adet: d.adet === null ? null : Math.max(1, Math.round(sayi(d.adet) || 1)), kopyaPafta: sayi(d.kopyaPafta) || 0, okunma: sayi(d.okunma), baglam: yazi(d.baglam, 3000), satirlar: dizi(d.satirlar).map(nesne).map(satir), uyarilar: dizi(d.uyarilar).map(nesne).map((u) => ({ seviye: uySeviye(u.seviye), mesaj: yazi(u.mesaj, 1000), ...(dizi(u.kutu).length === 4 && u.kutu.every(Number.isFinite) ? { kutu: u.kutu } : {}) })), eksikler: dizi(d.eksikler).map(nesne).map((e) => ({ kalem: yazi(e.kalem), neden: yazi(e.neden, 1000), ...(e.bulunamadi ? { bulunamadi: true } : {}), ...(e.kilit ? { kilit: true } : {}) })), sayim: es(d.sayim, (v) => sayi(v) ?? undefined), katlar: dz(d.katlar), bloklar: dz(d.bloklar), alanlar: dizi(d.alanlar).map(nesne).map((a) => ({ blok: yazi(a.blok, 10), alan: sayi(a.alan) > 0 ? a.alan : null, katlar: dizi(a.katlar).filter(Number.isFinite), ...(a.neden ? { neden: yazi(a.neden) } : {}) })) })),
    onaylar: es(p.onaylar, (o) => (sayi(o?.miktar) > 0 || o?.yok === true ? { miktar: o.yok ? 0 : o.miktar, ...(o.yok ? { yok: true } : {}), not: yazi(o.not, 500), tarih: sayi(o.tarih), imza: yazi(o.imza, 3000), ...(o.grup ? { grup: yazi(o.grup, 300) } : {}), ...(o.formul ? { formul: yazi(o.formul, 2000) } : {}) } : undefined)),
    elle: dizi(p.elle).map(nesne).filter((e) => sayi(e.miktar) > 0).map((e) => ({ id: yazi(e.id, 80), kalem: yazi(e.kalem), ad: yazi(e.ad), tur: yazi(e.tur) || 'elle', kat: yazi(e.kat), blok: yazi(e.blok), miktar: e.miktar, not: yazi(e.not, 500), tarih: sayi(e.tarih) })),
    cozum: es(p.cozum, (v) => yazi(v, 80)), ozelKalemler: dizi(p.ozelKalemler).map(nesne).filter((k) => /^ozel\./.test(k.id)).map((k) => ({ id: yazi(k.id, 80), ad: yazi(k.ad), birim: yazi(k.birim, 10) })),
    fiyatlar: es(p.fiyatlar, (o) => (sayi(o?.deger) > 0 ? { deger: o.deger, tarih: sayi(o.tarih) } : undefined)), haric: dz(p.haric), eksiksiz: dz(p.eksiksiz), kdv: sayi(p.kdv), refBlok: p.refBlok ? yazi(p.refBlok, 40) : null,
  }; });
}
