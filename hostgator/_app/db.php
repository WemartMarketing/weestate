<?php
// Banco SQLite (PDO). Mesmo esquema da versão Node: o arquivo app.db é compatível entre as duas.
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    if (!is_dir(DATA_DIR)) mkdir(DATA_DIR, 0755, true);
    $pdo = new PDO('sqlite:' . DATA_DIR . '/app.db');
    $pdo->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
    $pdo->setAttribute(PDO::ATTR_DEFAULT_FETCH_MODE, PDO::FETCH_ASSOC);
    $pdo->setAttribute(PDO::ATTR_TIMEOUT, 10);
    $pdo->exec('PRAGMA foreign_keys = ON');
    $pdo->exec('PRAGMA busy_timeout = 10000');
    migrate($pdo);
    ensureConfigAdmin($pdo);
    return $pdo;
}

/** Executa com parâmetros tipados (o PDO trataria tudo como texto). */
function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $i = 1;
    foreach ($args as $v) {
        if ($v === null) $st->bindValue($i++, null, PDO::PARAM_NULL);
        elseif (is_bool($v)) $st->bindValue($i++, $v ? 1 : 0, PDO::PARAM_INT);
        elseif (is_int($v)) $st->bindValue($i++, $v, PDO::PARAM_INT);
        elseif (is_float($v)) $st->bindValue($i++, (string)$v, PDO::PARAM_STR);
        else $st->bindValue($i++, (string)$v, PDO::PARAM_STR);
    }
    $st->execute();
    return $st;
}
function one(string $sql, array $args = []): ?array { $r = q($sql, $args)->fetch(); return $r === false ? null : $r; }
function all(string $sql, array $args = []): array { return q($sql, $args)->fetchAll(); }
function insert(string $sql, array $args = []): int { q($sql, $args); return (int)db()->lastInsertId(); }

function tx(callable $fn)
{
    $pdo = db();
    $pdo->beginTransaction();
    try { $r = $fn(); $pdo->commit(); return $r; }
    catch (Throwable $e) { $pdo->rollBack(); throw $e; }
}

function getSetting(string $key): ?string
{
    $r = one('SELECT value FROM settings WHERE key = ?', [$key]);
    return $r['value'] ?? null;
}
function setSetting(string $key, ?string $value): void
{
    q('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', [$key, $value]);
}
function nowIso(): string { return gmdate('Y-m-d\TH:i:s.v\Z'); }

function migrate(PDO $pdo): void
{
    $migrations = [
        <<<SQL
  CREATE TABLE developments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL UNIQUE, name TEXT NOT NULL, developer TEXT, status TEXT, region TEXT,
    address TEXT, neighborhood TEXT, city TEXT, lat REAL, lng REAL, min_price REAL,
    area_label TEXT, area_min REAL, area_max REAL, dorms_label TEXT, dorms_min INTEGER, dorms_max INTEGER,
    parking_label TEXT, parking_min INTEGER, parking_max INTEGER, outdoor_area TEXT, delivery_label TEXT, delivery_date TEXT,
    units_available INTEGER, book_url TEXT, cover_url TEXT, description TEXT, commercial_conditions TEXT, promotion TEXT,
    source TEXT NOT NULL DEFAULT 'manual', source_key TEXT UNIQUE, source_updated_at TEXT, published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE income_bands (id INTEGER PRIMARY KEY AUTOINCREMENT, development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    code TEXT NOT NULL, income_limit REAL, UNIQUE(development_id, code));
  CREATE TABLE typologies (id INTEGER PRIMARY KEY AUTOINCREMENT, development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    name TEXT NOT NULL, area REAL, dorms INTEGER, suites INTEGER, parking INTEGER, price_from REAL, floorplan_url TEXT, notes TEXT, sort INTEGER DEFAULT 0);
  CREATE TABLE units (id INTEGER PRIMARY KEY AUTOINCREMENT, development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    typology_id INTEGER REFERENCES typologies(id) ON DELETE SET NULL, tower TEXT, number TEXT NOT NULL, floor TEXT, area REAL, dorms INTEGER,
    parking INTEGER, price REAL, status TEXT NOT NULL DEFAULT 'disponivel', income_band TEXT, notes TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE(development_id, tower, number));
  CREATE TABLE media (id INTEGER PRIMARY KEY AUTOINCREMENT, development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    kind TEXT NOT NULL, title TEXT, url TEXT NOT NULL, sort INTEGER DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'editor', active INTEGER NOT NULL DEFAULT 1, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires_at TEXT NOT NULL);
  CREATE TABLE audit_log (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER REFERENCES users(id) ON DELETE SET NULL, user_name TEXT,
    action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, summary TEXT, diff TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
  CREATE TABLE sync_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT, status TEXT NOT NULL DEFAULT 'running', stats TEXT, error TEXT);
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE INDEX idx_dev_region ON developments(region);
  CREATE INDEX idx_dev_status ON developments(status);
  CREATE INDEX idx_units_dev ON units(development_id);
  CREATE INDEX idx_media_dev ON media(development_id);
  CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
SQL,
    ];
    $pdo->exec('CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)');
    // Tabela só da versão PHP (limite de tentativas de login, já que não há memória entre requisições).
    $pdo->exec('CREATE TABLE IF NOT EXISTS login_attempts (ip TEXT NOT NULL, at INTEGER NOT NULL)');
    $done = array_map('intval', $pdo->query('SELECT n FROM _migrations')->fetchAll(PDO::FETCH_COLUMN));
    foreach ($migrations as $i => $sql) {
        if (in_array($i, $done, true)) continue;
        $pdo->beginTransaction();
        try {
            $pdo->exec($sql);
            $pdo->prepare('INSERT INTO _migrations (n) VALUES (?)')->execute([$i]);
            $pdo->commit();
        } catch (Throwable $e) { $pdo->rollBack(); throw $e; }
    }
}

/** Cria (ou redefine) o administrador de _app/config.php. Roda uma vez por combinação e-mail/senha e por banco. */
function ensureConfigAdmin(PDO $pdo): void
{
    if (!defined('ADMIN_EMAIL') || !defined('ADMIN_PASSWORD') || strlen(ADMIN_PASSWORD) < 8 || str_starts_with(ADMIN_EMAIL, '__')) return;
    $mark = hash('sha256', ADMIN_EMAIL . "\0" . ADMIN_PASSWORD);
    $st = $pdo->prepare("SELECT value FROM settings WHERE key = 'config_admin'");
    $st->execute();
    if ($st->fetchColumn() === $mark) return;
    $hash = password_hash(ADMIN_PASSWORD, PASSWORD_DEFAULT);
    $u = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $u->execute([ADMIN_EMAIL]);
    $id = $u->fetchColumn();
    if ($id) $pdo->prepare("UPDATE users SET password_hash = ?, role = 'admin', active = 1 WHERE id = ?")->execute([$hash, $id]);
    else $pdo->prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')")->execute([defined('ADMIN_NAME') ? ADMIN_NAME : 'Administrador', ADMIN_EMAIL, $hash]);
    $pdo->prepare("INSERT INTO settings (key, value) VALUES ('config_admin', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value")->execute([$mark]);
}
