-- Estrutura do banco da vitrine (MySQL/MariaDB). O site cria estas tabelas sozinho se não existirem.

CREATE TABLE IF NOT EXISTS developments (
  id INT AUTO_INCREMENT PRIMARY KEY, slug VARCHAR(191) NOT NULL UNIQUE, name VARCHAR(255) NOT NULL, developer VARCHAR(255) NULL,
  status VARCHAR(40) NULL, region VARCHAR(40) NULL, address VARCHAR(500) NULL, neighborhood VARCHAR(191) NULL, city VARCHAR(191) NULL,
  lat DOUBLE NULL, lng DOUBLE NULL, min_price DOUBLE NULL,
  area_label VARCHAR(100) NULL, area_min DOUBLE NULL, area_max DOUBLE NULL,
  dorms_label VARCHAR(100) NULL, dorms_min INT NULL, dorms_max INT NULL,
  parking_label VARCHAR(100) NULL, parking_min INT NULL, parking_max INT NULL,
  outdoor_area VARCHAR(100) NULL, delivery_label VARCHAR(40) NULL, delivery_date VARCHAR(10) NULL, units_available INT NULL,
  book_url TEXT NULL, cover_url TEXT NULL, description TEXT NULL, commercial_conditions TEXT NULL, promotion TEXT NULL,
  source VARCHAR(20) NOT NULL DEFAULT 'manual', source_key VARCHAR(191) NULL UNIQUE, source_updated_at VARCHAR(32) NULL,
  published TINYINT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_dev_region (region), INDEX idx_dev_status (status), INDEX idx_dev_geo (lat, lng)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS income_bands (
  id INT AUTO_INCREMENT PRIMARY KEY, development_id INT NOT NULL, code VARCHAR(20) NOT NULL, income_limit DOUBLE NULL,
  UNIQUE KEY uq_band (development_id, code),
  CONSTRAINT fk_band_dev FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS typologies (
  id INT AUTO_INCREMENT PRIMARY KEY, development_id INT NOT NULL, name VARCHAR(255) NOT NULL,
  area DOUBLE NULL, dorms INT NULL, suites INT NULL, parking INT NULL, price_from DOUBLE NULL,
  floorplan_url TEXT NULL, notes TEXT NULL, sort INT DEFAULT 0,
  CONSTRAINT fk_typo_dev FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS units (
  id INT AUTO_INCREMENT PRIMARY KEY, development_id INT NOT NULL, typology_id INT NULL,
  tower VARCHAR(50) NOT NULL DEFAULT '', number VARCHAR(50) NOT NULL, floor VARCHAR(50) NULL,
  area DOUBLE NULL, dorms INT NULL, parking INT NULL, price DOUBLE NULL,
  status VARCHAR(20) NOT NULL DEFAULT 'disponivel', income_band VARCHAR(20) NULL, notes TEXT NULL,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_unit (development_id, tower, number), INDEX idx_units_dev (development_id),
  CONSTRAINT fk_unit_dev FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE CASCADE,
  CONSTRAINT fk_unit_typo FOREIGN KEY (typology_id) REFERENCES typologies(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS media (
  id INT AUTO_INCREMENT PRIMARY KEY, development_id INT NOT NULL, kind VARCHAR(20) NOT NULL, title VARCHAR(500) NULL,
  url VARCHAR(1000) NOT NULL, sort INT DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_media_dev (development_id),
  CONSTRAINT fk_media_dev FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS users (
  id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(255) NOT NULL, email VARCHAR(191) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL, role VARCHAR(20) NOT NULL DEFAULT 'editor', active TINYINT NOT NULL DEFAULT 1,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash CHAR(64) PRIMARY KEY, user_id INT NOT NULL, expires_at VARCHAR(40) NOT NULL,
  CONSTRAINT fk_sess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS audit_log (
  id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, user_name VARCHAR(255) NULL, action VARCHAR(20) NOT NULL,
  entity VARCHAR(40) NOT NULL, entity_id INT NULL, summary TEXT NULL, diff MEDIUMTEXT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, INDEX idx_audit_entity (entity, entity_id),
  CONSTRAINT fk_audit_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE SET NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS sync_runs (
  id INT AUTO_INCREMENT PRIMARY KEY, source VARCHAR(20) NOT NULL, started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at DATETIME NULL, status VARCHAR(20) NOT NULL DEFAULT 'running', stats TEXT NULL, error TEXT NULL
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS settings (`key` VARCHAR(100) PRIMARY KEY, `value` MEDIUMTEXT NULL) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TABLE IF NOT EXISTS login_attempts (ip VARCHAR(64) NOT NULL, at INT NOT NULL, INDEX idx_login_ip (ip)) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

