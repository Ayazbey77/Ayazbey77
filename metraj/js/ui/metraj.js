import { h, dugme, ikon, isaret, akis, doldur, pencere } from './dom.js';
import { miktarYaz, say } from './sayi.js';
import { turAdi, kesin, seviye, kalemSeviye, kalemListesi, sorunGruplari, sorunAnahtar } from './durum.js';
import { katSirasi } from '../core/okuyucu.js';
import { sayfaBas, bos, satirOge, sayiGirdi, sorunKartlari } from './ortak.js';

const kucuk = (s) => String(s ?? '').toLocaleLowerCase('tr');
const kiyas = (a, b) => a.localeCompare(b, 'tr', { numeric: true });

/** Çizimde olmayan veya okunamayan işi elle ekler. eksik verilirse o eksiği giderir. */
export const elleEkle = (U, { eksik = null, kalem = '' } = {}) => pencere(eksik ? 'Eksik miktarı gir' : 'Elle satır ekle', (kapat) => {
  const L = kalemListesi(U.p), hata = h('p', { class: 'hata-yazi', role: 'alert' });
  const sec = h('select', { class: 'girdi', id: 'e-kalem', disabled: !!eksik }, h('option', { value: '' }, 'Kalem seçin'), [...new Set(L.map((k) => k.grup))].map((g) => h('optgroup', { label: g }, L.filter((k) => k.grup === g).map((k) => h('option', { value: k.id }, `${k.ad} (${k.birim})`)))), h('option', { value: '+' }, 'Listede yok, yeni kalem'));
  sec.value = eksik?.kalem || kalem || '';
  const yAd = h('input', { class: 'girdi', id: 'e-yad', maxlength: 60 }), yB = h('select', { class: 'girdi', id: 'e-yb' }, ['m²', 'm³', 'm', 'kg', 'ton', 'adet'].map((b) => h('option', { value: b }, b)));
  const yeni = h('div', { class: 'ikili' }, h('div', null, h('label', { class: 'etiket', for: 'e-yad' }, 'Yeni kalemin adı'), yAd), h('div', null, h('label', { class: 'etiket', for: 'e-yb' }, 'Birim'), yB));
  const mk = sayiGirdi({ id: 'e-mik', etiket: 'Miktar', birim: '' }), birim = mk.querySelector('.birim');
  const taze = () => { yeni.hidden = sec.value !== '+'; birim.textContent = sec.value === '+' ? yB.value : L.find((k) => k.id === sec.value)?.birim || ''; }; sec.addEventListener('change', taze); yB.addEventListener('change', taze); taze();
  const ad = h('input', { class: 'girdi', id: 'e-ad', maxlength: 60, placeholder: 'Örnek: Arka merdiven' }), kat = h('input', { class: 'girdi', id: 'e-kat', maxlength: 40, list: 'e-katlar' }), blok = h('input', { class: 'girdi', id: 'e-blok', maxlength: 20, value: eksik?.blok || '' }), not = h('input', { class: 'girdi', id: 'e-not', maxlength: 200, placeholder: 'Örnek: yerinde ölçüldü' });
  return h('form', { class: 'yigin', onsubmit: (e) => {
    e.preventDefault(); const r = mk.oku();
    hata.textContent = !sec.value ? 'Kalem seçin.' : sec.value === '+' && !yAd.value.trim() ? 'Yeni kalemin adını yazın.' : r.hata || r.deger === null ? 'Miktarı yazın.' : !not.value.trim() ? 'Miktarın nereden geldiğini yazın.' : '';
    if (hata.textContent) return;
    kapat({ kalem: sec.value, yeni: sec.value === '+' ? { ad: yAd.value.trim(), birim: yB.value } : null, ad: ad.value.trim() || 'Elle girilen', kat: kat.value.trim(), blok: blok.value.trim(), miktar: r.deger, not: not.value.trim(), eksik: eksik?.id });
  } }, eksik && h('p', { class: 'neden' }, eksik.neden), h('label', { class: 'etiket', for: 'e-kalem' }, 'Kalem'), sec, yeni, h('label', { class: 'etiket', for: 'e-mik' }, eksik ? 'Eksik kalan miktar' : 'Miktar'), mk, h('label', { class: 'etiket', for: 'e-not' }, 'Bu miktar nereden geliyor?'), not, h('label', { class: 'etiket', for: 'e-ad' }, 'Ad (isteğe bağlı)'), ad,
    h('div', { class: 'ikili' }, h('div', null, h('label', { class: 'etiket', for: 'e-kat' }, 'Kat'), kat, h('datalist', { id: 'e-katlar' }, U.g.katlar.map((k) => h('option', { value: k })))), h('div', null, h('label', { class: 'etiket', for: 'e-blok' }, 'Blok'), blok)), hata, h('div', { class: 'dugmeler' }, dugme('Vazgeç', () => kapat(null)), h('button', { class: 'dugme ana', type: 'submit' }, eksik ? 'Miktarı ekle' : 'Satırı ekle')));
}).then((s) => s && U.elleKaydet(s));

function eksikOge(U, e) {
  const bilinen = kalemListesi(U.p).some((k) => k.id === e.kalem);
  return h('div', { class: 'satir kisim eksik' }, isaret(false), h('div', { class: 'satir-govde' }, h('span', { class: 'neden' }, e.neden), h('div', { class: 'dugmeler sol' },
    e.kilit || !bilinen ? dugme('Dosyalara git', () => U.git('dosyalar'), { tur: 'kucuk-d' }) : [dugme('Miktarı gir', () => elleEkle(U, { eksik: e }), { tur: 'kucuk-d' }), !U.p.haric.includes(e.kalem) && dugme('Hesaptan çıkar', () => U.haric(e.kalem, true), { tur: 'kucuk-d' })])));
}
function agac(U, satirlar, eksikler, F) {
  const kap = h('div', { class: 'agac' }), kalemler = U.h.kalemler.filter((k) => satirlar.has(k.id) || eksikler.has(k.id));
  const dal = (sinif, anahtar, baslik, liste, birim, icerik, ek) => {
    const acikMi = F.acik.has(anahtar), ic = h('div', { class: 'dal-ic', hidden: !acikMi }); let dolu = false;
    const doldurDal = () => { if (!dolu) { dolu = true; icerik(ic); } }; if (acikMi) doldurDal();
    const n = liste.filter((s) => !kesin(s)).length + (ek || 0), uy = liste.filter((s) => seviye(s) === 'uyarili').length, t = liste.reduce((q, s) => q + (kesin(s) ? s.miktar : 0), 0);
    const b = h('button', { type: 'button', class: 'dal-bas ' + sinif, 'aria-expanded': String(acikMi), onclick: () => { const a = ic.hidden; ic.hidden = !a; b.setAttribute('aria-expanded', String(a)); if (a) { F.acik.add(anahtar); doldurDal(); } else F.acik.delete(anahtar); } }, ikon('ileri', 'ikon ok'),
      h('span', { class: 'dal-ad' }, baslik, h('small', null, `${say(liste.length)} kayıt${n ? `, ${say(n)} eksik` : ''}${uy ? `, ${say(uy)} uyarı` : ''}`)), h('span', { class: 'mik' }, n && !t ? 'okunamadı' : miktarYaz(t, birim), n > 0 && t > 0 && h('em', null, ' kısmi')));
    return h('div', { class: 'dal' }, b, ic);
  };
  const grupla = (l, f) => { const m = new Map(); for (const s of l) { const k = f(s) ?? ''; m.has(k) ? m.get(k).push(s) : m.set(k, [s]); } return m; };
  for (const k of kalemler) {
    const l = satirlar.get(k.id) || [], ek = eksikler.get(k.id) || [];
    kap.append(dal('kalem', k.id, k.ad, l, k.birim, (ic) => {
      for (const e of ek) ic.append(eksikOge(U, e));
      const katDal = (kap2, liste, on) => {
        const m = grupla(liste, (s) => [s.blok || '', s.kat || ''].join('|')), sirali = [...m].sort(([a], [b]) => { const [x, y] = a.split('|'), [z, w] = b.split('|'); return kiyas(x, z) || katSirasi(y) - katSirasi(w); });
        const yaprak = (c, q) => akis(c, q.sort((a, b) => kiyas(a.ad, b.ad)), (s) => satirOge(U, s));
        if (sirali.length === 1) { yaprak(kap2, liste); return; }
        for (const [a, q] of sirali) { const [bl, kt] = a.split('|'); kap2.append(dal('kat-dal', `${on}|${a}`, [U.g.bloklar.length > 1 && bl && `${bl} blok`, kt || 'Kat belirtilmemiş'].filter(Boolean).join(', '), q, k.birim, (c) => yaprak(c, q))); }
      };
      const turler = grupla(l, (s) => s.tur);
      if (turler.size <= 1) katDal(ic, l, k.id); else for (const [t, q] of turler) ic.append(dal('tur-dal', `${k.id}|${t}`, turAdi(t), q, k.birim, (c) => katDal(c, q, `${k.id}|${t}`)));
    }, ek.length));
  }
  for (const [id, ek] of eksikler) if (!U.h.kalemler.some((k) => k.id === id)) for (const e of ek) kap.append(eksikOge(U, e));
  return kap;
}
export function metrajEkrani(U) {
  const { g, p } = U, F = U.filtre;
  if (!g.satirlar.length && !g.eksikler.length) return h('div', { class: 'ekran' }, sayfaBas('Metraj'), bos('Metraj henüz yok', 'Projeyi yükleyin ya da çizimde olmayan bir işi elle ekleyin.', h('div', { class: 'dugmeler sol' }, dugme('Dosya yükle', () => U.git('dosyalar'), { tur: 'ana', ic: 'yukle' }), dugme('Elle satır ekle', () => elleEkle(U), { ic: 'arti' }))));
  const govde = h('div'), bilgi = h('p', { class: 'kucuk', role: 'status' });
  const ciz = () => {
    const ara = kucuk(F.ara).trim();
    const uyar = (s) => (!F.blok || s.blok === F.blok) && (!F.kat || s.kat === F.kat) && (!F.kalem || s.kalem === F.kalem) && (!F.durum || seviye(s) === F.durum) && (!ara || kucuk(s.ad).includes(ara) || kucuk(turAdi(s.tur)).includes(ara));
    const l = g.satirlar.filter(uyar), yok = g.yoklar.filter((s) => uyar({ ...s, durum: 'onayli', miktar: 1 }) && !F.durum);
    const ek = g.eksikler.filter((e) => (!F.kalem || e.kalem === F.kalem) && F.durum !== 'uyarili' && !F.kat && (!F.blok || !e.blok || e.blok === F.blok) && !ara);
    const nb = l.reduce((t, s) => t + !kesin(s), 0) + ek.length, nu = l.reduce((t, s) => t + (seviye(s) === 'uyarili'), 0); bilgi.textContent = `${say(l.length)} satır${nb ? `, ${say(nb)} eksik` : ''}${nu ? `, ${say(nu)} uyarı` : ''}`;
    temizle.hidden = !(F.blok || F.kat || F.kalem || F.durum || F.ara);
    if (!l.length && !ek.length && !yok.length) { doldur(govde, bos('Eşleşen satır yok', 'Süzgeci değiştirin veya temizleyin.')); return; }
    if (ara && l.length) { doldur(govde, akis(h('div', { class: 'agac duz' }), [...l].sort((a, b) => kiyas(a.ad, b.ad) || katSirasi(a.kat) - katSirasi(b.kat)), (s) => satirOge(U, s, { yer: true }))); return; }
    const gr = new Map(F.durum ? [...sorunGruplari(l)].filter(([, q]) => q.length > 1) : []), kalan = gr.size ? l.filter((s) => !gr.has(sorunAnahtar(s))) : l;
    const m = new Map(), me = new Map(); for (const s of kalan) m.has(s.kalem) ? m.get(s.kalem).push(s) : m.set(s.kalem, [s]); for (const e of ek) me.has(e.kalem) ? me.get(e.kalem).push(e) : me.set(e.kalem, [e]);
    if (F.kalem) F.acik.add(F.kalem);
    doldur(govde, gr.size > 0 && h('div', { class: 'sorunlar' }, sorunKartlari(U, gr)), (kalan.length > 0 || ek.length > 0) && agac(U, m, me, F),
      yok.length > 0 && h('details', { class: 'sorun yoklar' }, h('summary', null, isaret(true), h('b', null, `“Yok” dediğiniz ${say(yok.length)} satır, hesapta değil`)), akis(h('div'), yok, (s) => satirOge(U, s, { yer: true }), 40)));
  };
  const sec = (ad, k, sec_) => h('label', { class: 'suz' }, h('span', null, ad), (() => { const s = h('select', { class: 'girdi', onchange: (e) => { F[k] = e.target.value; ciz(); } }, h('option', { value: '' }, 'Hepsi'), sec_.map(([v, t]) => h('option', { value: v }, t))); s.value = F[k] || ''; return s; })());
  let z; const ara = h('input', { class: 'girdi', type: 'search', placeholder: 'Eleman ara, örnek KZ04', 'aria-label': 'Eleman ara', value: F.ara || '', autocomplete: 'off', oninput: (e) => { clearTimeout(z); z = setTimeout(() => { F.ara = e.target.value; ciz(); }, 160); } });
  const temizle = dugme('Süzgeci temizle', () => { Object.assign(F, { ara: '', blok: '', kat: '', kalem: '', durum: '' }); U.ciz(); }, { tur: 'yazi' });
  const e = h('div', { class: 'ekran' }, sayfaBas('Metraj', dugme('Elle ekle', () => elleEkle(U, { kalem: F.kalem }), { ic: 'arti' })),
    h('div', { class: 'suzgec' }, h('div', { class: 'ara' }, ikon('ara'), ara), h('div', { class: 'suz-satir' }, g.bloklar.length > 1 && sec('Blok', 'blok', g.bloklar.map((b) => [b, b])), sec('Kat', 'kat', g.katlar.map((k) => [k, k])), sec('Kalem', 'kalem', U.h.kalemler.map((k) => [k.id, k.ad])), sec('Durum', 'durum', [['belirsiz', 'Ölçüsü eksik'], ['uyarili', 'Uyarılı']]))), h('div', { class: 'bilgi-satir' }, bilgi, temizle), govde);
  ciz(); return e;
}
