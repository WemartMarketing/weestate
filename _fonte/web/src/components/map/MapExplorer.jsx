// Modo "Mapa" da página de empreendimentos.
// Desktop: lista lateral (resultados da área visível) + mapa na área principal.
// Celular: mapa em tela cheia, filtros na gaveta, resultados numa folha inferior.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ChevronUp, Loader2, MapPinOff, SearchX } from 'lucide-react';
import ClusterMap, { savedView } from './ClusterMap.jsx';
import { PinCard, GroupCard, MapListItem } from './PinCard.jsx';
import { MAP_LIMIT } from '../../lib/mapSearch.js';

const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
const PAGE = 30;

function useMedia(q) {
  const [m, setM] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const mq = window.matchMedia(q);
    const on = () => setM(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [q]);
  return m;
}

/**
 * Busca pela área visível: refaz a consulta (com atraso curto) quando os filtros ou a área mudam
 * e cancela a anterior. Na primeira carga não envia área, para receber o enquadramento de todos.
 */
function useMapSearch(source, f, bbox) {
  const [state, setState] = useState({ data: null, loading: true, error: null });
  const key = JSON.stringify({ ...f, view: '' });
  useEffect(() => {
    if (!source) return undefined;
    const ctl = new AbortController();
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      source
        .search(f, { bbox, limit: MAP_LIMIT, signal: ctl.signal })
        .then((data) => setState({ data, loading: false, error: null }))
        .catch((e) => { if (e.name !== 'AbortError') setState((s) => ({ ...s, loading: false, error: e.message })); });
    }, 220);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [source, key, bbox?.w, bbox?.s, bbox?.e, bbox?.n]); // eslint-disable-line react-hooks/exhaustive-deps
  return state;
}

function StatusOverlay({ data, loading, error }) {
  if (error) return <div className="map-status error">Não foi possível carregar o mapa: {error}</div>;
  if (!data) return <div className="map-status"><Loader2 size={14} className="spin" /> Carregando mapa…</div>;
  const { total, inView, shown } = data;
  let hint = null;
  if (inView > shown) hint = 'Ajuste zoom/filtragem para ver todos.';
  else if (total > inView) hint = 'Mova ou afaste o mapa para ver os demais.';
  return (
    <div className="map-status" role="status" aria-live="polite">
      <span>Exibindo <b>{fmt(shown)}</b> de <b>{fmt(total)}</b> {total === 1 ? 'resultado' : 'resultados'}.{hint && <> {hint}</>}</span>
      {loading && <Loader2 size={14} className="spin" aria-label="Atualizando" />}
    </div>
  );
}

export default function MapExplorer({ f, set, source, mock, onCount }) {
  const isMobile = useMedia('(max-width: 900px)');
  const [bbox, setBbox] = useState(null);
  const [fit, setFit] = useState(null);
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null);
  const [limit, setLimit] = useState(PAGE);
  const [sheet, setSheet] = useState(false);
  const ready = useRef(false); // só envia a área depois do primeiro enquadramento
  const [hadSavedView] = useState(() => !!savedView()); // lido antes de o mapa gravar a vista atual
  const itemRefs = useRef(new Map());

  const { data, loading, error } = useMapSearch(source, f, ready.current ? bbox : null);

  // Primeira resposta: enquadra todos os resultados (ou mantém a última vista salva).
  useEffect(() => {
    if (!data || ready.current) return;
    ready.current = true;
    if (!hadSavedView && data.extent) setFit({ key: Date.now(), extent: data.extent, animate: false });
    else setBbox((b) => b && { ...b }); // dispara a busca já com a área atual
  }, [data]);

  const onViewChange = useCallback(({ bbox: b }) => setBbox(b), []);
  const fitAll = () => data?.extent && setFit({ key: Date.now(), extent: data.extent });
  const focusPin = (d) => {
    setFit({ key: Date.now(), extent: { s: d.lat, n: d.lat, w: d.lng, e: d.lng } });
    setSelected({ type: 'item', item: d });
    setSheet(false);
  };

  useEffect(() => setLimit(PAGE), [data]);
  useEffect(() => { onCount?.(data ? data.total + data.noCoords : null); }, [data, onCount]);
  useEffect(() => { setSelected(null); }, [JSON.stringify({ ...f, view: '' })]); // eslint-disable-line react-hooks/exhaustive-deps

  // Ao selecionar um pin, rola a lista lateral até o item.
  useEffect(() => {
    if (selected?.type !== 'item' || isMobile) return;
    itemRefs.current.get(selected.item.id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected, isMobile]);

  const items = data?.items || [];
  const shownList = useMemo(() => items.slice(0, limit), [items, limit]);
  const selId = selected?.type === 'item' ? selected.item.id : null;

  const card = selected && (selected.type === 'item'
    ? <PinCard d={selected.item} onClose={() => setSelected(null)} compact={isMobile} />
    : <GroupCard items={selected.items} onPick={(d) => setSelected({ type: 'item', item: d })} onClose={() => setSelected(null)} />);

  const empty = data && data.total === 0;
  const emptyView = data && data.total > 0 && data.inView === 0;

  const list = (
    <>
      {empty && (
        <div className="empty small">
          <SearchX size={32} />
          <h3>Nenhum empreendimento encontrado</h3>
          <p>Ajuste ou limpe os filtros.</p>
        </div>
      )}
      {emptyView && (
        <div className="empty small">
          <MapPinOff size={32} />
          <h3>Nada nesta área do mapa</h3>
          <p>{fmt(data.total)} resultados fora da área visível.</p>
          <button className="btn btn-sm" style={{ marginTop: 12 }} onClick={fitAll}>Ver todos no mapa</button>
        </div>
      )}
      <div className="map-list">
        {!data && Array.from({ length: 6 }).map((_, i) => <div key={i} className="map-item"><div className="media sk" /><div className="body" style={{ display: 'grid', gap: 6 }}><div className="sk" style={{ height: 14, width: '70%' }} /><div className="sk" style={{ height: 12, width: '45%' }} /><div className="sk" style={{ height: 16, width: '40%' }} /></div></div>)}
        {shownList.map((d) => (
          <MapListItem key={d.id} d={d} active={hover === d.id} selected={selId === d.id} onHover={setHover} onFocusPin={focusPin}
            itemRef={(el) => (el ? itemRefs.current.set(d.id, el) : itemRefs.current.delete(d.id))} />
        ))}
      </div>
      {items.length > limit && (
        <div className="more"><button className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>Mostrar mais ({fmt(items.length - limit)})</button></div>
      )}
      {data && data.inView > data.shown && (
        <p className="map-foot-note">Mostrando os {fmt(data.shown)} primeiros desta área. Aproxime o mapa ou use os filtros para ver os demais.</p>
      )}
      {data?.noCoords > 0 && <p className="map-foot-note">{fmt(data.noCoords)} {data.noCoords === 1 ? 'resultado sem' : 'resultados sem'} localização não {data.noCoords === 1 ? 'aparece' : 'aparecem'} no mapa.</p>}
    </>
  );

  const head = (
    <div className="map-side-head">
      <div>
        <h1>{data ? `${fmt(data.inView)} ${data.inView === 1 ? 'empreendimento' : 'empreendimentos'}` : 'Carregando…'}</h1>
        <p className="sub">{data ? (data.inView === data.total ? 'na área do mapa' : `na área do mapa · ${fmt(data.total)} no total`) : ' '}</p>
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

  return (
    <div className={`map-layout v2 ${isMobile ? 'is-mobile' : ''}`}>
      {!isMobile && (
        <aside className="side" aria-label="Resultados na área do mapa">
          {mock && <div className="mock-banner">Dados de teste: {fmt(source?.items?.length)} empreendimentos fictícios. Remova <code>?mock=1</code> da URL para ver os reais.</div>}
          {head}
          {list}
        </aside>
      )}
      <div className="map">
        <ClusterMap
          items={items}
          fit={fit}
          canFit={!!data?.extent}
          onFitAll={fitAll}
          onViewChange={onViewChange}
          selected={selected}
          onSelect={setSelected}
          hoverId={hover}
          popup={!isMobile ? card : null}
        />
        <StatusOverlay data={data} loading={loading} error={error} />
        {isMobile && mock && <div className="mock-banner floating">Dados de teste (?mock=1)</div>}
        {isMobile && selected && <div className="pin-sheet">{card}</div>}
        {isMobile && !selected && (
          <button type="button" className="sheet-handle" onClick={() => setSheet(true)} disabled={!data}>
            <ChevronUp size={16} /> {!data ? 'Carregando…' : data.inView > data.shown ? `Ver lista · ${fmt(data.shown)} de ${fmt(data.inView)}` : `Ver ${fmt(data.inView)} ${data.inView === 1 ? 'empreendimento' : 'empreendimentos'} da área`}
          </button>
        )}
      </div>
      {isMobile && sheet && (
        <>
          <div className="drawer-backdrop" onClick={() => setSheet(false)} />
          <section className="results-sheet" role="dialog" aria-modal="true" aria-label="Resultados na área do mapa">
            <button type="button" className="grab" onClick={() => setSheet(false)} aria-label="Fechar lista"><span /></button>
            {head}
            {list}
          </section>
        </>
      )}
    </div>
  );
}
