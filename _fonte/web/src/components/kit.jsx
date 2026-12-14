// Componentes compartilhados dos painéis (Master, gerente) e da área do corretor.
import { useCallback, useEffect, useRef, useState } from 'react';
import { X, Inbox, AlertTriangle } from 'lucide-react';
import { api } from '../lib/api.js';
import { Skeleton } from './ui.jsx';

/** Busca na API com estados de carregamento/erro e recarga. */
export function useApi(path, deps = []) {
  const [state, setState] = useState({ data: null, error: null, loading: true });
  const seq = useRef(0);
  const load = useCallback(() => {
    if (!path) { setState({ data: null, error: null, loading: false }); return Promise.resolve(); }
    const n = ++seq.current;
    setState((s) => ({ ...s, loading: true, error: null }));
    return api(path).then(
      (data) => n === seq.current && setState({ data, error: null, loading: false }),
      (e) => n === seq.current && setState({ data: null, error: e.message, loading: false }),
    );
  }, [path, ...deps]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [load]);
  return { ...state, reload: load, setData: (data) => setState((s) => ({ ...s, data })) };
}

export function PageHead({ title, sub, children }) {
  return (
    <div className="admin-top">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="row-gap">{children}</div>}
    </div>
  );
}

export function Stat({ k, v, hint }) {
  return <div className="stat"><div className="k">{k}</div><div className="v">{v ?? '—'}</div>{hint && <div className="hint">{hint}</div>}</div>;
}

export function Empty({ title, children, icon: Icon = Inbox }) {
  return <div className="empty sm"><Icon size={32} /><h3>{title}</h3>{children && <div className="muted">{children}</div>}</div>;
}

export function Loading({ rows = 4 }) {
  return <div style={{ display: 'grid', gap: 10 }}>{Array.from({ length: rows }).map((_, i) => <Skeleton key={i} h={44} />)}</div>;
}

export function ErrorBox({ error, retry }) {
  if (!error) return null;
  return <div className="error-box" role="alert">{error}{retry && <> · <button className="link-btn" onClick={retry}>Tentar de novo</button></>}</div>;
}

export function Modal({ title, onClose, children, footer, wide }) {
  useEffect(() => {
    const k = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', k);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', k); document.body.style.overflow = prev; };
  }, [onClose]);
  return (
    <div className="modal-wrap" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title}>
        <header><h3>{title}</h3><button className="btn btn-ghost btn-icon btn-sm" onClick={onClose} aria-label="Fechar"><X size={18} /></button></header>
        <div className="modal-body">{children}</div>
        {footer && <footer>{footer}</footer>}
      </div>
    </div>
  );
}

/** Confirmação para ações críticas (suspender, revogar, publicar...). */
export function useConfirm() {
  const [req, setReq] = useState(null);
  const confirm = (opts) => new Promise((resolve) => setReq({ ...opts, resolve }));
  const close = (v) => { req?.resolve(v); setReq(null); };
  const node = req && (
    <Modal title={req.title || 'Confirmar'} onClose={() => close(false)}
      footer={<><button className="btn" onClick={() => close(false)}>Cancelar</button><button className={`btn ${req.danger ? 'btn-danger-solid' : 'btn-primary'}`} onClick={() => close(true)} autoFocus>{req.confirm || 'Confirmar'}</button></>}>
      <div className="confirm-body">{req.danger && <AlertTriangle size={20} />}<p>{req.message}</p></div>
    </Modal>
  );
  return [confirm, node];
}

/** Mensagens de sucesso/erro com envio assíncrono. */
export function useAction() {
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const run = async (fn, ok) => {
    setBusy(true); setMsg(null);
    try { const r = await fn(); if (ok) setMsg({ ok: true, text: typeof ok === 'function' ? ok(r) : ok }); return r; }
    catch (e) { setMsg({ ok: false, text: e.message }); return undefined; }
    finally { setBusy(false); }
  };
  const node = msg && <div className={msg.ok ? 'ok-box' : 'error-box'} role="status" style={{ marginBottom: 14 }}>{msg.text}</div>;
  return { run, busy, msg: node, clear: () => setMsg(null) };
}

export function Field({ label, hint, children, span }) {
  return <label className={`field ${span ? `span-${span}` : ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

const TONES = {
  active: ['Ativo', 'green'], pending: ['Pendente', 'amber'], suspended: ['Suspenso', 'red'], rejected: ['Recusado', 'gray'], removed: ['Removido', 'gray'],
  inactive: ['Inativa', 'gray'], canceled: ['Cancelada', 'gray'], trial: ['Teste', 'blue'], past_due: ['Inadimplente', 'red'],
  draft: ['Rascunho', 'amber'], published: ['Publicado', 'green'], archived: ['Arquivado', 'gray'], paused: ['Pausada', 'gray'],
  ok: ['OK', 'green'], partial: ['Parcial', 'amber'], error: ['Erro', 'red'], running: ['Em andamento', 'blue'],
  pending_review: ['Aguardando validação', 'amber'], approved: ['Validado', 'green'],
};
export function StatusTag({ s, label }) {
  const [l, tone] = TONES[s] || [s, 'gray'];
  return <span className={`stag t-${tone}`}>{label || l}</span>;
}

export const fmtMoney = (v) => (v == null || v === '' ? '—' : Number(v).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' }));
export const fmtDate = (v, time = false) => {
  if (!v) return '—';
  const d = new Date(/^\d{4}-\d{2}-\d{2}$/.test(v) ? v + 'T12:00:00' : v.replace(' ', 'T') + (v.includes('Z') || v.length <= 10 ? '' : 'Z'));
  return isNaN(d) ? v : d.toLocaleString('pt-BR', time ? { dateStyle: 'short', timeStyle: 'short' } : { dateStyle: 'short' });
};
export const fmtSize = (b) => (b == null ? '' : b > 1048576 ? `${(b / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(b / 1024))} KB`);
export const isoDay = (d = 0) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10);

/** Filtro de período usado nos painéis. */
export function PeriodFilter({ value, onChange, children }) {
  return (
    <div className="toolbar">
      <label className="inline-field">De <input className="input" type="date" value={value.from} max={value.to} onChange={(e) => onChange({ ...value, from: e.target.value })} /></label>
      <label className="inline-field">Até <input className="input" type="date" value={value.to} min={value.from} onChange={(e) => onChange({ ...value, to: e.target.value })} /></label>
      {children}
    </div>
  );
}

/** Barras horizontais simples (ranking), sem biblioteca de gráficos. */
export function BarList({ items, label, value, empty = 'Sem dados no período', to }) {
  if (!items?.length) return <p className="muted small">{empty}</p>;
  const max = Math.max(...items.map(value), 1);
  return (
    <ul className="barlist">
      {items.map((it, i) => (
        <li key={i}>
          <div className="bl-row"><span className="bl-label">{to ? <a href={to(it)}>{label(it)}</a> : label(it)}</span><span className="bl-val">{value(it).toLocaleString('pt-BR')}</span></div>
          <div className="bl-bar"><i style={{ width: `${(value(it) / max) * 100}%` }} /></div>
        </li>
      ))}
    </ul>
  );
}
