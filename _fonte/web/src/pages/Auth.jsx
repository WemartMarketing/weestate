// Entrar e Cadastre-se (corretores). O cadastro fica pendente até um administrador aprovar.
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LogIn, UserPlus, CheckCircle2, Lock } from 'lucide-react';
import { api } from '../lib/api.js';
import { safeNext, homeFor } from '../lib/session.jsx';

function Card({ title, sub, children }) {
  return (
    <main className="auth-page">
      <div className="auth-card">
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </div>
    </main>
  );
}

export function Entrar() {
  const [sp] = useSearchParams();
  const next = safeNext(sp.get('next'));
  const [f, setF] = useState({ email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => { document.title = 'Entrar · WeEstate'; }, []);
  const submit = async (e) => {
    e.preventDefault(); setErr(''); setBusy(true);
    try {
      const u = await api('/auth/login', { method: 'POST', body: f });
      window.location.assign(sp.get('next') ? next : homeFor(u));
    } catch (x) { setErr(x.message); setBusy(false); }
  };
  return (
    <Card title="Entrar" sub="Acesse valores, disponibilidade e materiais de vendas.">
      <form onSubmit={submit} className="auth-form">
        {err && <div className="error-box">{err}</div>}
        <label className="field"><span>E-mail</span><input className="input" type="email" autoComplete="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></label>
        <label className="field"><span>Senha</span><input className="input" type="password" autoComplete="current-password" required value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></label>
        <button className="btn btn-primary" disabled={busy}><LogIn size={16} /> {busy ? 'Entrando…' : 'Entrar'}</button>
      </form>
      <p className="auth-alt">Ainda não tem acesso? <Link to={`/cadastro?next=${encodeURIComponent(next)}`}>Cadastre-se</Link></p>
      <p className="auth-alt muted">Recebeu um link de convite do seu gerente? Use o link para criar a conta já na equipe.</p>
      <p className="auth-alt muted">Esqueceu a senha? Fale com a equipe comercial para redefinir.</p>
    </Card>
  );
}

const EMPTY = { name: '', email: '', phone: '', creci: '', agency: '', password: '', password2: '' };

export function Cadastro() {
  const [f, setF] = useState(EMPTY);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  useEffect(() => { document.title = 'Cadastro de corretor · WeEstate'; }, []);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault(); setErr('');
    if (f.password !== f.password2) return setErr('As senhas não conferem');
    setBusy(true);
    try {
      const { password2, ...body } = f;
      await api('/auth/register', { method: 'POST', body });
      setDone(true);
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  if (done) {
    return (
      <Card title="Cadastro enviado">
        <div className="auth-done"><CheckCircle2 size={40} /><p>Recebemos seus dados. Nossa equipe vai conferir o CRECI e liberar seu acesso. Depois da aprovação, é só entrar com o e-mail e a senha que você criou.</p></div>
        <Link className="btn" to="/">Voltar aos empreendimentos</Link>
      </Card>
    );
  }
  return (
    <Card title="Cadastro de corretor" sub="Gratuito. Após a aprovação você vê valores, espelho de unidades, plantas, tabelas e materiais de vendas.">
      <form onSubmit={submit} className="auth-form">
        {err && <div className="error-box">{err}</div>}
        <label className="field"><span>Nome completo</span><input className="input" autoComplete="name" required minLength={3} value={f.name} onChange={set('name')} /></label>
        <label className="field"><span>E-mail</span><input className="input" type="email" autoComplete="email" required value={f.email} onChange={set('email')} /></label>
        <div className="auth-row">
          <label className="field"><span>Telefone / WhatsApp</span><input className="input" type="tel" autoComplete="tel" required placeholder="(11) 90000-0000" value={f.phone} onChange={set('phone')} /></label>
          <label className="field"><span>CRECI</span><input className="input" required value={f.creci} onChange={set('creci')} /></label>
        </div>
        <label className="field"><span>Imobiliária <small>(opcional)</small></span><input className="input" autoComplete="organization" value={f.agency} onChange={set('agency')} /></label>
        <div className="auth-row">
          <label className="field"><span>Senha</span><input className="input" type="password" autoComplete="new-password" required minLength={8} value={f.password} onChange={set('password')} /></label>
          <label className="field"><span>Repita a senha</span><input className="input" type="password" autoComplete="new-password" required minLength={8} value={f.password2} onChange={set('password2')} /></label>
        </div>
        <button className="btn btn-primary" disabled={busy}><UserPlus size={16} /> {busy ? 'Enviando…' : 'Enviar cadastro'}</button>
        <p className="muted" style={{ fontSize: 12.5, display: 'flex', gap: 6 }}><Lock size={13} style={{ flex: 'none', marginTop: 2 }} /> Seus dados são usados só para liberar o acesso e não são compartilhados.</p>
      </form>
      <p className="auth-alt">Já tem cadastro? <Link to="/entrar">Entrar</Link></p>
    </Card>
  );
}
