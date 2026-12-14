// Estrutura dos painéis (Master WeEstate e gerente): menu lateral, barra móvel, usuário e modo suporte.
import { useState } from 'react';
import { NavLink, Outlet, Link, useNavigate } from 'react-router-dom';
import { LogOut, Menu, ExternalLink } from 'lucide-react';
import { useSession } from '../lib/session.jsx';
import { NotificationBell, SupportBanner, Brand } from './chrome.jsx';
import Login from '../pages/Login.jsx';

export default function PanelLayout({ area, title, links, allowed }) {
  const { me, logout } = useSession();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  if (me === undefined) return <div className="login-wrap"><div className="sk" style={{ width: 320, height: 200, borderRadius: 18 }} /></div>;
  if (!me) return <Login embedded />;
  if (!allowed(me)) {
    return (
      <div className="login-wrap"><div className="login-card">
        <Brand />
        <h2 style={{ fontSize: 18 }}>Acesso restrito</h2>
        <p className="muted">Sua conta ({me.email}) não tem acesso a {title.toLowerCase()}.</p>
        <Link className="btn btn-primary" to="/inicio">Ir para o catálogo</Link>
        <button className="btn" onClick={async () => { await logout(); nav('/entrar'); }}>Entrar com outra conta</button>
      </div></div>
    );
  }
  const items = links(me).filter(Boolean);
  return (
    <div className="admin panel-app" data-area={area}>
      <nav className={`admin-nav ${open ? 'open' : ''}`} onClick={() => setOpen(false)} aria-label={title}>
        <Brand sub={title} to={area === 'master' ? '/master' : '/gestor'} />
        <div className="nav-scroll">
          {items.map((it, i) => (it.section
            ? <div key={i} className="nav-section">{it.section}</div>
            : <NavLink key={it.to} to={it.to} end={it.end}><it.icon size={17} />{it.label}{it.badge ? <span className="nav-badge">{it.badge}</span> : null}</NavLink>))}
        </div>
        <a href="/inicio"><ExternalLink size={17} />Ver catálogo</a>
        <button className="navbtn" onClick={async () => { await logout(); nav('/entrar'); }}><LogOut size={17} />Sair</button>
        <div className="me">{me.name}<small>{me.email}</small></div>
      </nav>
      {open && <div className="drawer-backdrop" style={{ zIndex: 85 }} onClick={() => setOpen(false)} />}
      <div style={{ minWidth: 0 }}>
        <SupportBanner />
        <div className="panel-topbar">
          <button className="btn btn-ghost btn-icon btn-sm only-mobile" onClick={() => setOpen(true)} aria-label="Abrir menu"><Menu size={20} /></button>
          <strong className="only-mobile">{title}</strong>
          <span style={{ flex: 1 }} />
          <NotificationBell />
        </div>
        <main className="admin-main"><Outlet /></main>
      </div>
    </div>
  );
}
