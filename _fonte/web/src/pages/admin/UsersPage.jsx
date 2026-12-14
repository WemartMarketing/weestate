import { useEffect, useState } from 'react';
import { UserPlus, Check, X } from 'lucide-react';
import { api } from '../../lib/api.js';
import { dateBR } from '../../lib/format.js';
import { useAuth } from './AdminLayout.jsx';

const ROLE_INFO = {
  SUPER_ADMIN: 'Master WeEstate: tudo, inclusive financeiro, assinaturas, integrações e usuários',
  PLATFORM_OPERATOR: 'Operação WeEstate: catálogo, importações e materiais, sem financeiro nem administração global',
  PLATFORM_VIEWER: 'Consulta o painel e o histórico',
  corretor: 'Corretor cadastrado pelo site e aprovado: vê valores, disponibilidade e materiais; sem acesso ao painel',
};
const STATUS_LABEL = { pendente: 'Aguardando', ativo: 'Aprovado', recusado: 'Recusado' };

export default function UsersPage() {
  const { user } = useAuth();
  const [data, setData] = useState({ users: [], roles: [], labels: {} });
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
  const review = async (u, decision) => {
    if (decision === 'recusado' && !confirm(`Recusar o cadastro de ${u.name}?`)) return;
    setErr(''); setMsg('');
    try { await api(`/admin/users/${u.id}/review`, { method: 'POST', body: { decision } }); setMsg(decision === 'ativo' ? `${u.name} aprovado` : `${u.name} recusado`); load(); } catch (x) { setErr(x.message); }
  };
  const resetPw = (u) => {
    const pw = prompt(`Nova senha para ${u.email} (mín. 8 caracteres, com letras e números):`);
    if (pw) upd(u, { password: pw });
  };
  const pending = data.users.filter((u) => u.status === 'pendente');
  const others = data.users.filter((u) => u.status !== 'pendente');
  const label = (r) => data.labels?.[r] || r;
  return (
    <>
      <div className="admin-top"><div><h1>Usuários e permissões</h1><p>Equipe da plataforma e corretores que se cadastraram pelo site. Gerentes, equipes e corretores convidados ficam no painel Master.</p></div></div>
      {err && <div className="error-box" style={{ marginBottom: 14 }}>{err}</div>}
      {msg && <div className="ok-box" style={{ marginBottom: 14 }}>{msg}</div>}
      <div className="panel">
        <h2>Cadastros aguardando aprovação {pending.length > 0 && <span className="tag" style={{ marginLeft: 6 }}>{pending.length}</span>}</h2>
        {pending.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Nome</th><th>E-mail</th><th>Telefone</th><th>CRECI</th><th>Imobiliária</th><th>Pedido em</th><th /></tr></thead>
              <tbody>{pending.map((u) => (
                <tr key={u.id}>
                  <td>{u.name}</td><td>{u.email}</td><td>{u.phone}</td><td>{u.creci}</td><td>{u.agency || '—'}</td><td>{dateBR(u.created_at, true)}</td>
                  <td style={{ whiteSpace: 'nowrap' }}>
                    <button className="btn btn-sm btn-primary" onClick={() => review(u, 'ativo')}><Check size={15} /> Aprovar</button>{' '}
                    <button className="btn btn-sm" onClick={() => review(u, 'recusado')}><X size={15} /> Recusar</button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="muted" style={{ fontSize: 13.5 }}>Nenhum cadastro pendente. Corretores se cadastram em <code>/cadastro</code> no site ou pelo link de convite do gerente.</p>}
      </div>
      <div className="panel">
        <h2>Usuários</h2>
        <div className="table-wrap">
          <table className="table">
            <thead><tr><th>Nome</th><th>E-mail</th><th>Papel</th><th>Situação</th><th>Ativo</th><th>Desde</th><th /></tr></thead>
            <tbody>{others.map((u) => (
              <tr key={u.id}>
                <td>{u.name}{u.id === user.id && <span className="tag" style={{ marginLeft: 6 }}>você</span>}</td>
                <td>{u.email}{u.needs_password && <span className="tag tone-amber" style={{ marginLeft: 6 }} title="Criado no computador: defina uma senha nova para usar no site">senha pendente</span>}{u.creci && <div className="muted" style={{ fontSize: 12 }}>CRECI {u.creci}{u.agency ? ` · ${u.agency}` : ''}{u.phone ? ` · ${u.phone}` : ''}</div>}</td>
                <td>{u.role === 'corretor' ? 'Corretor (site)' : <select className="select" style={{ height: 32, width: 190 }} value={u.role} disabled={u.id === user.id} onChange={(e) => upd(u, { role: e.target.value })}>{data.roles.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select>}</td>
                <td>{STATUS_LABEL[u.status] || u.status || 'Aprovado'}{u.status === 'recusado' && <> · <button className="btn btn-sm" onClick={() => review(u, 'ativo')}>Aprovar</button></>}</td>
                <td><input type="checkbox" checked={!!u.active} disabled={u.id === user.id} onChange={(e) => upd(u, { active: e.target.checked })} aria-label="Ativo" /></td>
                <td>{dateBR(u.created_at)}</td>
                <td><button className="btn btn-sm" onClick={() => resetPw(u)}>Redefinir senha</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </div>
      <div className="panel">
        <h2>Novo usuário da equipe WeEstate</h2>
        <form className="form-grid" onSubmit={add}>
          <label className="field"><span>Nome</span><input className="input" value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} required /></label>
          <label className="field"><span>E-mail</span><input className="input" type="email" value={n.email} onChange={(e) => setN({ ...n, email: e.target.value })} required /></label>
          <label className="field"><span>Senha inicial</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={n.password} onChange={(e) => setN({ ...n, password: e.target.value })} required /></label>
          <label className="field"><span>Papel</span><select className="select" value={n.role} onChange={(e) => setN({ ...n, role: e.target.value })}>{data.roles.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select><small>{ROLE_INFO[n.role]}</small></label>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn btn-primary"><UserPlus size={16} /> Criar usuário</button></div>
        </form>
      </div>
      <div className="panel">
        <h2>Papéis</h2>
        <table className="facts-table"><tbody>{Object.entries(ROLE_INFO).map(([k, v]) => <tr key={k}><th>{label(k) === k && k === 'corretor' ? 'Corretor (site)' : label(k)}</th><td>{v}</td></tr>)}</tbody></table>
      </div>
    </>
  );
}
