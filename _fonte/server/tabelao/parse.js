// Converte o que a interface pública do Tabelão Online exibe (rótulos de acessibilidade
// do card + da ficha) em um registro normalizado. Não infere nada que não esteja na tela.

export const REGIONS = ['ZL', 'ZN', 'ZO', 'ZS', 'Centro', 'Grande SP'];
export const STATUSES = ['Novidade', 'Lançamento', 'Lançado', 'Em Obras', 'Entregue', 'Esgotado'];
export const BANDS = ['FAIXA1', 'HIS1', 'HIS2', 'HMP', 'R2V', 'SFH'];

const MONTHS = { jan: 1, fev: 2, mar: 3, abr: 4, mai: 5, jun: 6, jul: 7, ago: 8, set: 9, out: 10, nov: 11, dez: 12 };

export function parseBRL(s) {
  if (s == null) return null;
  const m = String(s).match(/-?[\d.]+(,\d+)?/);
  if (!m) return null;
  const n = Number(m[0].replace(/\./g, '').replace(',', '.'));
  return Number.isFinite(n) ? n : null;
}

export function parseRange(s) {
  if (s == null || s === '') return [null, null];
  const nums = String(s).match(/\d+(?:[.,]\d+)?/g);
  if (!nums) return [null, null];
  const v = nums.map((x) => Number(x.replace(',', '.')));
  return [Math.min(...v), Math.max(...v)];
}

export function parseDelivery(label) {
  // "dez./27", "dez/27", "ago./28"
  const m = String(label || '').toLowerCase().match(/([a-zç]{3})\.?\/?\s*(\d{2,4})/);
  if (!m || !MONTHS[m[1]]) return null;
  let y = Number(m[2]);
  if (y < 100) y += 2000;
  return `${y}-${String(MONTHS[m[1]]).padStart(2, '0')}`;
}

export function slugify(s) {
  return String(s)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

/**
 * @param {{card:string, det:string[], link:string|null}} raw
 */
export function normalize(raw) {
  const card = String(raw.card || '').split('\n').map((s) => s.trim()).filter(Boolean);
  const det = (raw.det || []).map((s) => String(s).trim()).filter(Boolean);

  // "-" na fonte significa "sem informação".
  const clean = (v) => (v == null || v === '-' || v === '' ? null : v);
  const kv = {};
  for (const line of det) {
    const m = line.match(/^([^:]+):\s*(.*)$/);
    if (m) kv[m[1].trim()] = clean(m[2].trim());
  }

  // Ficha: ["Caixa de diálogo", nome, região, status, ...]; card: [status, região, nome, endereço - região, ...]
  const di = det[0] === 'Caixa de diálogo' ? 1 : 0;
  const ci = card.indexOf('A partir de');
  const cardHead = ci > 0 ? card.slice(0, ci) : card.slice(0, 4);

  const name = det[di] && !det[di].includes(':') ? det[di] : cardHead.find((x) => !STATUSES.includes(x) && !REGIONS.includes(x));
  const region = [...det.slice(di, di + 4), ...cardHead].find((x) => REGIONS.includes(x)) || null;
  const status = [...det.slice(di, di + 4), ...cardHead].find((x) => STATUSES.includes(x)) || null;

  const cardAddr = cardHead[cardHead.length - 1] || '';
  const address = kv['Endereço'] || cardAddr.replace(/\s+-\s+(ZL|ZN|ZO|ZS|Centro|Grande SP)$/, '');
  const parts = address.split(',').map((s) => s.trim());
  const neighborhood = parts.length > 1 ? parts[parts.length - 1] : null;

  const bands = [];
  const bi = det.indexOf('Faixas de renda');
  if (bi >= 0) {
    for (const line of det.slice(bi + 1)) {
      const m = line.match(/^([A-Z0-9]+)\s*\((.*)\)$/);
      if (m) bands.push({ code: m[1], income_limit: parseBRL(m[2]) });
      else if (BANDS.includes(line)) bands.push({ code: line, income_limit: null });
    }
  }
  if (!bands.length) {
    const cb = card.indexOf('Faixas de renda');
    if (cb >= 0) for (const c of card.slice(cb + 1)) if (BANDS.includes(c)) bands.push({ code: c, income_limit: null });
  }

  const updated = card.find((l) => l.startsWith('Atualizado:'));
  const updatedISO = updated ? updated.replace('Atualizado:', '').trim().split('/').reverse().join('-') : null;

  // Valores do card usados apenas quando a ficha não trouxe o campo.
  const cardVal = (label) => {
    const i = card.indexOf(label);
    return i > 0 ? clean(card[i - 1]) : null;
  };

  const has = (k) => Object.prototype.hasOwnProperty.call(kv, k);
  const area = has('Área') ? kv['Área'] : cardVal('Área');
  const dorms = has('Dorms') ? kv['Dorms'] : cardVal('Dorms');
  const parking = has('Vagas') ? kv['Vagas'] : cardVal('Vagas');
  const [aMin, aMax] = parseRange(area);
  const [dMin, dMax] = parseRange(dorms);
  const [pMin, pMax] = parseRange(parking);
  const delivery = has('Entrega') ? kv['Entrega'] : cardVal('Entrega');
  const units = has('Unidades') ? kv['Unidades'] : cardVal('Unidades');
  const minPrice = parseBRL(kv['Valor mínimo']);

  return {
    source: 'tabelao',
    source_key: slugify(`${name}-${address}`),
    slug: slugify(name),
    name,
    status,
    region,
    address,
    neighborhood,
    city: region === 'Grande SP' ? null : 'São Paulo',
    // A fonte exibe R$ 0,00 para esgotados: tratado como "sem valor informado".
    min_price: minPrice > 0 ? minPrice : null,
    area_label: area || null,
    area_min: aMin,
    area_max: aMax,
    dorms_label: dorms || null,
    dorms_min: dMin,
    dorms_max: dMax,
    parking_label: parking ?? null,
    parking_min: pMin,
    parking_max: pMax,
    outdoor_area: has('Área externa') ? kv['Área externa'] : cardVal('Área externa'),
    delivery_label: delivery || null,
    delivery_date: parseDelivery(delivery),
    units_available: units != null && /\d/.test(units) ? Number(String(units).replace(/\D/g, '')) : null,
    book_url: raw.link || null,
    source_updated_at: updatedISO,
    income_bands: bands,
  };
}
