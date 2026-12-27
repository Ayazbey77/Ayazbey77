# AYAZ STUDIO

**Akıllı mimari ön etüt, kat planı, tefrişat ve yapı planlama platformu**
Hedef adres: `https://www.ayaz.org/app/`

Kullanıcı imar durumu / çap / aplikasyon belgesini veya TKGM parsel dosyasını aktarır; sistem parsel geometrisini, çekme mesafelerini, yapı yaklaşma sınırını, TAKS/KAKS/kat/yençok limitlerini, bina oturumunu ve ölçülü kat planı alternatiflerini **kurallı, matematiksel ve tekrarlanabilir** biçimde hesaplar. Yapay zekâ API'si, ücretli servis, dış sunucu veya API anahtarı kullanılmaz; tüm kütüphaneler uygulamanın kendi klasöründe barındırılır.

> Uygulama bir **ön etüt ve karar destek** yazılımıdır. Üretilen çizimler ruhsat veya uygulama projesi değildir. Mevzuat değerleri varsayılan parametrelerdir ve ilgili idare ile teyit edilmelidir.

---

## Geliştirme durumu (0.4.0)

| Aşama | Kapsam | Durum |
|---|---|---|
| 1 | Web arayüzü, belge yükleme + teyit (PDF/OCR/GeoJSON/KML), parsel geometrisi, imar hesabı, bina oturumu, temel kat planı | Tamamlandı |
| 2 | Daire dağıtımı, 3 yerleşim stratejisi + puanlı alternatifler, oda bölümleme, tefrişat, çakışma kontrolü, mobilya düzenleme | Tamamlandı |
| 3 | Villa (müstakil/ikiz/sıra yerleşim), ticari yapı (ofis/iş merkezi/showroom), 3D görünüm, 6 stilli cephe tasarımı | Tamamlandı |
| 4 | Yaklaşık metraj, maliyet (kullanıcı birim fiyatı), kat karşılığı yatırım analizi, rapor (tarayıcıdan PDF), proje kaydı | Tamamlandı |
| 5 | Kullanıcı hesapları, firma/ekip yönetimi ve proje paylaşımı, plan kotaları, PWA (mobil kurulum/çevrimdışı), DXF, sunucu görev kuyruğu + bildirim/e-posta | Tamamlandı |

**Fotogerçekçi görsel:** 3D görünümde "Gerçekçi malzeme ve ışık" ve "Fotogerçekçi render" (yol izleme / path tracing, `three-gpu-pathtracer`) tamamen kullanıcının tarayıcısında çalışır; API anahtarı ve ücret gerekmez, görsel planın birebir geometrisidir. Ayrıca "Gemini'de aç / ChatGPT'de aç" düğmeleri render'ı indirir, geometriyi korumaya yönelik ayrıntılı komutu panoya kopyalar ve servisi kullanıcının kendi hesabında açar (uygulama bu servislere veri göndermez). Gemini/ChatGPT'nin arka planda anahtarsız çağrılması teknik ve hukuki olarak mümkün olmadığından uygulanmamıştır.

**Bilinçli olarak yapılmayanlar:** abonelik ödeme tahsilatı (harici ücretli ödeme servisi gerektirir; plan kotaları `config.php` ve `firms.plan` ile yönetilir), yerel mağaza uygulaması (PWA ile ana ekrana kurulur), statik hesap. Ağır hesaplar (plan, oda, tefrişat) tarayıcıda yapılır; sunucu kuyruğu yedekleme ve e-posta gibi işler içindir.

## Plan düzenleme

- **Duvar taşıma:** Komple kat planı, Daire planı ve 3D kesit görünümünde sarı tutamaçları fareyle sürükleyin. Oda alanları, kapılar, pencereler ve tefrişat otomatik yeniden hesaplanır; asgari ölçünün altına inen oda kırmızı gösterilir.
- **m² ile düzenleme:** Oda tablosunda net m² yazıp Enter'a basın; uygun duvar otomatik kayar (komşu odanın asgari ölçüsü korunur).
- **Her daire ayrı:** Her kattaki her daire bağımsız düzenlenir; "aynı konumdaki diğer katlara uygula" ile düzen kopyalanabilir.
- Tüm adımlar Ctrl+Z ile geri alınır; "sıfırla" ile otomatik plana dönülür.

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
- **Biçimden bağımsız imar belgesi okuma:** Her belediyenin formatı farklı olduğundan ayrıştırıcı birden fazla stratejiyle çalışır: satır içi (“TAKS: 0,30”), tablo (etiket üstte, değer altta, aynı sütunda), alt satırdaki değer, birleşik yazım (“TAKS/KAKS: 0,30/1,50”, “Ön/Yan/Arka: 5/3/3”), plan lejantı (“A-4”, “E=1.50”, “Z+3”), cümle içi (“1254 ada 17 parsel … 1.120 m² yüzölçümlü”). Her adaya puan verilir; eşit güçte farklı değerler çelişkili işaretlenir. OCR hataları (O→0, ayrık ondalık, kayıp ondalık) düzeltilir; yan dönmüş fotoğraflar döndürülerek tekrar okunur. Koordinatlar Y/X veya X/Y sırasında, Türkçe binlik ayraçla veya enlem/boylam olarak okunur; ITRF96/ED50 ve DOM bilgisi yakalanır, koordinat alanı belge alanıyla karşılaştırılır. Terk/DOP ve net imar parseli alanı ayrıca okunur.
- **Belediye formatını öğrenme:** Okunan değerler tabloda düzeltilebilir. Kullanıcının girdiği değer belgede bulunursa önündeki etiket (ör. “YAPILAŞMA KATSAYISI”) o alan için öğrenilir ve aynı formattaki sonraki belgeler otomatik okunur (tarayıcıda saklanır).
- **Paftadan parsel çıkarma:** İmar durumu belgesindeki pafta görüntüsünde parselin içine dokunulduğunda (bilgisayar, telefon, tablet) ince kadastro çizgileri izlenir; YMA gibi etiket daireleri ve kalın plan çizgileri ayıklanır. Kadastro parseli ile plan çizgilerinin belirlediği yapılaşma alanı ayrı ayrı gösterilir; yola bakan kenarlar ön cephe olarak işaretlenir. Ölçek belgeden (1/1000 vb.) okunur, fotoğraflarda belgedeki alanla kalibre edilir. Sonuç parsel ekranında düzeltilebilir.
- **Eksik imar değerleri:** Belgede TAKS/emsal yoksa (ör. “Ruhsatlı teşekkül”, yalnızca Hmax ve nizam) hesap Hmax'tan tahmini kat adedi ve çekmelerle yapılır, uyarı verilir; bitişik nizamda yan bahçe 0 m alınır. Belgede bulunmayıp projede önceden bulunan değerler için kullanıcı uyarılır.
- **Daire dağılımı:** Yapı kurgusunda her daire tipi (1+0 … 5+1) için katta adet (− / +) ve istenen brüt m² girilir; karışık katlar (ör. 2 × 1+1 + 1 × 2+1) ve kata özel farklı dağılım desteklenir. Kat planı adayları arasından odaları gerçekten sığan aday seçilir. İstenenden küçük ama yaklaşık yasal alt sınırın (yönetmelik asgari oda ölçülerinden türetilmiş) üzerindeki daireler çizilir ve uyarılır; altındakiler “yasal sınır altı” olarak işaretlenir. Artan veya eksik m² için daire tipi tavsiyesi tek tıkla uygulanabilir.
- **Asgari çekirdek ve emsal:** Merdiven, asansör ve şaft mevzuat asgarisinde boyutlanır (kat sahanlığı kat holüyle ortak, şaft asansör yanındaki boşlukta, ortak duvarlar; asansörsüz binada 16 cm rıht; 3 katta asansör kuyusu yeri, 10+ katta 2 asansör; 21,50 m üzeri 2. kaçış merdiveni). Çekirdek emsal harici sayılarak kat alanına eklenir; kullanılamayan emsal için çatı katı vb. öneriler verilir. Yangın eşikleri 27.11.2026 tarihli yeni Bina Yangın Yönetmeliği ile teyit edilmelidir.
- **Bitişik / ikiz nizam:** Kullanıcıya hangi yan cephelerin komşuya bitişik olduğu sorulur; sağır cephelerde pencere, balkon ve cephe sayılmaz, odalar ön/arka cepheden ışık alır, planda komşu duvarı işaretlenir.
- **Emsal defteri (Sonuç → Emsal ve yasal alanlar):** Emsale dahil kat alanları; emsal harici merdiven/asansör/şaft, hava bacaları (PAİY m.32: 0,60 × 0,60 m, kat başına 4 piyese 1 baca), gerekirse ışıklık, balkonlar (net alanın %20'si) ve %30 sınırı kontrolü; bodrumda zorunlu otopark (20 m²/araç, Ek-1 oranları düzenlenebilir) ve sığınak; bodrum planındaki gerçek yerleşimle karşılaştırılır.
- **Denetim (madde numaralı):** Parsel, kütle, merdiven/asansör, daireler ve emsal; PAİY (RG 01.07.2026-33297 dahil) ve BYKHY maddeleriyle satır satır karşılaştırılır. Seviyeler: ihlal, eksik bilgi (değer varsayılmaz), uyarı, uygun, bilgi. Menüde canlı özet; bazı satırlarda tek tıkla düzeltme (`core/compliance.js`).
- **Bodrum kat planı (`core/basement.js`, `ui/basement.js`):** Zorunlu araç sayısı (Otopark Yön. Ek-1), sığınak (Sığınak Yön., RG 07.11.2025-33070) ve su deposu (PAİY m.36) hesaplanır; rampa (%20, 2,75 m), 6,00 m yol, 2,40 × 4,90 m yerler, dik açı girişli sığınak ve teknik hacimler çekirdekle hizalı yerleştirilir. Birden çok bodrum desteklenir; sığmayan ihtiyaç bildirilir. Kesit, PDF, DXF, IFC, mahal listesi, denetim ve metraj aynı planı kullanır. Düz arazi kabul edilir; rampa bina içinden geçerse zemin kat planı kendiliğinden değişmez.
- **Kesit, görünüş, kotlar:** A-A (merdivenden geçer) ve B-B kesitleri, dört görünüş, çatı planı ve aks/kolon önerisi kat planından türetilir; subasman ve kot zinciri ortaktır (`core/section.js`, `core/schedule.js`, `ui/technical.js`).
- **Güneş ve gölge:** 81 il konumu, tarih/saat, yere düşen gölge, cephe güneşlenme süresi; 3D görünüm aynı güneşi kullanır (`core/sun.js`).
- **Pafta seti ve dışa aktarma:** Antetli, gerçek ölçekli vektör PDF (pdf-lib, MIT); DXF (her pafta ayrı dosya), IFC 4.3 (`core/ifc.js`), XLSX. Katman, dosya, mahal ve IFC adları Mimarlık ve Mühendislik Projelerinin Dijital Olarak Hazırlanması Hakkında Yönetmelik (RG 05.08.2026-33331, yürürlük 01.09.2027) EK-2…EK-5 şablonlarındadır (`core/dijital.js`). Set ön etüt niteliğindedir.
- **Kütüphaneler:** pdf-lib ve @pdf-lib/fontkit (MIT), DejaVu Sans Condensed (serbest lisans, Latin alt kümesi).
- **Bina geneli hedef karışım:** Tip yüzdeleri ve kat başına daire sayısı girilir; daireler katlara alan dengesiyle dağıtılır. Seçenekler satılabilir alan, net/brüt verim, ortalama daire ve çekirdek payıyla karşılaştırılır ve sıralanır.
- **Çekme kat (isteğe bağlı) ve derin parsel:** Kalan emsal yeterliyse ve yençok izin veriyorsa ön cepheden ≥ 3 m çekilmiş kat ve teras (PAİY'de genel hüküm yoktur; plan notu izin vermelidir). Derin oturumda (ayrık nizam) koridor derinlemesine çalışan yerleşim de denenir.
- **Sunucu (isteğe bağlı):** PHP 8 + MySQL. Veritabanı yapılandırılmazsa uygulama "yerel mod"da tam çalışır; projeler tarayıcıda saklanır ve JSON olarak dışa/içe aktarılabilir.

## cPanel kurulumu

1. **Dosyalar:** `app/` klasörünün içeriğini `public_html/app/` altına yükleyin (Dosya Yöneticisi veya FTP). Ana sitenin dosyalarına dokunulmaz.
2. **Veritabanı:** cPanel → *MySQL Veritabanları* → yeni veritabanı + kullanıcı oluşturun, kullanıcıya tüm yetkileri verin. Ana sitenin veritabanından **ayrı** bir veritabanı önerilir.
3. **Şema:** phpMyAdmin → yeni veritabanı → *İçe Aktar* → `app/sql/schema.mysql.sql` (0.1 kurulumunu güncelliyorsanız ayrıca `migrate-002.mysql.sql`).
4. **Yapılandırma:** `app/config/config.sample.php` dosyasını `app/config/config.php` olarak kopyalayın, `dsn`, `user`, `pass` değerlerini girin. Mümkünse `upload_dir` için `public_html` dışında bir klasör verin (ör. `/home/KULLANICI/ayazstudio_uploads`).
5. **PHP sürümü:** cPanel → *MultiPHP Manager* → `/app` için PHP 8.1 veya üzeri; `pdo_mysql`, `fileinfo` eklentileri açık olmalı.
6. **SSL:** cPanel → *SSL/TLS Status* → AutoSSL. `.htaccess` HTTP isteklerini HTTPS'e yönlendirir.
7. **WhatsApp iletişim:** `config.php` içinde `contact.whatsapp` alanına numarayı ülke koduyla yazın (ör. `905321234567`). Sağ altta WhatsApp butonu, Projeler ekranında "WhatsApp ile yazın" ve Paylaş penceresinde "danış" seçeneği görünür. Numara boşken yalnızca "WhatsApp ile paylaş" çalışır. Sadece `wa.me` bağlantısı kullanılır; API veya anahtar gerekmez.
8. **Cron (arka plan görevleri):** cPanel → *Cron Jobs* → her 5 dakikada bir: `/usr/local/bin/php /home/KULLANICI/public_html/app/cron/worker.php >/dev/null 2>&1`. E-posta bildirimi için `config.php` içinde `mail.enabled = true`.
9. **Kontrol:** `https://www.ayaz.org/app/api/?r=health` → `{"ok":true,...,"db":true}`.
10. **Yedekleme:** cPanel → *Yedekleme* ile veritabanı ve `storage/` (veya `upload_dir`) düzenli yedeklenmelidir.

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

Uygulama Apache 2.4 + PHP 8.3 üzerinde (cPanel'e eşdeğer `.htaccess` kurallarıyla) saldırı simülasyonundan geçirilmiştir: **33 sunucu saldırı senaryosu + tarayıcıda kalıcı XSS denemesi, açık bulunmadı.** Bağımlılıklarda bilinen güvenlik açığı yoktur (`npm audit`: 0).

| Alan | Önlem | Test |
|---|---|---|
| Gizli dosyalar | `config/`, `lib/`, `sql/`, `storage/`, `cron/`, `.htaccess` web'e kapalı (403), dizin listeleme kapalı | ✓ |
| Oturum | HttpOnly + Secure + SameSite=Lax çerez, girişte kimlik yenileme (session fixation yok), boşta kalma süresi | ✓ |
| Şifre | Argon2id (yoksa bcrypt), en az 10 karakter, zamanlama saldırısına karşı sabit süreli doğrulama | ✓ |
| Kaba kuvvet | IP+e-posta başına 8, IP başına 30 hatalı deneme / 15 dk; kurbanın hesabı başkası tarafından kilitlenemez | ✓ |
| Spam | IP başına saatte 5 kayıt, firma başına günde 30 davet | ✓ |
| SQL enjeksiyonu | Tüm sorgular hazırlanmış ifade (PDO), kimlikler tamsayı doğrulamalı | ✓ |
| CSRF | Her POST'ta belirteç + Origin kontrolü, CORS izni yok | ✓ |
| Yetki (IDOR) | Proje/sürüm/yedek/firma işlemleri sahiplik veya firma üyeliğiyle sınırlı | ✓ |
| Dosya yükleme | Uzantı beyaz listesi, gerçek MIME + dosya imzası, çift uzantı/PHP gömülü dosya reddi, rastgele ad, web'den erişilemez depo | ✓ |
| XSS | Tüm çıktılar kaçışlı; dışarıdan gelen proje dosyaları beyaz listeyle temizlenir; CSP inline betikleri engeller | ✓ |
| Başlıklar | CSP, HSTS (HTTPS'te), X-Frame-Options, nosniff, Referrer-Policy, COOP; X-Powered-By kaldırılır | ✓ |
| Hata sızıntısı | Hata ayrıntısı kullanıcıya gösterilmez, sunucu günlüğüne yazılır | ✓ |

Testleri yeniden çalıştırmak için: `php tests/php/run.php` (API/güvenlik birim testleri) ve yalnızca **test/hazırlık ortamında** `AYAZ_URL=… AYAZ_ROOT=… php tests/security/attack.php` (sahte hesap oluşturur, canlı sitede çalıştırmayın).

### Canlıya geçiş güvenlik kontrol listesi

1. `https://www.ayaz.org/app/config/config.php` adresi **403** dönmeli (`.htaccess` etkin).
2. `config.php` dosya izni `640` veya `600`; veritabanı kullanıcısı yalnızca bu uygulamanın veritabanına yetkili olmalı.
3. `upload_dir` ve `backup_dir` mümkünse `public_html` dışında olmalı.
4. Yönetici (cPanel) hesabında iki adımlı doğrulama açık olmalı; cPanel yedekleri düzenli alınmalı.
5. Yeni üye kaydı istenmiyorsa `allow_registration => false`.
6. PHP sürümü güncel tutulmalı (8.1+; güvenlik güncellemeleri).

## Bilinen sınırlar

- Bina oturumu dikdörtgendir; çok düzensiz parsellerde yaklaşma sınırının tamamı kullanılamayabilir (fark ekranda raporlanır).
- Kat planı stratejileri: merkez çekirdek (≤ 4 daire), orta koridor + merkez/yan çekirdek (2–8 daire).
- Metraj taşıyıcı sistem miktarları statik proje olmadan kesin değildir; tüm varsayımlar Mevzuat parametreleri ekranında düzenlenebilir.
- Dar/derin dairelerde penceresiz bölge depo olarak ayrılır, geometri nedeniyle programa ek oda çıkabilir; ikisi de raporlanır.
- Belge ayrıştırma, yaygın imar durumu ifadelerini tanır; belediyeye özgü biçimlerde alanlar elle girilmelidir. Plan notları otomatik yorumlanmaz.
- Net alan, duvar kalınlığı parametreleri ve iç bölme payı ile yaklaşık hesaplanır.
