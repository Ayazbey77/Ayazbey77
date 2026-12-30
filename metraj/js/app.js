/** Ayaz Metraj: yönlendirme, durum değişiklikleri ve kayıt. */
import { h, ikon, ikonDugme, bildir, yaziSor, doldur } from './ui/dom.js';
import * as depo from './ui/depo.js';
import { gorunum, fiyatla, kimlik, kalemListesi } from './ui/durum.js';
import { onayImza } from './core/okuyucu.js';
import { hazirla } from './ui/indir.js';
import { projelerEkrani } from './ui/projeler.js';
import { dosyalarEkrani, okumaDurum } from './ui/dosyalar.js';
import { ozetEkrani } from './ui/ozet.js';
import { metrajEkrani } from './ui/metraj.js';
import { satirEkrani } from './ui/satir.js';
import { hatalarEkrani } from './ui/hatalar.js';
import { fiyatEkrani } from './ui/fiyat.js';
import { belgeEkrani } from './ui/belge.js';
import { iptal } from './ui/okuma.js';

const SEKME = [['dosyalar', 'Dosyalar', 'dosya'], ['ozet', 'Özet', 'ozet'], ['metraj', 'Metraj', 'metraj'], ['fiyat', 'Fiyat', 'fiyat'], ['belge', 'Belge', 'belge']];
const EKRAN = { dosyalar: dosyalarEkrani, ozet: ozetEkrani, metraj: metrajEkrani, fiyat: fiyatEkrani, belge: belgeEkrani, satir: satirEkrani, hatalar: hatalarEkrani };
const kok = document.getElementById('kok'), kaydirma = new Map();
const yeniFiltre = () => ({ ara: '', blok: '', kat: '', kalem: '', durum: '', acik: new Set() });
let yol = { ad: 'liste' }, ekranDugum = null, cizSira = 0, kayitZ = 0;

const U = {
  p: null, g: null, h: null, filtre: yeniFiltre(),
  kalemAd: (id) => U.h?.kalemler.find((k) => k.id === id)?.ad || kalemListesi(U.p).find((k) => k.id === id)?.ad || id,
  /** 'satir': birleşik satırlar da yeniden kurulur; 'fiyat': yalnız fiyatlar */
  hesapla(ne) {
    let dusen = 0;
    if (ne === 'satir' || !U.g) { U.g = gorunum(U.p); if (U.g.dusenOnaylar.length) { dusen = U.g.dusenOnaylar.length; for (const id of U.g.dusenOnaylar) delete U.p.onaylar[id]; } }
    U.h = fiyatla(U.p, U.g); return { dusen };
  },
  degisti(ne, ciz = true) { U.p.degisme = Date.now(); U.hesapla(ne); kaydet(); if (ciz) U.ciz(); },
  git(ad, id) { yolYaz({ ad, id, proje: U.p?.id }); },
  geri(ad = 'metraj') { if (history.length > 1 && yol.icten) history.back(); else U.git(ad); },
  metrajAc(f) { Object.assign(U.filtre, { ara: '', blok: '', kat: '', kalem: '', durum: '' }, f); kaydirma.delete('metraj'); U.git('metraj'); },
  async projeAc(id, ad = 'ozet') { yolYaz({ ad, proje: id }); },
  ciz: () => ciz(),
  fiyat(id, deger) { if (deger === null) delete U.p.fiyatlar[id]; else if (U.p.fiyatlar[id]?.deger !== deger) U.p.fiyatlar[id] = { deger, tarih: Date.now() }; U.degisti('fiyat', false); },
  haric(id, cikar, sessiz) { const s = new Set(U.p.haric); cikar ? s.add(id) : s.delete(id); U.p.haric = [...s]; U.degisti('fiyat', !sessiz); if (!sessiz) bildir(`${U.kalemAd(id)} hesaptan çıkarıldı. Fiyat ekranından geri alabilirsiniz.`, true); },
  eksiksiz(id, ac) { const s = new Set(U.p.eksiksiz); ac ? s.add(id) : s.delete(id); U.p.eksiksiz = [...s]; U.degisti('satir'); bildir(ac ? 'Ölçüsü eksik kayıtlar hesaba katılmadı. Belgede yazılır, istediğinizde geri alırsınız.' : 'Eksik kayıtlar yeniden gösteriliyor.', true); },
  refBlok(b) { U.p.refBlok = b; U.degisti('satir'); },
  kdv(v) { U.p.kdv = v; U.degisti('fiyat', false); },
  onayVer(s, miktar, not) { const d = U.p.dosyalar.find((x) => x.anahtar === s.dosya), a = d.satirlar.find((x) => x.id === s.id); U.p.onaylar[s.id] = { miktar, not, tarih: Date.now(), imza: onayImza(d.sha, a) }; U.degisti('satir'); bildir('Miktar onaylandı.'); },
  /** [[satır, seçenek]] – çizimdeki seçeneklerden veya girilen ölçüden kullanıcı kararı; toplu kullanımda grup kimliği taşır */
  secenekOnayla(l, grup = null) {
    const t = Date.now(); for (const [s, q] of l) { const d = U.p.dosyalar.find((x) => x.anahtar === s.dosya), a = d.satirlar.find((x) => x.id === s.id); U.p.onaylar[s.id] = { miktar: q.miktar, not: q.etiket, formul: q.formul, tarih: t, imza: onayImza(d.sha, a), ...(q.yok ? { yok: true } : {}), ...(grup ? { grup } : {}) }; }
    U.degisti('satir'); bildir(l.length === 1 ? 'Seçiminiz uygulandı.' : `${l.length} satıra uygulandı. İstediğiniz satırdan toplu geri alabilirsiniz.`);
  },
  grupKaldir(grup) { let n = 0; for (const [id, o] of Object.entries(U.p.onaylar)) if (o.grup === grup) { delete U.p.onaylar[id]; n++; } U.degisti('satir'); bildir(`${n} onay geri alındı.`); },
  onayKaldir(id) { delete U.p.onaylar[id]; U.degisti('satir'); bildir('Onay geri alındı.'); },
  elleKaydet({ yeni, eksik, ...s }) {
    if (yeni) { s.kalem = `ozel.${kimlik()}`; U.p.ozelKalemler.push({ id: s.kalem, ...yeni }); }
    const e = { id: `elle:${kimlik()}`, tur: 'elle', tarih: Date.now(), ...s }; U.p.elle.push(e); if (eksik) U.p.cozum[eksik] = e.id; U.degisti('satir'); bildir('Satır eklendi.');
  },
  elleSil(id) { const e = U.p.elle.find((x) => x.id === id); U.p.elle = U.p.elle.filter((x) => x.id !== id); for (const [k, v] of Object.entries(U.p.cozum)) if (v === id) delete U.p.cozum[k]; if (e && !U.p.elle.some((x) => x.kalem === e.kalem)) { const n = U.p.ozelKalemler.length; U.p.ozelKalemler = U.p.ozelKalemler.filter((k) => k.id !== e.kalem); if (n !== U.p.ozelKalemler.length) delete U.p.fiyatlar[e.kalem]; } U.degisti('satir', false); bildir('Satır silindi.'); U.git('metraj'); },
  blokAdedi(d, n) { d.adet = n; U.degisti('satir'); bildir(n === 1 ? 'Bir kez sayılıyor.' : `Bütün miktarlar ×${n} blok olarak hesaplandı.`); },
  async blokAdiSor(d) { const a = await yaziSor('Blok adı', `${d.ad} hangi blok?`, d.blok || '', 'Adı kaydet'); if (a) { d.blok = a.replace(/\s*blok\s*$/i, '').trim() || a; U.degisti('satir'); } },
  async dosyaCikar(d) {
    U.p.dosyalar = U.p.dosyalar.filter((x) => x !== d); for (const id of Object.keys(U.p.onaylar)) if (id.startsWith(d.anahtar + ':')) delete U.p.onaylar[id];
    U.p.degisme = Date.now(); U.hesapla('satir'); okumaDurum.not = []; try { await depo.dosyaSil(U.p, d.anahtar); } catch { bildir('Değişiklik cihaza kaydedilemedi.', true); } U.ciz(); bildir('Dosya projeden çıkarıldı.');
  },
};
function kaydet() { clearTimeout(kayitZ); const p = U.p; kayitZ = setTimeout(() => { kayitZ = 0; depo.projeYaz(p).catch(() => bildir('Değişiklik cihaza kaydedilemedi. Cihazda yer açın veya yedek alın.', true)); }, 250); }
const bekleyenKaydet = () => { if (kayitZ && U.p) { clearTimeout(kayitZ); kayitZ = 0; depo.projeYaz(U.p).catch(() => {}); } };
addEventListener('pagehide', bekleyenKaydet); document.addEventListener('visibilitychange', () => document.hidden && bekleyenKaydet());

/* ---- yönlendirme ---- */
const adres = (y) => (y.ad === 'liste' ? '#/' : `#/p/${encodeURIComponent(y.proje)}/${y.ad}${y.id ? '/' + encodeURIComponent(y.id) : ''}`);
function yolOku() { try { const q = location.hash.slice(2).split('/').map(decodeURIComponent); if (q[0] === 'p' && q[1]) return { proje: q[1], ad: EKRAN[q[2]] ? q[2] : 'ozet', id: q[3] }; } catch { /* bozuk adres */ } return { ad: 'liste' }; }
function yolYaz(y) { kaydirma.set(yol.ad, scrollY); yol = { ...y, icten: true }; try { history.pushState({ icten: true }, '', adres(y)); } catch { /* korumalı alan: adres değişmeden çalışır */ } ciz(true); }
addEventListener('popstate', (e) => { kaydirma.set(yol.ad, scrollY); document.querySelectorAll('dialog').forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true }))); yol = { ...yolOku(), icten: !!e.state?.icten }; ciz(true); });

async function ciz(yeniEkran = false) {
  const no = ++cizSira, y = yol; let dugum;
  try {
    if (y.ad === 'liste') { if (okumaDurum.var) iptal(); bekleyenKaydet(); U.p = null; dugum = await projelerEkrani(U); }
    else {
      if (U.p?.id !== y.proje) { if (okumaDurum.var) iptal(); bekleyenKaydet(); const p = await depo.projeYukle(y.proje); if (no !== cizSira) return; if (!p) { bildir('Proje bulunamadı.'); yolYaz({ ad: 'liste' }); return; } U.p = p; U.g = null; U.filtre = yeniFiltre(); okumaDurum.not = []; kaydirma.clear(); const { dusen } = U.hesapla('satir'); if (dusen) bildir(`${dusen} elle onay düştü, satırları yeniden kontrol edin.`, true); }
      U.sekme = y.ad; dugum = EKRAN[y.ad](U, y.id);
    }
  } catch (e) { console.error(e); dugum = h('div', { class: 'ekran dar' }, h('h1', { tabindex: -1 }, 'Ekran açılamadı'), h('p', null, String(e?.message || e)), h('button', { class: 'dugme', type: 'button', onclick: () => yolYaz({ ad: 'liste' }) }, 'Projelere dön')); }
  if (no !== cizSira) return;
  const konum = scrollY; ekranDugum?.kapat?.(); ekranDugum = dugum;
  if (y.ad === 'liste') doldur(kok, dugum);
  else {
    const sekme = { satir: 'metraj', hatalar: 'ozet' }[y.ad] || y.ad;
    doldur(kok, h('header', { class: 'ust' }, ikonDugme('geri', 'Projelere dön', () => yolYaz({ ad: 'liste' })), h('b', null, U.p.ad)),
      h('nav', { class: 'sekmeler', 'aria-label': 'Proje bölümleri' }, SEKME.map(([id, ad, ic]) => h('button', { type: 'button', 'aria-current': id === sekme ? 'page' : null, onclick: () => { if (yol.ad !== id) U.git(id); else scrollTo(0, 0); } }, ikon(ic), h('span', null, ad), id === 'dosyalar' && (U.g.sorular.length > 0 || U.g.cakismalar.length > 0) && h('i', { class: 'im', 'aria-label': 'yanıt bekliyor' }, '!')))), h('main', null, dugum));
  }
  document.title = U.p ? `${U.p.ad}, Ayaz Metraj` : 'Ayaz Metraj';
  scrollTo(0, yeniEkran ? (y.ad === 'metraj' ? kaydirma.get('metraj') || 0 : 0) : konum);
  if (yeniEkran && navigator.userActivation?.hasBeenActive !== false) dugum.querySelector('h1')?.focus({ preventScroll: true });
}

await depo.depoAc(); hazirla(); yol = yolOku(); await ciz(true);
if ('serviceWorker' in navigator && !window.claude && /^https?:$/.test(location.protocol)) navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => { /* çevrimdışı kurulum yok, uygulama yine çalışır */ });
