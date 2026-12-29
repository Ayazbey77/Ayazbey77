/** Poz/kalem kataloğu. Bütün okuyucular ve arayüz yalnız buradaki kimlikleri kullanır. */
const K = (id, grup, ad, birim) => ({ id, grup, ad, birim });
export const KALEMLER = [
  K('beton.temel', 'Beton', 'Temel (radye) betonu', 'm³'), K('beton.kolon', 'Beton', 'Kolon betonu', 'm³'), K('beton.perde', 'Beton', 'Perde betonu', 'm³'),
  K('beton.bodrumPerde', 'Beton', 'Bodrum çevre perdesi betonu', 'm³'), K('beton.kiris', 'Beton', 'Kiriş betonu', 'm³'), K('beton.doseme', 'Beton', 'Döşeme betonu', 'm³'), K('beton.merdiven', 'Beton', 'Merdiven betonu', 'm³'),
  K('kalip.temel', 'Kalıp', 'Temel (radye) kalıbı', 'm²'), K('kalip.kolon', 'Kalıp', 'Kolon kalıbı', 'm²'), K('kalip.perde', 'Kalıp', 'Perde kalıbı', 'm²'),
  K('kalip.bodrumPerde', 'Kalıp', 'Bodrum çevre perdesi kalıbı', 'm²'), K('kalip.kiris', 'Kalıp', 'Kiriş kalıbı', 'm²'), K('kalip.doseme', 'Kalıp', 'Döşeme kalıbı', 'm²'), K('kalip.merdiven', 'Kalıp', 'Merdiven kalıbı', 'm²'),
  K('demir.ince', 'Demir', 'Nervürlü demir Ø8–Ø12', 'kg'), K('demir.kalin', 'Demir', 'Nervürlü demir Ø14 ve üzeri', 'kg'),
  K('duvar.dis', 'Duvar', 'Dış duvar', 'm²'), K('duvar.ic', 'Duvar', 'İç duvar', 'm²'),
  K('siva.duvar', 'Sıva', 'İç duvar sıvası', 'm²'), K('siva.tavan', 'Sıva', 'Tavan sıvası', 'm²'), K('siva.dis', 'Sıva', 'Dış cephe sıvası', 'm²'),
  K('sap', 'Zemin', 'Şap', 'm²'), K('zemin.parke', 'Zemin', 'Parke', 'm²'), K('zemin.fayans', 'Zemin', 'Yer fayansı', 'm²'), K('zemin.seramik', 'Zemin', 'Yer seramiği', 'm²'), K('supurgelik', 'Zemin', 'Süpürgelik', 'm'),
  K('duvar.seramik', 'Duvar kaplama', 'Duvar seramiği / fayansı', 'm²'), K('boya.duvar', 'Boya', 'Duvar badana / boya', 'm²'), K('boya.tavan', 'Boya', 'Tavan badana / boya', 'm²'),
  K('dograma.pencere', 'Doğrama', 'Pencere', 'm²'), K('dograma.icKapi', 'Doğrama', 'Kapı (90 cm ve altı)', 'adet'), K('dograma.disKapi', 'Doğrama', 'Kapı (100 cm ve üstü)', 'adet'),
];
export const KALEM = new Map(KALEMLER.map((k) => [k.id, k]));
/** Nervürlü demir birim ağırlığı, kg/m (birim fiyat tarifi 15.160 cetveli). Cetvelde olmayan çap için null: tahmin edilmez. */
const CETVEL = { 8: 0.395, 10: 0.617, 12: 0.888, 14: 1.208, 16: 1.578, 18: 1.998, 20: 2.466, 22: 2.984, 24: 3.551, 26: 4.168, 28: 4.834 };
export const demirKgM = (capMm) => CETVEL[capMm] ?? null;
