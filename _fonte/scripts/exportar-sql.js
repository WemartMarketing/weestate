// Gera o arquivo .sql (MySQL/MariaDB) com a estrutura e os dados atuais, para importar no phpMyAdmin.
//   node scripts/exportar-sql.js [saida.sql]     (padrão: ../_sql/weestate.sql, a pasta do site no repositório weestate)
// Lê o banco local (data/app.db). Usuários e sessões não vão no arquivo: o administrador vem do .env do site.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.argv[2] || path.join(root, '..', '_sql', 'weestate.sql'));
const db = new DatabaseSync(path.join(process.env.DATA_DIR || path.join(root, 'data'), 'app.db'), { readOnly: true });
const schema = fs.readFileSync(path.join(root, 'hostgator', '_sql', 'schema.sql'), 'utf8').replace(/^--.*$/gm, '').trim();

const TABLES = ['developments', 'income_bands', 'typologies', 'units', 'media', 'sync_runs', 'settings', 'audit_log'];
const ALL = ['login_attempts', 'sessions', 'audit_log', 'settings', 'sync_runs', 'media', 'units', 'typologies', 'income_bands', 'users', 'developments'];
const lit = (v) => {
  if (v === null || v === undefined) return 'NULL';
  if (typeof v === 'number' || typeof v === 'bigint') return String(v);
  return `'${String(v).replace(/\\/g, '\\\\').replace(/'/g, "\\'").replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\0/g, '\\0')}'`;
};
const q = (c) => (c === 'key' || c === 'value' ? `\`${c}\`` : c);

const lines = [
  '-- Vitrine de Empreendimentos — banco completo (estrutura + dados).',
  `-- Gerado em ${new Date().toISOString()}. Importar no phpMyAdmin, no banco criado no cPanel.`,
  '-- ATENÇÃO: apaga e recria as tabelas. O administrador é recriado a partir do .env na primeira visita ao site.',
  '',
  'SET NAMES utf8mb4;',
  "SET time_zone = '+00:00';",
  'SET FOREIGN_KEY_CHECKS = 0;',
  ...ALL.map((t) => `DROP TABLE IF EXISTS ${t};`),
  '',
  schema,
  '',
];
const counts = {};
for (const t of TABLES) {
  let rows = db.prepare(`SELECT * FROM ${t}`).all();
  if (t === 'settings') rows = rows.filter((r) => r.key !== 'config_admin');
  if (t === 'audit_log') rows = rows.map((r) => ({ ...r, user_id: null }));
  counts[t] = rows.length;
  if (!rows.length) continue;
  const cols = Object.keys(rows[0]);
  for (let i = 0; i < rows.length; i += 200) {
    const chunk = rows.slice(i, i + 200).map((r) => `(${cols.map((c) => lit(r[c])).join(',')})`);
    lines.push(`INSERT INTO ${t} (${cols.map(q).join(',')}) VALUES\n${chunk.join(',\n')};`);
  }
  lines.push('');
}
lines.push('SET FOREIGN_KEY_CHECKS = 1;', '');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, lines.join('\n'));
console.log(`✓ ${out} (${(fs.statSync(out).size / 1024).toFixed(0)} KB)`, counts);
