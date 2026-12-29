import { h, dugme, ikonDugme, ikon, pencere, onayla, yaziSor, bildir } from './dom.js';
import { zamanYaz } from './sayi.js';
import { bosProje, yedekYaz, yedekOku, kimlik } from './durum.js';
import * as depo from './depo.js';
import { indir } from './indir.js';

export async function projelerEkrani(U) {
  const liste = await depo.projeListe();
  const yeni = async () => { const ad = await yaziSor('Yeni proje', 'Projenin adı', '', 'Projeyi aç'); if (!ad) return; const p = bosProje(ad); await depo.projeTumYaz(p); U.projeAc(p.id, 'dosyalar'); };
  const yedekVer = async (ids) => {
    const ps = []; for (const id of ids) { const p = await depo.projeYukle(id); if (p) ps.push(p); }
    const r = await indir(`Ayaz Metraj yedek ${new Date().toLocaleDateString('sv-SE')}.json`, new Blob([yedekYaz(ps)], { type: 'application/json' }));
    bildir(r.tamam ? 'Yedek hazırlandı. Çizim görüntüleri yedeğe girmez.' : r.mesaj, true);
  };
  const sec = h('input', { type: 'file', class: 'gizli', tabindex: -1, 'aria-hidden': 'true', onchange: async () => {
    const f = sec.files[0]; sec.value = ''; if (!f) return;
    try {
      const ps = yedekOku(await f.text()), var_ = new Set((await depo.projeListe()).map((p) => p.id));
      for (const p of ps) { if (var_.has(p.id)) { p.id = kimlik(); p.ad += ' (yedekten)'; } await depo.projeTumYaz(p); }
      bildir(`${ps.length} proje geri yüklendi.`); U.ciz();
    } catch (e) { bildir(e.message, true); }
  } });
  const menu = (p) => pencere(p.ad, (k) => h('div', { class: 'menu' },
    dugme('Aç', () => { k(); U.projeAc(p.id); }), dugme('Adını değiştir', async () => { k(); const ad = await yaziSor('Projenin adını değiştir', 'Yeni ad', p.ad, 'Adı kaydet'); if (!ad) return; const t = await depo.projeYukle(p.id); t.ad = ad; t.degisme = Date.now(); await depo.projeYaz(t); U.ciz(); }, { ic: 'kalem' }),
    dugme('Yedeğini al', () => { k(); yedekVer([p.id]); }, { ic: 'indir' }),
    dugme('Projeyi sil', async () => { k(); if (await onayla('Projeyi sil', `“${p.ad}” projesi, metrajı ve girdiğiniz fiyatlarla birlikte bu cihazdan silinir. Geri alınamaz.`, 'Projeyi sil')) { await depo.projeSil(p); bildir('Proje silindi.'); U.ciz(); } }, { ic: 'sil', tur: 'tehlike-yazi' })));
  return h('div', { class: 'ekran dar' },
    h('header', { class: 'kapak' }, h('h1', { tabindex: -1 }, 'Ayaz Metraj'), h('p', null, 'DWG veya DXF projesini okur, metrajı çıkarır, sizin birim fiyatınızla kalem kalem hesaplar.')),
    !depo.depoDurum.kalici && h('p', { class: 'serit', role: 'status' }, 'Bu tarayıcı kayıt yapmaya izin vermiyor. Sayfayı kapatınca projeler silinir; çıkmadan önce yedek alın.'),
    dugme('Yeni proje', yeni, { tur: 'ana genis', ic: 'arti' }),
    liste.length ? h('ul', { class: 'proje-liste' }, liste.map((p) => h('li', null,
      h('button', { type: 'button', class: 'proje', onclick: () => U.projeAc(p.id) }, h('b', null, p.ad), h('span', null, p.dosyalar.length ? p.dosyalar.map((d) => d.ad).join(', ') : 'Henüz dosya yüklenmedi'), h('small', null, `Son değişiklik ${zamanYaz(p.degisme)}`)),
      ikonDugme('nokta', `${p.ad} için işlemler`, () => menu(p))))) :
      h('ol', { class: 'adimlar' }, h('li', null, h('b', null, 'Projeyi yükleyin. '), 'Statik ve mimari DWG ya da DXF dosyaları telefonda okunur, hiçbir yere gönderilmez.'), h('li', null, h('b', null, 'Metrajı kontrol edin. '), 'Projede görülen hatalar ve eksik ölçüler ayrı gösterilir.'), h('li', null, h('b', null, 'Birim fiyatlarınızı girin. '), 'Toplam, siz yazdıkça kalem kalem çıkar.')),
    h('div', { class: 'dugmeler alt-is' }, dugme('Yedekten geri yükle', () => sec.click(), { ic: 'yukle' }), liste.length > 0 && dugme('Tümünü yedekle', () => yedekVer(liste.map((p) => p.id)), { ic: 'indir' }), sec));
}
