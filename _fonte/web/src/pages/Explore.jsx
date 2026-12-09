import { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SearchX } from 'lucide-react';
import { useCatalog } from '../components/SiteLayout.jsx';
import { FilterBar, MoreFilters } from '../components/Filters.jsx';
import { DevCard, DevRow, CardSkeletons } from '../components/DevCard.jsx';
import { readFilters, writeFilters, applyFilters } from '../lib/filters.js';

const MapView = lazy(() => import('../components/MapView.jsx'));

const PAGE = 24;

export default function Explore() {
  const { items, meta, error } = useCatalog();
  const [sp, setSp] = useSearchParams();
  const f = useMemo(() => readFilters(sp), [sp]);
  const [drawer, setDrawer] = useState(false);
  const [hover, setHover] = useState(null);
  const [limit, setLimit] = useState(PAGE);

  const set = useCallback((patch) => setSp(writeFilters({ ...readFilters(sp), ...patch }), { replace: true }), [sp, setSp]);
  const clear = () => setSp(writeFilters({ ...readFilters(new URLSearchParams()), view: f.view, sort: f.sort, q: f.q }), { replace: true });

  const results = useMemo(() => (items ? applyFilters(items, f) : []), [items, f]);
  useEffect(() => setLimit(PAGE), [sp]);
  useEffect(() => { document.title = 'Empreendimentos · Vitrine'; }, []);

  const safeMeta = meta || { regions: [], statuses: [], bands: [], outdoor: [] };
  const head = (
    <div className="results-head">
      <div>
        <h1>{items ? `${results.length} ${results.length === 1 ? 'empreendimento' : 'empreendimentos'}` : 'Carregando…'}</h1>
        <p className="sub">{f.q ? `Resultados para “${f.q}”` : 'Lançamentos, obras e prontos em São Paulo e Grande SP'}</p>
      </div>
      <label>
        <span className="sr-only">Ordenar</span>
        <select className="sort-select" value={f.sort} onChange={(e) => set({ sort: e.target.value })}>
          <option value="relevancia">Relevância</option>
          <option value="preco_asc">Menor valor</option>
          <option value="preco_desc">Maior valor</option>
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
    <main>
      <FilterBar f={f} set={set} meta={safeMeta} clear={clear} onOpenAll={() => setDrawer(true)} />
      {error && <div className="container" style={{ paddingTop: 20 }}><div className="error-box">Não foi possível carregar os dados: {error}</div></div>}

      {f.view === 'mapa' ? (
        <div className="map-layout">
          <div className="side">
            {head}
            {empty}
            <div className="grid">
              {!items ? <CardSkeletons n={4} /> : results.slice(0, limit).map((d) => <DevCard key={d.id} d={d} onHover={setHover} />)}
            </div>
            {more}
          </div>
          <div className="map">
            <Suspense fallback={<div className="sk" style={{ position: 'absolute', inset: 0, borderRadius: 0 }} />}>
              <MapView items={results} activeId={hover} />
            </Suspense>
          </div>
        </div>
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

      {drawer && <MoreFilters f={f} set={set} meta={safeMeta} onClose={() => setDrawer(false)} resultCount={results.length} clear={clear} />}
    </main>
  );
}
