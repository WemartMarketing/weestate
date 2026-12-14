// Mapa Leaflet com agrupamento (supercluster) dos pins recebidos da busca.
// - Mapa base: CARTO Positron (cinza-claro, minimalista), configurado em mapTiles().
// - Avisa o pai a cada movimento/zoom (onViewChange) para ele refazer a busca pela área visível.
// - Clique em cluster: aproxima com animação; se os pontos estão no mesmo endereço, abre a lista deles.
// - Clique em pin: onSelect(item), sem mudar o zoom.
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, CircleMarker, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import Supercluster from 'supercluster';
import 'leaflet/dist/leaflet.css';
import { Plus, Minus, LocateFixed, Focus, Maximize2, Minimize2 } from 'lucide-react';
import { moneyShort } from '../../lib/format.js';

const OSM = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';
const CARTO = '&copy; <a href="https://carto.com/attributions">CARTO</a>';

/**
 * Mapa base. A configuração vem de /api/meta → map (lida do .env do servidor):
 *   CARTO_BASEMAPS_KEY      chave pública de basemaps do CARTO (restrinja ao seu domínio no painel do CARTO)
 *   MAP_TILES_URL / MAP_TILES_ATTRIBUTION  para usar outro provedor
 * Sem chave, o CARTO marca os tiles com "API key required"; por isso, até a chave ser configurada,
 * usamos o OpenStreetMap em tons de cinza (classe .tiles-mono) para manter o visual limpo.
 */
export function mapTiles(cfg) {
  if (cfg?.url) return { url: cfg.url, attribution: cfg.attribution || OSM, subdomains: cfg.subdomains || 'abc', maxZoom: cfg.maxZoom || 19, mono: false };
  if (cfg?.cartoKey) {
    return {
      url: `https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png?key=${encodeURIComponent(cfg.cartoKey)}`,
      attribution: `${OSM} ${CARTO}`,
      subdomains: 'abcd',
      maxZoom: 20,
      mono: false,
    };
  }
  return { url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', attribution: OSM, subdomains: 'abc', maxZoom: 19, mono: true };
}

// Grande São Paulo: enquadramento padrão e prioridade no primeiro enquadramento.
export const RMSP = { s: -24.06, w: -47.21, n: -23.18, e: -45.69 };
const SP = [-23.5505, -46.6333];
const VIEW_KEY = 'mapa:view';

export const boundsToBbox = (b) => ({ w: b.getWest(), s: b.getSouth(), e: b.getEast(), n: b.getNorth() });

const iconCache = new Map();
function cached(key, make) {
  let i = iconCache.get(key);
  if (!i) iconCache.set(key, (i = make()));
  return i;
}

function pinIcon(d, state) {
  const label = d.locked ? (d.status === 'Esgotado' ? 'Esgotado' : 'Ver') : d.min_price ? moneyShort(d.min_price) : d.status === 'Esgotado' ? 'Esgotado' : 'Consulte';
  const muted = d.min_price ? '' : ' muted';
  return cached(`p|${label}|${state}`, () =>
    L.divIcon({ className: 'pin-wrap', html: `<span class="price-pin ${state}${muted}">${label}</span>`, iconSize: [0, 0] })
  );
}

function clusterIcon(count, highlight = false) {
  const size = count < 10 ? 36 : count < 50 ? 42 : count < 200 ? 50 : 58;
  const text = count >= 1000 ? `${(count / 1000).toFixed(1).replace('.0', '').replace('.', ',')} mil` : count;
  return cached(`c|${text}|${size}|${highlight}`, () =>
    L.divIcon({
      className: 'pin-wrap',
      html: `<span class="cluster-pin${highlight ? ' highlight' : ''}" style="--s:${size}px"><b>${text}</b></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    })
  );
}

/** Lê eventos do mapa: movimento (para a busca) e clique no fundo (fecha o card). */
function ViewWatcher({ onView, onBackground }) {
  const map = useMapEvents({
    moveend: () => onView(map),
    click: () => onBackground?.(),
  });
  useEffect(() => {
    map.attributionControl?.setPrefix('<a href="https://leafletjs.com" title="Biblioteca de mapas">Leaflet</a>');
    onView(map);
  }, [map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Enquadra a área pedida sempre que `fit.key` muda (com folga para o contador e a folha inferior). */
function Fitter({ fit, padding }) {
  const map = useMap();
  useEffect(() => {
    if (!fit?.extent) return;
    const { s, w, n, e } = fit.extent;
    const opts = { paddingTopLeft: padding.topLeft, paddingBottomRight: padding.bottomRight, maxZoom: 15, animate: fit.animate !== false, duration: 0.7 };
    if (s === n && w === e) map.flyTo([s, w], Math.max(map.getZoom(), 15), { duration: 0.7 });
    else if (opts.animate) map.flyToBounds([[s, w], [n, e]], opts);
    else map.fitBounds([[s, w], [n, e]], opts);
  }, [map, fit?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Centraliza um ponto mantendo o zoom atual (seleção pela lista). */
function Focuser({ focus }) {
  const map = useMap();
  useEffect(() => {
    if (!focus) return;
    map.panTo([focus.lat, focus.lng], { animate: true, duration: 0.6, easeLinearity: 0.25 });
  }, [map, focus?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Controls({ onFitAll, canFit, fsTarget, onPseudoFs }) {
  const map = useMap();
  const ref = useRef(null);
  const [locating, setLocating] = useState(false);
  const [me, setMe] = useState(null);
  const [fs, setFs] = useState(false);

  useEffect(() => {
    if (ref.current) {
      L.DomEvent.disableClickPropagation(ref.current);
      L.DomEvent.disableScrollPropagation(ref.current);
    }
    const onChange = () => {
      const on = document.fullscreenElement === fsTarget?.current;
      setFs(on);
      setTimeout(() => map.invalidateSize(), 120);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, [map, fsTarget]);

  const locate = () => {
    setLocating(true);
    map.once('locationfound', (e) => { setLocating(false); setMe(e.latlng); map.flyTo(e.latlng, Math.max(map.getZoom(), 14), { duration: 0.8 }); });
    map.once('locationerror', () => setLocating(false));
    map.locate({ setView: false, enableHighAccuracy: true, timeout: 10000 });
  };

  const toggleFs = () => {
    const el = fsTarget?.current;
    if (el && document.fullscreenEnabled) {
      if (document.fullscreenElement) document.exitFullscreen();
      else el.requestFullscreen().catch(() => { setFs((v) => !v); onPseudoFs?.((v) => !v); });
    } else {
      // iPhone e navegadores sem a API: tela cheia "simulada" por CSS.
      setFs((v) => !v);
      onPseudoFs?.((v) => !v);
      setTimeout(() => map.invalidateSize(), 220);
    }
  };

  return (
    <>
      {me && <CircleMarker center={me} radius={7} pathOptions={{ color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }} />}
      <div ref={ref} className="map-controls" role="toolbar" aria-label="Controles do mapa">
        <div className="map-ctl-group">
          <button type="button" onClick={() => map.zoomIn()} aria-label="Aproximar" data-tip="Aproximar"><Plus size={18} strokeWidth={2} /></button>
          <button type="button" onClick={() => map.zoomOut()} aria-label="Afastar" data-tip="Afastar"><Minus size={18} strokeWidth={2} /></button>
        </div>
        <div className="map-ctl-group">
          {'geolocation' in navigator && (
            <button type="button" onClick={locate} aria-label="Minha localização" data-tip="Minha localização" className={locating ? 'busy' : ''}><LocateFixed size={17} strokeWidth={2} /></button>
          )}
          <button type="button" onClick={onFitAll} disabled={!canFit} aria-label="Centralizar empreendimentos" data-tip="Ver todos os empreendimentos"><Focus size={17} strokeWidth={2} /></button>
        </div>
        <div className="map-ctl-group">
          <button type="button" onClick={toggleFs} aria-label={fs ? 'Sair da tela cheia' : 'Tela cheia'} aria-pressed={fs} data-tip={fs ? 'Sair da tela cheia' : 'Tela cheia'}>
            {fs ? <Minimize2 size={16} strokeWidth={2} /> : <Maximize2 size={16} strokeWidth={2} />}
          </button>
        </div>
      </div>
    </>
  );
}

export function savedView() {
  try {
    const v = JSON.parse(sessionStorage.getItem(VIEW_KEY) || 'null');
    return v && Array.isArray(v.center) && Number.isFinite(v.zoom) ? v : null;
  } catch {
    return null;
  }
}

export default function ClusterMap({
  items, tiles, fit, focus, padding, onFitAll, canFit, onViewChange, selected, onSelect,
  hover, onHoverPin, popup, fsTarget, onPseudoFs,
}) {
  const [view, setView] = useState(null); // { bbox, zoom }
  const mapRef = useRef(null);
  const initial = useMemo(() => savedView() || { center: SP, zoom: 11 }, []);
  // Se o provedor recusar os tiles (chave inválida, domínio não autorizado, limite), volta ao mapa cinza do OSM.
  const [tilesFailed, setTilesFailed] = useState(false);
  const tileStats = useRef({ ok: 0, err: 0 });
  const t = useMemo(() => mapTiles(tilesFailed ? null : tiles), [tiles, tilesFailed]);
  const tileEvents = useMemo(() => ({
    tileload: () => { tileStats.current.ok += 1; },
    tileerror: () => {
      const st = tileStats.current;
      st.err += 1;
      if (!t.mono && st.err >= 6 && st.ok === 0) {
        console.warn('Mapa base indisponível; usando o OpenStreetMap em cinza. Confira CARTO_BASEMAPS_KEY e o domínio autorizado.');
        setTilesFailed(true);
      }
    },
  }), [t.mono]);

  const index = useMemo(() => {
    const sc = new Supercluster({ radius: 100, maxZoom: 20, minPoints: 2 }); // ~largura de uma cápsula de preço: evita pins sobrepostos
    sc.load(items.map((d) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [d.lng, d.lat] }, properties: d })));
    return sc;
  }, [items]);

  const clusters = useMemo(() => {
    if (!view) return [];
    const { w, s, e, n } = view.bbox;
    // Uma margem evita pins "piscando" na borda ao arrastar.
    const dx = (e - w) * 0.15, dy = (n - s) * 0.15;
    return index.getClusters([w - dx, s - dy, e + dx, n + dy], Math.round(view.zoom));
  }, [index, view]);

  const handleView = (map) => {
    mapRef.current = map;
    const v = { bbox: boundsToBbox(map.getBounds()), zoom: map.getZoom() };
    setView(v);
    try { sessionStorage.setItem(VIEW_KEY, JSON.stringify({ center: [map.getCenter().lat, map.getCenter().lng], zoom: v.zoom })); } catch { /* modo privado */ }
    onViewChange?.(v);
  };

  const openCluster = (c) => {
    const map = mapRef.current;
    if (!map) return;
    const id = c.properties.cluster_id;
    const z = index.getClusterExpansionZoom(id);
    const [lng, lat] = c.geometry.coordinates;
    if (z > map.getMaxZoom() || map.getZoom() >= map.getMaxZoom()) {
      // Mesmo endereço (ou muito próximos): mostra a lista em vez de aproximar.
      const leaves = index.getLeaves(id, 50).map((f) => f.properties);
      onSelect({ type: 'group', lat, lng, items: leaves });
    } else {
      map.flyTo([lat, lng], Math.min(z, map.getMaxZoom()), { duration: 0.55 });
    }
  };

  const selId = selected?.type === 'item' ? selected.item.id : null;
  // Destaque vindo da lista (o hover no próprio pin é tratado por CSS, sem recriar o ícone).
  const listHover = hover?.from === 'list' ? hover.id : null;
  // Se o empreendimento destacado na lista está dentro de um agrupamento, destaca o agrupamento.
  const hoverCluster = useMemo(() => {
    if (listHover == null) return null;
    for (const c of clusters) {
      if (c.properties.cluster && index.getLeaves(c.properties.cluster_id, Infinity).some((l) => l.properties.id === listHover)) return c.properties.cluster_id;
    }
    return null;
  }, [listHover, clusters, index]);

  return (
    <MapContainer center={initial.center} zoom={initial.zoom} zoomControl={false} scrollWheelZoom maxZoom={t.maxZoom} minZoom={8}
      zoomSnap={0.5} wheelPxPerZoomLevel={90} className={t.mono ? 'tiles-mono' : 'tiles-carto'} style={{ height: '100%', width: '100%' }}>
      <TileLayer key={t.url} attribution={t.attribution} url={t.url} subdomains={t.subdomains} maxZoom={t.maxZoom} detectRetina={t.mono} eventHandlers={tileEvents} />
      <ViewWatcher onView={handleView} onBackground={() => selected && onSelect(null)} />
      <Fitter fit={fit} padding={padding} />
      <Focuser focus={focus} />
      <Controls onFitAll={onFitAll} canFit={canFit} fsTarget={fsTarget} onPseudoFs={onPseudoFs} />
      {clusters.map((c) => {
        const [lng, lat] = c.geometry.coordinates;
        if (c.properties.cluster) {
          return (
            <Marker key={`c${c.properties.cluster_id}`} position={[lat, lng]} icon={clusterIcon(c.properties.point_count, c.properties.cluster_id === hoverCluster)}
              zIndexOffset={c.properties.cluster_id === hoverCluster ? 1000 : 0}
              eventHandlers={{ click: () => openCluster(c) }} keyboard title={`${c.properties.point_count} empreendimentos — clique para aproximar`} />
          );
        }
        const d = c.properties;
        const state = d.id === selId ? 'selected' : d.id === listHover ? 'highlight' : '';
        return (
          <Marker key={d.id} position={[lat, lng]} icon={pinIcon(d, state)} zIndexOffset={state === 'selected' ? 2000 : state ? 1000 : 0}
            riseOnHover riseOffset={1500} title={d.name}
            eventHandlers={{
              click: () => onSelect({ type: 'item', item: d }),
              mouseover: () => onHoverPin?.(d.id),
              mouseout: () => onHoverPin?.(null),
            }} />
        );
      })}
      {popup && selected && (
        <Popup position={[selected.type === 'item' ? selected.item.lat : selected.lat, selected.type === 'item' ? selected.item.lng : selected.lng]}
          offset={[0, -16]} closeButton={false} autoPanPaddingTopLeft={[24, 84]} autoPanPaddingBottomRight={[72, 24]} className="pin-popup"
          eventHandlers={{ remove: () => onSelect(null) }}>
          {popup}
        </Popup>
      )}
    </MapContainer>
  );
}
