// Fontes de dados do modo mapa. As duas têm o mesmo formato:
//   source.search(filtros, { bbox, limit, signal }) → resposta de GET /api/map (ver mapSearch.js)
//
// - httpSource: produção, consulta a API (PHP/MySQL na HostGator, ou o Node em desenvolvimento).
// - createMockSource: ~4 mil empreendimentos gerados no navegador, para testar zoom, clusters e o
//   limite de 500 pins sem mexer no banco. Ative abrindo a página com ?mock=1.
import { writeFilters } from './filters.js';
import { bboxParam, buildMeta, searchMap, MAP_LIMIT } from './mapSearch.js';

export const httpSource = {
  kind: 'api',
  async search(f, { bbox, limit = MAP_LIMIT, signal } = {}) {
    const qs = writeFilters({ ...f, view: '', mock: '' });
    if (f.cons) qs.set('cons', f.cons);
    if (bbox) qs.set('bbox', bboxParam(bbox));
    qs.set('limit', String(limit));
    const r = await fetch(`/api/map?${qs}`, { credentials: 'same-origin', signal });
    const data = await r.json().catch(() => null);
    if (!r.ok) throw new Error(data?.error || `Erro ${r.status}`);
    return data;
  },
};

let mockPromise = null;
/** covers: URLs de fotos reais, sorteadas para os itens de teste (opcional). */
export function createMockSource(covers = []) {
  mockPromise ||= import('../mock/empreendimentos.js').then(({ generateMockDevelopments }) => {
    const items = generateMockDevelopments({ count: 4078, covers });
    return {
      kind: 'mock',
      items,
      meta: buildMeta(items),
      async search(f, { bbox, limit = MAP_LIMIT, signal } = {}) {
        await new Promise((ok) => setTimeout(ok, 120)); // simula a latência da rede
        if (signal?.aborted) throw new DOMException('Abortado', 'AbortError');
        return searchMap(items, f, { bbox, limit });
      },
    };
  });
  return mockPromise;
}
