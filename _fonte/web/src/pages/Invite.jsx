import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { CheckCircle2, Clock, Users, XCircle } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { Brand } from '../components/chrome.jsx';
import { Skeleton } from '../components/ui.jsx';

const phoneMask = (v) => {
  const d = v.replace(/\D/g, '').slice(0, 11);
  return d.length <= 2 ? d : d.length <= 7 ? `(${d.slice(0, 2)}) ${d.slice(2)}` : `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/** Página de cadastro pelo link exclusivo do gerente: /:tenant/convite/:token */
export default function Invite() {
  const { token } = useParams();
  const { me, setMe } = useSession();
  const nav = useNavigate();
  const [inv, setInv] = useState(undefined);
  const [error, setError] = useState('');
  const [f, setF] = useState({ name: '', email: '', phone: '', creci: '', password: '', password_confirm: '', accept_terms: false, accept_privacy: false });
  const [existing, setExisting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [formErr, setFormErr] = useState('');
  useEffect(() => { api(`/invites/${token}`).then(setInv, (e) => { setInv(null); setError(e.message); }); }, [token]);
  useEffect(() => { document.title = `Convite${inv ? ' · ' + inv.developer.name : ''} · WeEstate`; }, [inv]);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : k === 'phone' ? phoneMask(e.target.value) : e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setFormErr('');
    if (!me && !existing && f.password !== f.password_confirm) { setFormErr('A confirmação de senha não confere'); return; }
    setBusy(true);
    try {
      const r = await api(`/invites/${token}/accept`, { method: 'POST', body: existing ? { email: f.email, password: f.password, accept_terms: f.accept_terms, accept_privacy: f.accept_privacy } : f });
      setMe(r.me);
      setDone(r);
    } catch (x) {
      setFormErr(x.message);
      if (/já tem uma conta/.test(x.message)) setExisting(true);
    } finally { setBusy(false); }
  };
  const color = inv?.developer?.color;
  if (inv === undefined) return <div className="login-wrap"><div className="invite-card"><Skeleton h={240} /></div></div>;
  if (!inv) {
    return (
      <div className="login-wrap"><div className="invite-card center">
        <Brand /><XCircle size={36} className="tone-red" /><h1>Convite indisponível</h1><p className="muted">{error}</p>
        <Link className="btn" to="/entrar">Já tenho conta</Link>
      </div></div>
    );
  }
  if (done) {
    const ok = done.status === 'active';
    return (
      <div className="login-wrap"><div className="invite-card center">
        <Brand />
        {ok ? <CheckCircle2 size={40} className="tone-green" /> : <Clock size={40} className="tone-amber" />}
        <h1>{ok ? 'Cadastro concluído' : 'Cadastro enviado'}</h1>
        <p className="muted">{ok ? `Você já faz parte da equipe ${inv.team || inv.organization}. O catálogo ${inv.developer.name} está liberado.` : `${inv.manager || 'O gerente'} vai analisar seu cadastro. Você recebe uma notificação assim que for aprovado.`}</p>
        <button className="btn btn-primary" onClick={() => nav(ok ? `/${inv.developer.slug}` : '/inicio')}>{ok ? 'Ver empreendimentos' : 'Ir para a plataforma'}</button>
      </div></div>
    );
  }
  return (
    <div className="login-wrap invite-wrap" style={color ? { '--tenant': color } : undefined}>
      <form className="invite-card" onSubmit={submit}>
        <div className="login-brands"><Brand sub="Convite para equipe" />{inv.developer.logo_url ? <img className="tenant-logo lg" src={inv.developer.logo_url} alt={inv.developer.name} /> : <span className="tenant-name">{inv.developer.name}</span>}</div>
        <div className="invite-hero">
          <Users size={20} />
          <div>
            <h1>{inv.manager ? `${inv.manager} convidou você` : 'Você foi convidado'} para a equipe {inv.team || inv.organization}</h1>
            <p>{inv.welcome_message || `Crie sua conta para consultar empreendimentos, preços, disponibilidade e materiais oficiais ${inv.developer.name} na WeEstate.`}</p>
          </div>
        </div>
        {formErr && <div className="error-box" role="alert">{formErr}</div>}
        {me ? (
          <p className="ok-box">Você está conectado como <b>{me.name}</b> ({me.email}). Confirme para entrar na equipe com esta conta.</p>
        ) : existing ? (
          <>
            <p className="muted small">Este e-mail já tem conta na WeEstate. Informe a senha dela para entrar na equipe (não é preciso criar outra conta).</p>
            <label className="field"><span>E-mail</span><input className="input" type="email" value={f.email} onChange={set('email')} required /></label>
            <label className="field"><span>Senha da sua conta</span><input className="input" type="password" autoComplete="current-password" value={f.password} onChange={set('password')} required /></label>
            <button type="button" className="link-btn" onClick={() => setExisting(false)}>Criar uma conta nova</button>
          </>
        ) : (
          <div className="form-grid two">
            <label className="field span-all"><span>Nome completo</span><input className="input" autoComplete="name" value={f.name} onChange={set('name')} required minLength={3} /></label>
            <label className="field"><span>E-mail</span><input className="input" type="email" autoComplete="email" value={f.email} onChange={set('email')} required /></label>
            <label className="field"><span>WhatsApp</span><input className="input" inputMode="tel" autoComplete="tel" placeholder="(11) 99999-9999" value={f.phone} onChange={set('phone')} required /></label>
            <label className="field span-all"><span>CRECI <small>(quando aplicável)</small></span><input className="input" value={f.creci} onChange={set('creci')} /></label>
            <label className="field"><span>Senha</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={f.password} onChange={set('password')} required /><small>Mínimo 8 caracteres, com letras e números</small></label>
            <label className="field"><span>Confirme a senha</span><input className="input" type="password" autoComplete="new-password" value={f.password_confirm} onChange={set('password_confirm')} required /></label>
          </div>
        )}
        <label className="check"><input type="checkbox" checked={f.accept_terms} onChange={set('accept_terms')} required /> Li e aceito os <Link to="/termos" target="_blank">termos de uso</Link></label>
        <label className="check"><input type="checkbox" checked={f.accept_privacy} onChange={set('accept_privacy')} required /> Li e aceito a <Link to="/privacidade" target="_blank">política de privacidade</Link></label>
        <button className="btn btn-primary btn-block btn-lg" disabled={busy}>{busy ? 'Enviando…' : me ? 'Entrar na equipe' : 'Criar conta e entrar na equipe'}</button>
        {!me && !existing && <p className="muted small center">Já tem conta? <button type="button" className="link-btn" onClick={() => setExisting(true)}>Usar minha conta</button></p>}
        <p className="muted small center">{inv.auto_approve ? 'Acesso liberado na hora.' : 'Seu acesso é liberado após a aprovação do gerente.'}</p>
      </form>
    </div>
  );
}
