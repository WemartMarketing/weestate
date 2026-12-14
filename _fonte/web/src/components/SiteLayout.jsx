import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Home, LayoutGrid, Map as MapIcon, Heart, Scale, FileText, Bell, UserRound, LogIn, UserPlus, LayoutDashboard, Users } from 'lucide-react';
import { api } from '../lib/api.js';
import { dateBR } from '../lib/format.js';
import { useSession } from '../lib/session.jsx';
import { Brand, NotificationBell, SupportBanner } from './chrome.jsx';
import { useOutsideClose } from './ui.jsx';

const DataCtx = createContext(null);
export const useCatalog = () => useContext(DataCtx);

function CatalogProvider({ children }) {
  const [state, setState] = useState({ items: null, meta: null, error: null });
  const { me } = useSession();
  const uid = me === undefined ? undefined : me?.id || 0;
  // O catálogo depende de quem está logado (construtoras autorizadas): recarrega ao entrar/sair.
  useEffect(() => {
    if (uid === undefined) return;
    Promise.all([api('/developments'), api('/meta')])
      .then(([items, meta]) => setState({ items, meta, error: null }))
      .catch((e) => setState((s) => ({ ...s, error: e.message })));
  }, [uid]);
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
    <CatalogProvider>
      <Shell />
    </CatalogProvider>
  );
}

function UserMenu() {
  const { me, logout } = useSession();
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const nav = useNavigate();
  useOutsideClose(ref, open, () => setOpen(false));
  const loc = useLocation();
  if (me === undefined) return null;
  if (!me) {
    const next = ['/entrar', '/cadastro'].includes(loc.pathname) ? '' : `?next=${encodeURIComponent(loc.pathname + loc.search)}`;
    return (
      <div className="account">
        <Link className="btn btn-ghost btn-sm" to={`/entrar${next}`}><LogIn size={16} /><span className="hide-xs">Entrar</span></Link>
        <Link className="btn btn-primary btn-sm" to={`/cadastro${next}`}><UserPlus size={16} /><span>Cadastre-se</span></Link>
      </div>
    );
  }
  return (
    <div className="user-menu" ref={ref}>
      <button className="avatar" onClick={() => setOpen((o) => !o)} aria-label="Menu da conta" aria-expanded={open}>{me.name.split(' ').map((w) => w[0]).slice(0, 2).join('').toUpperCase()}</button>
      {open && (
        <div className="popover user-pop" onClick={() => setOpen(false)}>
          <div className="who"><b>{me.name}</b><small>{me.email}</small></div>
          {me.areas?.master && <Link to="/master"><LayoutDashboard size={15} /> Painel Master</Link>}
          {me.areas?.manager && <Link to="/gestor"><Users size={15} /> Painel do gerente</Link>}
          <Link to="/perfil"><UserRound size={15} /> Meu perfil</Link>
          <button onClick={async () => { await logout(); nav('/'); }}>Sair</button>
        </div>
      )}
    </div>
  );
}

const NAV = [
  ['/inicio', 'Início', Home],
  ['/', 'Empreendimentos', LayoutGrid],
  ['/?view=mapa', 'Mapa', MapIcon],
  ['/favoritos', 'Favoritos', Heart, true],
  ['/comparar', 'Comparador', Scale],
  ['/materiais', 'Materiais', FileText, true],
  ['/novidades', 'Novidades', Bell, true],
  ['/perfil', 'Meu perfil', UserRound, true],
];

function MainNav({ mobile }) {
  const { me } = useSession();
  const loc = useLocation();
  const [sp] = useSearchParams();
  const isActive = (to) => {
    const [p, q] = to.split('?');
    if (p === '/' && loc.pathname === '/') return q ? sp.get('view') === 'mapa' : sp.get('view') !== 'mapa';
    return p !== '/' && loc.pathname.startsWith(p);
  };
  const items = NAV.filter((n) => !n[3] || me);
  const list = mobile ? items.filter(([to]) => ['/inicio', '/', '/?view=mapa', '/favoritos', '/materiais'].includes(to)) : items.filter(([to]) => to !== '/perfil');
  return (
    <nav className={mobile ? 'bottom-nav' : 'main-nav'} aria-label="Navegação principal">
      {list.map(([to, label, Ic]) => <Link key={to} to={to} className={isActive(to) ? 'on' : ''} aria-current={isActive(to) ? 'page' : undefined}><Ic size={mobile ? 20 : 15} /><span>{mobile && label === 'Empreendimentos' ? 'Catálogo' : label}</span></Link>)}
    </nav>
  );
}

function Shell() {
  const { meta } = useCatalog();
  const { me } = useSession();
  return (
    <>
      <SupportBanner />
      <header className="site-header">
        <div className="container">
          <Brand />
          <HeaderSearch />
          <div className="header-actions">
            {meta?.lastSourceUpdate && (
              <span className="update-pill" title="Data de atualização informada pela fonte">
                <span className="dot" /> Valores atualizados em {dateBR(meta.lastSourceUpdate)}
              </span>
            )}
            <NotificationBell />
            <UserMenu />
          </div>
        </div>
        <div className="container nav-row"><MainNav /></div>
      </header>
      <Outlet />
      <footer className={`site-footer ${me ? 'with-bottom-nav' : ''}`}>
        <div className="container">
          <span>WeEstate · dados comerciais das construtoras parceiras (Plano&Plano via Tabelão Online). Valores e disponibilidade sujeitos a confirmação na tabela vigente.</span>
          <span>
            {meta?.lastCommercialUpdate && <>Última sincronização: {dateBR(meta.lastCommercialUpdate, true)} · </>}
            <Link to="/termos">Termos</Link> · <Link to="/privacidade">Privacidade</Link> · <Link to="/admin" style={{ textDecoration: 'underline', textUnderlineOffset: 3 }}>Área administrativa</Link>
          </span>
        </div>
      </footer>
      {me && <MainNav mobile />}
    </>
  );
}
