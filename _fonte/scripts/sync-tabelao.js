// Uso: npm run sync            -> coleta a interface pública do Tabelão Online e grava no banco
//      npm run sync -- --dry   -> só coleta e salva o JSON bruto em data/raw/
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR } from '../server/db.js';
import { collectFromSource } from '../server/tabelao/sync.js';
import { normalize } from '../server/tabelao/parse.js';
import { upsertFromSource } from '../server/developments.js';

const dry = process.argv.includes('--dry');
const t0 = Date.now();
const raw = await collectFromSource((s) => console.log('•', s));
const dir = path.join(DATA_DIR, 'raw');
fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, `tabelao-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
fs.writeFileSync(file, JSON.stringify({ collectedAt: new Date().toISOString(), ...raw }, null, 2));
const records = raw.records.map(normalize).filter((r) => r.name);
console.log(`Coletados ${records.length} (fonte informa: ${raw.totalLabel ?? '?'}) em ${((Date.now() - t0) / 1000).toFixed(0)}s → ${file}`);
if (!dry) {
  const expected = Number((raw.totalLabel || '').match(/\d+/)?.[0]) || null;
  const stats = upsertFromSource(records, { id: null, name: 'sincronização (CLI)' }, { source: 'tabelao', fullSync: !!expected && records.length >= expected });
  console.log(stats);
}
