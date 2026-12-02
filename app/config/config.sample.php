<?php
/**
 * AYAZ STUDIO yapılandırması
 * Bu dosyayı config.php adıyla kopyalayın ve değerleri düzenleyin. config.php sürüm kontrolüne eklenmez.
 * Veritabanı tanımlanmazsa uygulama "yerel mod"da çalışır (projeler tarayıcıda saklanır).
 */
return [
    'db' => [
        // cPanel > MySQL Veritabanları ile oluşturduğunuz veritabanı
        'dsn'  => 'mysql:host=localhost;dbname=CPANELKULLANICI_ayazstudio;charset=utf8mb4',
        'user' => 'CPANELKULLANICI_ayazstudio',
        'pass' => 'GUCLU_BIR_SIFRE',
    ],
    'app' => [
        'base_path' => '/app/',
        'force_https' => true,              // SSL kuruluysa açık bırakın; SSL yoksa false yapın            // https://www.ayaz.org/app/
        'allow_registration' => true,       // yeni üye kaydı açık/kapalı
        'session_idle' => 7200,             // saniye
        'upload_dir' => null,               // null: app/storage/uploads (web erişimine kapalı). Tercihen public_html dışı bir yol verin.
        'session_path' => null,
        'backup_dir' => null,               // null: app/storage/backups
        'default_plan' => 'standart',
    ],
    // Plan kotaları (null = sınırsız). Ödeme tahsilatı uygulamada yoktur; plan, firms.plan sütunuyla atanır.
    'plans' => [
        'bireysel' => ['projects' => 20],
        'standart' => ['projects' => 200, 'members' => 10],
        'kurumsal' => ['projects' => null, 'members' => null],
    ],
    // İletişim: WhatsApp numarası ülke koduyla, yalnızca rakam (ör. 905321234567). Boşsa "bize yazın" butonu gizlenir.
    'contact' => [
        'whatsapp' => '',
        'whatsapp_message' => 'Merhaba, AYAZ STUDIO üzerinden ulaşıyorum.',
        'company' => 'Ayaz İnşaat',
    ],
    // E-posta bildirimi (PHP mail(); cPanel'de genellikle hazırdır)
    'mail' => [
        'enabled' => false,
        'from' => 'AYAZ STUDIO <noreply@ayaz.org>',
        'notify' => true,
    ],
];
