import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Home, LogIn, UserPlus, LogOut, LayoutDashboard, UserRound } from 'lucide-react';
import { SessionProvider, useSession, logout } from '../lib/session.jsx';
import { api } from '../lib/api.js';
import { dateBR } from '../lib/format.js';

const DataCtx = createContext(null);
export const useCatalog = () => useContext(DataCtx);

function CatalogProvider({ children }) {
  const [state, setState] = useState({ items: null, meta: null, error: null });
  useEffect(() => {
    Promise.all([api('/developments'), api('/meta')])
      .then(([items, meta]) => setState({ items, meta, error: null }))
      .catch((e) => setState((s) => ({ ...s, error: e.message })));
  }, []);
  return <DataCtx.Provider value={state}>{children}</DataCtx.Provider>;
}

function HeaderSearch() {
  const [sp, setSp] = useSearchParams();
  const loc = useLocation();
  const nav = useNavigate();
  const onHome = loc.pathname === '/';
  const [v, setV] = useState(onHome ? sp.get('q') || '' : '');
  const ref = useRef(null);
  useEffect(() => { if (onHome) setV(sp.get('q') || ''); }, [onHome, sp]);
  useEffect(() => {
    const k = (e) => {
      if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) { e.preventDefault(); ref.current?.focus(); }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, []);
  const change = (val) => {
    setV(val);
    if (onHome) {
      const n = new URLSearchParams(sp);
      val ? n.set('q', val) : n.delete('q');
      setSp(n, { replace: true });
    }
  };
  return (
    <form className="header-search" role="search" onSubmit={(e) => { e.preventDefault(); if (!onHome) nav(`/?q=${encodeURIComponent(v)}`); }}>
      <Search size={17} />
      <input ref={ref} type="search" value={v} onChange={(e) => change(e.target.value)} placeholder="Buscar por nome, bairro, endereço ou faixa" aria-label="Buscar empreendimentos" />
      {!v && <kbd>/</kbd>}
    </form>
  );
}

export default function SiteLayout() {
  return (
    <SessionProvider>
      <CatalogProvider>
        <Shell />
      </CatalogProvider>
    </SessionProvider>
  );
}

function AccountActions() {
  const { user } = useSession();
  const loc = useLocation();
  if (user === undefined) return null;
  if (!user) {
    const next = ['/entrar', '/cadastro'].includes(loc.pathname) ? '' : `?next=${encodeURIComponent(loc.pathname + loc.search)}`;
    return (
      <div className="account">
        <Link className="btn btn-ghost btn-sm" to={`/entrar${next}`}><LogIn size={16} /><span className="hide-xs">Entrar</span></Link>
        <Link className="btn btn-primary btn-sm" to={`/cadastro${next}`}><UserPlus size={16} /><span>Cadastre-se</span></Link>
      </div>
    );
  }
  return (
    <div className="account">
      <span className="account-name" title={user.email}><UserRound size={16} /><span className="hide-xs">{user.name.split(' ')[0]}</span></span>
      {user.role !== 'corretor' && <Link className="btn btn-ghost btn-sm" to="/admin" title="Painel"><LayoutDashboard size={16} /><span className="hide-xs">Painel</span></Link>}
      <button className="btn btn-ghost btn-sm" onClick={logout} title="Sair"><LogOut size={16} /><span className="hide-xs">Sair</span></button>
    </div>
  );
}

function Shell() {
  const { meta } = useCatalog();
  return (
    <>
      <header className="site-header">
        <div className="container">
          <Link to="/" className="brand" aria-label="Início">
            <span className="brand-mark"><Home size={17} strokeWidth={2.4} /></span>
            <span>Vitrine<small>Empreendimentos para corretores</small></span>
          </Link>
          <HeaderSearch />
          <div className="header-actions">
            {meta?.lastSourceUpdate && (
              <span className="update-pill" title="Data de atualização informada pela fonte">
                <span className="dot" /> Valores atualizados em {dateBR(meta.lastSourceUpdate)}
              </span>
            )}
            <AccountActions />
          </div>
        </div>
      </header>
      <Outlet />
      <footer className="site-footer">
        <div className="container">
          <span>Dados comerciais: Tabelão Online. Valores e disponibilidade sujeitos a confirmação na tabela vigente.</span>
          <span>
            {meta?.lastCommercialUpdate && <>Última sincronização: {dateBR(meta.lastCommercialUpdate, true)} · </>}
            <Link to="/admin" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>Área administrativa</Link>
          </span>
        </div>
      </footer>
    </>
  );
}
