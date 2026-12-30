/** Poz/kalem kataloğu. Bütün okuyucular ve arayüz yalnız buradaki kimlikleri kullanır. */
const K = (id, grup, ad, birim) => ({ id, grup, ad, birim });
export const KALEMLER = [
  K('hafriyat.kazi', 'Hafriyat ve temel altı', 'Temel kazısı', 'm³'), K('hafriyat.dolgu', 'Hafriyat ve temel altı', 'Geri dolgu', 'm³'), K('hafriyat.blokaj', 'Hafriyat ve temel altı', 'Blokaj', 'm³'),
  K('beton.grobeton', 'Hafriyat ve temel altı', 'Grobeton', 'm³'),
  K('beton.temel', 'Beton', 'Temel (radye) betonu', 'm³'), K('beton.kolon', 'Beton', 'Kolon betonu', 'm³'), K('beton.perde', 'Beton', 'Perde betonu', 'm³'),
  K('beton.bodrumPerde', 'Beton', 'Bodrum çevre perdesi betonu', 'm³'), K('beton.kiris', 'Beton', 'Kiriş betonu', 'm³'), K('beton.doseme', 'Beton', 'Döşeme betonu', 'm³'), K('beton.merdiven', 'Beton', 'Merdiven betonu', 'm³'),
  K('kalip.temel', 'Kalıp', 'Temel (radye) kalıbı', 'm²'), K('kalip.kolon', 'Kalıp', 'Kolon kalıbı', 'm²'), K('kalip.perde', 'Kalıp', 'Perde kalıbı', 'm²'),
  K('kalip.bodrumPerde', 'Kalıp', 'Bodrum çevre perdesi kalıbı', 'm²'), K('kalip.kiris', 'Kalıp', 'Kiriş kalıbı', 'm²'), K('kalip.doseme', 'Kalıp', 'Döşeme kalıbı', 'm²'), K('kalip.merdiven', 'Kalıp', 'Merdiven kalıbı', 'm²'),
  K('demir.ince', 'Demir', 'Nervürlü demir Ø8–Ø12', 'kg'), K('demir.kalin', 'Demir', 'Nervürlü demir Ø14 ve üzeri', 'kg'), K('demir.merdiven', 'Demir', 'Merdiven demiri', 'kg'),
  K('duvar.dis', 'Duvar', 'Dış duvar', 'm²'), K('duvar.ic', 'Duvar', 'İç duvar', 'm²'),
  K('duvar.parapet', 'Duvar', 'Parapet duvarı', 'm²'), K('duvar.bahce', 'Duvar', 'Bahçe / istinat duvarı', 'm²'),
  K('siva.duvar', 'Sıva', 'İç duvar sıvası', 'm²'), K('siva.tavan', 'Sıva', 'Tavan sıvası', 'm²'), K('siva.dis', 'Sıva', 'Dış cephe sıvası', 'm²'),
  K('sap', 'Zemin', 'Şap', 'm²'), K('zemin.parke', 'Zemin', 'Parke', 'm²'), K('zemin.fayans', 'Zemin', 'Yer fayansı', 'm²'), K('zemin.seramik', 'Zemin', 'Yer seramiği', 'm²'), K('supurgelik', 'Zemin', 'Süpürgelik', 'm'),
  K('duvar.seramik', 'Duvar kaplama', 'Duvar seramiği / fayansı', 'm²'), K('boya.duvar', 'Boya', 'Duvar badana / boya', 'm²'), K('boya.tavan', 'Boya', 'Tavan badana / boya', 'm²'),
  K('yalitim.suTemel', 'Yalıtım', 'Temel su yalıtımı', 'm²'), K('yalitim.suPerde', 'Yalıtım', 'Bodrum perdesi su yalıtımı', 'm²'), K('yalitim.suIslak', 'Yalıtım', 'Islak hacim su yalıtımı', 'm²'),
  K('yalitim.drenaj', 'Yalıtım', 'Drenaj borusu', 'm'), K('yalitim.isiTemel', 'Yalıtım', 'Temel ısı yalıtımı', 'm²'), K('yalitim.isiPerde', 'Yalıtım', 'Bodrum perdesi ısı yalıtımı', 'm²'), K('cephe.mantolama', 'Cephe', 'Mantolama (dış cephe ısı yalıtımı)', 'm²'), K('cephe.sove', 'Cephe', 'Söve', 'm'), K('cephe.boya', 'Cephe', 'Dış cephe boyası', 'm²'),
  K('cati.ortu', 'Çatı', 'Çatı örtüsü (kiremit vb.)', 'm²'), K('cati.isi', 'Çatı', 'Çatı arası ısı yalıtımı', 'm²'), K('cati.su', 'Çatı', 'Çatı su yalıtımı', 'm²'), K('cati.seffaf', 'Çatı', 'Şeffaf çatı örtüsü', 'm²'), K('cati.baca', 'Çatı', 'Baca', 'adet'), K('cati.oluk', 'Çatı', 'Yağmur oluğu', 'm'), K('korkuluk', 'Doğrama', 'Balkon ve merdiven korkuluğu', 'm'), K('denizlik', 'Doğrama', 'Denizlik', 'm'), K('esik', 'Doğrama', 'Kapı eşiği', 'm'),
  K('riht', 'Zemin', 'Merdiven rıht kaplaması', 'm'), K('basamak', 'Zemin', 'Merdiven basamak kaplaması', 'm'), K('tavan.asma', 'Tavan', 'Asma tavan', 'm²'),
  K('dograma.pencere', 'Doğrama', 'Pencere', 'm²'), K('dograma.icKapi', 'Doğrama', 'Kapı (90 cm ve altı)', 'adet'), K('dograma.disKapi', 'Doğrama', 'Kapı (100 cm ve üstü)', 'adet'),
];
export const KALEM = new Map(KALEMLER.map((k) => [k.id, k]));
/** Nervürlü demir birim ağırlığı, kg/m (birim fiyat tarifi 15.160 cetveli; Ø32 cetvelde yok, TS 708 anma ağırlığı). Cetvelde olmayan çap için null: tahmin edilmez. */
const CETVEL = { 8: 0.395, 10: 0.617, 12: 0.888, 14: 1.208, 16: 1.578, 18: 1.998, 20: 2.466, 22: 2.984, 24: 3.551, 26: 4.168, 28: 4.834, 32: 6.313 };
export const demirKgM = (capMm) => CETVEL[capMm] ?? null;
