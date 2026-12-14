import { Link } from 'react-router-dom';
import { BedDouble, Car, Ruler, CalendarClock, MapPin, Building2 } from 'lucide-react';
import { Photo, StatusBadge } from './ui.jsx';
import { LockedPrice } from './Locked.jsx';
import { money, areaText, dormsText, parkingText, deliveryText, REGION_NAMES } from '../lib/format.js';

export function DevCard({ d, eager, onHover }) {
  return (
    <article className="card" onMouseEnter={() => onHover?.(d.id)} onMouseLeave={() => onHover?.(null)}>
      <div className="media">
        <Photo src={d.cover_url} name={d.name} eager={eager} />
        <div className="badges">
          <StatusBadge status={d.status} />
          {d.promotion && <span className="badge solid">Promoção</span>}
        </div>
        {d.units_available != null && (
          <div className="units-tag">
            <span className="badge"><Building2 size={13} /> {d.units_available} {d.units_available === 1 ? 'unidade' : 'unidades'}</span>
          </div>
        )}
      </div>
      <div className="body">
        <h3>
          <Link className="card-link" to={`/empreendimentos/${d.slug}`}>{d.name}</Link>
        </h3>
        <p className="loc"><MapPin size={13} /> {[d.neighborhood, REGION_NAMES[d.region] || d.region].filter(Boolean).join(' · ')}</p>
        <div className="price">
          {d.locked ? <LockedPrice /> : d.min_price ? (
            <>
              <small>a partir de</small>
              <strong className="tnum">{money(d.min_price)}</strong>
            </>
          ) : (
            <span className="na">Valor sob consulta</span>
          )}
        </div>
        <div className="specs">
          {d.area_label && <span><Ruler size={14} />{areaText(d)}</span>}
          {d.dorms_label && <span><BedDouble size={14} />{dormsText(d.dorms_label)}</span>}
          {d.parking_label != null && <span><Car size={14} />{parkingText(d.parking_label)}</span>}
          {deliveryText(d) && <span><CalendarClock size={14} />{deliveryText(d)}</span>}
        </div>
        {d.bands?.length > 0 && (
          <div className="bands">
            {d.bands.map((b) => <span key={b} className="tag">{b}</span>)}
          </div>
        )}
      </div>
    </article>
  );
}

export function DevRow({ d }) {
  return (
    <article className="row">
      <div className="media"><Photo src={d.cover_url} name={d.name} /></div>
      <div style={{ minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', marginBottom: 4 }}>
          <StatusBadge status={d.status} />
          {d.bands?.map((b) => <span key={b} className="tag">{b}</span>)}
        </div>
        <h3><Link className="card-link" to={`/empreendimentos/${d.slug}`}>{d.name}</Link></h3>
        <p className="muted" style={{ fontSize: 13.5 }}>{d.address}{d.region ? ` · ${REGION_NAMES[d.region] || d.region}` : ''}</p>
        <div className="meta">
          {d.area_label && <span><Ruler size={14} />{areaText(d)}</span>}
          {d.dorms_label && <span><BedDouble size={14} />{dormsText(d.dorms_label)}</span>}
          {d.parking_label != null && <span><Car size={14} />{parkingText(d.parking_label)}</span>}
          {deliveryText(d) && <span><CalendarClock size={14} />Entrega {deliveryText(d)}</span>}
          {d.units_available != null && <span><Building2 size={14} />{d.units_available} un.</span>}
        </div>
      </div>
      <div className="right">
        {d.locked ? <LockedPrice compact /> : d.min_price ? (
          <>
            <small>a partir de</small>
            <strong className="tnum">{money(d.min_price)}</strong>
          </>
        ) : (
          <small>Valor sob consulta</small>
        )}
      </div>
    </article>
  );
}

export function CardSkeletons({ n = 8 }) {
  return Array.from({ length: n }).map((_, i) => (
    <div key={i} className="card">
      <div className="media sk" />
      <div className="body" style={{ display: 'grid', gap: 8 }}>
        <div className="sk" style={{ height: 18, width: '70%' }} />
        <div className="sk" style={{ height: 14, width: '45%' }} />
        <div className="sk" style={{ height: 20, width: '35%' }} />
      </div>
    </div>
  ));
}
