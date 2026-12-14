import { useEffect, useMemo } from 'react';
import { MapContainer, TileLayer, Marker, Popup, useMap } from 'react-leaflet';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { Link } from 'react-router-dom';
import { Photo, StatusBadge } from './ui.jsx';
import { money, moneyShort } from '../lib/format.js';

const SP = [-23.5505, -46.6333];

function FitBounds({ points }) {
  const map = useMap();
  useEffect(() => {
    if (!points.length) return;
    if (points.length === 1) map.setView(points[0], 15);
    else map.fitBounds(points, { padding: [40, 40], maxZoom: 15 });
  }, [map, points]);
  return null;
}

function icon(d, active) {
  const label = d.locked ? '•' : d.min_price ? moneyShort(d.min_price).replace('R$ ', '') : d.status === 'Esgotado' ? 'Esgotado' : '—';
  return L.divIcon({ className: '', html: `<span class="price-marker${active ? ' active' : ''}">${label}</span>`, iconSize: [0, 0] });
}

export default function MapView({ items, activeId, single = false }) {
  const pts = useMemo(() => items.filter((d) => d.lat != null && d.lng != null), [items]);
  const bounds = useMemo(() => pts.map((d) => [d.lat, d.lng]), [pts]);
  const missing = items.length - pts.length;
  return (
    <>
      <MapContainer center={SP} zoom={11} scrollWheelZoom style={{ height: '100%', width: '100%' }}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <FitBounds points={bounds} />
        {pts.map((d) => (
          <Marker key={d.id} position={[d.lat, d.lng]} icon={icon(d, d.id === activeId)} zIndexOffset={d.id === activeId ? 1000 : 0}>
            {!single && (
              <Popup>
                <div className="map-popup">
                  <div className="media"><Photo src={d.cover_url} name={d.name} showLabel={false} /></div>
                  <StatusBadge status={d.status} />
                  <h4 style={{ marginTop: 6 }}><Link to={`/empreendimentos/${d.slug}`}>{d.name}</Link></h4>
                  <div className="muted" style={{ fontSize: 12.5 }}>{d.neighborhood}</div>
                  <div style={{ marginTop: 4, fontWeight: 650 }}>{d.locked ? 'Entre para ver o valor' : d.min_price ? `a partir de ${money(d.min_price)}` : 'Valor sob consulta'}</div>
                </div>
              </Popup>
            )}
          </Marker>
        ))}
      </MapContainer>
      {missing > 0 && !single && <div className="map-note">{missing} sem localização no mapa</div>}
    </>
  );
}
