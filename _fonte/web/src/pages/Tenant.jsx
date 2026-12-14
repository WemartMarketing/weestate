import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { Lock } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import Explore from './Explore.jsx';
import { NotFound } from './Misc.jsx';

/** Ambiente da construtora (/vivaz, /planoeplano...). A URL só identifica o ambiente; o acesso é decidido pela API. */
export default function Tenant() {
  const { tenant: slug } = useParams();
  const { me } = useSession();
  const [t, setT] = useState(undefined);
  useEffect(() => { setT(undefined); api(`/tenants/${slug}`).then(setT, () => setT(null)); }, [slug, me?.id]);
  if (t === undefined) return <main className="container" style={{ padding: 40 }}><div className="sk" style={{ height: 120, borderRadius: 14 }} /></main>;
  if (t === null) return <NotFound />;
  return (
    <>
      <div className="tenant-band" style={t.color_primary ? { '--tenant': t.color_primary } : undefined}>
        <div className="container">
          {t.logo_url ? <img src={t.logo_url} alt={t.name} /> : <strong>{t.name}</strong>}
          <span className="muted">{t.can_read ? `${t.developments ?? 0} empreendimentos no catálogo oficial` : 'Catálogo exclusivo para equipes autorizadas'}</span>
        </div>
      </div>
      {t.can_read ? <Explore tenant={t} /> : (
        <main className="container"><div className="empty">
          <Lock size={36} />
          <h3>Catálogo {t.name} restrito</h3>
          <p>{me ? 'Sua conta ainda não tem acesso a este catálogo. Se você recebeu um convite, aguarde a aprovação do gerente.' : 'Entre com sua conta ou use o link de convite enviado pelo seu gerente.'}</p>
          {!me && <Link className="btn btn-primary" style={{ marginTop: 16 }} to={`/${t.slug}/entrar`}>Entrar</Link>}
        </div></main>
      )}
    </>
  );
}
