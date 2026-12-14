// Elementos de marca e de sessão usados em todo o site: marca WeEstate, sino de notificações, aviso de modo suporte.
import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell, Home, ShieldAlert, CheckCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useOutsideClose } from './ui.jsx';
import { fmtDate } from './kit.jsx';

export function Brand({ sub = 'Central imobiliária para corretores', to = '/', tenant }) {
  return (
    <Link to={to} className="brand" aria-label="WeEstate — início">
      <span className="brand-mark"><Home size={17} strokeWidth={2.4} /></span>
      <span>WeEstate<small>{sub}</small></span>
      {tenant?.logo_url && <img className="tenant-logo" src={tenant.logo_url} alt={tenant.name} />}
    </Link>
  );
}

export function SupportBanner() {
  const { me, stopSupport } = useSession() || {};
  const nav = useNavigate();
  if (!me?.impersonator) return null;
  return (
    <div className="support-banner" role="alert">
      <ShieldAlert size={16} /> Modo suporte: você está vendo a plataforma como <b>{me.name}</b> ({me.email}). Todas as ações ficam registradas.
      <button className="btn btn-sm" onClick={async () => { await stopSupport(); nav('/master'); }}>Encerrar</button>
    </div>
  );
}

export function NotificationBell() {
  const { me } = useSession() || {};
  const [data, setData] = useState({ unread: 0, items: [] });
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useOutsideClose(ref, open, () => setOpen(false));
  useEffect(() => {
    if (!me) return undefined;
    const load = () => api('/me/notifications').then(setData).catch(() => {});
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, [me]);
  if (!me) return null;
  const readAll = async () => { await api('/me/notifications/read', { method: 'POST', body: {} }); setData((d) => ({ unread: 0, items: d.items.map((i) => ({ ...i, read_at: i.read_at || 'now' })) })); };
  const go = async (n) => {
    setOpen(false);
    if (!n.read_at) { api('/me/notifications/read', { method: 'POST', body: { ids: [n.id] } }); setData((d) => ({ unread: Math.max(0, d.unread - 1), items: d.items.map((i) => (i.id === n.id ? { ...i, read_at: 'now' } : i)) })); }
    if (n.link) nav(n.link);
  };
  return (
    <div className="notif" ref={ref}>
      <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpen((o) => !o)} aria-label={`Notificações${data.unread ? ` (${data.unread} novas)` : ''}`} aria-expanded={open}>
        <Bell size={19} />{data.unread > 0 && <span className="notif-dot">{data.unread > 9 ? '9+' : data.unread}</span>}
      </button>
      {open && (
        <div className="notif-pop" role="dialog" aria-label="Notificações">
          <header><strong>Notificações</strong>{data.unread > 0 && <button className="link-btn" onClick={readAll}><CheckCheck size={14} /> Marcar todas como lidas</button>}</header>
          <div className="notif-list">
            {!data.items.length && <p className="muted small" style={{ padding: 16 }}>Nada por aqui ainda.</p>}
            {data.items.slice(0, 20).map((n) => (
              <button key={n.id} className={`notif-item ${n.read_at ? '' : 'unread'}`} onClick={() => go(n)}>
                <span className="t">{n.title}</span>
                {n.body && <span className="b">{n.body}</span>}
                <span className="d">{fmtDate(n.created_at, true)}</span>
              </button>
            ))}
          </div>
          <footer><Link to="/novidades" onClick={() => setOpen(false)}>Ver todas</Link></footer>
        </div>
      )}
    </div>
  );
}
