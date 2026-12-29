import { h, dugme, ikonDugme, ikon, doldur, onayla, bildir } from './dom.js';
import { say } from './sayi.js';
import { dosyayiOku, iptal } from './okuma.js';
import * as depo from './depo.js';
import { mb, baglamKur, baglamImza } from '../core/okuyucu.js';
import { sayfaBas, soruKartlari, uyariListesi, adetSor } from './ortak.js';

const ASAMA = { dosya: 'Dosya açılıyor', dwg: 'DWG, DXF’e çevriliyor', dxf: 'Çizim okunuyor', pafta: 'Paftalar bulunuyor', beton: 'Beton ve kalıp ölçülüyor', demir: 'Demir listesi okunuyor', mimari: 'Duvar, sıva ve kaplamalar ölçülüyor', ek: 'Hafriyat, yalıtım, cephe ve çatı ölçülüyor', goruntu: 'Çizim görüntüsü hazırlanıyor', kayit: 'Sonuç kaydediliyor' };
const TUR = { statik: 'Statik proje', mimari: 'Mimari proje', karma: 'Statik ve mimari', taninmadi: 'Tanınmadı', okunamadi: 'Okunamadı' };
export const okumaDurum = { var: false, not: [] };
/** Bu oturumda seçilen dosyalar: türü değiştirmek veya statikle yeniden okumak için (cihaza kaydedilmez) */
const eldeki = new Map(); let zorTur = null;

async function yukle(U, dosyalar) {
  if (okumaDurum.var) return;
  const p = U.p; Object.assign(okumaDurum, { var: true, asama: [], suan: null, not: [], sira: 0, toplam: dosyalar.length }); U.ciz();
  let dur = false; const kuyruk = dosyalar.map((f) => ({ f, tur: zorTur })), yenilenen = new Set(); zorTur = null;
  try {
    for (let is; (is = kuyruk.shift());) {
      const { f, tur, sessiz } = is;
      Object.assign(okumaDurum, { ad: f.name, sira: okumaDurum.sira + (sessiz ? 0 : 1), asama: [], suan: null });
      const ilerle = (q) => { const o = okumaDurum; if (o.suan !== q.asama) { if (o.suan) o.asama.push(o.suan); o.suan = q.asama; } o.oran = q.oran ?? null; panelTazele(); };
      ilerle({ asama: 'dosya' });
      let bytes; try { bytes = await f.arrayBuffer(); } catch { okumaDurum.not.push({ ad: f.name, mesaj: 'Dosya açılamadı. Dosya bulutta duruyorsa önce telefona indirin.' }); continue; }
      if (dur) break;
      let d; try { d = await dosyayiOku({ ad: f.name, bytes }, ilerle, { tur, baglam: baglamKur(p.dosyalar) }); } catch (e) { if (e.name === 'AbortError') { bildir('Okuma durduruldu. Bu dosyadan hiçbir şey eklenmedi.'); dur = true; break; } okumaDurum.not.push({ ad: f.name, mesaj: e.message }); continue; }
      if (d.ret) { okumaDurum.not.push({ ad: f.name, mesaj: d.uyarilar[0].mesaj }); continue; }
      ilerle({ asama: 'kayit' }); eldeki.set(d.anahtar, f);
      const cizim = d.cizim; delete d.cizim; d.okunma = Date.now();
      const i = p.dosyalar.findIndex((x) => x.anahtar === d.anahtar);
      if (i >= 0) { const e = p.dosyalar[i]; d.adet = e.adet ?? d.adet; d.blok = e.blok ?? d.blok; p.dosyalar[i] = d; if (!sessiz && !tur) okumaDurum.not.push({ ad: f.name, mesaj: 'Bu dosya projede zaten vardı. İkinci kez toplanmadı; eskisinin yerine yeniden okundu.', bilgi: true }); }
      else p.dosyalar.push(d);
      const { dusen } = U.hesapla('satir');
      if (dusen) okumaDurum.not.push({ ad: f.name, mesaj: `${dusen} elle onayınız düştü: satırın miktarı veya hesabı değişmiş. Bu satırları yeniden kontrol edin.` });
      p.degisme = Date.now();
      try { await depo.dosyaYaz(p, d); } catch { okumaDurum.not.push({ ad: f.name, mesaj: 'Sonuç cihaza kaydedilemedi (yer yok). Sayfayı kapatırsanız kaybolur.' }); }
      // Statik sonradan geldiyse mimari dosya temel ölçüleriyle bir kez daha okunur
      const bi = baglamImza(baglamKur(p.dosyalar));
      if (!kuyruk.length) for (const m of p.dosyalar) if (m.tur === 'mimari' && (m.baglam || '') !== bi && !yenilenen.has(m.anahtar)) { yenilenen.add(m.anahtar); if (eldeki.has(m.anahtar)) kuyruk.push({ f: eldeki.get(m.anahtar), tur: null, sessiz: true }); else okumaDurum.not.push({ ad: m.ad, mesaj: 'Temel ölçülerini statik projeden alması için bu dosyayı bir kez daha yükleyin.', bilgi: true }); }
      if (cizim) try { await depo.cizimYaz(p, d.anahtar, cizim); } catch { okumaDurum.not.push({ ad: f.name, mesaj: 'Çizim görüntüsü cihaza sığmadı. Metraj tam; satırların çizimdeki yeri sayfa yenilenince görünmez.' }); }
    }
  } finally { okumaDurum.var = false; okumaDurum.suan = null; if (U.p === p) U.ciz(); }
}
let panel = null;
const panelTazele = () => { if (panel?.isConnected) doldur(panel, panelIc()); };
function panelIc() {
  const o = okumaDurum, y = o.oran === null || o.oran === undefined ? null : Math.round(o.oran * 100);
  return [h('div', { class: 'okuma-bas' }, h('div', null, h('b', null, o.ad), o.toplam > 1 && h('span', null, ` ${o.sira}/${o.toplam}`)), dugme('Durdur', () => iptal())),
    h('ol', { class: 'asamalar' }, o.asama.map((a) => h('li', { class: 'bitti' }, ASAMA[a] || a)), o.suan && h('li', { class: 'suan' }, (ASAMA[o.suan] || o.suan) + (y !== null && y > 0 ? ` %${y}` : ''))),
    h('div', { class: 'cubuk' + (y ? '' : ' belirsiz-sure'), role: 'progressbar', 'aria-label': 'Okuma', 'aria-valuenow': y ?? undefined }, h('i', { style: y ? { width: y + '%' } : {} })),
    h('p', { class: 'kucuk' }, 'Büyük projede bir iki dakika sürebilir. Bu ekranı açık tutun.')];
}

export function dosyalarEkrani(U) {
  const { p, g } = U, ios = /iPad|iPhone|iPod|Android/.test(navigator.userAgent) || navigator.maxTouchPoints > 1;
  // Telefonlar .dwg/.dxf uzantısını tanımayıp dosyayı soluk gösterebiliyor; orada süzgeç konmaz, içerik okurken denetlenir.
  const sec = h('input', { type: 'file', class: 'gizli', id: 'dosya-sec', multiple: true, accept: ios ? null : '.dwg,.dxf,.DWG,.DXF', tabindex: -1, 'aria-hidden': 'true', onchange: () => { const f = [...sec.files]; sec.value = ''; if (f.length) yukle(U, f); } });
  const kutu = okumaDurum.var ? (panel = h('section', { class: 'okuma', 'aria-live': 'off' }, panelIc())) :
    h('div', { class: 'birak', ondragover: (e) => { e.preventDefault(); e.currentTarget.classList.add('ustunde'); }, ondragleave: (e) => e.currentTarget.classList.remove('ustunde'), ondrop: (e) => { e.preventDefault(); e.currentTarget.classList.remove('ustunde'); const f = [...e.dataTransfer.files]; if (f.length) yukle(U, f); } },
      dugme(p.dosyalar.length ? 'Dosya ekle' : 'DWG veya DXF seç', () => sec.click(), { tur: 'ana genis', ic: 'yukle' }), h('p', { class: 'kucuk' }, 'Statik ve mimari dosyaları birlikte seçebilirsiniz. PDF okunmaz. Dosyalar cihazınızdan çıkmaz.'), sec);
  const kart = (d) => {
    const hatali = d.tur === 'okunamadi' || d.tur === 'taninmadi', cak = g.cakismalar.find((c) => c.yeni === d.anahtar), st = d.tur === 'statik' || d.tur === 'karma';
    const eski = cak && p.dosyalar.find((x) => x.anahtar === cak.eski);
    return h('section', { class: 'dosya' + (hatali || cak ? ' sorunlu' : '') },
      h('div', { class: 'dosya-bas' }, ikon('dosya'), h('div', null, h('h2', null, d.ad), h('p', { class: 'kucuk' }, `${TUR[d.tur] || d.tur}, ${mb(d.boyut)}${hatali ? '' : `, ${say(d.satirlar.length)} satır`}`)), ikonDugme('sil', `${d.ad} dosyasını projeden çıkar`, async () => {
        if (await onayla('Dosyayı çıkar', `“${d.ad}” ve ondan okunan ${say(d.satirlar.length)} satır projeden çıkar. Bu satırlara verdiğiniz onaylar da silinir.`, 'Dosyayı çıkar')) U.dosyaCikar(d); })),
      cak && h('div', { class: 'soru' }, h('p', null, `Bu dosya, ${eski?.ad} ile aynı bloğu (${cak.blok}) içeriyor ve toplanmadı.`), h('div', { class: 'dugmeler sol' }, dugme('Eskisini çıkar, bunu kullan', () => eski && U.dosyaCikar(eski)), dugme('Blok adını düzelt', () => U.blokAdiSor(d)))),
      !hatali && h('dl', { class: 'dosya-bilgi' },
        h('div', null, h('dt', null, 'Blok'), h('dd', null, d.blok || (d.bloklar.length ? d.bloklar.join(', ') : 'yazılmamış'), (st || !d.bloklar.length) && dugme('Değiştir', () => U.blokAdiSor(d), { tur: 'yazi', 'aria-label': 'Blok adını değiştir' }))),
        st && h('div', null, h('dt', null, 'Aynı bloktan'), h('dd', null, d.adet === null ? 'yanıt bekliyor' : `${d.adet} adet`, dugme('Değiştir', async () => { const n = await adetSor(d); if (n) U.blokAdedi(d, n); }, { tur: 'yazi', 'aria-label': 'Blok adedini değiştir' })))),
      d.tur === 'taninmadi' && h('div', { class: 'dugmeler sol' }, [['statik', 'Statik proje olarak oku'], ['mimari', 'Mimari proje olarak oku']].map(([t, y]) => dugme(y, () => { zorTur = t; if (eldeki.has(d.anahtar)) yukle(U, [eldeki.get(d.anahtar)]); else { bildir('Aynı dosyayı yeniden seçin.'); sec.click(); } }))),
      uyariListesi(d.uyarilar, hatali));
  };
  return h('div', { class: 'ekran' }, sayfaBas('Dosyalar'), kutu,
    okumaDurum.not.length > 0 && h('div', { class: 'yigin' }, okumaDurum.not.map((n) => h('p', { class: 'serit' + (n.bilgi ? ' bilgi' : ''), role: 'alert' }, h('b', null, n.ad + ': '), n.mesaj))),
    !okumaDurum.var && soruKartlari(U), h('div', { class: 'dosyalar' }, p.dosyalar.map(kart)),
    !okumaDurum.var && p.dosyalar.length > 0 && dugme('Özete geç', () => U.git('ozet'), { tur: 'genis' }));
}
