// Modo "Mapa" da página de empreendimentos.
// Desktop: lista lateral (resultados da área visível) + mapa na área principal.
// Celular: mapa ocupando toda a área, filtros na gaveta, resultados numa folha inferior arrastável.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Loader2, MapPinOff, SearchX } from 'lucide-react';
import ClusterMap, { savedView, RMSP } from './ClusterMap.jsx';
import { PinCard, GroupCard, MapListItem } from './PinCard.jsx';
import { MAP_LIMIT, extentOf } from '../../lib/mapSearch.js';
import { useSession } from '../../lib/session.jsx';

const fmt = (n) => Number(n || 0).toLocaleString('pt-BR');
const PAGE = 30;
const plural = (n, one, many) => `${fmt(n)} ${n === 1 ? one : many}`;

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

const insideRmsp = (d) => d.lat >= RMSP.s && d.lat <= RMSP.n && d.lng >= RMSP.w && d.lng <= RMSP.e;

/** Primeiro enquadramento: prioriza a Grande SP; só abre mais se não houver nada nela. */
function initialExtent(data) {
  const local = data.items.filter(insideRmsp);
  if (local.length) return extentOf(local);
  return data.extent;
}

/** Contador discreto sobre o mapa: "64 empreendimentos nesta região". */
function ResultsBadge({ data, loading, error, onFitAll }) {
  if (error) return <div className="map-count error" role="alert">Não foi possível carregar o mapa. {error}</div>;
  if (!data) return <div className="map-count"><Loader2 size={14} className="spin" /> Carregando empreendimentos…</div>;
  const { total, inView, shown } = data;
  const outside = total - inView;
  let sub = null;
  if (inView > shown) sub = <>Mostrando os {fmt(shown)} mais relevantes · aproxime para ver todos</>;
  else if (outside > 0) sub = <>+{plural(outside, 'fora da área visível', 'fora da área visível')} · <button type="button" className="link" onClick={onFitAll}>ver todos</button></>;
  return (
    <div className="map-count" role="status" aria-live="polite">
      <div className="main">
        <span><b className="tnum">{fmt(inView)}</b> {inView === 1 ? 'empreendimento nesta região' : 'empreendimentos nesta região'}</span>
        {loading && <Loader2 size={13} className="spin" aria-label="Atualizando" />}
      </div>
      {sub && <div className="sub">{sub}</div>}
    </div>
  );
}

/**
 * Folha inferior do celular, com três alturas: recolhida (só o título), metade e cheia.
 * Arraste pela alça ou toque nela para alternar.
 */
const SNAPS = ['peek', 'half', 'full'];
function BottomSheet({ snap, setSnap, title, children }) {
  const ref = useRef(null);
  const drag = useRef(null);
  const [dy, setDy] = useState(0);
  const start = (e) => {
    drag.current = { y: e.clientY, t: Date.now(), moved: false };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const move = (e) => {
    if (!drag.current) return;
    const d = e.clientY - drag.current.y;
    if (Math.abs(d) > 4) drag.current.moved = true;
    setDy(d);
  };
  const end = (e) => {
    if (!drag.current) return;
    const d = e.clientY - drag.current.y;
    const v = d / Math.max(1, Date.now() - drag.current.t); // px/ms
    const i = SNAPS.indexOf(snap);
    let next = i;
    if (!drag.current.moved) next = snap === 'peek' ? 1 : 0; // toque: abre/fecha
    else if (d < -60 || v < -0.5) next = Math.min(2, i + (d < -260 ? 2 : 1));
    else if (d > 60 || v > 0.5) next = Math.max(0, i - (d > 260 ? 2 : 1));
    drag.current = null;
    setDy(0);
    setSnap(SNAPS[next]);
  };
  return (
    <section ref={ref} className={`bottom-sheet snap-${snap} ${dy ? 'dragging' : ''}`} style={dy ? { '--drag': `${dy}px` } : undefined} aria-label="Empreendimentos na área do mapa">
      <header onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
        role="button" tabIndex={0} aria-expanded={snap !== 'peek'}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setSnap(snap === 'peek' ? 'half' : 'peek'); } }}>
        <span className="grab" aria-hidden="true" />
        {title}
      </header>
      <div className="sheet-body">{children}</div>
    </section>
  );
}

export default function MapExplorer({ f, set, source, mock, onCount, tiles }) {
  const priceLocked = !useSession().user && !mock;
  const isMobile = useMedia('(max-width: 900px)');
  const [bbox, setBbox] = useState(null);
  const [fit, setFit] = useState(null);
  const [focus, setFocus] = useState(null);
  const [selected, setSelected] = useState(null);
  const [hover, setHover] = useState(null); // { id, from: 'list' | 'pin' }
  const [limit, setLimit] = useState(PAGE);
  const [snap, setSnap] = useState('peek');
  const [pseudoFs, setPseudoFs] = useState(false);
  const ready = useRef(false); // só envia a área depois do primeiro enquadramento
  const [hadSavedView] = useState(() => !!savedView()); // lido antes de o mapa gravar a vista atual
  const itemRefs = useRef(new Map());
  const mapBox = useRef(null);
  const layout = useRef(null);

  // Altura exata até o fim da tela (o cabeçalho e a barra de filtros mudam de altura conforme a largura).
  useLayoutEffect(() => {
    const fitHeight = () => {
      const el = layout.current;
      if (!el) return;
      const top = el.getBoundingClientRect().top + window.scrollY;
      el.style.height = `calc(100dvh - ${Math.round(top)}px)`;
    };
    fitHeight();
    window.addEventListener('resize', fitHeight);
    return () => window.removeEventListener('resize', fitHeight);
  }, [isMobile]);

  const { data, loading, error } = useMapSearch(source, f, ready.current ? bbox : null);

  // Folga do enquadramento: espaço do contador em cima e da folha inferior no celular.
  const padding = useMemo(() => (isMobile
    ? { topLeft: [28, 92], bottomRight: [64, 132] }
    : { topLeft: [56, 96], bottomRight: [80, 48] }), [isMobile]);

  // Primeira resposta: enquadra os resultados (priorizando a Grande SP) ou mantém a última vista.
  useEffect(() => {
    if (!data || ready.current) return;
    ready.current = true;
    if (!hadSavedView && data.extent) setFit({ key: Date.now(), extent: initialExtent(data), animate: false });
    else setBbox((b) => b && { ...b }); // dispara a busca já com a área atual
  }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const onViewChange = useCallback(({ bbox: b }) => setBbox(b), []);
  const fitAll = useCallback(() => data?.extent && setFit({ key: Date.now(), extent: data.extent }), [data]);
  // Seleção pela lista: centraliza o pin mantendo o zoom atual.
  const focusPin = (d) => {
    setFocus({ key: Date.now(), lat: d.lat, lng: d.lng });
    setSelected({ type: 'item', item: d });
    setSnap('peek');
  };
  const onListHover = useCallback((id) => setHover(id == null ? null : { id, from: 'list' }), []);
  const onPinHover = useCallback((id) => setHover(id == null ? null : { id, from: 'pin' }), []);

  useEffect(() => setLimit(PAGE), [data?.items]);
  useEffect(() => { onCount?.(data ? data.total + data.noCoords : null); }, [data, onCount]);
  useEffect(() => { setSelected(null); }, [JSON.stringify({ ...f, view: '' })]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (isMobile && selected) setSnap('peek'); }, [selected, isMobile]);
  useEffect(() => {
    if (!pseudoFs) return undefined;
    const esc = (e) => e.key === 'Escape' && setPseudoFs(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [pseudoFs]);

  // Pin selecionado ou com o mouse em cima: rola a lista lateral até o item.
  const pinHoverId = hover?.from === 'pin' ? hover.id : null;
  const selId = selected?.type === 'item' ? selected.item.id : null;
  // Garante que o item do pin selecionado ou com o mouse em cima esteja carregado na lista.
  useEffect(() => {
    const id = selId ?? pinHoverId;
    if (id == null) return;
    const i = (data?.items || []).findIndex((d) => d.id === id);
    if (i >= limit) setLimit(Math.ceil((i + 1) / PAGE) * PAGE);
  }, [selId, pinHoverId]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    const id = selId ?? pinHoverId;
    if (id == null || isMobile) return;
    itemRefs.current.get(id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selId, pinHoverId, isMobile, limit]);

  const items = data?.items || [];
  const shownList = useMemo(() => items.slice(0, limit), [items, limit]);

  const card = selected && (selected.type === 'item'
    ? <PinCard d={selected.item} onClose={() => setSelected(null)} compact={isMobile} />
    : <GroupCard items={selected.items} onPick={(d) => setSelected({ type: 'item', item: d })} onClose={() => setSelected(null)} />);

  const empty = data && data.total === 0;
  const emptyView = data && data.total > 0 && data.inView === 0;

  const list = (
    <>
      {empty && (
        <div className="empty small">
          <SearchX size={30} />
          <h3>Nenhum empreendimento encontrado</h3>
          <p>Ajuste ou limpe os filtros.</p>
        </div>
      )}
      {emptyView && (
        <div className="empty small">
          <MapPinOff size={30} />
          <h3>Nada nesta área do mapa</h3>
          <p>{plural(data.total, 'empreendimento fora', 'empreendimentos fora')} da área visível.</p>
          <button className="btn btn-sm btn-emerald" style={{ marginTop: 12 }} onClick={fitAll}>Ver todos no mapa</button>
        </div>
      )}
      <div className="map-list">
        {!data && Array.from({ length: 6 }).map((_, i) => <div key={i} className="map-item"><div className="media sk" /><div className="body" style={{ display: 'grid', gap: 6 }}><div className="sk" style={{ height: 14, width: '70%' }} /><div className="sk" style={{ height: 12, width: '45%' }} /><div className="sk" style={{ height: 16, width: '40%' }} /></div></div>)}
        {shownList.map((d) => (
          <MapListItem key={d.id} d={d} active={hover?.id === d.id} selected={selId === d.id} onHover={onListHover} onFocusPin={focusPin}
            itemRef={(el) => (el ? itemRefs.current.set(d.id, el) : itemRefs.current.delete(d.id))} />
        ))}
      </div>
      {items.length > limit && (
        <div className="more"><button className="btn btn-sm" onClick={() => setLimit((l) => l + PAGE)}>Mostrar mais ({fmt(items.length - limit)})</button></div>
      )}
      {data && data.inView > data.shown && (
        <p className="map-foot-note">Mostrando os {fmt(data.shown)} mais relevantes desta área. Aproxime o mapa ou use os filtros para ver os demais.</p>
      )}
      {data?.noCoords > 0 && <p className="map-foot-note">{plural(data.noCoords, 'empreendimento sem localização não aparece', 'empreendimentos sem localização não aparecem')} no mapa.</p>}
    </>
  );

  const sort = (
    <label className="sort-wrap">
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
  );

  const head = (
    <div className="map-side-head">
      <div>
        <h1>{data ? plural(data.inView, 'empreendimento', 'empreendimentos') : 'Carregando…'}</h1>
        <p className="sub">{data ? (data.inView === data.total ? 'nesta região do mapa' : `nesta região · ${fmt(data.total)} no total`) : ' '}</p>
      </div>
      {sort}
    </div>
  );

  return (
    <div ref={layout} className={`map-layout v2 ${isMobile ? 'is-mobile' : ''}`}>
      {!isMobile && (
        <aside className="side" aria-label="Empreendimentos na área do mapa">
          {mock && <div className="mock-banner">Dados de teste: {fmt(source?.items?.length)} empreendimentos fictícios. Remova <code>?mock=1</code> da URL para ver os reais.</div>}
          {head}
          {list}
        </aside>
      )}
      <div ref={mapBox} className={`map ${pseudoFs ? 'pseudo-fs' : ''}`}>
        <ClusterMap
          items={items}
          tiles={tiles}
          fit={fit}
          focus={focus}
          padding={padding}
          canFit={!!data?.extent}
          onFitAll={fitAll}
          onViewChange={onViewChange}
          selected={selected}
          onSelect={setSelected}
          hover={hover}
          onHoverPin={onPinHover}
          popup={!isMobile ? card : null}
          fsTarget={mapBox}
          onPseudoFs={setPseudoFs}
        />
        <ResultsBadge data={data} loading={loading} error={error} onFitAll={fitAll} />
        {isMobile && mock && <div className="mock-banner floating">Dados de teste (?mock=1)</div>}
        {isMobile && selected && <div className="pin-sheet">{card}</div>}
        {isMobile && (
          <BottomSheet snap={snap} setSnap={setSnap}
            title={(
              <div className="sheet-title">
                <div>
                  <strong>{data ? plural(data.inView, 'empreendimento', 'empreendimentos') : 'Carregando…'}</strong>
                  <span>{snap === 'peek' ? 'Arraste para ver a lista' : 'nesta região do mapa'}</span>
                </div>
                {snap !== 'peek' && <div onPointerDown={(e) => e.stopPropagation()}>{sort}</div>}
              </div>
            )}>
            {list}
          </BottomSheet>
        )}
      </div>
    </div>
  );
}
