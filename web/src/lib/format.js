const brl = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const brl0 = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });

export const money = (v, exact = false) => (v == null || v === '' ? null : (exact ? brl : brl0).format(Number(v)));

export function moneyShort(v) {
  if (v == null) return null;
  if (v >= 1e6) return `R$ ${(v / 1e6).toLocaleString('pt-BR', { maximumFractionDigits: 2 })} mi`;
  if (v >= 1e3) return `R$ ${Math.round(v / 1e3)} mil`;
  return money(v);
}

/** Teto de renda: a fonte usa R$ 999.999.999,00 para "sem teto". */
export const incomeLimit = (v) => (v == null ? null : v >= 999999999 ? 'sem teto de renda' : `renda até ${money(v, true)}`);

export function dateBR(iso, withTime = false) {
  if (!iso) return null;
  const s = String(iso);
  const d = /^\d{4}-\d{2}-\d{2}$/.test(s) ? new Date(`${s}T12:00:00`) : new Date(s.includes('T') || s.endsWith('Z') ? s : `${s.replace(' ', 'T')}Z`);
  if (Number.isNaN(d.getTime())) return s;
  return d.toLocaleString('pt-BR', withTime ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' });
}

const MONTHS = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
export function deliveryText(d) {
  if (!d.delivery_date) return d.delivery_label || null;
  const [y, m] = d.delivery_date.split('-').map(Number);
  return `${MONTHS[m - 1]}/${y}`;
}

export const areaText = (d) => (d.area_label ? d.area_label.replace(/m²?$/, '') + ' m²' : null);

export function dormsText(label) {
  if (label == null) return null;
  if (label === '0') return 'Studio';
  return `${label.replace('0-', 'Studio a ')} dorm${label === '1' ? '' : 's'}`;
}

export function parkingText(label) {
  if (label == null) return null;
  if (label === '0') return 'Sem vaga';
  return `${label} vaga${label === '1' ? '' : 's'}`;
}

export const REGION_NAMES = { ZL: 'Zona Leste', ZN: 'Zona Norte', ZO: 'Zona Oeste', ZS: 'Zona Sul', Centro: 'Centro', 'Grande SP': 'Grande SP' };

export const STATUS_TONE = {
  Novidade: 'violet',
  Lançamento: 'blue',
  Lançado: 'teal',
  'Em Obras': 'amber',
  Entregue: 'green',
  Esgotado: 'gray',
};

export const UNIT_STATUS = {
  disponivel: { label: 'Disponível', tone: 'green' },
  reservado: { label: 'Reservado', tone: 'amber' },
  vendido: { label: 'Vendido', tone: 'gray' },
  bloqueado: { label: 'Bloqueado', tone: 'red' },
};

export const BAND_INFO = {
  FAIXA1: 'Faixa 1',
  HIS1: 'HIS 1',
  HIS2: 'HIS 2',
  HMP: 'HMP',
  R2V: 'R2V',
  SFH: 'SFH',
};
