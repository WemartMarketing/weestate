import { useRef, useState } from 'react';
import { ChevronDown, SlidersHorizontal, X, LayoutGrid, List, Map as MapIcon, Search } from 'lucide-react';
import { useOutsideClose } from './ui.jsx';
import { REGION_NAMES, BAND_INFO, money } from '../lib/format.js';
import { activeCount } from '../lib/filters.js';

const toggle = (arr, v) => (arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);

function PillMenu({ label, active, children, width }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  useOutsideClose(ref, open, () => setOpen(false));
  return (
    <div ref={ref} style={{ position: 'relative', flex: 'none' }}>
      <button type="button" className={`pill ${active ? 'on' : ''}`} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {label} <ChevronDown size={15} />
      </button>
      {open && (
        <div className="popover" style={{ width }}>
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

function Chips({ options, value, onChange, render = (o) => o }) {
  return (
    <div className="chips">
      {options.map((o) => (
        <button key={o} type="button" className={`chip ${value.includes(o) ? 'on' : ''}`} aria-pressed={value.includes(o)} onClick={() => onChange(toggle(value, o))}>
          {render(o)}
        </button>
      ))}
    </div>
  );
}

function Single({ options, value, onChange }) {
  return (
    <div className="chips">
      {options.map(([v, l]) => (
        <button key={v} type="button" className={`chip ${value === v ? 'on' : ''}`} aria-pressed={value === v} onClick={() => onChange(value === v ? '' : v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

const PRICE_STEPS = [200000, 250000, 300000, 350000, 400000, 500000, 700000, 1000000];

function PriceFields({ f, set }) {
  return (
    <div className="range-row">
      <select className="select" value={f.min} onChange={(e) => set({ min: e.target.value })} aria-label="Preço mínimo">
        <option value="">Mínimo</option>
        {PRICE_STEPS.map((p) => <option key={p} value={p}>{money(p)}</option>)}
      </select>
      <span className="muted">até</span>
      <select className="select" value={f.max} onChange={(e) => set({ max: e.target.value })} aria-label="Preço máximo">
        <option value="">Máximo</option>
        {PRICE_STEPS.map((p) => <option key={p} value={p}>{money(p)}</option>)}
      </select>
    </div>
  );
}

const AREA_STEPS = [25, 30, 35, 40, 50, 60, 70, 90, 120, 150, 200];

function AreaFields({ f, set }) {
  return (
    <div className="range-row">
      <select className="select" value={f.amin} onChange={(e) => set({ amin: e.target.value })} aria-label="Metragem mínima">
        <option value="">Mínima</option>
        {AREA_STEPS.map((a) => <option key={a} value={a}>{a} m²</option>)}
      </select>
      <span className="muted">até</span>
      <select className="select" value={f.amax} onChange={(e) => set({ amax: e.target.value })} aria-label="Metragem máxima">
        <option value="">Máxima</option>
        {AREA_STEPS.map((a) => <option key={a} value={a}>{a} m²</option>)}
      </select>
    </div>
  );
}

/** Lista com busca e caixas de seleção, para listas longas (bairro, construtora, cidade). */
function CheckList({ options, value, onChange, placeholder, empty = 'Nenhuma opção cadastrada' }) {
  const [q, setQ] = useState('');
  const norm = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const shown = q ? options.filter((o) => norm(o).includes(norm(q))) : options;
  if (!options.length) return <p className="muted" style={{ fontSize: 13 }}>{empty}</p>;
  return (
    <div className="checklist">
      {options.length > 8 && (
        <label className="checklist-search">
          <Search size={14} />
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={placeholder} aria-label={placeholder} />
        </label>
      )}
      <div className="checklist-items">
        {shown.map((o) => (
          <label key={o} className="check">
            <input type="checkbox" checked={value.includes(o)} onChange={() => onChange(toggle(value, o))} />
            <span>{o}</span>
          </label>
        ))}
        {!shown.length && <p className="muted" style={{ fontSize: 13, padding: '6px 2px' }}>Nada encontrado</p>}
      </div>
      {value.length > 0 && <button type="button" className="link-btn" onClick={() => onChange([])}>Limpar ({value.length})</button>}
    </div>
  );
}

function deliveryOptions() {
  const y = new Date().getFullYear();
  return [y, y + 1, y + 2, y + 3, y + 4].map((yy) => [`${yy}-12`, `Até dez/${yy}`]);
}

export function MoreFilters({ f, set, meta, onClose, resultCount, clear }) {
  return (
    <>
      <div className="drawer-backdrop" onClick={onClose} />
      <aside className="drawer" role="dialog" aria-modal="true" aria-label="Todos os filtros">
        <header>
          <h3>Filtros</h3>
          <button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Fechar"><X size={18} /></button>
        </header>
        <div className="body">
          <div className="fgroup"><h4>Cidade</h4><CheckList options={meta.cities} value={f.cidade} onChange={(v) => set({ cidade: v })} placeholder="Buscar cidade" /></div>
          <div className="fgroup"><h4>Zona / região</h4><Chips options={meta.regions} value={f.region} onChange={(v) => set({ region: v })} render={(o) => REGION_NAMES[o] || o} /></div>
          <div className="fgroup"><h4>Bairro</h4><CheckList options={meta.neighborhoods} value={f.bairro} onChange={(v) => set({ bairro: v })} placeholder="Buscar bairro" /></div>
          <div className="fgroup"><h4>Construtora</h4><CheckList options={meta.developers} value={f.dev} onChange={(v) => set({ dev: v })} placeholder="Buscar construtora" empty="Nenhuma construtora cadastrada ainda" /></div>
          <div className="fgroup"><h4>Status</h4><Chips options={meta.statuses} value={f.status} onChange={(v) => set({ status: v })} /></div>
          {!meta.locked && <div className="fgroup"><h4>Valor a partir de</h4><PriceFields f={f} set={set} /></div>}
          <div className="fgroup"><h4>Tipologia</h4>{meta.typologies.length ? <Chips options={meta.typologies} value={f.tipo} onChange={(v) => set({ tipo: v })} /> : <p className="muted" style={{ fontSize: 13 }}>Nenhuma tipologia cadastrada ainda</p>}</div>
          <div className="fgroup"><h4>Metragem</h4><AreaFields f={f} set={set} /></div>
          <div className="fgroup"><h4>Dormitórios</h4><Chips options={['1', '2', '3']} value={f.dorms} onChange={(v) => set({ dorms: v })} render={(o) => (o === '3' ? '3+' : o)} /></div>
          <div className="fgroup"><h4>Vagas</h4><Single options={[['com', 'Com vaga'], ['sem', 'Sem vaga']]} value={f.parking} onChange={(v) => set({ parking: v })} /></div>
          <div className="fgroup"><h4>Faixa de renda</h4><Chips options={meta.bands} value={f.band} onChange={(v) => set({ band: v })} render={(o) => BAND_INFO[o] || o} /></div>
          <div className="fgroup"><h4>Área externa</h4><Chips options={meta.outdoor} value={f.outdoor} onChange={(v) => set({ outdoor: v })} /></div>
          <div className="fgroup"><h4>Entrega</h4><Single options={deliveryOptions()} value={f.until} onChange={(v) => set({ until: v })} /></div>
          {meta.stages?.length > 0 && <div className="fgroup"><h4>Estágio de obra</h4><Chips options={meta.stages} value={f.stage} onChange={(v) => set({ stage: v })} /></div>}
          {meta.programs?.length > 0 && <div className="fgroup"><h4>Programa habitacional</h4><Chips options={meta.programs} value={f.prog} onChange={(v) => set({ prog: v })} /></div>}
          <div className="fgroup"><h4>Disponibilidade</h4><Single options={[['1', 'Somente com unidades disponíveis']]} value={f.avail} onChange={(v) => set({ avail: v })} /></div>
        </div>
        <footer>
          <button className="btn" onClick={clear}>Limpar</button>
          <button className="btn btn-primary" onClick={onClose}>Ver {resultCount} {resultCount === 1 ? 'resultado' : 'resultados'}</button>
        </footer>
      </aside>
    </>
  );
}

export function FilterBar({ f, set, meta, clear, onOpenAll }) {
  const n = activeCount(f);
  return (
    <div className="filterbar">
      <div className="container">
        <div className="pills">
          <button type="button" className={`pill ${n ? 'on' : ''}`} onClick={onOpenAll}>
            <SlidersHorizontal size={15} /> Filtros {n > 0 && <span className="count">{n}</span>}
          </button>
          <PillMenu label={f.region.length ? f.region.map((r) => r).join(', ') : 'Região'} active={!!f.region.length} width={300}>
            {(close) => (
              <>
                <h4>Região</h4>
                <Chips options={meta.regions} value={f.region} onChange={(v) => set({ region: v })} render={(o) => REGION_NAMES[o] || o} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ region: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label={f.bairro.length ? (f.bairro.length === 1 ? f.bairro[0] : `${f.bairro.length} bairros`) : 'Bairro'} active={!!f.bairro.length} width={300}>
            {(close) => (
              <>
                <h4>Bairro</h4>
                <CheckList options={meta.neighborhoods} value={f.bairro} onChange={(v) => set({ bairro: v })} placeholder="Buscar bairro" />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ bairro: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label="Estágio" active={!!f.status.length} width={320}>
            {(close) => (
              <>
                <h4>Estágio da obra</h4>
                <Chips options={meta.statuses} value={f.status} onChange={(v) => set({ status: v })} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ status: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          {!meta.locked && <PillMenu label="Valor" active={!!(f.min || f.max)} width={340}>
            {(close) => (
              <>
                <h4>Valor a partir de</h4>
                <PriceFields f={f} set={set} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ min: '', max: '' })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>}
          <PillMenu label="Dormitórios" active={!!f.dorms.length} width={260}>
            {(close) => (
              <>
                <h4>Dormitórios</h4>
                <Chips options={['1', '2', '3']} value={f.dorms} onChange={(v) => set({ dorms: v })} render={(o) => (o === '3' ? '3+' : o)} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ dorms: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label="Metragem" active={!!(f.amin || f.amax)} width={300}>
            {(close) => (
              <>
                <h4>Metragem</h4>
                <AreaFields f={f} set={set} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ amin: '', amax: '' })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label="Faixa de renda" active={!!f.band.length} width={320}>
            {(close) => (
              <>
                <h4>Faixa de renda</h4>
                <Chips options={meta.bands} value={f.band} onChange={(v) => set({ band: v })} render={(o) => BAND_INFO[o] || o} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ band: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <button type="button" className={`pill ${f.parking === 'com' ? 'on' : ''}`} onClick={() => set({ parking: f.parking === 'com' ? '' : 'com' })}>Com vaga</button>
          {n > 0 && <button type="button" className="pill" onClick={clear}><X size={14} /> Limpar</button>}
        </div>
        <div className="view-toggle" role="group" aria-label="Modo de visualização">
          {[['cards', LayoutGrid, 'Cards'], ['lista', List, 'Lista'], ['mapa', MapIcon, 'Mapa']].map(([v, Icon, l]) => (
            <button key={v} type="button" className={f.view === v ? 'on' : ''} aria-pressed={f.view === v} onClick={() => set({ view: v })}>
              <Icon size={15} /><span className={v === 'mapa' ? 'keep' : ''}>{l}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
