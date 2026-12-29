/** Okuma işçisi (module Web Worker). Çizim baytları burada açılır, okunur ve bırakılır; dışarı yalnız sonuç çıkar. */
import { dosyaOku, hazirla, hataYazisi } from './core/okuyucu.js';

self.onmessage = async ({ data }) => {
  const ilerleme = (p) => self.postMessage({ tip: 'ilerleme', is: data.is, p });
  if (data?.tip === 'hazirla') { // DWG çevirisi: sayfa bu işçiyi hemen kapatır, çeviricinin belleği boşalır
    try { const h = await hazirla(data.dosya, async (asama) => ilerleme({ dosya: data.dosya.ad, asama, oran: null })); self.postMessage({ tip: 'sonuc', is: data.is, d: h }, h.bytes ? [h.bytes.buffer] : []); } catch (e) { self.postMessage({ tip: 'hata', is: data.is, mesaj: hataYazisi(e) }); }
    return;
  }
  if (data?.tip !== 'oku') return;
  try {
    const d = await dosyaOku(data.dosya, ilerleme, data.ops);
    self.postMessage({ tip: 'sonuc', is: data.is, d }, d.cizim ? [d.cizim.seg.buffer, d.cizim.tx.buffer] : []);
  } catch (e) { self.postMessage({ tip: 'hata', is: data.is, mesaj: hataYazisi(e) }); }
};
self.postMessage({ tip: 'hazir' });
