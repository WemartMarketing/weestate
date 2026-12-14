// Painel do gerente comercial (/gestor). Tudo é limitado pela API à organização do gerente.
import { createContext, useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LayoutDashboard, Building2, Users, UserCheck, Link2, BarChart3, CreditCard, Settings, Copy, QrCode, Ban, Plus, MessageCircle, Search, Download } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useSession } from '../../lib/session.jsx';
import PanelLayout from '../../components/PanelLayout.jsx';
import { useApi, PageHead, Stat, Empty, Loading, ErrorBox, Modal, useConfirm, useAction, StatusTag, Field, fmtDate, fmtMoney, isoDay, PeriodFilter, BarList } from '../../components/kit.jsx';
import { useDebounced } from '../Misc.jsx';

const OrgCtx = createContext(null);
const useOrg = () => useContext(OrgCtx);

export function ManagerLayout() {
  return (
    <PanelLayout area="manager" title="Painel do gerente" allowed={(me) => me.areas?.manager}
      links={() => [
        { to: '/gestor', label: 'Visão geral', icon: LayoutDashboard, end: true },
        { to: '/', label: 'Empreendimentos', icon: Building2 },
        { to: '/gestor/equipes', label: 'Minha equipe', icon: Users },
        { to: '/gestor/corretores', label: 'Corretores', icon: UserCheck },
        { to: '/gestor/convites', label: 'Convites', icon: Link2 },
        { to: '/gestor/relatorios', label: 'Relatórios', icon: BarChart3 },
        { to: '/gestor/assinatura', label: 'Minha assinatura', icon: CreditCard },
        { to: '/perfil', label: 'Configurações', icon: Settings },
      ]} />
  );
}

/** Organização selecionada (o gerente pode administrar mais de uma). */
export function OrgScope({ children }) {
  const { me } = useSession();
  const { data, loading, error, reload } = useApi('/manager/context', [me?.id]);
  const [orgId, setOrgId] = useState(() => Number(sessionStorage.getItem('gestor:org')) || null);
  const orgs = data?.organizations || [];
  const org = orgs.find((o) => o.id === orgId) || orgs[0];
  useEffect(() => { if (org) sessionStorage.setItem('gestor:org', String(org.id)); }, [org]);
  if (loading && !data) return <Loading />;
  if (error) return <ErrorBox error={error} retry={reload} />;
  if (!org) return <Empty title="Nenhuma organização vinculada">Fale com a WeEstate para liberar seu acesso de gerente.</Empty>;
  return (
    <OrgCtx.Provider value={{ org, orgs, reload }}>
      {orgs.length > 1 && (
        <div className="org-switch"><label>Organização <select className="select" value={org.id} onChange={(e) => setOrgId(Number(e.target.value))}>{orgs.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label></div>
      )}
      {!org.access.ok && <div className="error-box" style={{ marginBottom: 16 }}>{org.access.reason}. Convites e aprovações ficam bloqueados até a regularização. <Link to="/gestor/assinatura">Ver assinatura</Link></div>}
      {children}
    </OrgCtx.Provider>
  );
}

export function ManagerOverview() {
  return <OrgScope><Overview /></OrgScope>;
}
function Overview() {
  const { org } = useOrg();
  const [period, setPeriod] = useState({ from: isoDay(-30), to: isoDay(0) });
  const { data, loading, error, reload } = useApi(`/manager/overview?org=${org.id}&from=${period.from}&to=${period.to}`);
  useEffect(() => { document.title = 'Painel do gerente · WeEstate'; }, []);
  const l = data?.limits;
  return (
    <>
      <PageHead title={org.name} sub={`${org.developer_name || ''}${org.plan_name ? ` · Plano ${org.plan_name}` : ''}`}>
        <Link className="btn btn-primary" to="/gestor/convites"><Link2 size={16} /> Convidar corretores</Link>
      </PageHead>
      <PeriodFilter value={period} onChange={setPeriod} />
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stats">
            <Stat k="Corretores cadastrados" v={data.counts.brokers} />
            <Stat k="Corretores ativos" v={data.counts.active} />
            <Stat k="Cadastros pendentes" v={data.counts.pending} hint={data.counts.pending ? <Link to="/gestor/corretores?status=pending">Analisar</Link> : null} />
            <Stat k="Novos no período" v={data.counts.new_members} />
            <Stat k="Usuários ativos no período" v={data.usage.active_users} />
            <Stat k="Uso da assinatura" v={l.max_users != null ? `${l.used_users}/${l.max_users}` : l.max_brokers != null ? `${l.used_brokers}/${l.max_brokers}` : l.used_users} hint={l.max_users == null && l.max_brokers == null ? 'sem limite de usuários' : 'usuários'} />
          </div>
          <div className="grid-2">
            <section className="panel"><h2>Empreendimentos mais consultados</h2><BarList items={data.usage.top_developments} label={(d) => d.name} value={(d) => Number(d.views)} to={(d) => `/empreendimentos/${d.slug}`} /></section>
            <section className="panel"><h2>Materiais mais baixados</h2><BarList items={data.usage.top_materials} label={(m) => m.title} value={(m) => Number(m.downloads)} /></section>
            <section className="panel"><h2>Últimos acessos</h2>
              {!data.last_accesses.length ? <p className="muted small">Ninguém acessou ainda.</p> : <ul className="simple-list">{data.last_accesses.map((a) => <li key={a.id}><b>{a.name}</b><span className="muted small">{fmtDate(a.at, true)}</span></li>)}</ul>}
            </section>
            <section className="panel"><h2>Novos membros</h2>
              {!data.new_members.length ? <p className="muted small">Compartilhe um convite para montar sua equipe.</p> : <ul className="simple-list">{data.new_members.map((m) => <li key={m.id}><b>{m.name}</b><span className="muted small">{fmtDate(m.created_at)}</span><StatusTag s={m.status} /></li>)}</ul>}
            </section>
          </div>
        </>
      )}
    </>
  );
}

export function ManagerTeams() { return <OrgScope><Teams /></OrgScope>; }
function Teams() {
  const { org, reload: reloadCtx } = useOrg();
  const { data, loading, error, reload } = useApi(`/manager/teams?org=${org.id}`);
  const [name, setName] = useState('');
  const a = useAction();
  const l = org.limits;
  return (
    <>
      <PageHead title="Minha equipe" sub={`${l.used_teams} equipe(s)${l.max_teams != null ? ` de ${l.max_teams} do plano` : ''}`} />
      {a.msg}<ErrorBox error={error} retry={reload} />
      <section className="panel">
        <form className="toolbar" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/manager/teams', { method: 'POST', body: { org_id: org.id, name } }), 'Equipe criada')) { setName(''); reload(); reloadCtx(); } }}>
          <input className="input" placeholder="Nome da nova equipe" value={name} onChange={(e) => setName(e.target.value)} required aria-label="Nome da nova equipe" />
          <button className="btn btn-primary" disabled={a.busy || !org.access.ok}><Plus size={16} /> Criar equipe</button>
        </form>
        {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma equipe">Crie a primeira equipe para organizar seus corretores.</Empty> : (
          <div className="table-wrap"><table className="table">
            <thead><tr><th>Equipe</th><th>Responsável</th><th className="num">Corretores ativos</th><th>Status</th><th /></tr></thead>
            <tbody>{data.map((t) => (
              <tr key={t.id}><td><b>{t.name}</b></td><td>{t.manager_name || '—'}</td><td className="num">{t.members}</td><td><StatusTag s={t.status === 'archived' ? 'archived' : 'active'} /></td>
                <td className="actions-cell">
                  <button className="btn btn-sm" onClick={async () => { const n = prompt('Novo nome da equipe', t.name); if (n && await a.run(() => api(`/manager/teams/${t.id}`, { method: 'PUT', body: { name: n } }), 'Equipe renomeada')) reload(); }}>Renomear</button>
                  <button className="btn btn-sm btn-ghost" onClick={async () => { if (await a.run(() => api(`/manager/teams/${t.id}`, { method: 'PUT', body: { status: t.status === 'archived' ? 'active' : 'archived' } }), 'Equipe atualizada')) { reload(); reloadCtx(); } }}>{t.status === 'archived' ? 'Reativar' : 'Arquivar'}</button>
                  <Link className="btn btn-sm btn-ghost" to={`/gestor/corretores?team=${t.id}`}>Ver corretores</Link>
                </td></tr>
            ))}</tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

export function ManagerMembers() { return <OrgScope><Members /></OrgScope>; }
function Members() {
  const { org } = useOrg();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const status = sp.get('status') || '';
  const team = sp.get('team') || '';
  const qs = new URLSearchParams({ org: org.id, ...(status ? { status } : {}), ...(team ? { team } : {}), ...(dq ? { q: dq } : {}) });
  const { data, loading, error, reload } = useApi(`/manager/members?${qs}`);
  const [view, setView] = useState(null);
  const [confirm, confirmNode] = useConfirm();
  const a = useAction();
  const setParam = (k, v) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n, { replace: true }); };
  const change = async (m, st, label, danger) => {
    if (danger && !(await confirm({ title: `${label} ${m.name}?`, message: st === 'removed' ? 'O corretor perde o acesso ao catálogo desta equipe. A conta dele continua existindo.' : st === 'suspended' ? 'O acesso fica bloqueado até você reativar.' : 'O cadastro será recusado.', confirm: label, danger: true }))) return;
    if (await a.run(() => api(`/manager/members/${m.id}`, { method: 'PUT', body: { status: st } }), `${m.name}: ${label.toLowerCase()} com sucesso`)) reload();
  };
  return (
    <>
      <PageHead title="Corretores" sub="Aprove cadastros, suspenda ou remova acessos da sua equipe" />
      {a.msg}
      <div className="toolbar">
        <div className="input-icon"><Search size={15} /><input className="input" type="search" placeholder="Nome, e-mail, CRECI ou WhatsApp" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar corretores" /></div>
        <select className="select" style={{ maxWidth: 180 }} value={status} onChange={(e) => setParam('status', e.target.value)} aria-label="Status">
          <option value="">Todos os status</option><option value="pending">Pendentes</option><option value="active">Ativos</option><option value="suspended">Suspensos</option><option value="rejected">Recusados</option><option value="removed">Removidos</option>
        </select>
        <select className="select" style={{ maxWidth: 200 }} value={team} onChange={(e) => setParam('team', e.target.value)} aria-label="Equipe">
          <option value="">Todas as equipes</option>{org.teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum corretor encontrado">Envie um <Link to="/gestor/convites">link de convite</Link> para a sua equipe.</Empty> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Corretor</th><th>Contato</th><th>Equipe</th><th>Status</th><th>Último acesso</th><th /></tr></thead>
          <tbody>{data.map((m) => (
            <tr key={m.id}>
              <td><button className="link-btn strong" onClick={() => setView(m.id)}>{m.name}</button>{m.creci && <div className="muted small">CRECI {m.creci}</div>}</td>
              <td><div>{m.email}</div>{m.phone && <a className="muted small" href={`https://wa.me/55${m.phone}`} target="_blank" rel="noreferrer">{m.phone}</a>}</td>
              <td>{m.team_name || '—'}</td>
              <td><StatusTag s={m.status} /></td>
              <td>{fmtDate(m.last_access, true)}</td>
              <td className="actions-cell">
                {m.status === 'pending' && <><button className="btn btn-sm btn-accent" disabled={a.busy} onClick={() => change(m, 'active', 'Aprovar')}>Aprovar</button><button className="btn btn-sm" onClick={() => change(m, 'rejected', 'Recusar', true)}>Recusar</button></>}
                {m.status === 'active' && <button className="btn btn-sm" onClick={() => change(m, 'suspended', 'Suspender', true)}>Suspender</button>}
                {['suspended', 'rejected', 'removed'].includes(m.status) && <button className="btn btn-sm" onClick={() => change(m, 'active', 'Reativar')}>Reativar</button>}
                {m.status !== 'removed' && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => change(m, 'removed', 'Remover vínculo', true)}>Remover</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {view && <MemberProfile id={view} teams={org.teams} onClose={() => setView(null)} onChanged={reload} />}
      {confirmNode}
    </>
  );
}

const ACTIONS = { login: 'Entrou na plataforma', view_development: 'Consultou empreendimento', download_material: 'Baixou material' };
function MemberProfile({ id, teams, onClose, onChanged }) {
  const { data, loading, error } = useApi(`/manager/members/${id}`);
  const a = useAction();
  return (
    <Modal title={data?.name || 'Corretor'} onClose={onClose} wide>
      <ErrorBox error={error} />{a.msg}
      {loading || !data ? <Loading rows={3} /> : (
        <>
          <dl className="kv">
            <dt>E-mail</dt><dd>{data.email}</dd><dt>WhatsApp</dt><dd>{data.phone || '—'}</dd><dt>CRECI</dt><dd>{data.creci || '—'}</dd>
            <dt>Status</dt><dd><StatusTag s={data.status} /></dd><dt>Cadastro</dt><dd>{fmtDate(data.created_at, true)}</dd><dt>Aprovado em</dt><dd>{fmtDate(data.approved_at, true)}</dd>
            <dt>Equipe</dt><dd><select className="select" value={data.team_id || ''} onChange={async (e) => { if (await a.run(() => api(`/manager/members/${id}`, { method: 'PUT', body: { team_id: e.target.value || null } }), 'Equipe alterada')) onChanged(); }} aria-label="Equipe">
              <option value="">Sem equipe</option>{teams.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></dd>
          </dl>
          <h3 className="h3">Histórico de acesso</h3>
          {!data.history.length ? <p className="muted small">Sem acessos registrados.</p> : <ul className="simple-list">{data.history.slice(0, 40).map((h, i) => <li key={i}><span>{ACTIONS[h.action] || h.action}</span><span className="muted small">{fmtDate(h.created_at, true)}</span></li>)}</ul>}
          {data.changes.length > 0 && <><h3 className="h3">Alterações no vínculo</h3><ul className="simple-list">{data.changes.map((c, i) => <li key={i}><span>{c.summary}</span><span className="muted small">{c.user_name} · {fmtDate(c.created_at, true)}</span></li>)}</ul></>}
        </>
      )}
    </Modal>
  );
}

export function ManagerInvites() { return <OrgScope><Invites /></OrgScope>; }
function QrModal({ inv, onClose }) {
  const [src, setSrc] = useState(null);
  useEffect(() => { import('qrcode').then((Q) => Q.toDataURL(inv.url, { width: 360, margin: 1, errorCorrectionLevel: 'M' })).then(setSrc); }, [inv.url]);
  return (
    <Modal title="QR Code do convite" onClose={onClose} footer={src && <a className="btn btn-primary" href={src} download={`convite-${inv.id}.png`}><Download size={15} /> Baixar imagem</a>}>
      <div className="center">{src ? <img src={src} alt="QR Code do link de convite" width={280} height={280} /> : <Loading rows={1} />}<p className="muted small" style={{ marginTop: 10, wordBreak: 'break-all' }}>{inv.url}</p></div>
    </Modal>
  );
}
function Invites() {
  const { org } = useOrg();
  const { data, loading, error, reload } = useApi(`/manager/invites?org=${org.id}`);
  const blank = { team_id: org.teams.find((t) => t.status === 'active')?.id || '', label: '', expires_days: '30', max_uses: '', auto_approve: false, welcome_message: '', developer_id: org.developer_id || '' };
  const [f, setF] = useState(blank);
  const [open, setOpen] = useState(false);
  const [qr, setQr] = useState(null);
  const [signups, setSignups] = useState(null);
  const [copied, setCopied] = useState(null);
  const [confirm, confirmNode] = useConfirm();
  const a = useAction();
  const copy = async (inv) => { await navigator.clipboard.writeText(inv.url).catch(() => {}); setCopied(inv.id); setTimeout(() => setCopied(null), 1800); };
  const wa = (inv) => `https://wa.me/?text=${encodeURIComponent(`Olá! Crie sua conta na WeEstate para acessar os empreendimentos ${inv.developer_name} da equipe ${inv.team_name || org.name}: ${inv.url}`)}`;
  return (
    <>
      <PageHead title="Convites" sub="Links exclusivos para seus corretores se cadastrarem na equipe">
        <button className="btn btn-primary" disabled={!org.access.ok} onClick={() => { setF(blank); setOpen(true); }}><Plus size={16} /> Novo convite</button>
      </PageHead>
      {a.msg}<ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum convite criado" icon={Link2}>Crie um link, copie e envie no grupo de WhatsApp da equipe.</Empty> : (
        <div className="invite-list">
          {data.map((inv) => (
            <article key={inv.id} className={`invite-item ${inv.active ? '' : 'off'}`}>
              <div className="ii-main">
                <div className="ii-title"><b>{inv.label || `Convite #${inv.id}`}</b>{inv.active ? <StatusTag s="active" label="Ativo" /> : <StatusTag s="archived" label={inv.revoked_at ? 'Revogado' : 'Expirado/esgotado'} />}{inv.auto_approve ? <span className="stag t-blue">Aprovação automática</span> : <span className="stag t-gray">Aprovação manual</span>}</div>
                <div className="muted small">{inv.developer_name} · {inv.team_name || 'sem equipe'} · {inv.uses}{inv.max_uses ? `/${inv.max_uses}` : ''} cadastro(s){inv.pending > 0 ? ` · ${inv.pending} pendente(s)` : ''} · {inv.expires_at ? `válido até ${fmtDate(inv.expires_at + 'Z', true)}` : 'sem validade'}</div>
                {inv.active && <code className="ii-url">{inv.url}</code>}
              </div>
              <div className="ii-actions">
                {inv.active && <>
                  <button className="btn btn-sm" onClick={() => copy(inv)}><Copy size={14} /> {copied === inv.id ? 'Copiado!' : 'Copiar'}</button>
                  <a className="btn btn-sm" href={wa(inv)} target="_blank" rel="noreferrer"><MessageCircle size={14} /> WhatsApp</a>
                  <button className="btn btn-sm" onClick={() => setQr(inv)}><QrCode size={14} /> QR Code</button>
                </>}
                <button className="btn btn-sm btn-ghost" onClick={() => setSignups(inv)}>Cadastros ({inv.signups})</button>
                {inv.active && <button className="btn btn-sm btn-ghost btn-danger" onClick={async () => { if (await confirm({ title: 'Revogar convite?', message: 'O link para de funcionar imediatamente. Quem já se cadastrou continua na equipe.', confirm: 'Revogar', danger: true }) && await a.run(() => api(`/manager/invites/${inv.id}/revoke`, { method: 'POST' }), 'Convite revogado')) reload(); }}><Ban size={14} /> Revogar</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {open && (
        <Modal title="Novo convite" onClose={() => setOpen(false)} footer={<><button className="btn" onClick={() => setOpen(false)}>Cancelar</button><button className="btn btn-primary" form="inv-form" disabled={a.busy}>Gerar link</button></>}>
          <form id="inv-form" className="form-grid" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => api('/manager/invites', { method: 'POST', body: { ...f, org_id: org.id } }), 'Convite criado. Copie o link e compartilhe.'); if (r) { setOpen(false); reload(); copy(r); } }}>
            <Field label="Identificação (opcional)" span="all"><input className="input" placeholder="Ex.: Grupo WhatsApp Zona Sul" value={f.label} onChange={(e) => setF({ ...f, label: e.target.value })} /></Field>
            <Field label="Equipe"><select className="select" value={f.team_id} onChange={(e) => setF({ ...f, team_id: e.target.value })}><option value="">Sem equipe</option>{org.teams.filter((t) => t.status === 'active').map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</select></Field>
            {org.developers.length > 1 && <Field label="Construtora"><select className="select" value={f.developer_id} onChange={(e) => setF({ ...f, developer_id: e.target.value })}>{org.developers.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>}
            <Field label="Validade"><select className="select" value={f.expires_days} onChange={(e) => setF({ ...f, expires_days: e.target.value })}><option value="1">1 dia</option><option value="7">7 dias</option><option value="30">30 dias</option><option value="90">90 dias</option><option value="">Sem validade</option></select></Field>
            <Field label="Limite de cadastros" hint="Vazio = sem limite"><input className="input" type="number" min="1" value={f.max_uses} onChange={(e) => setF({ ...f, max_uses: e.target.value })} /></Field>
            <Field label="Mensagem de boas-vindas" span="all"><textarea className="textarea" rows={3} value={f.welcome_message} onChange={(e) => setF({ ...f, welcome_message: e.target.value })} placeholder="Aparece no topo da página de cadastro" /></Field>
            <label className="check span-all"><input type="checkbox" checked={f.auto_approve} onChange={(e) => setF({ ...f, auto_approve: e.target.checked })} /> Aprovar cadastros automaticamente (sem análise)</label>
          </form>
        </Modal>
      )}
      {qr && <QrModal inv={qr} onClose={() => setQr(null)} />}
      {signups && <Signups inv={signups} onClose={() => setSignups(null)} />}
      {confirmNode}
    </>
  );
}
function Signups({ inv, onClose }) {
  const { data, loading } = useApi(`/manager/invites/${inv.id}/signups`);
  return (
    <Modal title={`Cadastros: ${inv.label || `convite #${inv.id}`}`} onClose={onClose} wide>
      {loading ? <Loading rows={2} /> : !data?.length ? <p className="muted">Ninguém se cadastrou por este link ainda.</p> : (
        <ul className="simple-list">{data.map((m) => <li key={m.id}><b>{m.name}</b><span className="muted small">{m.email} · {fmtDate(m.created_at, true)}</span><StatusTag s={m.status} /></li>)}</ul>
      )}
    </Modal>
  );
}

export function ManagerReports() { return <OrgScope><Reports /></OrgScope>; }
function Reports() {
  const { org } = useOrg();
  const [period, setPeriod] = useState({ from: isoDay(-30), to: isoDay(0) });
  const qs = `org=${org.id}&from=${period.from}&to=${period.to}`;
  const { data, loading, error, reload } = useApi(`/manager/reports?${qs}`);
  return (
    <>
      <PageHead title="Relatórios" sub="Utilização da plataforma pela sua equipe" />
      <PeriodFilter value={period} onChange={setPeriod}><a className="btn btn-sm" href={`/api/manager/reports?${qs}&format=csv`}><Download size={14} /> Exportar CSV</a></PeriodFilter>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stats"><Stat k="Usuários ativos" v={data.active_users} /><Stat k="Acessos" v={data.logins} /><Stat k="Consultas a empreendimentos" v={data.views} /><Stat k="Downloads" v={data.downloads} /></div>
          <div className="grid-2">
            <section className="panel"><h2>Empreendimentos mais consultados</h2><BarList items={data.top_developments} label={(d) => d.name} value={(d) => Number(d.views)} /></section>
            <section className="panel"><h2>Materiais mais baixados</h2><BarList items={data.top_materials} label={(m) => m.title} value={(m) => Number(m.downloads)} /></section>
          </div>
          <section className="panel">
            <h2>Por corretor</h2>
            {!data.by_member.length ? <p className="muted small">Sem atividade no período.</p> : (
              <div className="table-wrap"><table className="table"><thead><tr><th>Corretor</th><th className="num">Acessos</th><th className="num">Consultas</th><th className="num">Downloads</th><th>Último acesso</th></tr></thead>
                <tbody>{data.by_member.map((r) => <tr key={r.email}><td>{r.name}<div className="muted small">{r.email}</div></td><td className="num">{r.logins}</td><td className="num">{r.views}</td><td className="num">{r.downloads}</td><td>{fmtDate(r.last_access, true)}</td></tr>)}</tbody></table></div>
            )}
          </section>
        </>
      )}
    </>
  );
}

export function ManagerSubscription() { return <OrgScope><Subscription /></OrgScope>; }
function Subscription() {
  const { org } = useOrg();
  const s = org.subscription;
  const l = org.limits;
  const lim = (u, m) => (m == null ? `${u} (sem limite)` : `${u} de ${m}`);
  return (
    <>
      <PageHead title="Minha assinatura" sub={org.name} />
      <section className="panel">
        <dl className="kv">
          <dt>Situação</dt><dd>{s ? <StatusTag s={s.status} /> : '—'} {org.access.ok ? '' : <span className="tone-red small"> · {org.access.reason}</span>}</dd>
          <dt>Plano</dt><dd>{org.plan_name || '—'}</dd>
          <dt>Ciclo</dt><dd>{s?.billing_cycle === 'yearly' ? 'Anual' : 'Mensal'}{s?.amount ? ` · ${fmtMoney(s.amount)}` : ''}</dd>
          <dt>{s?.status === 'trial' ? 'Teste até' : 'Vigente até'}</dt><dd>{fmtDate(s?.status === 'trial' ? s?.trial_ends_at : s?.current_period_end)}</dd>
          <dt>Contrato até</dt><dd>{fmtDate(org.expires_at)}</dd>
          <dt>Usuários</dt><dd>{lim(l.used_users, l.max_users)}</dd>
          <dt>Corretores</dt><dd>{lim(l.used_brokers, l.max_brokers)}</dd>
          <dt>Equipes</dt><dd>{lim(l.used_teams, l.max_teams)}</dd>
          <dt>Construtoras</dt><dd>{org.developers.map((d) => d.name).join(', ') || '—'}</dd>
        </dl>
        <p className="muted small" style={{ marginTop: 14 }}>Para alterar o plano, os limites ou a forma de pagamento, fale com a WeEstate.</p>
      </section>
    </>
  );
}
