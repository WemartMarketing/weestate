// Área do corretor: Início, Favoritos, Comparador, Materiais comerciais e Meu perfil.
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Search, Heart, Scale, FileText, Download, Eye, X, Sparkles, Clock, Star, Table2, UserRound, ShieldCheck } from 'lucide-react';
import { api } from '../lib/api.js';
import { useSession } from '../lib/session.jsx';
import { getCompare, toggleCompare, clearCompare } from '../lib/compare.js';
import { money, areaText, dormsText, parkingText, deliveryText } from '../lib/format.js';
import { DevCard, CardSkeletons } from '../components/DevCard.jsx';
import { useApi, Empty, Loading, ErrorBox, Modal, fmtDate, fmtSize, useAction, useConfirm } from '../components/kit.jsx';
import { RequireLogin, useDebounced } from './Misc.jsx';

function Rail({ title, icon: Icon, items, empty, more }) {
  if (!items) return null;
  return (
    <section className="rail">
      <div className="rail-head"><h2><Icon size={18} />{title}</h2>{more}</div>
      {items.length ? <div className="rail-track">{items.map((d) => <div className="rail-item" key={d.id}><DevCard d={d} /></div>)}</div> : <p className="muted small">{empty}</p>}
    </section>
  );
}

export function Home() {
  const { me } = useSession();
  const nav = useNavigate();
  const [q, setQ] = useState('');
  const { data, loading, error, reload } = useApi('/home', [me?.id]);
  useEffect(() => { document.title = 'Início · WeEstate'; }, []);
  const tenants = me?.memberships?.filter((m) => m.effective && m.developer_slug) || [];
  const pending = me?.memberships?.filter((m) => !m.effective && m.role === 'BROKER') || [];
  return (
    <main>
      <section className="home-hero">
        <div className="container">
          <h1>{me ? `Olá, ${me.name.split(' ')[0]}` : 'Central de empreendimentos para corretores'}</h1>
          <p>Preços, disponibilidade, plantas, mapa e materiais oficiais das construtoras em um só lugar.</p>
          <form className="hero-search" onSubmit={(e) => { e.preventDefault(); nav(`/?q=${encodeURIComponent(q)}`); }}>
            <Search size={18} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Busque por empreendimento, bairro, cidade ou construtora" aria-label="Buscar" />
            <button className="btn btn-primary">Buscar</button>
          </form>
          {tenants.length > 0 && <div className="hero-tenants">{[...new Map(tenants.map((m) => [m.developer_slug, m])).values()].map((m) => <Link key={m.developer_slug} className="chip" to={`/${m.developer_slug}`}>{m.developer_name}</Link>)}</div>}
          {pending.map((m) => <p key={m.id} className="pending-note"><Clock size={14} /> {m.organization_name}: {m.blocked_reason}</p>)}
        </div>
      </section>
      <div className="container home-sections">
        <ErrorBox error={error} retry={reload} />
        {loading && !data ? <div className="grid"><CardSkeletons /></div> : data && (
          <>
            {data.tables.length > 0 && (
              <section className="rail">
                <div className="rail-head"><h2><Table2 size={18} />Novas tabelas comerciais</h2><Link to="/materiais?category=tabela_precos">Ver todas</Link></div>
                <ul className="table-list">{data.tables.map((t) => (
                  <li key={t.id}><FileText size={16} /><div><b>{t.title}</b><span className="muted small">{t.development_name || t.developer_name} · {fmtDate(t.published_at || t.updated_at)}</span></div>
                    <a className="btn btn-sm" href={`/api/materials/${t.id}/download`}><Download size={14} /> Baixar</a></li>
                ))}</ul>
              </section>
            )}
            {data.featured.length > 0 && <Rail title="Em destaque" icon={Star} items={data.featured} />}
            <Rail title="Lançamentos" icon={Sparkles} items={data.launches} empty="Nenhum lançamento no momento." more={<Link to="/?status=Lançamento">Ver todos</Link>} />
            {me && <Rail title="Seus favoritos" icon={Heart} items={data.favorites} empty="Toque no coração de um empreendimento para guardá-lo aqui." more={<Link to="/favoritos">Ver todos</Link>} />}
            {me && data.recent.length > 0 && <Rail title="Vistos recentemente" icon={Clock} items={data.recent} />}
            <Rail title="Últimas atualizações" icon={Clock} items={data.updated} more={<Link to="/?sort=atualizacao">Ver catálogo</Link>} />
          </>
        )}
      </div>
    </main>
  );
}

export function Favorites() {
  const { me } = useSession();
  const { data, loading, error, reload } = useApi(me ? '/me/favorites' : null, [me?.id]);
  useEffect(() => { document.title = 'Favoritos · WeEstate'; }, []);
  if (me === null) return <RequireLogin />;
  return (
    <main className="container page">
      <div className="page-head"><h1>Favoritos</h1></div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <div className="grid"><CardSkeletons /></div> : !data?.length
        ? <Empty title="Nenhum favorito ainda" icon={Heart}>Na página do empreendimento, toque em “Favoritar”.</Empty>
        : <div className="grid">{data.map((d) => <DevCard key={d.id} d={d} />)}</div>}
    </main>
  );
}

export function useCompareList() {
  const [list, setList] = useState(getCompare);
  useEffect(() => { const h = () => setList(getCompare()); window.addEventListener('compare-change', h); return () => window.removeEventListener('compare-change', h); }, []);
  return list;
}

const ROWS = [
  ['Construtora', (d) => d.developer],
  ['Status', (d) => d.status],
  ['Bairro', (d) => [d.neighborhood, d.city].filter(Boolean).join(', ')],
  ['A partir de', (d) => (d.min_price ? money(d.min_price) : 'Sob consulta')],
  ['Valor máximo', (d) => (d.price_max ? money(d.price_max) : '—')],
  ['Metragem', (d) => areaText(d) || '—'],
  ['Dormitórios', (d) => (d.dorms_label ? dormsText(d.dorms_label) : '—')],
  ['Suítes', (d) => d.suites_label || '—'],
  ['Vagas', (d) => (d.parking_label != null ? parkingText(d.parking_label) : '—')],
  ['Entrega', (d) => deliveryText(d) || '—'],
  ['Estágio de obra', (d) => d.construction_stage || '—'],
  ['Programa', (d) => d.housing_program || '—'],
  ['Unidades disponíveis', (d) => (d.units_available ?? '—')],
  ['Faixas de renda', (d) => d.income_bands?.map((b) => b.code).join(', ') || '—'],
  ['Tipologias', (d) => d.typologies?.map((t) => t.name).join(' · ') || '—'],
  ['Lazer', (d) => d.leisure || '—'],
];

export function Compare() {
  const list = useCompareList();
  const [items, setItems] = useState({});
  useEffect(() => { document.title = 'Comparador · WeEstate'; }, []);
  useEffect(() => { list.filter((s) => !items[s]).forEach((s) => api(`/developments/${s}`).then((d) => setItems((x) => ({ ...x, [s]: d })), () => setItems((x) => ({ ...x, [s]: null })))); }, [list]); // eslint-disable-line react-hooks/exhaustive-deps
  const ds = list.map((s) => items[s]).filter(Boolean);
  return (
    <main className="container page">
      <div className="page-head"><h1>Comparador</h1>{list.length > 0 && <button className="btn btn-sm" onClick={clearCompare}>Limpar</button>}</div>
      {!list.length ? <Empty title="Nenhum empreendimento para comparar" icon={Scale}>Na página de um empreendimento, toque em “Comparar”. Até 4 por vez.</Empty> : (
        <div className="table-wrap compare">
          <table className="table">
            <thead><tr><th />{ds.map((d) => <th key={d.slug}><Link to={`/empreendimentos/${d.slug}`}>{d.name}</Link><button className="btn btn-ghost btn-icon btn-sm" aria-label={`Remover ${d.name}`} onClick={() => toggleCompare(d.slug)}><X size={14} /></button></th>)}</tr></thead>
            <tbody>{ROWS.map(([k, fn]) => <tr key={k}><th scope="row">{k}</th>{ds.map((d) => <td key={d.slug}>{fn(d)}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </main>
  );
}

export function MaterialPreview({ m, onClose }) {
  const url = `/api/materials/${m.id}/download?inline=1`;
  const isImg = /^image\//.test(m.mime || '');
  return (
    <Modal title={m.title} onClose={onClose} wide footer={<a className="btn btn-primary" href={`/api/materials/${m.id}/download`}><Download size={15} /> Baixar</a>}>
      {m.external_url ? <p>Material externo: <a href={m.external_url} target="_blank" rel="noreferrer">{m.external_url}</a></p>
        : isImg ? <img src={url} alt={m.title} className="preview-img" />
        : m.mime === 'application/pdf' ? <iframe title={m.title} src={url} className="preview-pdf" />
        : m.mime === 'video/mp4' ? <video src={url} controls className="preview-img" />
        : <p className="muted">Pré-visualização indisponível para este formato. Use “Baixar”.</p>}
    </Modal>
  );
}

export function Materials() {
  const { me } = useSession();
  const [sp, setSp] = useSearchParams();
  const [q, setQ] = useState(sp.get('q') || '');
  const dq = useDebounced(q);
  const cat = sp.get('category') || '';
  const qs = new URLSearchParams({ ...(dq ? { q: dq } : {}), ...(cat ? { category: cat } : {}) }).toString();
  const { data, loading, error, reload } = useApi(me ? `/me/materials?${qs}` : null, [me?.id]);
  const [preview, setPreview] = useState(null);
  useEffect(() => { document.title = 'Materiais comerciais · WeEstate'; }, []);
  useEffect(() => { const id = Number(sp.get('m')); if (id && data?.items) setPreview(data.items.find((x) => x.id === id) || null); }, [data, sp]);
  const groups = useMemo(() => {
    const g = new Map();
    for (const m of data?.items || []) { const k = m.development_name || `${m.developer_name} (geral)`; if (!g.has(k)) g.set(k, []); g.get(k).push(m); }
    return [...g.entries()];
  }, [data]);
  if (me === null) return <RequireLogin />;
  return (
    <main className="container page">
      <div className="page-head"><h1>Materiais comerciais</h1></div>
      <div className="toolbar">
        <input className="input" type="search" placeholder="Buscar material ou empreendimento" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar materiais" />
        <select className="select" style={{ maxWidth: 260 }} value={cat} onChange={(e) => { const n = new URLSearchParams(sp); e.target.value ? n.set('category', e.target.value) : n.delete('category'); setSp(n, { replace: true }); }} aria-label="Categoria">
          <option value="">Todas as categorias</option>
          {Object.entries(data?.categories || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !groups.length ? <Empty title="Nenhum material encontrado" icon={FileText}>Os materiais publicados pelas construtoras autorizadas aparecem aqui.</Empty> : groups.map(([g, list]) => (
        <section key={g} className="mat-group">
          <h2>{g}</h2>
          <ul className="mat-list">{list.map((m) => (
            <li key={m.id}>
              <FileText size={18} />
              <div className="mat-info"><b>{m.title}</b><span className="muted small">{data.categories[m.category]} · {fmtDate(m.published_at || m.updated_at)}{m.size ? ` · ${fmtSize(m.size)}` : ''}{m.version > 1 ? ` · versão ${m.version}` : ''}</span></div>
              <button className="btn btn-sm btn-ghost" onClick={() => setPreview(m)} aria-label={`Visualizar ${m.title}`}><Eye size={15} /></button>
              <a className="btn btn-sm" href={`/api/materials/${m.id}/download`}><Download size={14} /> Baixar</a>
            </li>
          ))}</ul>
        </section>
      ))}
      {preview && <MaterialPreview m={preview} onClose={() => { setPreview(null); if (sp.get('m')) { const n = new URLSearchParams(sp); n.delete('m'); setSp(n, { replace: true }); } }} />}
    </main>
  );
}

export function Profile() {
  const { me, setMe, logout } = useSession();
  const nav = useNavigate();
  const [p, setP] = useState(null);
  const [pw, setPw] = useState({ current: '', password: '' });
  const [del, setDel] = useState('');
  const a = useAction();
  const [confirm, confirmNode] = useConfirm();
  useEffect(() => { document.title = 'Meu perfil · WeEstate'; }, []);
  useEffect(() => { if (me) setP({ name: me.name, phone: me.phone || '', creci: me.creci || '' }); }, [me]);
  if (me === null) return <RequireLogin />;
  if (!me || !p) return <main className="container page"><Loading /></main>;
  return (
    <main className="container narrow page">
      <div className="page-head"><h1>Meu perfil</h1></div>
      {a.msg}
      <section className="panel">
        <h2><UserRound size={16} /> Dados pessoais</h2>
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); a.run(async () => setMe(await api('/me/profile', { method: 'PUT', body: p })), 'Perfil atualizado'); }}>
          <label className="field span-2"><span>Nome completo</span><input className="input" value={p.name} onChange={(e) => setP({ ...p, name: e.target.value })} required /></label>
          <label className="field"><span>E-mail</span><input className="input" value={me.email} disabled /></label>
          <label className="field"><span>WhatsApp</span><input className="input" inputMode="tel" value={p.phone} onChange={(e) => setP({ ...p, phone: e.target.value })} /></label>
          <label className="field"><span>CRECI</span><input className="input" value={p.creci} onChange={(e) => setP({ ...p, creci: e.target.value })} /></label>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn btn-primary" disabled={a.busy}>Salvar</button></div>
        </form>
      </section>
      <section className="panel">
        <h2>Meus vínculos</h2>
        {!me.memberships.length && !me.platform_role ? <p className="muted small">Nenhum vínculo com equipes ainda.</p> : (
          <ul className="simple-list">
            {me.platform_role && <li><b>{me.role_label}</b><span className="muted small">Equipe WeEstate</span></li>}
            {me.memberships.map((m) => <li key={m.id}><b>{m.role_label}</b><span className="muted small">{[m.developer_name, m.organization_name, m.team_name].filter(Boolean).join(' · ')}</span>{m.effective ? <span className="stag t-green">Ativo</span> : <span className="stag t-amber">{m.blocked_reason}</span>}</li>)}
          </ul>
        )}
      </section>
      <section className="panel">
        <h2>Alterar senha</h2>
        <form className="form-grid" onSubmit={(e) => { e.preventDefault(); a.run(async () => { await api('/me/password', { method: 'PUT', body: pw }); setPw({ current: '', password: '' }); }, 'Senha alterada. Outras sessões foram encerradas.'); }}>
          <label className="field"><span>Senha atual</span><input className="input" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} required /></label>
          <label className="field"><span>Nova senha</span><input className="input" type="password" autoComplete="new-password" minLength={8} value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} required /></label>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn" disabled={a.busy}>Alterar senha</button></div>
        </form>
      </section>
      <section className="panel">
        <h2><ShieldCheck size={16} /> Privacidade (LGPD)</h2>
        <p className="muted small">Você pode baixar uma cópia dos seus dados ou excluir sua conta. A exclusão anonimiza seus dados pessoais e encerra seus vínculos.</p>
        <div className="row-gap" style={{ marginTop: 12 }}>
          <a className="btn" href="/api/me/export">Baixar meus dados</a>
          <input className="input" type="password" placeholder="Senha para excluir a conta" style={{ maxWidth: 240 }} value={del} onChange={(e) => setDel(e.target.value)} autoComplete="current-password" aria-label="Senha para excluir a conta" />
          <button className="btn btn-danger" disabled={!del || a.busy} onClick={async () => {
            if (!(await confirm({ title: 'Excluir minha conta', message: 'Seus dados pessoais serão anonimizados e você perderá o acesso a todas as equipes. Esta ação não pode ser desfeita.', confirm: 'Excluir conta', danger: true }))) return;
            const r = await a.run(() => api('/me/delete', { method: 'POST', body: { password: del } }));
            if (r) { await logout(); nav('/'); }
          }}>Excluir minha conta</button>
        </div>
        <p className="small" style={{ marginTop: 10 }}><Link to="/termos">Termos de uso</Link> · <Link to="/privacidade">Política de privacidade</Link></p>
      </section>
      {confirmNode}
    </main>
  );
}
