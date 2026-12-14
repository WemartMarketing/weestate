// Banco persistente: SQLite embutido no Node (node:sqlite), arquivo em data/app.db.
import { DatabaseSync } from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
export const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

export const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
db.exec('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

const MIGRATIONS = [
  `
  CREATE TABLE developments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    developer TEXT,
    status TEXT,                -- Novidade | Lançamento | Lançado | Em Obras | Entregue | Esgotado
    region TEXT,                -- ZL | ZN | ZO | ZS | Centro | Grande SP
    address TEXT,
    neighborhood TEXT,
    city TEXT,
    lat REAL, lng REAL,
    min_price REAL,             -- "Valor mínimo" exato da fonte (R$)
    area_label TEXT, area_min REAL, area_max REAL,
    dorms_label TEXT, dorms_min INTEGER, dorms_max INTEGER,
    parking_label TEXT, parking_min INTEGER, parking_max INTEGER,
    outdoor_area TEXT,          -- Varanda | Sacada | ...
    delivery_label TEXT,        -- ex.: dez./27
    delivery_date TEXT,         -- YYYY-MM (derivado do rótulo)
    units_available INTEGER,
    book_url TEXT,              -- link "Tabela/Book" da fonte
    cover_url TEXT,
    description TEXT,
    commercial_conditions TEXT,
    promotion TEXT,
    source TEXT NOT NULL DEFAULT 'manual',   -- tabelao | manual | planilha
    source_key TEXT UNIQUE,
    source_updated_at TEXT,     -- "Atualizado: dd/mm/aaaa" exibido na fonte
    published INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE income_bands (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    code TEXT NOT NULL,         -- FAIXA1 | HIS1 | HIS2 | HMP | R2V | SFH
    income_limit REAL,          -- valor exibido entre parênteses na fonte
    UNIQUE(development_id, code)
  );
  CREATE TABLE typologies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    name TEXT NOT NULL,
    area REAL, dorms INTEGER, suites INTEGER, parking INTEGER,
    price_from REAL,
    floorplan_url TEXT,
    notes TEXT,
    sort INTEGER DEFAULT 0
  );
  CREATE TABLE units (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    typology_id INTEGER REFERENCES typologies(id) ON DELETE SET NULL,
    tower TEXT, number TEXT NOT NULL, floor TEXT,
    area REAL, dorms INTEGER, parking INTEGER,
    price REAL,
    status TEXT NOT NULL DEFAULT 'disponivel',  -- disponivel | reservado | vendido | bloqueado
    income_band TEXT,
    notes TEXT,
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    UNIQUE(development_id, tower, number)
  );
  CREATE TABLE media (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    development_id INTEGER NOT NULL REFERENCES developments(id) ON DELETE CASCADE,
    kind TEXT NOT NULL,         -- foto | perspectiva | planta | documento | link | video
    title TEXT,
    url TEXT NOT NULL,          -- externo (http...) ou /uploads/...
    sort INTEGER DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'editor',    -- admin | editor | leitor
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at TEXT NOT NULL
  );
  CREATE TABLE audit_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
    user_name TEXT,
    action TEXT NOT NULL,       -- create | update | delete | import | sync | login
    entity TEXT NOT NULL,
    entity_id INTEGER,
    summary TEXT,
    diff TEXT,                  -- JSON {campo: [antes, depois]}
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE sync_runs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    started_at TEXT NOT NULL DEFAULT (datetime('now')),
    finished_at TEXT,
    status TEXT NOT NULL DEFAULT 'running',
    stats TEXT,
    error TEXT
  );
  CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE INDEX idx_dev_region ON developments(region);
  CREATE INDEX idx_dev_status ON developments(status);
  CREATE INDEX idx_units_dev ON units(development_id);
  CREATE INDEX idx_media_dev ON media(development_id);
  CREATE INDEX idx_audit_entity ON audit_log(entity, entity_id);
  `,
  // 1: cadastro de corretores com aprovação
  `
  ALTER TABLE users ADD COLUMN phone TEXT;
  ALTER TABLE users ADD COLUMN creci TEXT;
  ALTER TABLE users ADD COLUMN agency TEXT;
  ALTER TABLE users ADD COLUMN status TEXT NOT NULL DEFAULT 'ativo';  -- pendente | ativo | recusado
  ALTER TABLE users ADD COLUMN reviewed_at TEXT;
  ALTER TABLE users ADD COLUMN reviewed_by INTEGER;
  CREATE INDEX idx_users_status ON users(status);
  `,
];

db.exec('CREATE TABLE IF NOT EXISTS _migrations (n INTEGER PRIMARY KEY)');
const done = new Set(db.prepare('SELECT n FROM _migrations').all().map((r) => r.n));
MIGRATIONS.forEach((sql, i) => {
  if (done.has(i)) return;
  db.exec('BEGIN');
  try {
    db.exec(sql);
    db.prepare('INSERT INTO _migrations (n) VALUES (?)').run(i);
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
});

export function tx(fn) {
  db.exec('BEGIN');
  try {
    const r = fn();
    db.exec('COMMIT');
    return r;
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}

export function getSetting(key) {
  return db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? null;
}
export function setSetting(key, value) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);
}
