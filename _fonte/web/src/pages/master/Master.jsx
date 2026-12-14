// Painel Master WeEstate (/master). Menus e ações aparecem conforme o papel, mas a API confere cada permissão.
import { createContext, useContext, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { LayoutDashboard, Building, Briefcase, UserCog, Users, UserCheck, Building2, FileText, CreditCard, Wallet, Plug, BarChart3, ScrollText, Settings, Plus, Search, Upload, LifeBuoy } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useSession } from '../../lib/session.jsx';
import PanelLayout from '../../components/PanelLayout.jsx';
import { useApi, PageHead, Stat, Empty, Loading, ErrorBox, Modal, useConfirm, useAction, StatusTag, Field, fmtDate, fmtMoney, isoDay, PeriodFilter, BarList } from '../../components/kit.jsx';
import { useDebounced } from '../Misc.jsx';

const LookCtx = createContext(null);
export const useLookups = () => useContext(LookCtx);

export function MasterLayout() {
  const { me } = useSession();
  const look = useApi(me?.areas?.master ? '/master/lookups' : null, [me?.id]);
  const isSuper = me?.platform_role === 'SUPER_ADMIN';
  const staff = ['SUPER_ADMIN', 'PLATFORM_OPERATOR'].includes(me?.platform_role);
  return (
    <LookCtx.Provider value={{ ...(look.data || {}), reload: look.reload, isSuper }}>
      <PanelLayout area="master" title={isSuper ? 'Master WeEstate' : staff ? 'Operação WeEstate' : 'Painel da construtora'} allowed={(m) => m.areas?.master}
        links={() => [
          { to: '/master', label: 'Visão geral', icon: LayoutDashboard, end: true },
          { to: '/master/construtoras', label: 'Construtoras', icon: Building },
          (isSuper || !staff) && { to: '/master/organizacoes', label: 'Organizações', icon: Briefcase },
          (isSuper || !staff) && { to: '/master/gerentes', label: 'Gerentes', icon: UserCog },
          (isSuper || !staff) && { to: '/master/equipes', label: 'Equipes', icon: Users },
          (isSuper || !staff) && { to: '/master/corretores', label: 'Corretores', icon: UserCheck },
          { to: '/admin/empreendimentos', label: 'Empreendimentos', icon: Building2 },
          { to: '/master/materiais', label: 'Materiais comerciais', icon: FileText },
          isSuper && { to: '/master/assinaturas', label: 'Assinaturas', icon: CreditCard },
          isSuper && { to: '/master/financeiro', label: 'Financeiro', icon: Wallet },
          isSuper && { to: '/master/integracoes', label: 'Integrações', icon: Plug },
          (isSuper || !staff) && { to: '/master/relatorios', label: 'Relatórios', icon: BarChart3 },
          { to: '/master/auditoria', label: 'Auditoria', icon: ScrollText },
          isSuper && { to: '/master/configuracoes', label: 'Configurações', icon: Settings },
        ]} />
    </LookCtx.Provider>
  );
}

// ---------------- Visão geral ----------------
export function MasterOverview() {
  const L = useLookups();
  const [period, setPeriod] = useState({ from: isoDay(-30), to: isoDay(0) });
  const [devF, setDevF] = useState('');
  const [orgF, setOrgF] = useState('');
  const qs = new URLSearchParams({ from: period.from, to: period.to, ...(devF ? { developer: devF } : {}), ...(orgF ? { org: orgF } : {}) });
  const { data, loading, error, reload } = useApi(`/master/overview?${qs}`);
  useEffect(() => { document.title = 'Master · WeEstate'; }, []);
  const c = data?.counts;
  return (
    <>
      <PageHead title="Visão geral" sub="Indicadores reais da plataforma" />
      <PeriodFilter value={period} onChange={setPeriod}>
        <select className="select" style={{ maxWidth: 200 }} value={devF} onChange={(e) => setDevF(e.target.value)} aria-label="Construtora"><option value="">Todas as construtoras</option>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select className="select" style={{ maxWidth: 220 }} value={orgF} onChange={(e) => setOrgF(e.target.value)} aria-label="Organização"><option value="">Todas as organizações</option>{L.organizations?.filter((o) => !devF || String(o.developer_id) === devF).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      </PeriodFilter>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : c && (
        <>
          <div className="stats">
            <Stat k="Construtoras" v={c.developers} />
            <Stat k="Organizações ativas" v={c.organizations_active} />
            <Stat k="Gerentes ativos" v={c.managers_active} />
            <Stat k="Corretores cadastrados" v={c.brokers} hint={c.brokers_pending ? `${c.brokers_pending} pendente(s)` : null} />
            <Stat k="Usuários ativos (30 dias)" v={c.active_users_30d} />
            <Stat k="Empreendimentos publicados" v={c.developments} />
            {'mrr' in c && <Stat k="Assinaturas ativas" v={c.subscriptions_active} hint={c.subscriptions_trial ? `+${c.subscriptions_trial} em teste` : null} />}
            {'mrr' in c && <Stat k="Receita recorrente mensal" v={fmtMoney(c.mrr)} />}
            <Stat k="Novos cadastros no período" v={c.new_signups} />
          </div>
          <div className="grid-2">
            <section className="panel"><h2>Empreendimentos mais visualizados</h2><BarList items={data.usage.top_developments} label={(d) => d.name} value={(d) => Number(d.views)} to={(d) => `/empreendimentos/${d.slug}`} /></section>
            <section className="panel"><h2>Materiais mais acessados</h2><BarList items={data.usage.top_materials} label={(m) => m.title} value={(m) => Number(m.downloads)} /></section>
          </div>
          <section className="panel">
            <h2>Atividades recentes</h2>
            {!data.recent.length ? <p className="muted small">Nenhuma atividade registrada.</p> : <ul className="simple-list">{data.recent.map((r) => <li key={r.id}><span>{r.summary || `${r.action} ${r.entity}`}</span><span className="muted small">{r.user_name} · {fmtDate(r.created_at, true)}</span></li>)}</ul>}
          </section>
        </>
      )}
    </>
  );
}

// ---------------- Construtoras ----------------
const DEV_BLANK = { name: '', legal_name: '', cnpj: '', slug: '', color_primary: '#0F766E', color_secondary: '', website: '', description: '', regions: '', contact_name: '', contact_email: '', contact_phone: '', status: 'active', public_catalog: false, signup_message: '', materials_source: '' };
export function MasterDevelopers() {
  const L = useLookups();
  const { data, loading, error, reload } = useApi('/master/developers');
  const [edit, setEdit] = useState(null);
  const [admin, setAdmin] = useState(null);
  const a = useAction();
  const save = async (e) => {
    e.preventDefault();
    const body = { ...edit };
    delete body.id; delete body.developments; delete body.organizations; delete body.materials; delete body.created_at; delete body.updated_at; delete body.logo_url;
    const r = await a.run(() => (edit.id ? api(`/master/developers/${edit.id}`, { method: 'PUT', body }) : api('/master/developers', { method: 'POST', body })), edit.id ? 'Construtora atualizada' : 'Construtora cadastrada');
    if (r) { setEdit(null); reload(); L.reload?.(); }
  };
  const uploadLogo = async (dev, file) => {
    const fd = new FormData(); fd.append('file', file);
    if (await a.run(() => api(`/master/developers/${dev.id}/logo`, { method: 'POST', form: fd }), 'Logotipo atualizado')) reload();
  };
  return (
    <>
      <PageHead title="Construtoras" sub="Cada construtora tem um ambiente próprio (weestate.com.br/slug) e um catálogo central">
        {L.isSuper && <button className="btn btn-primary" onClick={() => setEdit({ ...DEV_BLANK })}><Plus size={16} /> Nova construtora</button>}
      </PageHead>
      {a.msg}<ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma construtora" /> : (
        <div className="dev-grid">
          {data.map((d) => (
            <article key={d.id} className="dev-tile" style={d.color_primary ? { '--tenant': d.color_primary } : undefined}>
              <div className="dt-logo">{d.logo_url ? <img src={d.logo_url} alt={d.name} /> : <span>{d.name.slice(0, 2).toUpperCase()}</span>}</div>
              <div className="dt-body">
                <div className="ii-title"><b>{d.name}</b><StatusTag s={d.status} label={d.status === 'active' ? 'Ativa' : 'Inativa'} />{d.public_catalog ? <span className="stag t-blue">Catálogo público</span> : <span className="stag t-gray">Catálogo restrito</span>}</div>
                <a className="muted small" href={`/${d.slug}`} target="_blank" rel="noreferrer">/{d.slug}</a>
                <div className="muted small">{d.developments} empreendimentos · {d.organizations} organizações · {d.materials} materiais publicados</div>
              </div>
              <div className="ii-actions">
                <button className="btn btn-sm" onClick={() => setEdit({ ...DEV_BLANK, ...Object.fromEntries(Object.entries(d).map(([k, v]) => [k, v ?? ''])), public_catalog: !!d.public_catalog })}>Editar</button>
                <label className="btn btn-sm btn-ghost"><Upload size={14} /> Logo<input type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => e.target.files[0] && uploadLogo(d, e.target.files[0])} /></label>
                {L.isSuper && <button className="btn btn-sm btn-ghost" onClick={() => setAdmin(d)}>Adicionar administrador</button>}
              </div>
            </article>
          ))}
        </div>
      )}
      {edit && (
        <Modal title={edit.id ? `Editar ${edit.name}` : 'Nova construtora'} onClose={() => setEdit(null)} wide footer={<><button className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" form="dev-form" disabled={a.busy}>Salvar</button></>}>
          {a.msg}
          <form id="dev-form" className="form-grid" onSubmit={save}>
            <Field label="Nome comercial"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required disabled={!L.isSuper} /></Field>
            <Field label="Razão social"><input className="input" value={edit.legal_name} onChange={(e) => setEdit({ ...edit, legal_name: e.target.value })} disabled={!L.isSuper} /></Field>
            <Field label="CNPJ"><input className="input" value={edit.cnpj} onChange={(e) => setEdit({ ...edit, cnpj: e.target.value })} disabled={!L.isSuper} /></Field>
            <Field label="Endereço do ambiente (slug)" hint={`weestate.com.br/${edit.slug || 'slug'}`}><input className="input" value={edit.slug} onChange={(e) => setEdit({ ...edit, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} placeholder="gerado pelo nome" disabled={!L.isSuper} /></Field>
            <Field label="Cor institucional"><input className="input" type="color" value={edit.color_primary || '#0F766E'} onChange={(e) => setEdit({ ...edit, color_primary: e.target.value })} /></Field>
            <Field label="Cor secundária"><input className="input" type="color" value={edit.color_secondary || '#FFFFFF'} onChange={(e) => setEdit({ ...edit, color_secondary: e.target.value })} /></Field>
            <Field label="Website"><input className="input" type="url" placeholder="https://" value={edit.website} onChange={(e) => setEdit({ ...edit, website: e.target.value })} /></Field>
            <Field label="Regiões de atuação"><input className="input" value={edit.regions} onChange={(e) => setEdit({ ...edit, regions: e.target.value })} disabled={!L.isSuper} /></Field>
            <Field label="Contato responsável"><input className="input" value={edit.contact_name} onChange={(e) => setEdit({ ...edit, contact_name: e.target.value })} /></Field>
            <Field label="E-mail do contato"><input className="input" type="email" value={edit.contact_email} onChange={(e) => setEdit({ ...edit, contact_email: e.target.value })} /></Field>
            <Field label="Telefone do contato"><input className="input" value={edit.contact_phone} onChange={(e) => setEdit({ ...edit, contact_phone: e.target.value })} /></Field>
            {L.isSuper && <Field label="Status"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="active">Ativa</option><option value="inactive">Inativa</option></select></Field>}
            <Field label="Descrição" span="all"><textarea className="textarea" rows={3} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <Field label="Mensagem da página de cadastro" span="all"><textarea className="textarea" rows={2} value={edit.signup_message} onChange={(e) => setEdit({ ...edit, signup_message: e.target.value })} /></Field>
            {L.isSuper && <Field label="Fonte dos materiais comerciais" span="all" hint="Ex.: link do SharePoint da construtora. A integração é configurada em Integrações."><input className="input" type="url" value={edit.materials_source} onChange={(e) => setEdit({ ...edit, materials_source: e.target.value })} /></Field>}
            {L.isSuper && <label className="check span-all"><input type="checkbox" checked={edit.public_catalog} onChange={(e) => setEdit({ ...edit, public_catalog: e.target.checked })} /> Catálogo público (visitantes veem os empreendimentos sem login; materiais continuam restritos)</label>}
          </form>
        </Modal>
      )}
      {admin && <PersonModal title={`Administrador da ${admin.name}`} onClose={() => setAdmin(null)} submit={(p) => api('/master/developer-admins', { method: 'POST', body: { ...p, developer_id: admin.id } })} />}
    </>
  );
}

/** Cadastro de pessoa (gerente, administrador): reaproveita a conta se o e-mail já existir. */
function PersonModal({ title, onClose, submit, extra, onDone }) {
  const [p, setP] = useState({ name: '', email: '', phone: '', password: '' });
  const a = useAction();
  const [result, setResult] = useState(null);
  return (
    <Modal title={title} onClose={onClose} footer={result ? <button className="btn btn-primary" onClick={onClose}>Concluir</button> : <><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" form="person-form" disabled={a.busy}>Salvar</button></>}>
      {a.msg}
      {result ? (
        <div className="ok-box">
          {result.user.created ? <>Conta criada para <b>{result.user.email}</b>.{result.user.temp_password && <> Senha provisória: <code>{result.user.temp_password}</code> (envie por um canal seguro; a pessoa troca em Meu perfil).</>}</> : <>A conta <b>{result.user.email}</b> já existia e recebeu o novo vínculo.</>}
        </div>
      ) : (
        <form id="person-form" className="form-grid" onSubmit={async (e) => { e.preventDefault(); const r = await a.run(() => submit(p)); if (r) { setResult(r); onDone?.(); } }}>
          {extra}
          <Field label="Nome completo" span="all"><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} required /></Field>
          <Field label="E-mail"><input className="input" type="email" value={p.email} onChange={(e) => setP({ ...p, email: e.target.value })} required /></Field>
          <Field label="WhatsApp"><input className="input" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></Field>
          <Field label="Senha inicial" hint="Vazio = gerar senha provisória (só para contas novas)" span="all"><input className="input" type="password" autoComplete="new-password" value={p.password} onChange={(e) => setP({ ...p, password: e.target.value })} /></Field>
        </form>
      )}
    </Modal>
  );
}

// ---------------- Organizações ----------------
const ORG_BLANK = { name: '', developer_id: '', developers: [], responsible_name: '', document: '', email: '', whatsapp: '', plan_id: '', max_users: '', max_teams: '', contracted_at: isoDay(0), expires_at: '', status: 'active', notes: '', sub_status: 'trial', sub_amount: '', sub_cycle: 'monthly', sub_end: '' };
export function MasterOrganizations() {
  const L = useLookups();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const status = sp.get('status') || '';
  const qs = new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(status ? { status } : {}) });
  const { data, loading, error, reload } = useApi(`/master/organizations?${qs}`);
  const [edit, setEdit] = useState(null);
  const [detail, setDetail] = useState(Number(sp.get('id')) || null);
  const a = useAction();
  const save = async (e) => {
    e.preventDefault();
    const { sub_status, sub_amount, sub_cycle, sub_end, ...o } = edit;
    const body = { ...o, developers: o.developers.length ? o.developers : undefined };
    if (!edit.id) body.subscription = { status: sub_status, amount: sub_amount, billing_cycle: sub_cycle, current_period_end: sub_end || o.expires_at || '' };
    const r = await a.run(() => (edit.id ? api(`/master/organizations/${edit.id}`, { method: 'PUT', body }) : api('/master/organizations', { method: 'POST', body })), edit.id ? 'Organização atualizada' : 'Organização criada');
    if (r) { setEdit(null); reload(); L.reload?.(); if (r.id) setDetail(r.id); }
  };
  return (
    <>
      <PageHead title="Organizações contratantes" sub="Quem contrata a WeEstate: imobiliárias, gerentes ou a própria construtora">
        {L.isSuper && <button className="btn btn-primary" onClick={() => setEdit({ ...ORG_BLANK, developer_id: L.developers?.[0]?.id || '' })}><Plus size={16} /> Nova organização</button>}
      </PageHead>
      {a.msg}
      <div className="toolbar">
        <div className="input-icon"><Search size={15} /><input className="input" type="search" placeholder="Nome, responsável ou e-mail" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" /></div>
        <select className="select" style={{ maxWidth: 180 }} value={status} onChange={(e) => { const n = new URLSearchParams(sp); e.target.value ? n.set('status', e.target.value) : n.delete('status'); setSp(n, { replace: true }); }} aria-label="Status"><option value="">Todos</option><option value="active">Ativas</option><option value="suspended">Suspensas</option><option value="canceled">Canceladas</option></select>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma organização" icon={Briefcase}>Cadastre a primeira organização contratante.</Empty> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Organização</th><th>Construtora</th><th>Plano</th><th>Assinatura</th><th className="num">Usuários</th><th className="num">Equipes</th><th>Vencimento</th><th /></tr></thead>
          <tbody>{data.map((o) => (
            <tr key={o.id}>
              <td><button className="link-btn strong" onClick={() => setDetail(o.id)}>{o.name}</button><div className="muted small">{o.responsible_name}</div></td>
              <td>{o.developer_name}</td><td>{o.plan_name || '—'}</td>
              <td>{o.status !== 'active' ? <StatusTag s={o.status} /> : o.sub_status ? <StatusTag s={o.sub_status} /> : '—'}</td>
              <td className="num">{o.users_active}{o.max_users ? `/${o.max_users}` : ''}</td><td className="num">{o.teams}</td><td>{fmtDate(o.expires_at)}</td>
              <td className="actions-cell"><button className="btn btn-sm" onClick={() => setDetail(o.id)}>Abrir</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {edit && (
        <Modal title={edit.id ? `Editar ${edit.name}` : 'Nova organização'} onClose={() => setEdit(null)} wide footer={<><button className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" form="org-form" disabled={a.busy}>Salvar</button></>}>
          {a.msg}
          <form id="org-form" className="form-grid" onSubmit={save}>
            <Field label="Nome" span="2"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
            <Field label="Construtora vinculada"><select className="select" value={edit.developer_id} onChange={(e) => setEdit({ ...edit, developer_id: e.target.value })} required>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Responsável"><input className="input" value={edit.responsible_name} onChange={(e) => setEdit({ ...edit, responsible_name: e.target.value })} /></Field>
            <Field label="CPF ou CNPJ"><input className="input" value={edit.document} onChange={(e) => setEdit({ ...edit, document: e.target.value })} /></Field>
            <Field label="E-mail"><input className="input" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} /></Field>
            <Field label="WhatsApp"><input className="input" value={edit.whatsapp} onChange={(e) => setEdit({ ...edit, whatsapp: e.target.value })} /></Field>
            <Field label="Plano contratado"><select className="select" value={edit.plan_id} onChange={(e) => setEdit({ ...edit, plan_id: e.target.value })}><option value="">Sem plano</option>{L.plans?.filter((p) => p.status === 'active' || String(p.id) === String(edit.plan_id)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Limite de usuários" hint="Vazio = limites do plano"><input className="input" type="number" min="1" value={edit.max_users} onChange={(e) => setEdit({ ...edit, max_users: e.target.value })} /></Field>
            <Field label="Limite de equipes"><input className="input" type="number" min="1" value={edit.max_teams} onChange={(e) => setEdit({ ...edit, max_teams: e.target.value })} /></Field>
            <Field label="Data de contratação"><input className="input" type="date" value={edit.contracted_at || ''} onChange={(e) => setEdit({ ...edit, contracted_at: e.target.value })} /></Field>
            <Field label="Data de vencimento"><input className="input" type="date" value={edit.expires_at || ''} onChange={(e) => setEdit({ ...edit, expires_at: e.target.value })} /></Field>
            {edit.id && <Field label="Status"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="active">Ativa</option><option value="suspended">Suspensa</option><option value="canceled">Cancelada</option></select></Field>}
            <Field label="Construtoras autorizadas" span="all" hint="Catálogos que os usuários desta organização podem consultar">
              <div className="chips">{L.developers?.map((d) => { const on = String(d.id) === String(edit.developer_id) || edit.developers.map(String).includes(String(d.id)); return <button type="button" key={d.id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={String(d.id) === String(edit.developer_id)} onClick={() => setEdit({ ...edit, developers: on ? edit.developers.filter((x) => String(x) !== String(d.id)) : [...edit.developers, d.id] })}>{d.name}</button>; })}</div>
            </Field>
            {!edit.id && <>
              <Field label="Status da assinatura"><select className="select" value={edit.sub_status} onChange={(e) => setEdit({ ...edit, sub_status: e.target.value })}>{['trial', 'active', 'pending'].map((s) => <option key={s} value={s}>{{ trial: 'Teste', active: 'Ativa', pending: 'Pendente' }[s]}</option>)}</select></Field>
              <Field label="Valor (R$)" hint="Vazio = valor do plano"><input className="input" inputMode="decimal" value={edit.sub_amount} onChange={(e) => setEdit({ ...edit, sub_amount: e.target.value })} /></Field>
              <Field label="Ciclo"><select className="select" value={edit.sub_cycle} onChange={(e) => setEdit({ ...edit, sub_cycle: e.target.value })}><option value="monthly">Mensal</option><option value="yearly">Anual</option></select></Field>
              <Field label="Vigente até"><input className="input" type="date" value={edit.sub_end} onChange={(e) => setEdit({ ...edit, sub_end: e.target.value })} /></Field>
            </>}
            {L.isSuper && <Field label="Observações internas" span="all"><textarea className="textarea" rows={2} value={edit.notes || ''} onChange={(e) => setEdit({ ...edit, notes: e.target.value })} /></Field>}
          </form>
        </Modal>
      )}
      {detail && <OrgDetail id={detail} onClose={() => { setDetail(null); reload(); }} onEdit={(o) => { setDetail(null); setEdit({ ...ORG_BLANK, ...Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v ?? ''])), developers: o.developers || [] }); }} />}
    </>
  );
}

function OrgDetail({ id, onClose, onEdit }) {
  const L = useLookups();
  const { data: o, loading, error, reload } = useApi(`/master/organizations/${id}`);
  const [mgr, setMgr] = useState(false);
  const [sub, setSub] = useState(null);
  const [team, setTeam] = useState('');
  const [confirm, confirmNode] = useConfirm();
  const a = useAction();
  const setStatus = async (status) => {
    const labels = { suspended: 'Suspender', active: 'Reativar', canceled: 'Cancelar' };
    if (status !== 'active' && !(await confirm({ title: `${labels[status]} ${o.name}?`, message: 'Todos os usuários da organização perdem o acesso ao catálogo até a reativação.', confirm: labels[status], danger: true }))) return;
    if (await a.run(() => api(`/master/organizations/${id}`, { method: 'PUT', body: { status } }), 'Status atualizado')) reload();
  };
  return (
    <Modal title={o?.name || 'Organização'} onClose={onClose} wide>
      <ErrorBox error={error} />{a.msg}
      {loading || !o ? <Loading /> : (
        <>
          <div className="row-gap" style={{ marginBottom: 14 }}>
            {L.isSuper && <button className="btn btn-sm" onClick={() => onEdit(o)}>Editar dados</button>}
            {L.isSuper && (o.status === 'active' ? <button className="btn btn-sm btn-danger" onClick={() => setStatus('suspended')}>Suspender</button> : <button className="btn btn-sm" onClick={() => setStatus('active')}>Reativar</button>)}
            {L.isSuper && <button className="btn btn-sm" onClick={() => setSub({ status: 'active', plan_id: o.plan_id || '', billing_cycle: 'monthly', amount: '', current_period_end: isoDay(30), trial_ends_at: '', notes: '' })}>Alterar assinatura</button>}
            <button className="btn btn-sm btn-primary" onClick={() => setMgr(true)}><Plus size={14} /> Cadastrar gerente</button>
          </div>
          {!o.access.ok && <div className="error-box" style={{ marginBottom: 12 }}>Acesso bloqueado: {o.access.reason}</div>}
          <dl className="kv">
            <dt>Status</dt><dd><StatusTag s={o.status} /></dd><dt>Construtora</dt><dd>{o.developer_name}</dd><dt>Plano</dt><dd>{o.plan_name || '—'}</dd>
            <dt>Responsável</dt><dd>{o.responsible_name || '—'}</dd><dt>Contato</dt><dd>{[o.email, o.whatsapp].filter(Boolean).join(' · ') || '—'}</dd>
            {o.document && <><dt>CPF/CNPJ</dt><dd>{o.document}</dd></>}
            <dt>Contratação</dt><dd>{fmtDate(o.contracted_at)}</dd><dt>Vencimento</dt><dd>{fmtDate(o.expires_at)}</dd>
            <dt>Uso</dt><dd>{o.limits.used_users}{o.limits.max_users ? `/${o.limits.max_users}` : ''} usuários · {o.limits.used_teams}{o.limits.max_teams ? `/${o.limits.max_teams}` : ''} equipes</dd>
          </dl>
          <h3 className="h3">Gerentes</h3>
          {!o.managers.length ? <p className="muted small">Nenhum gerente cadastrado.</p> : <ul className="simple-list">{o.managers.map((m) => <li key={m.id}><b>{m.name}</b><span className="muted small">{m.email}{m.team_name ? ` · ${m.team_name}` : ''}</span><StatusTag s={m.status} /></li>)}</ul>}
          <h3 className="h3">Equipes</h3>
          <form className="toolbar" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/master/teams', { method: 'POST', body: { org_id: id, name: team } }), 'Equipe criada')) { setTeam(''); reload(); } }}>
            <input className="input" placeholder="Nova equipe" value={team} onChange={(e) => setTeam(e.target.value)} required aria-label="Nome da equipe" /><button className="btn btn-sm">Criar</button>
          </form>
          {!o.teams.length ? <p className="muted small">Nenhuma equipe.</p> : <ul className="simple-list">{o.teams.map((t) => <li key={t.id}><b>{t.name}</b><span className="muted small">{t.manager_name || 'sem responsável'}</span></li>)}</ul>}
          {L.isSuper && <>
            <h3 className="h3">Histórico de assinaturas</h3>
            <div className="table-wrap"><table className="table"><thead><tr><th>Status</th><th>Plano</th><th>Valor</th><th>Vigência</th><th>Registrada em</th></tr></thead>
              <tbody>{o.subscriptions.map((s) => <tr key={s.id}><td><StatusTag s={s.status} /></td><td>{s.plan_name || '—'}</td><td>{fmtMoney(s.amount)} {s.billing_cycle === 'yearly' ? '/ano' : '/mês'}</td><td>{s.status === 'trial' ? `teste até ${fmtDate(s.trial_ends_at)}` : fmtDate(s.current_period_end)}</td><td>{fmtDate(s.created_at, true)}</td></tr>)}</tbody></table></div>
          </>}
        </>
      )}
      {mgr && <PersonModal title={`Gerente em ${o.name}`} onClose={() => { setMgr(false); reload(); }} submit={(p) => api('/master/managers', { method: 'POST', body: { ...p, org_id: id, team_name: p.team_name || `Equipe ${p.name.split(' ')[0]}` } })} />}
      {sub && (
        <Modal title="Nova situação da assinatura" onClose={() => setSub(null)} footer={<><button className="btn" onClick={() => setSub(null)}>Cancelar</button><button className="btn btn-primary" form="sub-form">Salvar</button></>}>
          <form id="sub-form" className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api(`/master/organizations/${id}/subscription`, { method: 'POST', body: sub }), 'Assinatura atualizada')) { setSub(null); reload(); } }}>
            <Field label="Status"><select className="select" value={sub.status} onChange={(e) => setSub({ ...sub, status: e.target.value })}>{L.sub_statuses?.map((s) => <option key={s} value={s}>{{ trial: 'Teste', active: 'Ativa', pending: 'Pendente', past_due: 'Inadimplente', suspended: 'Suspensa', canceled: 'Cancelada' }[s]}</option>)}</select></Field>
            <Field label="Plano"><select className="select" value={sub.plan_id} onChange={(e) => setSub({ ...sub, plan_id: e.target.value })}><option value="">Sem plano</option>{L.plans?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
            <Field label="Ciclo"><select className="select" value={sub.billing_cycle} onChange={(e) => setSub({ ...sub, billing_cycle: e.target.value })}><option value="monthly">Mensal</option><option value="yearly">Anual</option></select></Field>
            <Field label="Valor (R$)" hint="Vazio = valor do plano"><input className="input" inputMode="decimal" value={sub.amount} onChange={(e) => setSub({ ...sub, amount: e.target.value })} /></Field>
            <Field label="Vigente até"><input className="input" type="date" value={sub.current_period_end} onChange={(e) => setSub({ ...sub, current_period_end: e.target.value })} /></Field>
            <Field label="Teste até"><input className="input" type="date" value={sub.trial_ends_at} onChange={(e) => setSub({ ...sub, trial_ends_at: e.target.value })} /></Field>
            <Field label="Observações" span="all"><input className="input" value={sub.notes} onChange={(e) => setSub({ ...sub, notes: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
      {confirmNode}
    </Modal>
  );
}

// ---------------- Gerentes / corretores / equipes ----------------
function MembersPage({ role, title, sub }) {
  const L = useLookups();
  const { me } = useSession();
  const [q, setQ] = useState('');
  const dq = useDebounced(q);
  const [org, setOrg] = useState('');
  const [status, setStatus] = useState('');
  const qs = new URLSearchParams({ role, ...(dq ? { q: dq } : {}), ...(org ? { org } : {}), ...(status ? { status } : {}) });
  const { data, loading, error, reload } = useApi(`/master/members?${qs}`);
  const [add, setAdd] = useState(false);
  const [addOrg, setAddOrg] = useState('');
  const [view, setView] = useState(null);
  const [confirm, confirmNode] = useConfirm();
  const { setMe } = useSession();
  const a = useAction();
  const change = async (m, st) => {
    const label = { active: 'Reativar', suspended: 'Suspender', removed: 'Remover vínculo', rejected: 'Recusar' }[st];
    if (st !== 'active' && !(await confirm({ title: `${label}: ${m.name}?`, message: 'A pessoa perde o acesso deste vínculo imediatamente.', confirm: label, danger: true }))) return;
    if (await a.run(() => api(`/master/memberships/${m.id}`, { method: 'PUT', body: { status: st } }), 'Vínculo atualizado')) reload();
  };
  const support = async (m) => {
    const reason = prompt(`Motivo do acesso em modo suporte como ${m.name} (fica registrado na auditoria):`);
    if (!reason) return;
    const r = await a.run(() => api(`/master/support/${m.user_id}`, { method: 'POST', body: { reason } }));
    if (r) { setMe(r); location.href = '/inicio'; }
  };
  return (
    <>
      <PageHead title={title} sub={sub}>{role === 'TEAM_MANAGER' && <button className="btn btn-primary" onClick={() => { setAddOrg(L.organizations?.[0]?.id || ''); setAdd(true); }}><Plus size={16} /> Cadastrar gerente</button>}</PageHead>
      {a.msg}
      <div className="toolbar">
        <div className="input-icon"><Search size={15} /><input className="input" type="search" placeholder="Nome, e-mail ou CRECI" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar" /></div>
        <select className="select" style={{ maxWidth: 240 }} value={org} onChange={(e) => setOrg(e.target.value)} aria-label="Organização"><option value="">Todas as organizações</option>{L.organizations?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <select className="select" style={{ maxWidth: 170 }} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Status"><option value="">Todos</option><option value="active">Ativos</option><option value="pending">Pendentes</option><option value="suspended">Suspensos</option><option value="removed">Removidos</option></select>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Ninguém encontrado" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Nome</th><th>Organização</th><th>Equipe</th><th>Status</th><th>Último acesso</th><th /></tr></thead>
          <tbody>{data.map((m) => (
            <tr key={m.id}>
              <td><button className="link-btn strong" onClick={() => setView(m.user_id)}>{m.name}</button><div className="muted small">{m.email}{m.creci ? ` · CRECI ${m.creci}` : ''}</div></td>
              <td>{m.organization_name || m.developer_name}</td><td>{m.team_name || '—'}</td><td><StatusTag s={m.status} /></td><td>{fmtDate(m.last_access, true)}</td>
              <td className="actions-cell">
                {m.status === 'active' ? <button className="btn btn-sm" onClick={() => change(m, 'suspended')}>Suspender</button> : <button className="btn btn-sm" onClick={() => change(m, 'active')}>{m.status === 'pending' ? 'Aprovar' : 'Reativar'}</button>}
                {m.status !== 'removed' && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => change(m, 'removed')}>Remover</button>}
                {L.isSuper && !me.impersonator && <button className="btn btn-sm btn-ghost" title="Acessar como este usuário (auditado)" onClick={() => support(m)}><LifeBuoy size={14} /> Suporte</button>}
              </td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {add && <PersonModal title="Cadastrar gerente" onClose={() => { setAdd(false); reload(); }}
        extra={<Field label="Organização" span="all"><select className="select" value={addOrg} onChange={(e) => setAddOrg(e.target.value)} required>{L.organizations?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></Field>}
        submit={(p) => api('/master/managers', { method: 'POST', body: { ...p, org_id: addOrg, team_name: `Equipe ${p.name.split(' ')[0]}` } })} />}
      {view && <UserDetail id={view} onClose={() => setView(null)} />}
      {confirmNode}
    </>
  );
}
function UserDetail({ id, onClose }) {
  const L = useLookups();
  const { data, loading, error, reload } = useApi(`/master/users/${id}`);
  const a = useAction();
  return (
    <Modal title={data?.name || 'Usuário'} onClose={onClose} wide>
      <ErrorBox error={error} />{a.msg}
      {loading || !data ? <Loading /> : (
        <>
          <dl className="kv"><dt>E-mail</dt><dd>{data.email}</dd><dt>WhatsApp</dt><dd>{data.phone || '—'}</dd><dt>CRECI</dt><dd>{data.creci || '—'}</dd><dt>Conta</dt><dd>{data.active ? 'Ativa' : 'Desativada'}</dd><dt>Cadastro</dt><dd>{fmtDate(data.created_at, true)}</dd><dt>Último login</dt><dd>{fmtDate(data.last_login_at, true)}</dd><dt>Termos aceitos</dt><dd>{fmtDate(data.terms_accepted_at, true)}</dd></dl>
          {L.isSuper && <div className="row-gap" style={{ margin: '12px 0' }}>
            <button className="btn btn-sm" onClick={async () => { if (await a.run(() => api(`/master/users/${id}`, { method: 'PUT', body: { active: !data.active } }), data.active ? 'Conta desativada e sessões revogadas' : 'Conta reativada')) reload(); }}>{data.active ? 'Desativar conta' : 'Reativar conta'}</button>
            <button className="btn btn-sm" onClick={async () => { const pw = prompt('Nova senha (mín. 8, letras e números):'); if (pw) await a.run(() => api(`/master/users/${id}`, { method: 'PUT', body: { password: pw } }), 'Senha redefinida'); }}>Redefinir senha</button>
          </div>}
          <h3 className="h3">Vínculos</h3>
          <ul className="simple-list">{data.memberships.map((m) => <li key={m.id}><b>{L.roles?.[m.role] || m.role}</b><span className="muted small">{[m.developer_name, m.organization_name, m.team_name].filter(Boolean).join(' · ')}</span><StatusTag s={m.status} /></li>)}</ul>
          <h3 className="h3">Histórico de acesso</h3>
          {!data.history.length ? <p className="muted small">Sem registros.</p> : <ul className="simple-list">{data.history.slice(0, 30).map((h, i) => <li key={i}><span>{{ login: 'Login', view_development: 'Consultou empreendimento', download_material: 'Baixou material' }[h.action] || h.action}</span><span className="muted small">{fmtDate(h.created_at, true)} · {h.ip}</span></li>)}</ul>}
        </>
      )}
    </Modal>
  );
}
export const MasterManagers = () => <MembersPage role="TEAM_MANAGER" title="Gerentes" sub="Gerentes comerciais de todas as organizações" />;
export const MasterBrokers = () => <MembersPage role="BROKER" title="Corretores" sub="Todos os corretores, com filtros por organização e status" />;

export function MasterTeams() {
  const L = useLookups();
  const [org, setOrg] = useState('');
  const { data, loading, error, reload } = useApi(`/master/teams${org ? `?org=${org}` : ''}`);
  return (
    <>
      <PageHead title="Equipes" sub="Equipes comerciais de cada organização" />
      <div className="toolbar"><select className="select" style={{ maxWidth: 260 }} value={org} onChange={(e) => setOrg(e.target.value)} aria-label="Organização"><option value="">Todas as organizações</option>{L.organizations?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma equipe" icon={Users}>As equipes são criadas pelos gerentes ou na página da organização.</Empty> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Equipe</th><th>Organização</th><th>Responsável</th><th className="num">Corretores ativos</th><th>Criada em</th></tr></thead>
          <tbody>{data.map((t) => <tr key={t.id}><td><b>{t.name}</b>{t.status === 'archived' && <span className="stag t-gray" style={{ marginLeft: 6 }}>Arquivada</span>}</td><td><Link to={`/master/organizacoes?id=${t.organization_id}`}>{t.organization_name}</Link></td><td>{t.manager_name || '—'}</td><td className="num">{t.members}</td><td>{fmtDate(t.created_at)}</td></tr>)}</tbody></table></div>
      )}
    </>
  );
}
