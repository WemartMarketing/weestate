import { Link } from 'react-router-dom';
import { MapPin, X, BedDouble, Ruler, ChevronRight } from 'lucide-react';
import { Photo, StatusBadge } from '../ui.jsx';
import { money, moneyShort, dormsText, areaText } from '../../lib/format.js';

export function priceRange(d) {
  if (d.locked) return { label: 'Entre para ver o valor', na: true, locked: true };
  if (!d.min_price) return { label: d.status === 'Esgotado' ? 'Esgotado' : 'Valor sob consulta', na: true };
  if (d.max_price && d.max_price > d.min_price * 1.02) return { label: `${moneyShort(d.min_price)} – ${moneyShort(d.max_price)}` };
  return { prefix: 'a partir de', label: money(d.min_price) };
}

export const place = (d) => [d.neighborhood, d.city].filter(Boolean).join(' · ');

/** Tipologias: nomes cadastrados; se não houver, monta a partir de dormitórios/metragem. */
export function typologyList(d) {
  if (d.typologies?.length) return d.typologies;
  return [dormsText(d.dorms_label), areaText(d)].filter(Boolean);
}

/** Card aberto ao clicar num pin (popup flutuante no desktop, cartão sobre a folha no celular). */
export function PinCard({ d, onClose, compact = false }) {
  const p = priceRange(d);
  const area = areaText(d);
  const dorms = dormsText(d.dorms_label);
  return (
    <article className={`pin-card ${compact ? 'compact' : ''}`}>
      <div className="media">
        <Photo src={d.cover_url} name={d.name} showLabel={false} eager />
        <div className="badges"><StatusBadge status={d.status} /></div>
        {onClose && <button type="button" className="close" onClick={onClose} aria-label="Fechar"><X size={15} /></button>}
      </div>
      <div className="body">
        <h4>{d.name}</h4>
        <p className="loc"><MapPin size={13} /> {place(d) || 'Localização não informada'}</p>
        {(area || dorms) && (
          <div className="specs">
            {area && <span><Ruler size={13} />{area}</span>}
            {dorms && <span><BedDouble size={13} />{dorms}</span>}
          </div>
        )}
        <div className="foot">
          <div className={`price ${p.na ? 'na' : ''}`}>{p.prefix && <small>{p.prefix}</small>}<strong className="tnum">{p.label}</strong></div>
          {d.mock ? (
            <span className="btn-detail is-disabled" title="Empreendimento fictício (dados de teste)">Detalhes</span>
          ) : (
            <Link to={`/empreendimentos/${d.slug}`} className="btn-detail">Ver detalhes <ChevronRight size={15} /></Link>
          )}
        </div>
      </div>
    </article>
  );
}

/** Lista exibida quando vários empreendimentos ocupam o mesmo ponto. */
export function GroupCard({ items, onPick, onClose }) {
  return (
    <div className="group-card">
      <header>
        <strong>{items.length} empreendimentos neste local</strong>
        {onClose && <button type="button" className="close-plain" onClick={onClose} aria-label="Fechar"><X size={16} /></button>}
      </header>
      <ul>
        {items.map((d) => (
          <li key={d.id}>
            <button type="button" onClick={() => onPick(d)}>
              <span className="thumb"><Photo src={d.cover_url} name={d.name} showLabel={false} /></span>
              <span className="txt">
                <b>{d.name}</b>
                <small>{priceRange(d).prefix ? `a partir de ${priceRange(d).label}` : priceRange(d).label}</small>
              </span>
              <ChevronRight size={16} />
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Item da lista lateral (desktop) / da gaveta de resultados (celular). */
export function MapListItem({ d, active, selected, onHover, onFocusPin, itemRef }) {
  const p = priceRange(d);
  return (
    <article ref={itemRef} className={`map-item ${active ? 'active' : ''} ${selected ? 'selected' : ''}`}
      onMouseEnter={() => onHover?.(d.id)} onMouseLeave={() => onHover?.(null)}>
      <div className="media"><Photo src={d.cover_url} name={d.name} showLabel={false} /></div>
      <div className="body">
        <div className="top"><StatusBadge status={d.status} />{d.promotion && <span className="tag soft">Promoção</span>}</div>
        <h3>
          {d.mock ? <button type="button" className="card-link as-btn" onClick={() => onFocusPin?.(d)}>{d.name}</button>
            : <Link className="card-link" to={`/empreendimentos/${d.slug}`}>{d.name}</Link>}
        </h3>
        <p className="loc">{place(d)}</p>
        <div className={`price ${p.na ? 'na' : ''}`}>{p.prefix && <small>{p.prefix} </small>}<strong className="tnum">{p.label}</strong></div>
        <div className="specs">
          {d.dorms_label && <span><BedDouble size={13} />{dormsText(d.dorms_label)}</span>}
          {d.area_label && <span><Ruler size={13} />{areaText(d)}</span>}
        </div>
      </div>
      <button type="button" className="locate-pin" onClick={() => onFocusPin?.(d)} aria-label={`Mostrar ${d.name} no mapa`} title="Mostrar no mapa"><MapPin size={15} /></button>
    </article>
  );
}
