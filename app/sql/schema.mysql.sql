-- AYAZ STUDIO – MySQL 5.7+/MariaDB 10.3+ şeması (utf8mb4)
-- cPanel > phpMyAdmin > İçe Aktar ile yükleyin. Ana sitenin veritabanından ayrı bir veritabanı kullanılması önerilir.

SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS firms (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  name VARCHAR(160) NOT NULL,
  plan VARCHAR(30) NOT NULL DEFAULT 'standart',
  created_at DATETIME NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  email VARCHAR(190) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  name VARCHAR(120) NOT NULL DEFAULT '',
  role ENUM('user','admin') NOT NULL DEFAULT 'user',
  status ENUM('active','disabled') NOT NULL DEFAULT 'active',
  firm_id INT UNSIGNED NULL,
  firm_role ENUM('owner','member') NULL,
  created_at DATETIME NOT NULL,
  last_login_at DATETIME NULL,
  UNIQUE KEY uq_users_email (email),
  KEY ix_users_firm (firm_id),
  CONSTRAINT fk_users_firm FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  ip VARCHAR(45) NOT NULL,
  email VARCHAR(190) NOT NULL,
  success TINYINT(1) NOT NULL DEFAULT 0,
  attempted_at DATETIME NOT NULL,
  KEY ix_la_ip (ip, attempted_at),
  KEY ix_la_email (email, attempted_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Proje verisi (parsel, imar, kurgu, alternatif seçimi, kaynak/teyit durumları) JSON olarak saklanır.
-- Hesap sonuçları deterministik olduğundan saklanmaz; açılışta yeniden hesaplanır.
CREATE TABLE IF NOT EXISTS projects (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  name VARCHAR(160) NOT NULL,
  building_type ENUM('apartman','villa','ticari') NOT NULL DEFAULT 'apartman',
  data LONGTEXT NOT NULL,
  schema_version SMALLINT UNSIGNED NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL,
  updated_at DATETIME NOT NULL,
  deleted_at DATETIME NULL,
  firm_id INT UNSIGNED NULL,
  KEY ix_projects_firm (firm_id),
  KEY ix_projects_user (user_id, deleted_at, updated_at),
  CONSTRAINT fk_projects_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS project_versions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  project_id INT UNSIGNED NOT NULL,
  data LONGTEXT NOT NULL,
  note VARCHAR(200) NULL,
  created_at DATETIME NOT NULL,
  KEY ix_pv_project (project_id, id),
  CONSTRAINT fk_pv_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS documents (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  project_id INT UNSIGNED NULL,
  original_name VARCHAR(200) NOT NULL,
  stored_name VARCHAR(64) NOT NULL,
  mime VARCHAR(60) NOT NULL,
  size INT UNSIGNED NOT NULL,
  sha256 CHAR(64) NOT NULL,
  doc_type ENUM('imar','cap','aplikasyon','kadastro','diger') NOT NULL DEFAULT 'diger',
  created_at DATETIME NOT NULL,
  KEY ix_docs_user (user_id),
  KEY ix_docs_project (project_id),
  CONSTRAINT fk_docs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
  CONSTRAINT fk_docs_project FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- İleri aşama altyapısı: sunucu taraflı görev kuyruğu (cPanel Cron) ve bildirimler.
-- Aşama 1'de bu tabloları kullanan bir işlem yoktur; şema geriye dönük uyumluluk için şimdiden tanımlıdır.
CREATE TABLE IF NOT EXISTS jobs (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  project_id INT UNSIGNED NULL,
  type VARCHAR(40) NOT NULL,
  status ENUM('queued','running','done','failed') NOT NULL DEFAULT 'queued',
  payload LONGTEXT NULL,
  result LONGTEXT NULL,
  attempts TINYINT UNSIGNED NOT NULL DEFAULT 0,
  error VARCHAR(500) NULL,
  created_at DATETIME NOT NULL,
  started_at DATETIME NULL,
  finished_at DATETIME NULL,
  KEY ix_jobs_status (status, created_at),
  CONSTRAINT fk_jobs_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS notifications (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  user_id INT UNSIGNED NOT NULL,
  title VARCHAR(160) NOT NULL,
  body TEXT NULL,
  read_at DATETIME NULL,
  created_at DATETIME NOT NULL,
  KEY ix_notif_user (user_id, read_at),
  CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- Mevzuat kural setleri: varsayılan set rules/rules-tr.json dosyasındadır.
-- İleri aşamada belediye bazlı kural setleri bu tabloda sürümlenecektir.
CREATE TABLE IF NOT EXISTS regulation_sets (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  code VARCHAR(60) NOT NULL,
  version VARCHAR(20) NOT NULL,
  title VARCHAR(200) NOT NULL,
  data LONGTEXT NOT NULL,
  valid_from DATE NULL,
  created_at DATETIME NOT NULL,
  UNIQUE KEY uq_reg (code, version)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS firm_invites (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  firm_id INT UNSIGNED NOT NULL,
  code CHAR(16) NOT NULL,
  email VARCHAR(190) NULL,
  created_by INT UNSIGNED NOT NULL,
  created_at DATETIME NOT NULL,
  used_at DATETIME NULL,
  UNIQUE KEY uq_invite_code (code),
  CONSTRAINT fk_inv_firm FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
