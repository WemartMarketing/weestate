// Regras de leitura/gravação de empreendimentos, usadas pela API, pelo importador e pela sincronização.
import { db, tx, setSetting } from './db.js';
import { audit, diffObjects } from './audit.js';
import { slugify, parseDelivery, parseRange } from './tabelao/parse.js';

export const DEV_FIELDS = [
  'name', 'developer', 'status', 'region', 'address', 'neighborhood', 'city', 'lat', 'lng',
  'min_price', 'area_label', 'area_min', 'area_max', 'dorms_label', 'dorms_min', 'dorms_max',
  'parking_label', 'parking_min', 'parking_max', 'outdoor_area', 'delivery_label', 'delivery_date',
  'units_available', 'book_url', 'cover_url', 'description', 'commercial_conditions', 'promotion',
  'source_updated_at', 'published',
];

// Campos que vêm da fonte e devem ser sobrescritos numa sincronização.
// Campos editoriais (descrição, condições, capa, coordenadas) nunca são apagados pela sync.
const SYNC_FIELDS = [
  'name', 'status', 'region', 'address', 'neighborhood', 'city', 'min_price', 'area_label', 'area_min',
  'area_max', 'dorms_label', 'dorms_min', 'dorms_max', 'parking_label', 'parking_min', 'parking_max',
  'outdoor_area', 'delivery_label', 'delivery_date', 'units_available', 'book_url', 'source_updated_at',
];

function uniqueSlug(base, exceptId) {
  let s = base || 'empreendimento';
  let i = 2;
  while (db.prepare('SELECT id FROM developments WHERE slug = ? AND id IS NOT ?').get(s, exceptId ?? null)) s = `${base}-${i++}`;
  return s;
}

/** Completa campos derivados a partir dos rótulos, quando editados manualmente. */
export function deriveFields(d) {
  const out = { ...d };
  if (d.area_label !== undefined && (d.area_min === undefined || d.area_min === null)) [out.area_min, out.area_max] = parseRange(d.area_label);
  if (d.dorms_label !== undefined && (d.dorms_min === undefined || d.dorms_min === null)) [out.dorms_min, out.dorms_max] = parseRange(d.dorms_label);
  if (d.parking_label !== undefined && (d.parking_min === undefined || d.parking_min === null)) [out.parking_min, out.parking_max] = parseRange(d.parking_label);
  if (d.delivery_label && !d.delivery_date) out.delivery_date = parseDelivery(d.delivery_label);
  return out;
}

function setBands(devId, bands) {
  db.prepare('DELETE FROM income_bands WHERE development_id = ?').run(devId);
  const ins = db.prepare('INSERT OR IGNORE INTO income_bands (development_id, code, income_limit) VALUES (?, ?, ?)');
  for (const b of bands || []) if (b?.code) ins.run(devId, String(b.code).toUpperCase(), b.income_limit ?? null);
}

export function getBands(devId) {
  return db.prepare('SELECT code, income_limit FROM income_bands WHERE development_id = ? ORDER BY code').all(devId);
}

export function createDevelopment(data, user, source = 'manual') {
  const d = deriveFields(data);
  const cols = DEV_FIELDS.filter((f) => d[f] !== undefined);
  const slug = uniqueSlug(slugify(d.slug || d.name));
  const r = db
    .prepare(
      `INSERT INTO developments (slug, source, source_key, ${cols.join(', ')})
       VALUES (?, ?, ?, ${cols.map(() => '?').join(', ')})`
    )
    .run(slug, d.source || source, d.source_key ?? null, ...cols.map((c) => d[c] ?? null));
  const id = Number(r.lastInsertRowid);
  if (d.income_bands) setBands(id, d.income_bands);
  audit(user, 'create', 'development', id, `Criou ${d.name}`, null);
  return id;
}

export function updateDevelopment(id, data, user, { fields = DEV_FIELDS, action = 'update' } = {}) {
  const before = db.prepare('SELECT * FROM developments WHERE id = ?').get(id);
  if (!before) return null;
  const d = deriveFields(data);
  const cols = fields.filter((f) => d[f] !== undefined);
  const diff = diffObjects(before, d, cols);
  if (d.income_bands) {
    const prev = JSON.stringify(getBands(id).map((b) => [b.code, b.income_limit]));
    const next = JSON.stringify([...d.income_bands].sort((a, b) => a.code.localeCompare(b.code)).map((b) => [b.code, b.income_limit ?? null]));
    if (prev !== next) diff.income_bands = [prev, next];
    setBands(id, d.income_bands);
  }
  if (Object.keys(diff).length) {
    const changed = cols.filter((c) => diff[c]);
    if (changed.length) {
      db.prepare(`UPDATE developments SET ${changed.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(
        ...changed.map((c) => d[c] ?? null),
        id
      );
    } else {
      db.prepare(`UPDATE developments SET updated_at = datetime('now') WHERE id = ?`).run(id);
    }
    audit(user, action, 'development', id, `${action === 'sync' ? 'Sincronizou' : 'Editou'} ${before.name}`, diff);
  }
  return diff;
}

/**
 * Upsert de registros normalizados vindos da fonte (sync) ou de planilha.
 * Registros ausentes na fonte NÃO são apagados: são marcados como "fora da fonte" (published=0) só na sync completa.
 */
export function upsertFromSource(records, user, { source = 'tabelao', fullSync = false } = {}) {
  const stats = { created: 0, updated: 0, unchanged: 0, unpublished: 0, errors: [] };
  tx(() => {
    const seen = new Set();
    for (const rec of records) {
      try {
        if (!rec.name) throw new Error('registro sem nome');
        const key = rec.source_key || slugify(`${rec.name}-${rec.address || ''}`);
        seen.add(key);
        const existing = db.prepare('SELECT id FROM developments WHERE source_key = ?').get(key);
        if (!existing) {
          createDevelopment({ ...rec, source_key: key, source }, user, source);
          stats.created++;
        } else {
          const diff = updateDevelopment(existing.id, { ...rec, published: 1 }, user, { fields: [...SYNC_FIELDS, 'published'], action: source === 'tabelao' ? 'sync' : 'import' });
          Object.keys(diff).length ? stats.updated++ : stats.unchanged++;
        }
      } catch (e) {
        stats.errors.push(`${rec?.name || '?'}: ${e.message}`);
      }
    }
    if (fullSync) {
      const rows = db.prepare('SELECT id, source_key, name FROM developments WHERE source = ? AND published = 1').all(source);
      for (const r of rows) {
        if (!seen.has(r.source_key)) {
          db.prepare(`UPDATE developments SET published = 0, updated_at = datetime('now') WHERE id = ?`).run(r.id);
          audit(user, 'sync', 'development', r.id, `Ocultou ${r.name} (não consta mais na fonte)`, { published: [1, 0] });
          stats.unpublished++;
        }
      }
    }
  });
  setSetting('last_commercial_update', new Date().toISOString());
  return stats;
}
