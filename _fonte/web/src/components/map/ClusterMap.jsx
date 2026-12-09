// Mapa Leaflet com agrupamento (supercluster) dos pins recebidos da busca.
// - Avisa o pai a cada movimento/zoom (onViewChange) para ele refazer a busca pela área visível.
// - Clique em cluster: aproxima; se os pontos estão no mesmo endereço, abre a lista deles.
// - Clique em pin: onSelect(item).
import { useEffect, useMemo, useRef, useState } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import Supercluster from 'supercluster';
import 'leaflet/dist/leaflet.css';
import { Crosshair, LocateFixed, Plus, Minus } from 'lucide-react';
import { moneyShort } from '../../lib/format.js';

// Troque aqui para usar outro provedor de mapa (Mapbox, MapTiler, Stadia...).
export const TILES = {
  url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  maxZoom: 19,
};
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
  const label = d.min_price ? moneyShort(d.min_price).replace('R$ ', '') : d.status === 'Esgotado' ? 'Esgotado' : 'Consulte';
  return cached(`p|${label}|${state}`, () =>
    L.divIcon({ className: '', html: `<span class="price-marker ${state}">${label}</span>`, iconSize: [0, 0] })
  );
}

function clusterIcon(count) {
  const size = count < 10 ? 34 : count < 50 ? 40 : count < 200 ? 48 : 56;
  const text = count >= 1000 ? `${(count / 1000).toFixed(1).replace('.0', '')}k` : count;
  return cached(`c|${text}|${size}`, () =>
    L.divIcon({
      className: '',
      html: `<span class="cluster-marker" style="width:${size}px;height:${size}px"><b>${text}</b></span>`,
      iconSize: [size, size],
      iconAnchor: [size / 2, size / 2],
    })
  );
}

/** Lê eventos do mapa e mantém o estado de zoom/área usado pelos clusters. */
function ViewWatcher({ onView }) {
  const map = useMapEvents({
    moveend: () => onView(map),
  });
  useEffect(() => { onView(map); }, [map]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

/** Enquadra a área pedida sempre que `fit.key` muda. */
function Fitter({ fit }) {
  const map = useMap();
  useEffect(() => {
    if (!fit?.extent) return;
    const { s, w, n, e } = fit.extent;
    if (s === n && w === e) map.setView([s, w], 16);
    else map.fitBounds([[s, w], [n, e]], { padding: [48, 48], maxZoom: 16, animate: fit.animate !== false });
  }, [map, fit?.key]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

function Controls({ onFitAll, canFit }) {
  const map = useMap();
  const ref = useRef(null);
  const [locating, setLocating] = useState(false);
  useEffect(() => {
    if (ref.current) {
      L.DomEvent.disableClickPropagation(ref.current);
      L.DomEvent.disableScrollPropagation(ref.current);
    }
  }, []);
  const locate = () => {
    setLocating(true);
    map.once('locationfound locationerror', () => setLocating(false));
    map.locate({ setView: true, maxZoom: 14 });
  };
  return (
    <div ref={ref} className="map-controls">
      <div className="map-ctl-group">
        <button type="button" onClick={() => map.zoomIn()} aria-label="Aproximar"><Plus size={18} /></button>
        <button type="button" onClick={() => map.zoomOut()} aria-label="Afastar"><Minus size={18} /></button>
      </div>
      <div className="map-ctl-group">
        <button type="button" onClick={onFitAll} disabled={!canFit} aria-label="Ver todos os resultados" title="Ver todos os resultados"><Crosshair size={17} /></button>
        {'geolocation' in navigator && (
          <button type="button" onClick={locate} aria-label="Minha localização" title="Minha localização" className={locating ? 'busy' : ''}><LocateFixed size={17} /></button>
        )}
      </div>
    </div>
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

export default function ClusterMap({ items, fit, onFitAll, canFit, onViewChange, selected, onSelect, hoverId, popup }) {
  const [view, setView] = useState(null); // { bbox, zoom }
  const mapRef = useRef(null);
  const initial = useMemo(() => savedView() || { center: SP, zoom: 11 }, []);

  const index = useMemo(() => {
    const sc = new Supercluster({ radius: 72, maxZoom: 20, minPoints: 2 });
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
      map.flyTo([lat, lng], Math.min(z, map.getMaxZoom()), { duration: 0.5 });
    }
  };

  const selId = selected?.type === 'item' ? selected.item.id : null;

  return (
    <MapContainer center={initial.center} zoom={initial.zoom} zoomControl={false} scrollWheelZoom maxZoom={TILES.maxZoom} minZoom={4} style={{ height: '100%', width: '100%' }}>
      <TileLayer attribution={TILES.attribution} url={TILES.url} maxZoom={TILES.maxZoom} />
      <ViewWatcher onView={handleView} />
      <Fitter fit={fit} />
      <Controls onFitAll={onFitAll} canFit={canFit} />
      {clusters.map((c) => {
        const [lng, lat] = c.geometry.coordinates;
        if (c.properties.cluster) {
          return (
            <Marker key={`c${c.properties.cluster_id}`} position={[lat, lng]} icon={clusterIcon(c.properties.point_count)}
              eventHandlers={{ click: () => openCluster(c) }} keyboard title={`${c.properties.point_count} empreendimentos`} />
          );
        }
        const d = c.properties;
        const state = d.id === selId ? 'selected' : d.id === hoverId ? 'active' : '';
        return (
          <Marker key={d.id} position={[lat, lng]} icon={pinIcon(d, state)} zIndexOffset={state ? 1000 : 0}
            eventHandlers={{ click: () => onSelect({ type: 'item', item: d }) }} title={d.name} />
        );
      })}
      {popup && selected && (
        <Popup position={[selected.type === 'item' ? selected.item.lat : selected.lat, selected.type === 'item' ? selected.item.lng : selected.lng]}
          offset={[0, -10]} closeButton={false} autoPanPadding={[24, 24]} className="pin-popup"
          eventHandlers={{ remove: () => onSelect(null) }}>
          {popup}
        </Popup>
      )}
    </MapContainer>
  );
}
