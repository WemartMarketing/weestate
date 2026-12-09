import { useRef, useState } from 'react';
import { ChevronDown, SlidersHorizontal, X, LayoutGrid, List, Map as MapIcon } from 'lucide-react';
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
          <div className="fgroup"><h4>Região</h4><Chips options={meta.regions} value={f.region} onChange={(v) => set({ region: v })} render={(o) => REGION_NAMES[o] || o} /></div>
          <div className="fgroup"><h4>Estágio</h4><Chips options={meta.statuses} value={f.status} onChange={(v) => set({ status: v })} /></div>
          <div className="fgroup"><h4>Valor a partir de</h4><PriceFields f={f} set={set} /></div>
          <div className="fgroup"><h4>Dormitórios</h4><Chips options={['1', '2', '3']} value={f.dorms} onChange={(v) => set({ dorms: v })} render={(o) => (o === '3' ? '3+' : o)} /></div>
          <div className="fgroup"><h4>Vagas</h4><Single options={[['com', 'Com vaga'], ['sem', 'Sem vaga']]} value={f.parking} onChange={(v) => set({ parking: v })} /></div>
          <div className="fgroup"><h4>Faixa de renda</h4><Chips options={meta.bands} value={f.band} onChange={(v) => set({ band: v })} render={(o) => BAND_INFO[o] || o} /></div>
          <div className="fgroup"><h4>Área externa</h4><Chips options={meta.outdoor} value={f.outdoor} onChange={(v) => set({ outdoor: v })} /></div>
          <div className="fgroup"><h4>Entrega</h4><Single options={deliveryOptions()} value={f.until} onChange={(v) => set({ until: v })} /></div>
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
          <PillMenu label="Estágio" active={!!f.status.length} width={320}>
            {(close) => (
              <>
                <h4>Estágio da obra</h4>
                <Chips options={meta.statuses} value={f.status} onChange={(v) => set({ status: v })} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ status: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label="Valor" active={!!(f.min || f.max)} width={340}>
            {(close) => (
              <>
                <h4>Valor a partir de</h4>
                <PriceFields f={f} set={set} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ min: '', max: '' })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
              </>
            )}
          </PillMenu>
          <PillMenu label="Dormitórios" active={!!f.dorms.length} width={260}>
            {(close) => (
              <>
                <h4>Dormitórios</h4>
                <Chips options={['1', '2', '3']} value={f.dorms} onChange={(v) => set({ dorms: v })} render={(o) => (o === '3' ? '3+' : o)} />
                <div className="popover-foot"><button className="link-btn" onClick={() => set({ dorms: [] })}>Limpar</button><button className="btn btn-primary btn-sm" onClick={close}>Aplicar</button></div>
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
              <Icon size={15} /><span>{l}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
