import { readFilters } from '../../web/src/lib/filters.js';
import { searchMap, parseBbox } from '../../web/src/lib/mapSearch.js';
import { Router } from 'express';
import { db, getSetting } from '../db.js';
import { canSeeCommercial } from '../auth.js';

const r = Router();

const SORTS = {
  relevancia: `(min_price IS NULL), CASE status WHEN 'Novidade' THEN 0 WHEN 'Lançamento' THEN 1 WHEN 'Lançado' THEN 2 WHEN 'Em Obras' THEN 3 WHEN 'Entregue' THEN 4 ELSE 5 END, name`,
  preco_asc: 'min_price IS NULL, min_price ASC',
  preco_desc: 'min_price IS NULL, min_price DESC',
  entrega: 'delivery_date IS NULL, delivery_date ASC',
  nome: 'name COLLATE NOCASE',
  unidades: 'units_available IS NULL, units_available DESC',
  atualizacao: 'source_updated_at DESC, updated_at DESC',
};

function listQuery(q, { includeUnpublished = false } = {}) {
  const where = [];
  const args = [];
  if (!includeUnpublished) where.push('d.published = 1');
  const csv = (v) => (v ? String(v).split(',').filter(Boolean) : []);
  const inList = (col, vals) => {
    if (!vals.length) return;
    where.push(`${col} IN (${vals.map(() => '?').join(',')})`);
    args.push(...vals);
  };
  if (q.q) {
    const term = `%${String(q.q).trim()}%`;
    where.push('(d.name LIKE ? OR d.address LIKE ? OR d.neighborhood LIKE ? OR d.developer LIKE ?)');
    args.push(term, term, term, term);
  }
  inList('d.region', csv(q.region));
  inList('d.status', csv(q.status));
  inList('d.outdoor_area', csv(q.outdoor));
  if (q.minPrice) { where.push('d.min_price >= ?'); args.push(Number(q.minPrice)); }
  if (q.maxPrice) { where.push('d.min_price <= ?'); args.push(Number(q.maxPrice)); }
  const dorms = csv(q.dorms).map(Number);
  if (dorms.length) {
    where.push(`(${dorms.map((n) => (n >= 3 ? 'd.dorms_max >= 3' : '(d.dorms_min <= ? AND d.dorms_max >= ?)')).join(' OR ')})`);
    dorms.forEach((n) => n < 3 && args.push(n, n));
  }
  if (q.parking === 'com') where.push('d.parking_max > 0');
  if (q.parking === 'sem') where.push('d.parking_min = 0');
  const bands = csv(q.band);
  if (bands.length) {
    where.push(`EXISTS (SELECT 1 FROM income_bands b WHERE b.development_id = d.id AND b.code IN (${bands.map(() => '?').join(',')}))`);
    args.push(...bands);
  }
  if (q.promo === '1') where.push("COALESCE(d.promotion, '') <> ''");
  if (q.deliveryUntil) { where.push('d.delivery_date <= ?'); args.push(q.deliveryUntil); }
  const order = SORTS[q.sort] || SORTS.relevancia;
  return { sql: `FROM developments d ${where.length ? 'WHERE ' + where.join(' AND ') : ''}`, args, order };
}

export function listDevelopments(q, opts) {
  const { sql, args, order } = listQuery(q, opts);
  const rows = db
    .prepare(
      `SELECT d.id, d.slug, d.name, d.developer, d.status, d.region, d.address, d.neighborhood, d.city, d.lat, d.lng,
        d.min_price, d.area_label, d.area_min, d.area_max, d.dorms_label, d.parking_label, d.parking_max, d.outdoor_area, d.delivery_label,
        d.delivery_date, d.units_available, d.book_url, d.promotion, d.published, d.source, d.source_updated_at, d.updated_at,
        COALESCE(d.cover_url, (SELECT url FROM media m WHERE m.development_id = d.id AND m.kind IN ('foto','perspectiva') ORDER BY sort, id LIMIT 1)) AS cover_url,
        (SELECT group_concat(code, ',') FROM income_bands b WHERE b.development_id = d.id) AS bands,
        (SELECT group_concat(name, char(10)) FROM (SELECT DISTINCT t.name FROM typologies t WHERE t.development_id = d.id ORDER BY t.name)) AS typologies,
        NULLIF(MAX(COALESCE((SELECT MAX(t.price_from) FROM typologies t WHERE t.development_id = d.id), 0),
                   COALESCE((SELECT MAX(u.price) FROM units u WHERE u.development_id = d.id AND u.status = 'disponivel'), 0)), 0) AS max_price
       ${sql} ORDER BY ${order}`
    )
    .all(...args);
  return rows.map((r) => ({ ...r, bands: r.bands ? r.bands.split(',') : [], typologies: r.typologies ? r.typologies.split('\n') : [] }));
}

export function getDevelopmentFull(where, val) {
  const d = db.prepare(`SELECT * FROM developments WHERE ${where} = ?`).get(val);
  if (!d) return null;
  d.income_bands = db.prepare('SELECT code, income_limit FROM income_bands WHERE development_id = ? ORDER BY code').all(d.id);
  d.typologies = db.prepare('SELECT * FROM typologies WHERE development_id = ? ORDER BY sort, area').all(d.id);
  d.units = db.prepare('SELECT * FROM units WHERE development_id = ? ORDER BY tower, CAST(number AS INTEGER), number').all(d.id);
  d.media = db.prepare('SELECT * FROM media WHERE development_id = ? ORDER BY kind, sort, id').all(d.id);
  return d;
}

// Sem login aprovado: fotos e dados gerais, sem valores, espelho, plantas nem materiais (igual a _app/developments.php).
const LOCKED_MEDIA = new Set(['planta', 'tabela', 'documento', 'video', 'link']);
function publicQuery(q) {
  const { min, max, minPrice, maxPrice, ...rest } = q;
  if (['preco_asc', 'preco_desc'].includes(rest.sort)) delete rest.sort;
  return rest;
}
const stripListItem = (d) => ({ ...d, min_price: null, max_price: null, book_url: null, promotion: null, locked: true });
function stripFull(d) {
  return {
    ...d, min_price: null, book_url: null, promotion: null, commercial_conditions: null,
    units: [], units_locked: d.units.length,
    typologies: d.typologies.map((t) => ({ ...t, price_from: null, floorplan_url: null })),
    media: d.media.filter((m) => !LOCKED_MEDIA.has(m.kind)),
    locked_media: d.media.filter((m) => LOCKED_MEDIA.has(m.kind)).length,
    locked: true,
  };
}

r.get('/meta', (req, res) => {
  const c = db.prepare('SELECT COUNT(*) n, MIN(min_price) pmin, MAX(min_price) pmax FROM developments WHERE published = 1').get();
  const last = db.prepare("SELECT MAX(source_updated_at) v FROM developments WHERE published = 1").get().v;
  const distinct = (col) => db.prepare(`SELECT DISTINCT ${col} v FROM developments WHERE published = 1 AND ${col} IS NOT NULL AND ${col} <> '' ORDER BY 1`).all().map((x) => x.v);
  res.json({
    total: c.n,
    priceMin: canSeeCommercial(req.user) ? c.pmin : null,
    priceMax: canSeeCommercial(req.user) ? c.pmax : null,
    locked: !canSeeCommercial(req.user),
    lastCommercialUpdate: getSetting('last_commercial_update'),
    lastSourceUpdate: last,
    regions: distinct('region'),
    statuses: distinct('status'),
    outdoor: distinct('outdoor_area'),
    bands: db.prepare('SELECT DISTINCT code v FROM income_bands b JOIN developments d ON d.id = b.development_id WHERE d.published = 1 ORDER BY 1').all().map((x) => x.v),
    developers: distinct('developer'),
    neighborhoods: distinct('neighborhood'),
    cities: distinct('city'),
    typologies: db.prepare('SELECT DISTINCT t.name v FROM typologies t JOIN developments d ON d.id = t.development_id WHERE d.published = 1 ORDER BY 1').all().map((x) => x.v),
    map: { cartoKey: process.env.CARTO_BASEMAPS_KEY || null, url: process.env.MAP_TILES_URL || null, attribution: process.env.MAP_TILES_ATTRIBUTION || null },
  });
});

r.get('/developments', (req, res) => {
  if (canSeeCommercial(req.user)) return res.json(listDevelopments(req.query));
  res.json(listDevelopments(publicQuery(req.query)).map(stripListItem));
});

// Modo mapa (desenvolvimento). Em produção quem responde é o PHP: _app/developments.php → mapSearch().
r.get('/map', (req, res) => {
  const ok = canSeeCommercial(req.user);
  const f = readFilters(new URLSearchParams(ok ? req.query : publicQuery(req.query)));
  const all = listDevelopments({ sort: f.sort });
  const out = searchMap(all, f, { bbox: parseBbox(req.query.bbox), limit: req.query.limit });
  if (!ok) out.items = out.items.map(stripListItem);
  res.json(out);
});

r.get('/developments/:slug', (req, res) => {
  const d = getDevelopmentFull('slug', req.params.slug);
  if (!d || (!d.published && !req.user)) return res.status(404).json({ error: 'Empreendimento não encontrado' });
  res.json(canSeeCommercial(req.user) ? d : stripFull(d));
});

export default r;
