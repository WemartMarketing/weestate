import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Bell } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { useApi, Empty, Loading, ErrorBox, fmtDate } from '../components/kit.jsx';

export function NotFound() {
  return <main className="container"><div className="empty"><h3>Página não encontrada</h3><a className="btn" href="/">Ir para o início</a></div></main>;
}

export function Legal({ kind }) {
  const { data, loading } = useApi(`/legal/${kind}`);
  const title = kind === 'termos' ? 'Termos de uso' : 'Política de privacidade';
  useEffect(() => { document.title = `${title} · WeEstate`; }, [title]);
  return (
    <main className="container narrow page">
      <h1>{title}</h1>
      {loading ? <Loading rows={3} /> : data?.text
        ? <><p className="muted small">Versão {data.version || 1}{data.updated_at ? ` · atualizada em ${fmtDate(data.updated_at)}` : ''}</p><div className="legal-text">{data.text}</div></>
        : <div className="empty sm"><p>Documento ainda não publicado pela WeEstate.</p></div>}
    </main>
  );
}

/** Central de notificações (Novidades). */
export function News() {
  const { me } = useSession();
  const nav = useNavigate();
  const { data, loading, error, reload } = useApi(me ? '/me/notifications' : null, [me?.id]);
  useEffect(() => { document.title = 'Novidades · WeEstate'; }, []);
  if (me === null) return <RequireLogin />;
  const open = async (n) => { if (!n.read_at) await api('/me/notifications/read', { method: 'POST', body: { ids: [n.id] } }); if (n.link) nav(n.link); else reload(); };
  return (
    <main className="container narrow page">
      <div className="page-head"><h1>Novidades</h1>{data?.unread > 0 && <button className="btn btn-sm" onClick={async () => { await api('/me/notifications/read', { method: 'POST', body: {} }); reload(); }}>Marcar todas como lidas</button>}</div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.items.length ? <Empty title="Nenhuma novidade" icon={Bell}>Novos empreendimentos, tabelas e avisos da sua equipe aparecem aqui.</Empty> : (
        <ul className="news-list">
          {data.items.map((n) => (
            <li key={n.id} className={n.read_at ? '' : 'unread'}>
              <button onClick={() => open(n)}>
                <span className="t">{n.title}</span>{n.body && <span className="b">{n.body}</span>}<span className="d">{fmtDate(n.created_at, true)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}

export function RequireLogin() {
  return <main className="container"><div className="empty"><h3>Entre para continuar</h3><p>Esta área é exclusiva para usuários cadastrados.</p><Link className="btn btn-primary" style={{ marginTop: 14 }} to={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`}>Entrar</Link></div></main>;
}

/** Busca simples com debounce para listas. */
export function useDebounced(v, ms = 300) {
  const [d, setD] = useState(v);
  useEffect(() => { const t = setTimeout(() => setD(v), ms); return () => clearTimeout(t); }, [v, ms]);
  return d;
}
