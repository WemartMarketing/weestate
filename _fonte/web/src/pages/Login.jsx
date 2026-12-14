import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import { useSession, homeFor } from '../lib/session.jsx';
import { Brand } from '../components/chrome.jsx';

/** Login geral (/entrar) e do ambiente da construtora (/:tenant/entrar). Também usado dentro dos painéis. */
export default function Login({ embedded = false }) {
  const { tenant: slug } = useParams();
  const [sp] = useSearchParams();
  const { setMe } = useSession();
  const nav = useNavigate();
  const [tenant, setTenant] = useState(null);
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (slug) api(`/tenants/${slug}`).then(setTenant, () => setTenant(null)); }, [slug]);
  useEffect(() => { document.title = `Entrar · ${tenant ? tenant.name + ' · ' : ''}WeEstate`; }, [tenant]);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const me = await api('/auth/login', { method: 'POST', body: f });
      setMe(me);
      if (!embedded) nav(sp.get('next') || (tenant ? `/${tenant.slug}` : homeFor(me)), { replace: true });
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  return (
    <div className="login-wrap" style={tenant?.color_primary ? { '--tenant': tenant.color_primary } : undefined}>
      <form className="login-card" onSubmit={submit}>
        <div className="login-brands"><Brand sub="Entrar na plataforma" />{tenant?.logo_url && <img src={tenant.logo_url} alt={tenant.name} className="tenant-logo lg" />}</div>
        {tenant && <p className="muted">Ambiente {tenant.name}</p>}
        {err && <div className="error-box" role="alert">{err}</div>}
        <label className="field"><span>E-mail</span><input className="input" type="email" autoComplete="username" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required autoFocus /></label>
        <label className="field"><span>Senha</span><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required /></label>
        <button className="btn btn-primary btn-block" disabled={busy}>{busy ? 'Entrando…' : 'Entrar'}</button>
        <p className="muted small">Corretor? Peça ao seu gerente o link de convite da equipe para criar sua conta.</p>
        <p className="small"><Link to="/termos">Termos de uso</Link> · <Link to="/privacidade">Privacidade</Link></p>
      </form>
    </div>
  );
}
