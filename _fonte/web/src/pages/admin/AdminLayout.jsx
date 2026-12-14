import { createContext, useContext, useEffect, useState } from 'react';
import { NavLink, Outlet, useNavigate, Link } from 'react-router-dom';
import { Building2, Upload, RefreshCw, Users, History, LogOut, Menu, ExternalLink, LayoutDashboard, ShieldCheck } from 'lucide-react';
import { useSession } from '../../lib/session.jsx';
import { Brand } from '../../components/chrome.jsx';
import { api } from '../../lib/api.js';
import Login from './Login.jsx';

const AuthCtx = createContext(null);
export const useAuth = () => useContext(AuthCtx);

export default function AdminLayout() {
  const { me: user, setMe: setUser, logout: endSession } = useSession();
  const [open, setOpen] = useState(false);
  const nav = useNavigate();
  useEffect(() => { document.title = 'Catálogo · WeEstate'; }, []);
  const [pendingUsers, setPendingUsers] = useState(0);
  useEffect(() => {
    if (user?.permissions?.includes('users') || user?.permissions?.includes('*')) api('/admin/users/pending-count').then((x) => setPendingUsers(x.n)).catch(() => {});
  }, [user]);

  if (user === undefined) return <div className="login-wrap"><div className="sk" style={{ width: 320, height: 200, borderRadius: 18 }} /></div>;
  if (!user) return <Login onLogin={setUser} />;
  if (!user.areas?.master) {
    return (
      <div className="login-wrap"><div className="login-card" style={{ textAlign: 'center' }}>
        <Brand />
        <h1 style={{ fontSize: 20 }}>Área da equipe</h1>
        <p className="muted" style={{ margin: '8px 0 18px' }}>Sua conta é de corretor: valores, disponibilidade e materiais ficam liberados direto no site.</p>
        <Link className="btn btn-primary" to="/inicio">Ir para os empreendimentos</Link>
      </div></div>
    );
  }

  const can = (p) => user.permissions?.includes('*') || user.permissions?.includes(p);
  const logout = async () => { await endSession(); nav('/admin'); };
  const links = [
    ['/master', 'Painel Master', ShieldCheck],
    ['/admin', 'Visão do catálogo', LayoutDashboard, true],
    ['/admin/empreendimentos', 'Empreendimentos', Building2],
    can('import') && ['/admin/importar', 'Importar planilha', Upload],
    ['/admin/sincronizacao', 'Sincronização', RefreshCw],
    ['/admin/historico', 'Histórico', History],
    can('users') && ['/admin/usuarios', 'Usuários e permissões', Users],
  ].filter(Boolean);

  return (
    <AuthCtx.Provider value={{ user, can }}>
      <div className="admin">
        <nav className={`admin-nav ${open ? 'open' : ''}`} onClick={() => setOpen(false)}>
          <Brand sub="Catálogo de empreendimentos" to="/master" />
          {links.map(([to, label, Ic, end]) => (
            <NavLink key={to} to={to} end={end}><Ic size={17} />{label}{to === '/admin/usuarios' && pendingUsers > 0 && <span className="nav-count">{pendingUsers}</span>}</NavLink>
          ))}
          <div className="spacer" />
          <a href="/" target="_blank" rel="noreferrer"><ExternalLink size={17} />Ver site</a>
          <button className="navbtn" onClick={logout}><LogOut size={17} />Sair</button>
          <div className="me">{user.name}<small>{user.email} · {user.role_label || user.memberships?.[0]?.role_label}</small></div>
        </nav>
        {open && <div className="drawer-backdrop" style={{ zIndex: 85 }} onClick={() => setOpen(false)} />}
        <div style={{ minWidth: 0 }}>
          <div className="admin-mobile-bar">
            <button className="btn btn-ghost btn-icon btn-sm" onClick={() => setOpen(true)} aria-label="Menu"><Menu size={20} /></button>
            <strong>Painel</strong>
          </div>
          <main className="admin-main"><Outlet /></main>
        </div>
      </div>
    </AuthCtx.Provider>
  );
}
