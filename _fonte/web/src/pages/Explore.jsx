import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { useCatalog } from '../components/SiteLayout.jsx';
import { useSession } from '../lib/session.jsx';
import { FilterBar, MoreFilters } from '../components/Filters.jsx';
import { DevCard, DevRow, CardSkeletons } from '../components/DevCard.jsx';
import { readFilters, writeFilters, applyFilters } from '../lib/filters.js';

import { httpSource, createMockSource } from '../lib/mapSource.js';

const MapExplorer = lazy(() => import('../components/map/MapExplorer.jsx'));

const PAGE = 24;

export default function Explore({ tenant = null }) {
  const priceLocked = !useSession().user;
  const catalog = useCatalog();
  const [sp, setSp] = useSearchParams();
  const f = useMemo(() => readFilters(sp), [sp]);
  const [drawer, setDrawer] = useState(false);
  const [limit, setLimit] = useState(PAGE);
  const [mapCount, setMapCount] = useState(null);

  // ?mock=1 troca toda a página por ~4 mil empreendimentos fictícios (teste do mapa).
  const mockOn = f.mock === '1';
  const [mock, setMock] = useState(null);
  useEffect(() => {
    if (!mockOn) return;
    const covers = (catalog.items || []).map((d) => d.cover_url).filter(Boolean);
    if (catalog.items) createMockSource(covers).then(setMock);
  }, [mockOn, catalog.items]);
  const src = mockOn ? (mock ? { items: mock.items, meta: mock.meta, error: null } : { items: null, meta: null, error: null }) : catalog;
  const { items, meta, error } = src;
  const tenantSource = useMemo(() => (tenant ? { kind: 'api', search: (ff, o) => httpSource.search({ ...ff, cons: tenant.slug }, o) } : httpSource), [tenant]);
  const mapSource = mockOn ? mock : tenantSource;

  const set = useCallback((patch) => setSp(writeFilters({ ...readFilters(sp), ...patch }), { replace: true }), [sp, setSp]);
  const clear = () => setSp(writeFilters({ ...readFilters(new URLSearchParams()), view: f.view, sort: f.sort, q: f.q, mock: f.mock }), { replace: true });

  const scoped = useMemo(() => (items && tenant ? items.filter((d) => d.developer_slug === tenant.slug) : items), [items, tenant]);
  const results = useMemo(() => (scoped ? applyFilters(scoped, f) : []), [scoped, f]);
  useEffect(() => setLimit(PAGE), [sp]);
  useEffect(() => { document.title = `${tenant ? tenant.name + ' · ' : ''}Empreendimentos · WeEstate`; }, [tenant]);

  const safeMeta = { regions: [], statuses: [], bands: [], outdoor: [], developers: [], neighborhoods: [], cities: [], typologies: [], ...(meta || {}) };
  const head = (
    <div className="results-head">
      <div>
        <h1>{items ? `${results.length} ${results.length === 1 ? 'empreendimento' : 'empreendimentos'}` : 'Carregando…'}</h1>
        <p className="sub">{f.q ? `Resultados para “${f.q}”` : tenant ? `Catálogo oficial ${tenant.name}` : 'Lançamentos, obras e prontos em São Paulo e Grande SP'}</p>
      </div>
      <label>
        <span className="sr-only">Ordenar</span>
        <select className="sort-select" value={f.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="relevancia">Relevância</option>
          {!priceLocked && <option value="preco_asc">Menor valor</option>}
          {!priceLocked && <option value="preco_desc">Maior valor</option>}
          <option value="entrega">Entrega mais próxima</option>
          <option value="unidades">Mais unidades</option>
          <option value="nome">Nome A–Z</option>
        </select>
      </label>
    </div>
  );

  const empty = items && !results.length && (
    <div className="empty">
      <SearchX size={40} />
      <h3>Nenhum empreendimento encontrado</h3>
      <p>Ajuste os filtros ou a busca.</p>
      <button className="btn" style={{ marginTop: 16 }} onClick={() => setSp(new URLSearchParams(), { replace: true })}>Limpar tudo</button>
    </div>
  );

  const more = results.length > limit && (
    <div style={{ display: 'flex', justifyContent: 'center', padding: '0 0 56px' }}>
      <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>Mostrar mais ({results.length - limit})</button>
    </div>
  );

  return (
    <main className={f.view === 'mapa' ? 'is-map' : ''}>
      <FilterBar f={f} set={set} meta={safeMeta} clear={clear} onOpenAll={() => setDrawer(true)} />
      {error && <div className="container" style={{ paddingTop: 20 }}><div className="error-box">Não foi possível carregar os dados: {error}</div></div>}

      {f.view === 'mapa' ? (
        <Suspense fallback={<div className="map-layout v2"><div className="sk" style={{ gridColumn: '1 / -1', borderRadius: 0 }} /></div>}>
          <MapExplorer f={f} set={set} source={mapSource} mock={mockOn} onCount={setMapCount} tiles={catalog.meta?.map} />
        </Suspense>
      ) : (
        <div className="container">
          {head}
          {empty}
          {f.view === 'lista' ? (
            <div className="list">{results.slice(0, limit).map((d) => <DevRow key={d.id} d={d} />)}</div>
          ) : (
            <div className="grid">
              {!items ? <CardSkeletons /> : results.slice(0, limit).map((d, i) => <DevCard key={d.id} d={d} eager={i < 4} />)}
            </div>
          )}
          {more}
        </div>
      )}

      {drawer && <MoreFilters f={f} set={set} meta={safeMeta} onClose={() => setDrawer(false)} resultCount={f.view === 'mapa' && mapCount != null ? mapCount : results.length} clear={clear} />}
    </main>
  );
}
