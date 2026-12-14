// Filtros aplicados no navegador (busca instantânea). Estado guardado na URL.
// O mesmo conjunto de chaves é enviado para GET /api/map (ver docs/MAPA.md).
export const KEYS = ['q', 'region', 'status', 'dorms', 'parking', 'band', 'outdoor', 'dev', 'bairro', 'cidade', 'tipo', 'stage', 'prog', 'avail', 'min', 'max', 'amin', 'amax', 'until', 'sort', 'view', 'mock'];
export const LIST_KEYS = ['region', 'status', 'dorms', 'band', 'outdoor', 'dev', 'bairro', 'cidade', 'tipo', 'stage', 'prog'];

export function readFilters(sp) {
  const f = {};
  for (const k of KEYS) {
    const v = sp.get(k);
    f[k] = LIST_KEYS.includes(k) ? (v ? v.split(',') : []) : v || '';
  }
  f.view ||= 'cards';
  f.sort ||= 'relevancia';
  return f;
}

export function writeFilters(f) {
  const sp = new URLSearchParams();
  for (const k of KEYS) {
    const v = f[k];
    if (Array.isArray(v) ? v.length : v && !(k === 'view' && v === 'cards') && !(k === 'sort' && v === 'relevancia')) {
      sp.set(k, Array.isArray(v) ? v.join(',') : v);
    }
  }
  return sp;
}

const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const STATUS_ORDER = ['Novidade', 'Lançamento', 'Lançado', 'Em Obras', 'Entregue', 'Esgotado'];

export function applyFilters(items, f) {
  const q = norm(f.q).trim();
  const terms = q ? q.split(/\s+/) : [];
  let out = items.filter((d) => {
    if (terms.length) {
      const hay = norm(`${d.name} ${d.address} ${d.neighborhood} ${d.region} ${d.status} ${d.developer || ''} ${(d.bands || []).join(' ')}`);
      if (!terms.every((t) => hay.includes(t))) return false;
    }
    if (f.region.length && !f.region.includes(d.region)) return false;
    if (f.status.length && !f.status.includes(d.status)) return false;
    if (f.outdoor.length && !f.outdoor.includes(d.outdoor_area)) return false;
    if (f.band.length && !(d.bands || []).some((b) => f.band.includes(b))) return false;
    if (f.dev.length && !f.dev.includes(d.developer)) return false;
    if (f.bairro.length && !f.bairro.includes(d.neighborhood)) return false;
    if (f.cidade.length && !f.cidade.includes(d.city)) return false;
    if (f.tipo.length && !(d.typologies || []).some((t) => f.tipo.includes(t))) return false;
    if (f.stage.length && !f.stage.includes(d.construction_stage)) return false;
    if (f.prog.length && !f.prog.includes(d.housing_program)) return false;
    if (f.avail === '1' && d.units_available != null && !(d.units_available > 0)) return false;
    if (f.amin || f.amax) {
      // Metragem: o intervalo do empreendimento precisa cruzar o intervalo pedido.
      let mn = d.area_min, mx = d.area_max;
      if (mn == null) [mn, mx] = rangeOf(d.area_label);
      if (mn == null) return false;
      if (f.amin && !((mx ?? mn) >= Number(f.amin))) return false;
      if (f.amax && !(mn <= Number(f.amax))) return false;
    }
    if (f.dorms.length) {
      const [mn, mx] = rangeOf(d.dorms_label);
      if (mn == null) return false;
      const ok = f.dorms.some((x) => (x === '3' ? mx >= 3 : Number(x) >= mn && Number(x) <= mx));
      if (!ok) return false;
    }
    if (f.parking) {
      const [mn, mx] = rangeOf(d.parking_label);
      if (mn == null) return false;
      if (f.parking === 'com' && !(mx > 0)) return false;
      if (f.parking === 'sem' && mn !== 0) return false;
    }
    if (f.min && !(d.min_price >= Number(f.min))) return false;
    if (f.max && !(d.min_price && d.min_price <= Number(f.max))) return false;
    if (f.until && !(d.delivery_date && d.delivery_date <= f.until)) return false;
    return true;
  });
  const by = {
    relevancia: (a, b) => (b.min_price ? 1 : 0) - (a.min_price ? 1 : 0) || (b.cover_url ? 1 : 0) - (a.cover_url ? 1 : 0) || STATUS_ORDER.indexOf(a.status) - STATUS_ORDER.indexOf(b.status) || a.name.localeCompare(b.name, 'pt-BR'),
    preco_asc: (a, b) => (a.min_price ?? Infinity) - (b.min_price ?? Infinity),
    preco_desc: (a, b) => (b.min_price ?? -Infinity) - (a.min_price ?? -Infinity),
    entrega: (a, b) => (a.delivery_date || '9999').localeCompare(b.delivery_date || '9999'),
    nome: (a, b) => a.name.localeCompare(b.name, 'pt-BR'),
    unidades: (a, b) => (b.units_available ?? -1) - (a.units_available ?? -1),
  }[f.sort] || (() => 0);
  out = [...out].sort(by);
  return out;
}

function rangeOf(label) {
  if (label == null) return [null, null];
  const n = String(label).match(/\d+/g);
  if (!n) return [null, null];
  const v = n.map(Number);
  return [Math.min(...v), Math.max(...v)];
}

export function activeCount(f) {
  return LIST_KEYS.reduce((s, k) => s + (f[k].length ? 1 : 0), 0) + (f.parking ? 1 : 0) + (f.min || f.max ? 1 : 0) + (f.amin || f.amax ? 1 : 0) + (f.until ? 1 : 0) + (f.avail ? 1 : 0);
}
