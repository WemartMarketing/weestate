import { useEffect, useState } from 'react';
import { UserPlus } from 'lucide-react';
import { api } from '../../lib/api.js';
import { dateBR } from '../../lib/format.js';
import { useAuth } from './AdminLayout.jsx';

const ROLE_INFO = {
  SUPER_ADMIN: 'Master WeEstate: tudo, inclusive financeiro, assinaturas, integrações e usuários',
  PLATFORM_OPERATOR: 'Operação WeEstate: catálogo, importações e materiais, sem financeiro nem administração global',
  PLATFORM_VIEWER: 'Consulta o painel e o histórico',
};

export default function UsersPage() {
  const { user } = useAuth();
  const [data, setData] = useState({ users: [], roles: [] });
  const [n, setN] = useState({ name: '', email: '', password: '', role: 'PLATFORM_OPERATOR' });
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const load = () => api('/admin/users').then(setData);
  useEffect(() => { load(); }, []);
  const add = async (e) => {
    e.preventDefault(); setErr(''); setMsg('');
    try { await api('/admin/users', { method: 'POST', body: n }); setN({ name: '', email: '', password: '', role: 'PLATFORM_OPERATOR' }); setMsg('Usuário criado'); load(); } catch (x) { setErr(x.message); }
  };
  const upd = async (u, body) => {
    setErr(''); setMsg('');
    try { await api(`/admin/users/${u.id}`, { method: 'PUT', body }); setMsg('Usuário atualizado'); load(); } catch (x) { setErr(x.message); }
  };
  const resetPw = (u) => {
    const pw = prompt(`Nova senha para ${u.email} (mín. 8 caracteres):`);
    if (pw) upd(u, { password: pw });
  };
  return (
    <>
      <div className="admin-top"><div><h1>Usuários e permissões</h1><p>Equipe da plataforma WeEstate. Gerentes, corretores e administradores de construtora são geridos no painel Master.</p></div></div>
      {err && <div className="error-box" style={{ marginBottom: 14 }}>{err}</div>}
      {msg && <div className="ok-box" style={{ marginBottom: 14 }}>{msg}</div>}
      <div className="panel">
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Ativo</th><th>Desde</th><th /></tr></thead>
            <tbody>{data.users.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{u.id === user.id && <span className="tag" style={{ marginLeft: 6 }}>você</span>}</td>
                <td>{u.email}{u.needs_password && <span className="tag tone-amber" style={{ marginLeft: 6 }} title="Criado no computador: defina uma senha nova para usar no site">senha pendente</span>}</td>
                <td><select className="select" style={{ height: 32, width: 120 }} value={u.role} disabled={u.id === user.id} onChange={(e) => upd(u, { role: e.target.value })}>{data.roles.map((r) => <option key={r}>{r}</option>)}</select></td>
                <td><input type="checkbox" checked={!!u.active} disabled={u.id === user.id} onChange={(e) => upd(u, { active: e.target.checked })} aria-label="Ativo" /></td>
                <td>{dateBR(u.created_at)}</td>
                <td><button className="btn btn-sm" onClick={() => resetPw(u)}>Redefinir senha</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <div className="panel">
        <h2>Novo usuário</h2>
        <form className="form-grid" onSubmit={add}>
          <label className="field"><span>Nome</span><input className="input" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} required /></label>
          <label className="field"><span>E-mail</span><input className="input" type="email" value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} required /></label>
          <label className="field"><span>Senha inicial</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={n.password} onChange={(e) => setN({ ...n, password: e.target.value })} required /></label>
          <label className="field"><span>Papel</span><select className="select" value={n.role} onChange={(e) => setN({ ...n, role: e.target.value })}>{data.roles.map((r) => <option key={r}>{r}</option>)}</select><small>{ROLE_INFO[n.role]}</small></label>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn btn-primary"><UserPlus size={16} /> Criar usuário</button></div>
        </form>
      </div>
      <div className="panel">
        <h2>Papéis</h2>
        <table className="facts-table"><tbody>{Object.entries(ROLE_INFO).map(([k, v]) => <tr key={k}><th>{k}</th><td>{v}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
