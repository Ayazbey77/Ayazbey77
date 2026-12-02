# AYAZ STUDIO

**Akıllı mimari ön etüt, kat planı, tefrişat ve yapı planlama platformu**
Hedef adres: `https://www.ayaz.org/app/`

Kullanıcı imar durumu / çap / aplikasyon belgesini veya TKGM parsel dosyasını aktarır; sistem parsel geometrisini, çekme mesafelerini, yapı yaklaşma sınırını, TAKS/KAKS/kat/yençok limitlerini, bina oturumunu ve ölçülü kat planı alternatiflerini **kurallı, matematiksel ve tekrarlanabilir** biçimde hesaplar. Yapay zekâ API'si, ücretli servis, dış sunucu veya API anahtarı kullanılmaz; tüm kütüphaneler uygulamanın kendi klasöründe barındırılır.

> Uygulama bir **ön etüt ve karar destek** yazılımıdır. Üretilen çizimler ruhsat veya uygulama projesi değildir. Mevzuat değerleri varsayılan parametrelerdir ve ilgili idare ile teyit edilmelidir.

---

## Geliştirme durumu

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | Web arayüzü, belge yükleme + teyit, parsel geometrisi, imar hesabı, 2D bina oturumu, temel apartman kat planı | **Tamamlandı** |
| 2 | Daire dağıtım motoru, oda oluşturma, tefrişat, çakışma kontrolleri, alternatifler | Daire dağıtımı + alternatifler tamam; **oda ve tefrişat geliştiriliyor** |
| 3 | Villa, ticari yapı, 3D, cephe tasarımı | Henüz yok (arayüzde açıkça belirtilir; yalnızca şematik ön cephe var) |
| 4 | Metraj, yaklaşık maliyet, PDF rapor, proje kaydı | Proje kaydı + yazdırılabilir rapor (tarayıcıdan PDF) var; metraj/maliyet yok |
| 5 | Hesaplar, firma, abonelik, mobil | Kullanıcı hesabı var; firma/abonelik yok |

Geliştirilmemiş bir özellik arayüzde "Aşama N'de geliştirilecek" olarak gösterilir; hesaplanmamış değer (ör. metraj) gösterilmez.

---

## Klasör yapısı

```
app/                         → sunucuda public_html/app/ klasörüne kopyalanır
├── index.php                uygulama kabuğu (CSP, CSRF belirteci)
├── .htaccess                HTTPS, iç klasörlere erişim yasağı, MIME
├── api/index.php            JSON API: /app/api/?r=<eylem>
├── lib/                     PHP çekirdeği (web erişimine kapalı)
│   ├── bootstrap.php        Config, Db (PDO), Http, Security (oturum/CSRF), Auth, doğrulayıcılar
│   ├── Api.php              eylem tablosu (beyaz liste), kayıt/giriş/çıkış
│   ├── Projects.php         kullanıcı bazlı proje CRUD + sürüm geçmişi
│   └── Documents.php        güvenli belge yükleme (boyut, uzantı, MIME, dosya imzası)
├── config/config.sample.php yapılandırma şablonu (config.php git'e girmez)
├── sql/schema.mysql.sql     MySQL şeması (sql/schema.sqlite.sql: test eşdeğeri)
├── storage/                 yüklenen belgeler (web erişimine kapalı)
├── rules/rules-tr.json      mevzuat / proje parametreleri (kaynak + teyit notlu)
└── assets/
    ├── css/app.css
    ├── js/
    │   ├── core/            saf hesap motorları (DOM yok; Node testleriyle aynı kod)
    │   │   ├── geometry.js  alan, açı, biçim, traverse, ofset (çekme), iç dikdörtgen
    │   │   ├── zoning.js    imar motoru ve belirleyici kısıt açıklamaları
    │   │   ├── floorplan.js çekirdek + daire dağıtımı + 3 yerleşim stratejisi + puanlama
    │   │   ├── advisor.js   akıllı denge (daire karışımı önerileri)
    │   │   ├── docparse.js  imar belgesi metin ayrıştırıcı
    │   │   ├── geoimport.js GeoJSON / KML / koordinat listesi → yerel metre
    │   │   ├── fields.js    veri kaynağı (belge/elle/hesap) ve teyit durumu modeli
    │   │   └── rules.js     parametre erişimi + proje bazlı override
    │   ├── ui/              SVG çizim görüntüleyici, çizim üreticileri, DOM yardımcıları
    │   ├── views/           ekranlar (projeler, belge, parsel, imar, kurgu, sonuç, mevzuat, hesap, rapor)
    │   ├── services/        sunucu API istemcisi, PDF/OCR metin çıkarma
    │   ├── state/store.js   proje durumu, geri al/ileri al, yerel kayıt
    │   ├── engine.js        hesap boru hattı (önbellekli)
    │   └── main.js          kabuk ve yönlendirme
    └── vendor/              pdf.js, tesseract.js (+ Türkçe dil verisi), polygon-clipping — yerel kopyalar
tests/
├── js/*.test.mjs            Node test çalıştırıcısı ile birim testleri
├── php/run.php              API + güvenlik entegrasyon testleri (SQLite + PHP yerleşik sunucu)
└── fixtures/                örnek imar durumu metni
```

## Teknik mimari

- **Hesaplar tarayıcıda** çalışır (ES modülleri, derleme adımı yok). Motorlar saf fonksiyondur; aynı dosyalar Node.js testlerinde doğrudan çalıştırılır.
- **Deterministik:** rastgelelik kullanılmaz. Kat planı alternatifleri analitik tarama (çekirdek konumu, satır derinliği, daire sırası) ile bulunur; aynı girdi daima aynı sonucu verir.
- **Veri kaynağı izleme:** her alan `{ v, src: 'doc'|'user'|'calc', st: 'verified'|'unverified'|'conflict'|'missing', snippet }` biçiminde saklanır. Belgeden gelen değer teyit edilene kadar "Teyit bekliyor" rozetiyle görünür; çelişkili değerler seçim yapılana kadar boş kalır.
- **Mevzuat parametreleri** kod içine gömülmez: `rules/rules-tr.json`. Her parametrenin kaynağı ve "teyit edilmeli" işareti vardır; proje bazında "Mevzuat parametreleri" ekranından değiştirilebilir.
- **Geometri:** koordinatlar metre tabanlı yerel sistemdedir. Konveks parsellerde çekme, kenar ofset yarı-düzlemleriyle kesilerek; içbükey parsellerde parsel − ∪(kenar şeritleri) boolean farkıyla hesaplanır (dar boyun ve çok parçalı sonuçlar dahil). Bina oturumu, ön kenar çerçevesinde yaklaşma sınırına sığan ve TAKS/emsal hedefiyle sınırlanan en büyük dikdörtgendir (1 cm hassasiyet).
- **Belge okuma:** PDF metin katmanı pdf.js ile, taranmış belge ve fotoğraflar yerel Tesseract OCR (WebAssembly, Türkçe) ile okunur. Belge sunucuya gönderilmeden tarayıcıda işlenir; kullanıcı giriş yaptıysa orijinal dosya ayrıca güvenli depoya yüklenir.
- **Sunucu (isteğe bağlı):** PHP 8 + MySQL. Veritabanı yapılandırılmazsa uygulama "yerel mod"da tam çalışır; projeler tarayıcıda saklanır ve JSON olarak dışa/içe aktarılabilir.

## cPanel kurulumu

1. **Dosyalar:** `app/` klasörünün içeriğini `public_html/app/` altına yükleyin (Dosya Yöneticisi veya FTP). Ana sitenin dosyalarına dokunulmaz.
2. **Veritabanı:** cPanel → *MySQL Veritabanları* → yeni veritabanı + kullanıcı oluşturun, kullanıcıya tüm yetkileri verin. Ana sitenin veritabanından **ayrı** bir veritabanı önerilir.
3. **Şema:** phpMyAdmin → yeni veritabanı → *İçe Aktar* → `app/sql/schema.mysql.sql`.
4. **Yapılandırma:** `app/config/config.sample.php` dosyasını `app/config/config.php` olarak kopyalayın, `dsn`, `user`, `pass` değerlerini girin. Mümkünse `upload_dir` için `public_html` dışında bir klasör verin (ör. `/home/KULLANICI/ayazstudio_uploads`).
5. **PHP sürümü:** cPanel → *MultiPHP Manager* → `/app` için PHP 8.1 veya üzeri; `pdo_mysql`, `fileinfo` eklentileri açık olmalı.
6. **SSL:** cPanel → *SSL/TLS Status* → AutoSSL. `.htaccess` HTTP isteklerini HTTPS'e yönlendirir.
7. **Kontrol:** `https://www.ayaz.org/app/api/?r=health` → `{"ok":true,...,"db":true}`.
8. **Yedekleme:** cPanel → *Yedekleme* ile veritabanı ve `storage/` (veya `upload_dir`) düzenli yedeklenmelidir.

### Ana siteye bağlantı

Ana sitede yalnızca bir bağlantı eklenir (başka değişiklik gerekmez):

```html
<a href="/app/" class="ayaz-studio-link">AYAZ STUDIO</a>
```

## Testler

```bash
npm test            # JS birim testleri (Node 18+): geometri, imar, kat planı, belge ayrıştırma, aktarım
php tests/php/run.php   # API, oturum, CSRF, yetki, SQL enjeksiyonu, dosya doğrulama (SQLite ile)
```

Test senaryoları arasında: 20×30 m dikdörtgen parsel, yamuk parsel (analitik referansla), içbükey L ve dambıl biçimli parseller, imar belgesinden aktarılan parsel, çekmelerle yapılaşabilir alanın kalmadığı parsel, zemin ticari + üst kat konut, iki 2+1 daireli kat, bir 1+1 + bir 3+1 daireli kat bulunur.

## Güvenlik

- Oturum çerezi `HttpOnly`, `Secure` (HTTPS'te), `SameSite=Lax`; girişte oturum kimliği yenilenir, boşta kalma süresi sınırlı.
- Tüm POST isteklerinde CSRF belirteci + aynı köken kontrolü.
- Şifreler `password_hash` (Argon2id, yoksa bcrypt) ile; başarısız girişler IP/e-posta bazında sınırlandırılır.
- Tüm sorgular PDO hazırlanmış ifadeleriyle; projeler her sorguda `user_id` ile sınırlandırılır.
- Yükleme: 20 MB sınırı, uzantı beyaz listesi, `finfo` MIME + dosya imzası kontrolü, rastgele dosya adı, web erişimine kapalı depo.
- İçerik Güvenlik Politikası (CSP): yalnızca kendi kaynaklar; `wasm-unsafe-eval` yalnızca yerel OCR için.

## Bilinen sınırlar (Aşama 1)

- Bina oturumu dikdörtgendir; çok düzensiz parsellerde yaklaşma sınırının tamamı kullanılamayabilir (fark ekranda raporlanır).
- Kat planı stratejileri: merkez çekirdek (≤ 4 daire), orta koridor + merkez/yan çekirdek (2–8 daire).
- Belge ayrıştırma, yaygın imar durumu ifadelerini tanır; belediyeye özgü biçimlerde alanlar elle girilmelidir. Plan notları otomatik yorumlanmaz.
- Net alan, duvar kalınlığı parametreleri ve iç bölme payı ile yaklaşık hesaplanır.
