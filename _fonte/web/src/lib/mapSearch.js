// Busca do modo mapa: filtros + área visível (bbox) + limite de pins.
//
// Este arquivo é a REFERÊNCIA do contrato de GET /api/map. Ele é usado:
//   - no navegador, pela fonte de dados de teste (?mock=1);
//   - no servidor Node de desenvolvimento (server/routes/public.js).
// A versão de produção (PHP/MySQL) faz o mesmo em SQL: _app/developments.php → mapSearch().
//
// Resposta:
// {
//   total:    resultados do filtro que têm coordenadas (o "4.078" de "Exibindo 500 de 4.078")
//   inView:   quantos desses estão dentro da área visível
//   shown:    quantos pins vieram nesta resposta (≤ limit)
//   limit:    teto de pins por resposta
//   noCoords: resultados do filtro sem latitude/longitude (não aparecem no mapa)
//   extent:   { s, w, n, e } que enquadra TODOS os resultados do filtro (para "ver todos")
//   items:    pins da área visível, na ordem escolhida (sort), cortados em `limit`
// }
import { applyFilters } from './filters.js';

export const MAP_LIMIT = 500;
export const MAP_LIMIT_MAX = 2000;

/** "w,s,e,n" → { w, s, e, n } (ou null se ausente/ inválido). */
export function parseBbox(v) {
  if (!v) return null;
  const n = String(v).split(',').map(Number);
  if (n.length !== 4 || n.some((x) => !Number.isFinite(x))) return null;
  const [w, s, e, nn] = n;
  return { w: Math.min(w, e), s: Math.min(s, nn), e: Math.max(w, e), n: Math.max(s, nn) };
}

export const bboxParam = (b) => (b ? [b.w, b.s, b.e, b.n].map((x) => x.toFixed(5)).join(',') : '');

export const hasCoords = (d) => d.lat != null && d.lng != null && Number.isFinite(Number(d.lat)) && Number.isFinite(Number(d.lng));

const inside = (b) => (d) => d.lat >= b.s && d.lat <= b.n && d.lng >= b.w && d.lng <= b.e;

/** Campos que o mapa e a lista lateral usam (o resto fica na página de detalhes). */
export function toPin(d) {
  return {
    id: d.id, slug: d.slug, name: d.name, developer: d.developer ?? null, status: d.status,
    region: d.region, neighborhood: d.neighborhood, city: d.city,
    lat: Number(d.lat), lng: Number(d.lng),
    min_price: d.min_price ?? null, max_price: d.max_price ?? null,
    dorms_label: d.dorms_label ?? null, area_label: d.area_label ?? null,
    parking_label: d.parking_label ?? null, delivery_label: d.delivery_label ?? null, delivery_date: d.delivery_date ?? null,
    units_available: d.units_available ?? null, promotion: d.promotion ?? null,
    typologies: d.typologies || [], bands: d.bands || [], cover_url: d.cover_url ?? null,
    ...(d.mock ? { mock: true } : {}),
  };
}

export function extentOf(list) {
  if (!list.length) return null;
  let s = 90, w = 180, n = -90, e = -180;
  for (const d of list) {
    if (d.lat < s) s = d.lat;
    if (d.lat > n) n = d.lat;
    if (d.lng < w) w = d.lng;
    if (d.lng > e) e = d.lng;
  }
  return { s, w, n, e };
}

/**
 * @param items  empreendimentos completos (mesmo formato de GET /api/developments)
 * @param f      filtros já lidos com readFilters()
 * @param opts   { bbox: {w,s,e,n}|null, limit }
 */
export function searchMap(items, f, { bbox = null, limit = MAP_LIMIT } = {}) {
  const lim = Math.max(1, Math.min(MAP_LIMIT_MAX, Number(limit) || MAP_LIMIT));
  const filtered = applyFilters(items, f); // já vem ordenado por f.sort
  const geo = [];
  for (const d of filtered) if (hasCoords(d)) geo.push({ ...d, lat: Number(d.lat), lng: Number(d.lng) });
  const view = bbox ? geo.filter(inside(bbox)) : geo;
  const pins = view.slice(0, lim).map(toPin);
  return {
    total: geo.length,
    inView: view.length,
    shown: pins.length,
    limit: lim,
    noCoords: filtered.length - geo.length,
    extent: extentOf(geo),
    items: pins,
  };
}

/** Opções de filtro a partir de uma lista (usado pelos dados de teste; em produção vem de /api/meta). */
export function buildMeta(items) {
  const uniq = (fn) => [...new Set(items.flatMap((d) => [].concat(fn(d) ?? [])).filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b), 'pt-BR'));
  const prices = items.map((d) => d.min_price).filter(Boolean);
  return {
    total: items.length,
    priceMin: prices.length ? Math.min(...prices) : null,
    priceMax: prices.length ? Math.max(...prices) : null,
    regions: uniq((d) => d.region),
    statuses: uniq((d) => d.status),
    outdoor: uniq((d) => d.outdoor_area),
    bands: uniq((d) => d.bands),
    developers: uniq((d) => d.developer),
    neighborhoods: uniq((d) => d.neighborhood),
    cities: uniq((d) => d.city),
    typologies: uniq((d) => d.typologies),
  };
}
