/** DOM yardımcıları. Çizimden veya kullanıcıdan gelen her şey textContent ile yazılır; innerHTML kullanılmaz. */
export function h(etiket, ozellik, ...cocuk) {
  const e = document.createElement(etiket);
  for (const [k, v] of Object.entries(ozellik || {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'open') e[k] = v;
    else if (k === 'style') Object.assign(e.style, v);
    else e.setAttribute(k, v === true ? '' : v);
  }
  ekle(e, cocuk); return e;
}
export function ekle(e, cocuk) { for (const c of cocuk.flat(9)) if (c !== null && c !== undefined && c !== false) e.append(c instanceof Node ? c : document.createTextNode(String(c))); return e; }
export const doldur = (e, ...c) => { e.replaceChildren(); return ekle(e, c); };

const YOL = {
  dosya: 'M6 3h8l4 4v14H6zM14 3v4h4M9 13h6M9 17h6', ozet: 'M4 21V5h16v16M4 10.3h16M4 15.6h16M2 21h20', metraj: 'M3 8h18v8H3zM7 8v4M11 8v3M15 8v4M19 8v3', fiyat: 'M9 3v18c5 0 9-3 9-8M5 11l8-4M5 15l8-4', belge: 'M6 3h12v18H6zM9 8h6M9 12h6M9 16h3',
  geri: 'M15 5l-7 7 7 7', ileri: 'M9 5l7 7-7 7', arti: 'M12 5v14M5 12h14', eksi: 'M5 12h14', sil: 'M5 7h14M10 7V4h4v3M7 7l1 14h8l1-14', kalem: 'M4 20l1-4L16 5l3 3L8 19zM14 7l3 3', nokta: 'M12 5.5v.01M12 12v.01M12 18.5v.01',
  yukle: 'M12 16V4M7 9l5-5 5 5M4 16v4h16v-4', indir: 'M12 4v12M7 11l5 5 5-5M4 16v4h16v-4', paylas: 'M12 15V3M8 7l4-4 4 4M7 11H5v10h14V11h-2', ara: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM15.5 15.5L20 20', kapat: 'M6 6l12 12M18 6L6 18', buyut: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', sigdir: 'M4 4h16v16H4zM9 9h6v6H9z', asagi: 'M6 9l6 6 6-6',
};
const NS = 'http://www.w3.org/2000/svg';
const s = (t, o) => { const e = document.createElementNS(NS, t); for (const [k, v] of Object.entries(o)) e.setAttribute(k, v); return e; };
export function ikon(ad, sinif = 'ikon') { const e = s('svg', { viewBox: '0 0 24 24', class: sinif, 'aria-hidden': 'true' }); e.append(s('path', { d: YOL[ad] })); return e; }
/** Tamam: dolu kare + tik. Uyarılı: üçgen + ünlem. Eksik: taralı eşkenar dörtgen + soru. Şekil renkten bağımsız okunur. */
export function isaret(d) {
  const t = d === true ? 'kesin' : d || 'belirsiz', e = s('svg', { viewBox: '0 0 20 20', class: 'isaret ' + t, 'aria-hidden': 'true' });
  if (t === 'uyarili') e.append(s('path', { d: 'M10 1.8L18.9 17.6H1.1z', class: 'cevre' }), s('path', { d: 'M10 7.4v4.2M10 14.4v.5', class: 'unlem' }));
  else if (t === 'kesin') e.append(s('rect', { x: 2, y: 2, width: 16, height: 16, rx: 2 }), s('path', { d: 'M5.5 10.2l3 3 6-6.4' }));
  else e.append(s('path', { d: 'M10 1.2L18.8 10 10 18.8 1.2 10z', class: 'cevre' }), s('path', { d: 'M7.6 7.7c.2-3 4.9-2.8 4.8 0 0 1.7-2.3 1.8-2.4 3.5M10 14v.4', class: 'unlem' }));
  return e;
}
export const dugme = (yazi, onclick, { tur = '', ic, ...o } = {}) => h('button', { type: 'button', class: 'dugme ' + tur, onclick, ...o }, ic && ikon(ic), yazi && h('span', null, yazi));
export const ikonDugme = (ad, etiket, onclick, sinif = '') => h('button', { type: 'button', class: 'ikon-dugme ' + sinif, 'aria-label': etiket, title: etiket, onclick }, ikon(ad));

/* ---- sayfa içi pencere ve bildirim ---- */
/** icerik(kapat) düğüm döndürür; söz, kapat(değer) ile çözülür. */
export function pencere(baslik, icerik) {
  return new Promise((coz) => {
    const once = document.activeElement; let bitti = false;
    const kapat = (v) => { if (bitti) return; bitti = true; try { d.close(); } catch { /* kapalı */ } d.remove(); once?.isConnected && once.focus?.(); coz(v); };
    const d = h('dialog', { class: 'pencere', 'aria-label': baslik, oncancel: (e) => { e.preventDefault(); kapat(null); }, onclick: (e) => { if (e.target === d) kapat(null); } });
    d.append(h('div', { class: 'pencere-ic' }, h('div', { class: 'pencere-bas' }, h('h2', null, baslik), ikonDugme('kapat', 'Kapat', () => kapat(null))), icerik(kapat)));
    document.body.append(d); if (d.showModal) d.showModal(); else d.setAttribute('open', '');
    d.querySelector('[data-odak]')?.focus();
  });
}
export const onayla = (baslik, metin, evet, { tehlike = true } = {}) => pencere(baslik, (k) => h('div', { class: 'yigin' }, h('p', null, metin), h('div', { class: 'dugmeler' }, dugme('Vazgeç', () => k(false), { 'data-odak': true }), dugme(evet, () => k(true), { tur: tehlike ? 'tehlike' : 'ana' }))));
export const yaziSor = (baslik, etiket, ilk, evet) => pencere(baslik, (k) => {
  const g = h('input', { class: 'girdi', value: ilk || '', maxlength: 80, 'data-odak': true, id: 'pencere-yazi', autocomplete: 'off' }), u = h('p', { class: 'hata-yazi', role: 'alert' });
  return h('form', { class: 'yigin', onsubmit: (e) => { e.preventDefault(); const v = g.value.trim(); if (v) k(v); else u.textContent = 'Bir ad yazın.'; } }, h('label', { class: 'etiket', for: 'pencere-yazi' }, etiket), g, u, h('div', { class: 'dugmeler' }, dugme('Vazgeç', () => k(null)), h('button', { class: 'dugme ana', type: 'submit' }, evet)));
});
let bt; export function bildir(metin, uzun = false) {
  let e = document.getElementById('bildirim'); if (!e) document.body.append(e = h('div', { id: 'bildirim', role: 'status' }));
  e.textContent = metin; e.className = 'acik'; clearTimeout(bt); bt = setTimeout(() => { e.className = ''; }, uzun ? 9000 : 3500);
}
/** Listeyi parça parça çizer: alt işaret görünür oldukça yeni parça ekler. */
export function akis(kap, dizi, ciz, parca = 60) {
  let i = 0; const alt = h('div', { class: 'akis-alt' });
  const devam = () => { const f = document.createDocumentFragment(), son = Math.min(dizi.length, i + parca); for (; i < son; i++) f.append(ciz(dizi[i])); alt.before(f); if (i >= dizi.length) { g?.disconnect(); alt.remove(); } };
  const g = 'IntersectionObserver' in window ? new IntersectionObserver((e) => { if (e.some((q) => q.isIntersecting)) { devam(); if (i < dizi.length) { g.unobserve(alt); g.observe(alt); } } }, { rootMargin: '900px' }) : null;
  kap.append(alt); if (!g) parca = dizi.length; devam(); if (g && i < dizi.length) g.observe(alt); return kap;
}
