// Lista do comparador (até 4 empreendimentos), guardada no navegador.
const KEY = 'weestate:compare';
export const MAX_COMPARE = 4;
export const getCompare = () => { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch { return []; } };
export function toggleCompare(slug) {
  const cur = getCompare();
  const next = cur.includes(slug) ? cur.filter((s) => s !== slug) : [...cur, slug].slice(-MAX_COMPARE);
  localStorage.setItem(KEY, JSON.stringify(next));
  window.dispatchEvent(new Event('compare-change'));
  return next;
}
export function clearCompare() { localStorage.removeItem(KEY); window.dispatchEvent(new Event('compare-change')); }
