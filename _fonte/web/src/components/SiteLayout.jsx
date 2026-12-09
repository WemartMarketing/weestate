import { createContext, useContext, useEffect, useRef, useState } from 'react';
import { Link, Outlet, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Home } from 'lucide-react';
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
    <CatalogProvider>
      <Shell />
    </CatalogProvider>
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
