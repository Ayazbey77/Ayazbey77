-- AYAZ STUDIO 0.1 → 0.2 geçişi (mevcut kurulumlar için; yeni kurulumda schema.mysql.sql yeterlidir)
ALTER TABLE firms ADD COLUMN plan VARCHAR(30) NOT NULL DEFAULT 'standart';
ALTER TABLE users ADD COLUMN firm_role ENUM('owner','member') NULL AFTER firm_id;
ALTER TABLE projects ADD COLUMN firm_id INT UNSIGNED NULL, ADD KEY ix_projects_firm (firm_id);
CREATE TABLE IF NOT EXISTS firm_invites (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY, firm_id INT UNSIGNED NOT NULL, code CHAR(16) NOT NULL, email VARCHAR(190) NULL,
  created_by INT UNSIGNED NOT NULL, created_at DATETIME NOT NULL, used_at DATETIME NULL, UNIQUE KEY uq_invite_code (code),
  CONSTRAINT fk_inv_firm FOREIGN KEY (firm_id) REFERENCES firms(id) ON DELETE CASCADE
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
