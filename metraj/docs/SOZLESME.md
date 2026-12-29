# Modül sözleşmesi

Uygulama derlemesiz, saf ES modülüdür (kütüphane yok). Tarayıcı ve Node aynı dosyaları çalıştırır. Kimlikler ASCII, arayüz metni Türkçe.

    DWG --dwg.js--> DXF baytı --dxf.js parseDxf+flatten--> flat {prims, inserts, duplicates, insunits}
    flat --statik/beton.js  betonKalipOku(flat)--> Sonuc
    flat --statik/demir.js  demirOku(flat)------> Sonuc
    flat --mimari/mimari.js mimariOku(flat)-----> Sonuc
    Sonuc'lar --core/okuyucu.js--> tek proje --core/hesap.js--> fiyat (kesinlik kilidi)

    Sonuc = { satirlar: Satir[], uyarilar: Uyari[], eksikler: [{kalem, neden}], sayim: {kolon,perde,kiris,...}, katlar: string[], bloklar: string[] }
    Satir = { id (tekil, okumadan okumaya sabit), kalem (kalemler.js), ad ('KZ04'), tur ('kolon'|'perde'|'bodrumPerde'|'kiris'|'doseme'|'temel'|'merdiven'|'mahal'|'kapi'|'pencere'|'duvar'),
              kat, blok|null, miktar (sayı; bilinmiyorsa null), birim, formul ('2×(0,60+0,30)×2,88'), cap (yalnız demir, mm),
              durum: 'kesin'|'belirsiz', neden (belirsizse zorunlu), kutu: [x0,y0,x1,y1] çizimdeki yeri }
    Uyari = { seviye: 'hata'|'uyari'|'bilgi', mesaj, kutu? }

## Değişmez kurallar
1. TAHMİN YASAK. Okunamayan, çelişen veya varsayım isteyen değer `durum:'belirsiz'` olur ve nedeni yazılır. Sessizce atlamak en ağır hatadır.
2. `kesin` yalnız değer çizimde yazıyla/geometriyle açıkça varsa ve mümkünse ikinci kaynakla (yazı↔geometri, plan↔açılım, adet×aralık↔boy) tutuyorsa verilir.
3. Belirli projeye özel sabit (koordinat, blok adı, 'KZ04' gibi) koda yazılmaz.
4. Miktarda iki kez sayma yok: döşeme betonu kat dış sınırının içi (kolon/perde ve boşluk hariç) × d; kiriş betonu döşeme altında kalan b×(h−d)×net boy; kolon/perde kat yüksekliğinin tamamı.
   Kalıp: kiriş = alt b×L + yanlar (dış yanda h, iç yanda h−d) ; döşeme = kirişler/perdeler arasındaki net alt yüzey + serbest kenar alınları; kolon/perde = çevre × (kat yüksekliği−d), birleşen perde/kiriş temas yüzeyi düşülür ya da düşülmediği formülde yazılır.
5. Ölçü kuralları (birim fiyat tarifleri): beton proje boyutundan, donatı hacmi düşülmez. Kalıp = beton gören yüz. Demir = projede gösterilen boy (kanca dahil) × cetvel ağırlığı; projede gösterilmeyen ek, sehpa ve fire eklenmez.
   Duvar: 0,10 m² den küçük boşluk düşülmez. İç boya ve sıva: bütün boşluklar düşülür; boşluk yanları (kapı/pencere yan yüzleri) çizimden ölçülemiyorsa eklenmediği uyarı olarak yazılır.
