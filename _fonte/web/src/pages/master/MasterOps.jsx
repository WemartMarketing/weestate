// Painel Master: materiais, assinaturas, financeiro, integrações, relatórios, auditoria e configurações.
import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Search, Upload, Link2, FileArchive, RefreshCw, Download, Eye, FileText, Plug, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../lib/api.js';
import { useLookups } from './Master.jsx';
import { useApi, PageHead, Stat, Empty, Loading, ErrorBox, Modal, useConfirm, useAction, StatusTag, Field, fmtDate, fmtMoney, fmtSize, isoDay, PeriodFilter, BarList } from '../../components/kit.jsx';
import { useDebounced } from '../Misc.jsx';

const SUB_LABEL = { trial: 'Teste', active: 'Ativa', pending: 'Pendente', past_due: 'Inadimplente', suspended: 'Suspensa', canceled: 'Cancelada' };
const MAT_STATUS = { draft: 'Rascunho', published: 'Publicado', archived: 'Arquivado' };

/** Empreendimentos de uma construtora (para vincular materiais). */
function useDevelopmentsOf(devId) {
  const L = useLookups();
  const slug = L.developers?.find((d) => String(d.id) === String(devId))?.slug;
  const { data } = useApi(slug ? `/admin/developments?cons=${encodeURIComponent(slug)}&sort=nome` : null);
  return Array.isArray(data) ? data.map((d) => ({ id: d.id, name: d.name })) : [];
}

// ---------------- Materiais ----------------
export function MasterMaterials() {
  const L = useLookups();
  const [f, setF] = useState({ q: '', developer: '', category: '', status: '', unlinked: false });
  const dq = useDebounced(f.q);
  const qs = new URLSearchParams(Object.entries({ ...f, q: dq, unlinked: f.unlinked ? '1' : '' }).filter(([, v]) => v));
  const { data, loading, error, reload } = useApi(`/master/materials?${qs}`);
  const [up, setUp] = useState(null);
  const [open, setOpen] = useState(null);
  const pendingReview = useMemo(() => (data || []).reduce((n, m) => n + Number(m.pending_extractions || 0), 0), [data]);
  return (
    <>
      <PageHead title="Materiais comerciais" sub="Tabelas, books, plantas e documentos oficiais. Tudo entra como rascunho e só aparece para corretores depois de publicado.">
        <button className="btn btn-primary" onClick={() => setUp({ mode: 'files' })}><Upload size={16} /> Enviar arquivos</button>
        <button className="btn" onClick={() => setUp({ mode: 'zip' })}><FileArchive size={16} /> Importar ZIP</button>
        <button className="btn" onClick={() => setUp({ mode: 'link' })}><Link2 size={16} /> Adicionar link</button>
      </PageHead>
      {pendingReview > 0 && <div className="pending-note">{pendingReview} planilha(s) com dados extraídos aguardando validação. Abra o material para conferir antes de publicar.</div>}
      <div className="toolbar">
        <div className="input-icon"><Search size={15} /><input className="input" type="search" placeholder="Título, arquivo ou empreendimento" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Buscar" /></div>
        <select className="select" style={{ maxWidth: 190 }} value={f.developer} onChange={(e) => setF({ ...f, developer: e.target.value })} aria-label="Construtora"><option value="">Todas as construtoras</option>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select className="select" style={{ maxWidth: 210 }} value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })} aria-label="Categoria"><option value="">Todas as categorias</option>{Object.entries(L.categories || {}).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select" style={{ maxWidth: 160 }} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })} aria-label="Status"><option value="">Todos</option>{Object.entries(MAT_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <label className="check"><input type="checkbox" checked={f.unlinked} onChange={(e) => setF({ ...f, unlinked: e.target.checked })} /> Sem empreendimento</label>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum material" icon={FileText}>Envie arquivos, importe um ZIP ou configure a integração com o SharePoint.</Empty> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Material</th><th>Categoria</th><th>Empreendimento</th><th>Versão</th><th>Status</th><th>Atualizado</th><th /></tr></thead>
          <tbody>{data.map((m) => (
            <tr key={m.id}>
              <td><button className="link-btn strong" onClick={() => setOpen(m.id)}>{m.title}</button><div className="muted small">{m.developer_name} · {m.external_url ? 'link externo' : `${m.original_name || ''} ${fmtSize(m.size)}`}{m.source === 'sharepoint' ? ' · SharePoint' : ''}</div></td>
              <td>{L.categories?.[m.category] || m.category}</td>
              <td>{m.development_name || <span className="muted">—</span>}</td>
              <td>v{m.version || 1}{Number(m.pending_extractions) > 0 && <span className="stag t-amber" style={{ marginLeft: 6 }}>validar</span>}</td>
              <td><StatusTag s={m.status} /></td><td>{fmtDate(m.updated_at, true)}</td>
              <td className="actions-cell"><button className="btn btn-sm" onClick={() => setOpen(m.id)}>Abrir</button></td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {up && <UploadModal mode={up.mode} onClose={() => setUp(null)} onDone={reload} />}
      {open && <MaterialDetail id={open} onClose={() => { setOpen(null); reload(); }} />}
    </>
  );
}

function UploadModal({ mode, onClose, onDone }) {
  const L = useLookups();
  const [dev, setDev] = useState(L.developers?.[0]?.id || '');
  const devs = useDevelopmentsOf(dev);
  const [v, setV] = useState({ development_id: '', category: '', title: '', external_url: '', status: 'draft' });
  const [files, setFiles] = useState([]);
  const [result, setResult] = useState(null);
  const a = useAction();
  const submit = async (e) => {
    e.preventDefault();
    const fd = new FormData();
    fd.append('developer_id', dev);
    if (v.development_id) fd.append('development_id', v.development_id);
    let r;
    if (mode === 'zip') {
      fd.append('file', files[0]);
      r = await a.run(() => api('/master/materials/import-zip', { method: 'POST', form: fd }));
    } else {
      if (v.category) fd.append('category', v.category);
      if (v.title) fd.append('title', v.title);
      fd.append('status', v.status);
      if (mode === 'link') fd.append('external_url', v.external_url);
      else files.forEach((f) => fd.append('files[]', f));
      r = await a.run(() => api('/master/materials', { method: 'POST', form: fd }));
    }
    if (r) { setResult(r); onDone(); }
  };
  const titles = { files: 'Enviar arquivos', zip: 'Importar pacote ZIP', link: 'Adicionar link externo' };
  return (
    <Modal title={titles[mode]} onClose={onClose} wide footer={result ? <button className="btn btn-primary" onClick={onClose}>Concluir</button> : <><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" form="up-form" disabled={a.busy}>{a.busy ? 'Enviando…' : 'Enviar'}</button></>}>
      {a.msg}
      {result ? (
        mode === 'zip' ? (
          <div className="ok-box">
            {result.created} material(is) importado(s) como rascunho{result.skipped ? `, ${result.skipped} ignorado(s) (duplicados ou tipos não permitidos)` : ''}.
            {result.unmatched_folders?.length > 0 && <p className="small">Pastas sem empreendimento correspondente (os arquivos ficaram sem vínculo; ajuste no detalhe): {result.unmatched_folders.join(', ')}</p>}
            {result.errors?.length > 0 && <p className="small">Erros: {result.errors.join('; ')}</p>}
          </div>
        ) : <div className="ok-box">{result.items.filter((i) => !i.skipped).length} material(is) cadastrado(s).{result.items.some((i) => i.skipped) && ` ${result.items.filter((i) => i.skipped).length} ignorado(s): arquivo já cadastrado.`}</div>
      ) : (
        <form id="up-form" className="form-grid" onSubmit={submit}>
          <Field label="Construtora"><select className="select" value={dev} onChange={(e) => { setDev(e.target.value); setV({ ...v, development_id: '' }); }} required>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
          <Field label="Empreendimento" hint={mode === 'zip' ? 'Opcional. Sem escolha, a primeira pasta do ZIP indica o empreendimento.' : 'Opcional: materiais gerais da construtora ficam sem vínculo.'}>
            <select className="select" value={v.development_id} onChange={(e) => setV({ ...v, development_id: e.target.value })}><option value="">{mode === 'zip' ? 'Pelas pastas do ZIP' : 'Sem vínculo'}</option>{devs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          </Field>
          {mode !== 'zip' && <>
            <Field label="Categoria" hint={mode === 'files' ? 'Vazio = sugerida pelo nome do arquivo' : ''}><select className="select" value={v.category} onChange={(e) => setV({ ...v, category: e.target.value })}><option value="">{mode === 'files' ? 'Automática' : 'Documentos'}</option>{Object.entries(L.categories || {}).map(([k, c]) => <option key={k} value={k}>{c}</option>)}</select></Field>
            <Field label="Publicação"><select className="select" value={v.status} onChange={(e) => setV({ ...v, status: e.target.value })}><option value="draft">Rascunho (revisar antes)</option><option value="published">Publicar agora</option></select></Field>
            <Field label="Título" span="all" hint={mode === 'files' ? 'Usado quando é um único arquivo; senão vale o nome de cada arquivo' : ''}><input className="input" value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} required={mode === 'link'} /></Field>
          </>}
          {mode === 'link' && <Field label="Endereço (https://)" span="all"><input className="input" type="url" value={v.external_url} onChange={(e) => setV({ ...v, external_url: e.target.value })} required placeholder="https://" /></Field>}
          {mode !== 'link' && (
            <label className="dropzone span-all">
              <Upload size={22} />
              <b>{files.length ? files.map((f) => f.name).join(', ') : mode === 'zip' ? 'Escolha o arquivo .zip' : 'Escolha os arquivos (PDF, imagens, planilhas, vídeos, documentos)'}</b>
              <small className="muted">{mode === 'zip' ? 'Estrutura sugerida: Empreendimento/Categoria/arquivo.pdf' : 'Arquivos idênticos já cadastrados são ignorados.'}</small>
              <input type="file" hidden multiple={mode === 'files'} accept={mode === 'zip' ? '.zip' : undefined} onChange={(e) => setFiles([...e.target.files])} required />
            </label>
          )}
        </form>
      )}
    </Modal>
  );
}

function MaterialDetail({ id, onClose }) {
  const L = useLookups();
  const { data: m, loading, error, reload } = useApi(`/master/materials/${id}`);
  const devs = useDevelopmentsOf(m?.developer_id);
  const [edit, setEdit] = useState(null);
  const [confirm, confirmNode] = useConfirm();
  const a = useAction();
  useEffect(() => { if (m) setEdit({ title: m.title, description: m.description || '', category: m.category, development_id: m.development_id || '' }); }, [m]);
  const setStatus = async (status) => {
    const pending = m.extractions?.some((e) => e.status === 'pending_review');
    if (status === 'published' && !(await confirm({ title: 'Publicar material?', message: pending ? 'Há dados extraídos ainda não validados. O arquivo ficará visível para os corretores autorizados mesmo assim.' : 'O material ficará visível e disponível para download aos corretores autorizados, que serão notificados.', confirm: 'Publicar' }))) return;
    if (status === 'archived' && !(await confirm({ title: 'Arquivar material?', message: 'Ele deixa de aparecer para os corretores. O histórico e as versões são mantidos.', confirm: 'Arquivar', danger: true }))) return;
    if (await a.run(() => api(`/master/materials/${id}`, { method: 'PUT', body: { status } }), { published: 'Material publicado', draft: 'Material despublicado', archived: 'Material arquivado' }[status])) reload();
  };
  const newVersion = async (file) => {
    const fd = new FormData(); fd.append('file', file);
    if (await a.run(() => api(`/master/materials/${id}/versions`, { method: 'POST', form: fd }), (r) => `Versão ${r.version} enviada`)) reload();
  };
  const review = async (e, status) => { if (await a.run(() => api(`/master/extractions/${e.id}`, { method: 'PUT', body: { status } }), status === 'approved' ? 'Dados validados' : 'Dados rejeitados')) reload(); };
  return (
    <Modal title={m?.title || 'Material'} onClose={onClose} wide>
      <ErrorBox error={error} />{a.msg}
      {loading || !m || !edit ? <Loading /> : (
        <>
          <div className="row-gap" style={{ marginBottom: 14 }}>
            <StatusTag s={m.status} />
            {m.status !== 'published' && <button className="btn btn-sm btn-primary" onClick={() => setStatus('published')}>Publicar</button>}
            {m.status === 'published' && <button className="btn btn-sm" onClick={() => setStatus('draft')}>Despublicar</button>}
            {m.status !== 'archived' && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => setStatus('archived')}>Arquivar</button>}
            {m.external_url ? <a className="btn btn-sm btn-ghost" href={m.external_url} target="_blank" rel="noreferrer"><Link2 size={14} /> Abrir link</a> : <>
              <a className="btn btn-sm btn-ghost" href={`/api/materials/${id}/download?inline=1`} target="_blank" rel="noreferrer"><Eye size={14} /> Visualizar</a>
              <a className="btn btn-sm btn-ghost" href={`/api/materials/${id}/download`}><Download size={14} /> Baixar</a>
              <label className="btn btn-sm btn-ghost"><Upload size={14} /> Nova versão<input type="file" hidden onChange={(e) => e.target.files[0] && newVersion(e.target.files[0])} /></label>
            </>}
          </div>
          <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api(`/master/materials/${id}`, { method: 'PUT', body: { ...edit, development_id: edit.development_id || null } }), 'Dados salvos')) reload(); }}>
            <Field label="Título" span="all"><input className="input" value={edit.title} onChange={(e) => setEdit({ ...edit, title: e.target.value })} required /></Field>
            <Field label="Categoria"><select className="select" value={edit.category} onChange={(e) => setEdit({ ...edit, category: e.target.value })}>{Object.entries(L.categories || {}).map(([k, c]) => <option key={k} value={k}>{c}</option>)}</select></Field>
            <Field label="Empreendimento"><select className="select" value={edit.development_id} onChange={(e) => setEdit({ ...edit, development_id: e.target.value })}><option value="">Sem vínculo (geral da construtora)</option>{devs.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="Descrição" span="all"><textarea className="textarea" rows={2} value={edit.description} onChange={(e) => setEdit({ ...edit, description: e.target.value })} /></Field>
            <div className="span-all"><button className="btn btn-sm" disabled={a.busy}>Salvar dados</button></div>
          </form>
          {m.extractions?.length > 0 && <>
            <h3 className="h3">Dados extraídos (validação obrigatória)</h3>
            {m.extractions.map((e) => <Extraction key={e.id} e={e} onReview={review} />)}
          </>}
          <h3 className="h3">Versões</h3>
          <ul className="simple-list">{m.versions.map((v) => <li key={v.id}><b>v{v.version}</b><span className="muted small">{v.external_url || v.original_name} {fmtSize(v.size)} · {v.created_by_name || 'sincronização'} · {fmtDate(v.created_at, true)}</span>{!v.external_url && <a className="link-btn" href={`/api/materials/${id}/download?version=${v.id}`}>Baixar</a>}</li>)}</ul>
          <h3 className="h3">Histórico</h3>
          {!m.history.length ? <p className="muted small">Sem registros.</p> : <ul className="simple-list">{m.history.map((h, i) => <li key={i}><span>{h.summary}</span><span className="muted small">{h.user_name} · {fmtDate(h.created_at, true)}</span></li>)}</ul>}
        </>
      )}
      {confirmNode}
    </Modal>
  );
}

function Extraction({ e, onReview }) {
  let p = null;
  try { p = e.payload ? JSON.parse(e.payload) : null; } catch { p = null; }
  const sheets = p?.sheets ? Object.entries(p.sheets).map(([name, sh]) => ({ name, total_rows: sh.rows, rows: sh.preview || [] })) : p?.preview ? [{ name: 'CSV', rows: p.preview }] : [];
  return (
    <div className="panel" style={{ padding: 14, marginBottom: 10 }}>
      <div className="row-gap" style={{ justifyContent: 'space-between' }}>
        <span>Versão {e.version} · <StatusTag s={e.status} label={{ pending_review: 'Aguardando validação', approved: 'Validado', rejected: 'Rejeitado', error: 'Erro na leitura' }[e.status]} /></span>
        {e.status === 'pending_review' && <span className="row-gap"><button className="btn btn-sm" onClick={() => onReview(e, 'approved')}><CheckCircle2 size={14} /> Validar</button><button className="btn btn-sm btn-ghost btn-danger" onClick={() => onReview(e, 'rejected')}><XCircle size={14} /> Rejeitar</button></span>}
      </div>
      {e.error && <p className="error-box small">{e.error}</p>}
      {sheets.slice(0, 3).map((s, i) => (
        <div key={i} className="table-wrap" style={{ maxHeight: 260, marginTop: 10 }}>
          <div className="muted small" style={{ padding: '4px 8px' }}>{s.name}{s.total_rows ? ` · ${s.total_rows} linhas (prévia)` : ''}</div>
          <table className="table compact"><tbody>{(s.rows || []).slice(0, 25).map((r, j) => <tr key={j}>{(Array.isArray(r) ? r : Object.values(r)).slice(0, 12).map((c, k) => <td key={k}>{String(c ?? '')}</td>)}</tr>)}</tbody></table>
        </div>
      ))}
      <p className="muted small" style={{ marginTop: 8 }}>A prévia serve para conferência. Nenhum preço ou disponibilidade é alterado no catálogo automaticamente.</p>
    </div>
  );
}

// ---------------- Assinaturas e planos ----------------
const PLAN_BLANK = { name: '', price_monthly: '', price_yearly: '', max_brokers: '', max_managers: '', max_teams: '', all_developers: true, developer_ids: [], features: [], trial_days: 0, rules: '', status: 'active' };
export function MasterSubscriptions() {
  const L = useLookups();
  const plans = useApi('/master/plans');
  const [st, setSt] = useState('');
  const subs = useApi(`/master/subscriptions${st ? `?status=${st}` : ''}`);
  const [edit, setEdit] = useState(null);
  const [sub, setSub] = useState(null);
  const a = useAction();
  const savePlan = async (e) => {
    e.preventDefault();
    const body = { ...edit }; delete body.id; delete body.organizations; delete body.created_at; delete body.updated_at;
    if (await a.run(() => (edit.id ? api(`/master/plans/${edit.id}`, { method: 'PUT', body }) : api('/master/plans', { method: 'POST', body })), 'Plano salvo')) { setEdit(null); plans.reload(); L.reload?.(); }
  };
  return (
    <>
      <PageHead title="Assinaturas" sub="Planos configuráveis e situação de cada organização. Ativação manual; integração com gateway de pagamento pendente.">
        <button className="btn btn-primary" onClick={() => setEdit({ ...PLAN_BLANK })}><Plus size={16} /> Novo plano</button>
      </PageHead>
      {a.msg}
      <section className="panel">
        <h2>Planos</h2>
        <ErrorBox error={plans.error} retry={plans.reload} />
        {plans.loading && !plans.data ? <Loading rows={2} /> : !plans.data?.length ? <Empty title="Nenhum plano cadastrado">Os valores comerciais são definidos aqui, não no código.</Empty> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Plano</th><th>Mensal</th><th>Anual</th><th>Limites</th><th>Teste</th><th className="num">Organizações</th><th>Status</th><th /></tr></thead>
            <tbody>{plans.data.map((p) => <tr key={p.id}><td><b>{p.name}</b><div className="muted small">{p.features.map((f) => L.features?.[f]).filter(Boolean).join(' · ')}</div></td><td>{fmtMoney(p.price_monthly)}</td><td>{fmtMoney(p.price_yearly)}</td><td className="small">{p.max_brokers ?? '∞'} corretores · {p.max_managers ?? '∞'} gerentes · {p.max_teams ?? '∞'} equipes</td><td>{p.trial_days ? `${p.trial_days} dias` : '—'}</td><td className="num">{p.organizations}</td><td><StatusTag s={p.status} label={p.status === 'active' ? 'Ativo' : 'Inativo'} /></td>
              <td className="actions-cell"><button className="btn btn-sm" onClick={() => setEdit({ ...PLAN_BLANK, ...Object.fromEntries(Object.entries(p).map(([k, v]) => [k, v ?? ''])), all_developers: !!Number(p.all_developers) })}>Editar</button></td></tr>)}</tbody></table></div>
        )}
      </section>
      <section className="panel">
        <div className="row-gap" style={{ justifyContent: 'space-between' }}><h2>Assinaturas vigentes</h2>
          <select className="select" style={{ maxWidth: 180 }} value={st} onChange={(e) => setSt(e.target.value)} aria-label="Status"><option value="">Todos os status</option>{Object.entries(SUB_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
        <ErrorBox error={subs.error} retry={subs.reload} />
        {subs.loading && !subs.data ? <Loading rows={3} /> : !subs.data?.length ? <p className="muted small">Nenhuma assinatura.</p> : (
          <div className="table-wrap"><table className="table"><thead><tr><th>Organização</th><th>Plano</th><th>Status</th><th>Valor</th><th>Vigência</th><th /></tr></thead>
            <tbody>{subs.data.map((s) => <tr key={s.id}><td><Link to={`/master/organizacoes?id=${s.organization_id}`}>{s.organization_name}</Link>{s.organization_status !== 'active' && <span className="stag t-red" style={{ marginLeft: 6 }}>org. {s.organization_status === 'suspended' ? 'suspensa' : 'cancelada'}</span>}</td><td>{s.plan_name || '—'}</td><td><StatusTag s={s.status} /></td>
              <td>{fmtMoney(s.amount ?? (s.billing_cycle === 'yearly' ? s.price_yearly : s.price_monthly))}{s.billing_cycle === 'yearly' ? '/ano' : '/mês'}</td><td>{s.status === 'trial' ? `teste até ${fmtDate(s.trial_ends_at)}` : fmtDate(s.current_period_end)}</td>
              <td className="actions-cell"><button className="btn btn-sm" onClick={() => setSub({ id: s.id, status: s.status, current_period_end: s.current_period_end || '', trial_ends_at: s.trial_ends_at || '', amount: s.amount ?? '', notes: s.notes || '' })}>Alterar</button></td></tr>)}</tbody></table></div>
        )}
      </section>
      {edit && (
        <Modal title={edit.id ? `Plano ${edit.name}` : 'Novo plano'} onClose={() => setEdit(null)} wide footer={<><button className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" form="plan-form" disabled={a.busy}>Salvar</button></>}>
          <form id="plan-form" className="form-grid" onSubmit={savePlan}>
            <Field label="Nome do plano" span="2"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required /></Field>
            <Field label="Status"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="active">Ativo</option><option value="inactive">Inativo</option></select></Field>
            <Field label="Valor mensal (R$)"><input className="input" inputMode="decimal" value={edit.price_monthly} onChange={(e) => setEdit({ ...edit, price_monthly: e.target.value })} /></Field>
            <Field label="Valor anual (R$)"><input className="input" inputMode="decimal" value={edit.price_yearly} onChange={(e) => setEdit({ ...edit, price_yearly: e.target.value })} /></Field>
            <Field label="Dias de teste"><input className="input" type="number" min="0" value={edit.trial_days} onChange={(e) => setEdit({ ...edit, trial_days: e.target.value })} /></Field>
            <Field label="Máx. corretores" hint="Vazio = ilimitado"><input className="input" type="number" min="1" value={edit.max_brokers} onChange={(e) => setEdit({ ...edit, max_brokers: e.target.value })} /></Field>
            <Field label="Máx. gerentes"><input className="input" type="number" min="1" value={edit.max_managers} onChange={(e) => setEdit({ ...edit, max_managers: e.target.value })} /></Field>
            <Field label="Máx. equipes"><input className="input" type="number" min="1" value={edit.max_teams} onChange={(e) => setEdit({ ...edit, max_teams: e.target.value })} /></Field>
            <Field label="Recursos incluídos" span="all"><div className="chips">{Object.entries(L.features || {}).map(([k, v]) => { const on = edit.features.includes(k); return <button type="button" key={k} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setEdit({ ...edit, features: on ? edit.features.filter((x) => x !== k) : [...edit.features, k] })}>{v}</button>; })}</div></Field>
            <label className="check span-all"><input type="checkbox" checked={edit.all_developers} onChange={(e) => setEdit({ ...edit, all_developers: e.target.checked })} /> Todas as construtoras</label>
            {!edit.all_developers && <Field label="Construtoras incluídas" span="all"><div className="chips">{L.developers?.map((d) => { const on = edit.developer_ids.map(String).includes(String(d.id)); return <button type="button" key={d.id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on} onClick={() => setEdit({ ...edit, developer_ids: on ? edit.developer_ids.filter((x) => String(x) !== String(d.id)) : [...edit.developer_ids, d.id] })}>{d.name}</button>; })}</div></Field>}
            <Field label="Regras comerciais" span="all"><textarea className="textarea" rows={3} value={edit.rules} onChange={(e) => setEdit({ ...edit, rules: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
      {sub && (
        <Modal title="Alterar assinatura" onClose={() => setSub(null)} footer={<><button className="btn" onClick={() => setSub(null)}>Cancelar</button><button className="btn btn-primary" form="sub2-form">Salvar</button></>}>
          <form id="sub2-form" className="form-grid" onSubmit={async (e) => { e.preventDefault(); const { id, ...body } = sub; if (await a.run(() => api(`/master/subscriptions/${id}`, { method: 'PUT', body }), 'Assinatura atualizada')) { setSub(null); subs.reload(); } }}>
            <Field label="Status"><select className="select" value={sub.status} onChange={(e) => setSub({ ...sub, status: e.target.value })}>{Object.entries(SUB_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
            <Field label="Valor (R$)" hint="Vazio = valor do plano"><input className="input" inputMode="decimal" value={sub.amount} onChange={(e) => setSub({ ...sub, amount: e.target.value })} /></Field>
            <Field label="Vigente até"><input className="input" type="date" value={sub.current_period_end} onChange={(e) => setSub({ ...sub, current_period_end: e.target.value })} /></Field>
            <Field label="Teste até"><input className="input" type="date" value={sub.trial_ends_at} onChange={(e) => setSub({ ...sub, trial_ends_at: e.target.value })} /></Field>
            <Field label="Observações" span="all"><input className="input" value={sub.notes} onChange={(e) => setSub({ ...sub, notes: e.target.value })} /></Field>
          </form>
        </Modal>
      )}
    </>
  );
}

export function MasterFinance() {
  const { data, loading, error, reload } = useApi('/master/finance');
  return (
    <>
      <PageHead title="Financeiro" sub="Receita calculada a partir das assinaturas vigentes" />
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stats">
            <Stat k="Receita recorrente mensal" v={fmtMoney(data.mrr)} />
            <Stat k="Receita anualizada" v={fmtMoney(data.arr)} />
            {data.by_status.map((s) => <Stat key={s.status} k={SUB_LABEL[s.status] || s.status} v={s.n} />)}
          </div>
          <div className="grid-2">
            <section className="panel"><h2>Receita por plano</h2><BarList items={data.by_plan} label={(p) => `${p.plan} (${p.n})`} value={(p) => Math.round(Number(p.mrr))} empty="Sem assinaturas ativas" /></section>
            <section className="panel"><h2>Inadimplentes</h2>{!data.past_due.length ? <p className="muted small">Nenhuma organização inadimplente.</p> : <ul className="simple-list">{data.past_due.map((s) => <li key={s.id}><b>{s.organization_name}</b><span className="muted small">vencida em {fmtDate(s.current_period_end)} · {fmtMoney(s.amount)}</span></li>)}</ul>}</section>
          </div>
          <section className="panel"><h2>Renovações nos próximos 30 dias</h2>
            {!data.renewals.length ? <p className="muted small">Nenhuma renovação próxima.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Organização</th><th>Status</th><th>Vence em</th><th>Valor</th></tr></thead><tbody>{data.renewals.map((s) => <tr key={s.id}><td>{s.organization_name}</td><td><StatusTag s={s.status} /></td><td>{fmtDate(s.status === 'trial' ? s.trial_ends_at : s.current_period_end)}</td><td>{fmtMoney(s.amount)}{s.billing_cycle === 'yearly' ? '/ano' : '/mês'}</td></tr>)}</tbody></table></div>}
          </section>
          <p className="muted small">{data.gateway}</p>
        </>
      )}
    </>
  );
}

// ---------------- Integrações ----------------
const INT_BLANK = { name: '', developer_id: '', config: { tenant_id: '', client_id: '', site_url: '', library: '', folder: '' }, client_secret: '', auto_sync: false, status: 'draft' };
export function MasterIntegrations() {
  const L = useLookups();
  const { data, loading, error, reload } = useApi('/master/integrations');
  const [edit, setEdit] = useState(null);
  const [logs, setLogs] = useState(null);
  const [test, setTest] = useState({});
  const a = useAction();
  const save = async (e) => {
    e.preventDefault();
    const body = { name: edit.name, config: edit.config, auto_sync: edit.auto_sync, status: edit.status, ...(edit.client_secret ? { client_secret: edit.client_secret } : {}), ...(!edit.id ? { developer_id: edit.developer_id } : {}) };
    if (await a.run(() => (edit.id ? api(`/master/integrations/${edit.id}`, { method: 'PUT', body }) : api('/master/integrations', { method: 'POST', body })), 'Integração salva')) { setEdit(null); reload(); }
  };
  const runTest = async (i) => { setTest((t) => ({ ...t, [i.id]: { busy: true } })); try { setTest((t) => ({ ...t, [i.id]: { r: null } })); const r = await api(`/master/integrations/${i.id}/test`, { method: 'POST' }); setTest((t) => ({ ...t, [i.id]: { r } })); } catch (e) { setTest((t) => ({ ...t, [i.id]: { r: { ok: false, error: e.message } } })); } };
  const sync = async (i) => { if (await a.run(() => api(`/master/integrations/${i.id}/sync`, { method: 'POST' }), (r) => `Sincronização concluída: ${r.found} arquivo(s), ${r.new} novo(s), ${r.updated} atualizado(s), ${r.unchanged} sem alteração${r.errors?.length ? `, ${r.errors.length} erro(s)` : ''}${r.pending ? `. Restam ${r.pending} para a próxima execução.` : ''}`)) reload(); };
  return (
    <>
      <PageHead title="Integrações" sub="Sincronização de materiais com o SharePoint/OneDrive das construtoras (Microsoft Graph)">
        <button className="btn btn-primary" onClick={() => setEdit({ ...INT_BLANK, developer_id: L.developers?.find((d) => d.slug === 'vivaz')?.id || L.developers?.[0]?.id || '' })}><Plus size={16} /> Nova integração</button>
      </PageHead>
      {a.msg}
      <div className="hint-box">
        Para conectar, a construtora (ou o TI dela) registra um aplicativo no Microsoft Entra ID com a permissão de aplicativo <b>Sites.Selected</b> (ou Sites.Read.All) e libera o acesso ao site. Informe aqui o ID do locatário, o ID do aplicativo e o segredo. O segredo fica criptografado no servidor e nunca volta para o navegador. Sem essas credenciais, use o envio manual ou a importação de ZIP em Materiais.
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhuma integração configurada" icon={Plug} /> : (
        <div className="invite-list">{data.map((i) => (
          <article key={i.id} className="invite-item">
            <div className="ii-main">
              <div className="ii-title"><b>{i.name}</b><StatusTag s={i.status} label={{ draft: 'Rascunho', active: 'Ativa', paused: 'Pausada' }[i.status]} />{i.auto_sync ? <span className="stag t-blue">Sincronização automática</span> : null}</div>
              <div className="muted small">{i.developer_name} · {i.config.site_url || 'site não informado'}{i.config.library ? ` · ${i.config.library}` : ''}{i.config.folder ? ` / ${i.config.folder}` : ''}</div>
              <div className="muted small">Credenciais: {i.config.tenant_id && i.config.client_id && i.has_secret ? 'informadas' : 'incompletas'} · Última sincronização: {i.last_sync_at ? `${fmtDate(i.last_sync_at, true)} (${i.last_status || ''})` : 'nunca'}</div>
              {i.last_error && <div className="error-box small" style={{ marginTop: 6 }}>{i.last_error}</div>}
              {test[i.id]?.r && (test[i.id].r.ok ? <div className="ok-box small" style={{ marginTop: 6 }}>Conexão OK: site {test[i.id].r.site_name}, biblioteca {test[i.id].r.drive_name}{test[i.id].r.folders?.length ? `. Pastas: ${test[i.id].r.folders.slice(0, 12).map((f) => f.folder + (f.development_id ? '' : ' (sem empreendimento correspondente)')).join(', ')}` : ''}{test[i.id].r.libraries?.length ? `. Bibliotecas disponíveis: ${test[i.id].r.libraries.join(', ')}` : ''}</div> : <div className="error-box small" style={{ marginTop: 6 }}>Falha no teste: {test[i.id].r.error}</div>)}
            </div>
            <div className="ii-actions">
              <button className="btn btn-sm" onClick={() => setEdit({ ...INT_BLANK, ...i, config: { ...INT_BLANK.config, ...i.config }, client_secret: '', auto_sync: !!Number(i.auto_sync) })}>Configurar</button>
              <button className="btn btn-sm" onClick={() => runTest(i)} disabled={test[i.id]?.busy}>Testar conexão</button>
              <button className="btn btn-sm btn-primary" onClick={() => sync(i)} disabled={a.busy}><RefreshCw size={14} /> {a.busy ? 'Sincronizando…' : 'Sincronizar agora'}</button>
              <button className="btn btn-sm btn-ghost" onClick={() => setLogs(i)}>Histórico</button>
            </div>
          </article>
        ))}</div>
      )}
      {edit && (
        <Modal title={edit.id ? `Configurar ${edit.name}` : 'Nova integração SharePoint'} onClose={() => setEdit(null)} wide footer={<><button className="btn" onClick={() => setEdit(null)}>Cancelar</button><button className="btn btn-primary" form="int-form" disabled={a.busy}>Salvar</button></>}>
          {a.msg}
          <form id="int-form" className="form-grid" onSubmit={save} autoComplete="off">
            <Field label="Nome"><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} required placeholder="SharePoint Marketing Vivaz" /></Field>
            <Field label="Construtora"><select className="select" value={edit.developer_id} onChange={(e) => setEdit({ ...edit, developer_id: e.target.value })} disabled={!!edit.id}>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
            <Field label="URL do site SharePoint" span="all" hint="Ex.: https://empresa.sharepoint.com/sites/NomeDoSite"><input className="input" type="url" value={edit.config.site_url} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, site_url: e.target.value } })} /></Field>
            <Field label="Biblioteca" hint="Vazio = biblioteca padrão (Documentos)"><input className="input" value={edit.config.library} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, library: e.target.value } })} /></Field>
            <Field label="Pasta inicial" hint="Vazio = raiz da biblioteca"><input className="input" value={edit.config.folder} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, folder: e.target.value } })} /></Field>
            <Field label="ID do locatário (tenant)"><input className="input" value={edit.config.tenant_id} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, tenant_id: e.target.value } })} /></Field>
            <Field label="ID do aplicativo (client)"><input className="input" value={edit.config.client_id} onChange={(e) => setEdit({ ...edit, config: { ...edit.config, client_id: e.target.value } })} /></Field>
            <Field label="Segredo do aplicativo" span="all" hint={edit.has_secret ? 'Já existe um segredo salvo. Preencha só para substituir.' : 'Fica criptografado no servidor.'}><input className="input" type="password" autoComplete="new-password" value={edit.client_secret} onChange={(e) => setEdit({ ...edit, client_secret: e.target.value })} /></Field>
            <Field label="Status"><select className="select" value={edit.status} onChange={(e) => setEdit({ ...edit, status: e.target.value })}><option value="draft">Rascunho</option><option value="active">Ativa</option><option value="paused">Pausada</option></select></Field>
            <label className="check"><input type="checkbox" checked={edit.auto_sync} onChange={(e) => setEdit({ ...edit, auto_sync: e.target.checked })} /> Sincronizar automaticamente (a cada 6 h, via cron)</label>
          </form>
        </Modal>
      )}
      {logs && <SyncLogs i={logs} onClose={() => setLogs(null)} />}
    </>
  );
}
function SyncLogs({ i, onClose }) {
  const { data, loading, error } = useApi(`/master/integrations/${i.id}/logs`);
  return (
    <Modal title={`Histórico: ${i.name}`} onClose={onClose} wide>
      <ErrorBox error={error} />
      {loading ? <Loading /> : !data?.length ? <p className="muted">Nenhuma sincronização executada.</p> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Início</th><th>Origem</th><th>Status</th><th className="num">Encontrados</th><th className="num">Novos</th><th className="num">Atualizados</th><th>Erros</th></tr></thead>
          <tbody>{data.map((l) => { let st = {}; try { st = JSON.parse(l.stats || '{}') || {}; } catch { st = {}; } const errs = [...(st.errors || []), ...(l.error ? [l.error] : [])]; return <tr key={l.id}><td>{fmtDate(l.started_at, true)}</td><td>{l.trigger_type === 'cron' ? 'Automática' : 'Manual'}</td><td><StatusTag s={l.status} /></td><td className="num">{st.found ?? '—'}</td><td className="num">{st.new ?? '—'}</td><td className="num">{st.updated ?? '—'}</td><td className="small">{errs.length ? errs.slice(0, 3).join('; ') : '—'}</td></tr>; })}</tbody></table></div>
      )}
    </Modal>
  );
}

// ---------------- Relatórios ----------------
export function MasterReports() {
  const L = useLookups();
  const [period, setPeriod] = useState({ from: isoDay(-30), to: isoDay(0) });
  const [dev, setDev] = useState('');
  const [org, setOrg] = useState('');
  const qs = new URLSearchParams({ from: period.from, to: period.to, ...(dev ? { developer: dev } : {}), ...(org ? { org } : {}) });
  const { data, loading, error, reload } = useApi(`/master/reports?${qs}`);
  return (
    <>
      <PageHead title="Relatórios" sub="Uso da plataforma por organização, empreendimento e material">
        <a className="btn" href={`/api/master/reports?${qs}&format=csv`}><Download size={16} /> Exportar CSV</a>
      </PageHead>
      <PeriodFilter value={period} onChange={setPeriod}>
        <select className="select" style={{ maxWidth: 200 }} value={dev} onChange={(e) => setDev(e.target.value)} aria-label="Construtora"><option value="">Todas as construtoras</option>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
        <select className="select" style={{ maxWidth: 220 }} value={org} onChange={(e) => setOrg(e.target.value)} aria-label="Organização"><option value="">Todas as organizações</option>{L.organizations?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
      </PeriodFilter>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : data && (
        <>
          <div className="stats"><Stat k="Usuários ativos" v={data.active_users} /><Stat k="Consultas a empreendimentos" v={data.views} /><Stat k="Downloads de materiais" v={data.downloads} /></div>
          <div className="grid-2">
            <section className="panel"><h2>Empreendimentos mais consultados</h2><BarList items={data.top_developments} label={(d) => d.name} value={(d) => Number(d.views)} to={(d) => `/empreendimentos/${d.slug}`} /></section>
            <section className="panel"><h2>Materiais mais baixados</h2><BarList items={data.top_materials} label={(m) => m.title} value={(m) => Number(m.downloads)} /></section>
          </div>
          <section className="panel"><h2>Por organização</h2>
            {!data.by_org.length ? <p className="muted small">Sem atividade no período.</p> : <div className="table-wrap"><table className="table"><thead><tr><th>Organização</th><th className="num">Usuários</th><th className="num">Consultas</th><th className="num">Downloads</th><th className="num">Eventos</th></tr></thead><tbody>{data.by_org.map((o) => <tr key={o.id}><td>{o.name}</td><td className="num">{o.users}</td><td className="num">{o.views}</td><td className="num">{o.downloads}</td><td className="num">{o.events}</td></tr>)}</tbody></table></div>}
          </section>
        </>
      )}
    </>
  );
}

// ---------------- Auditoria ----------------
const ACTIONS = { create: 'Criação', update: 'Alteração', delete: 'Exclusão', import: 'Importação', login: 'Login', sync: 'Sincronização', support_start: 'Início de suporte', support_end: 'Fim de suporte', publish: 'Publicação' };
export function MasterAudit() {
  const L = useLookups();
  const [f, setF] = useState({ q: '', entity: '', action: '', developer: '', org: '', from: '', to: '', support: false });
  const dq = useDebounced(f.q);
  const qs = new URLSearchParams(Object.entries({ ...f, q: dq, support: f.support ? '1' : '' }).filter(([, v]) => v));
  const { data, loading, error, reload } = useApi(`/master/audit?${qs}`);
  const [open, setOpen] = useState(null);
  return (
    <>
      <PageHead title="Auditoria" sub="Registro de ações administrativas, com usuário, data, IP e acessos em modo suporte">
        <a className="btn" href={`/api/master/audit?${qs}&format=csv&limit=1000`}><Download size={16} /> Exportar CSV</a>
      </PageHead>
      <div className="toolbar">
        <div className="input-icon"><Search size={15} /><input className="input" type="search" placeholder="Usuário ou descrição" value={f.q} onChange={(e) => setF({ ...f, q: e.target.value })} aria-label="Buscar" /></div>
        <select className="select" style={{ maxWidth: 170 }} value={f.action} onChange={(e) => setF({ ...f, action: e.target.value })} aria-label="Ação"><option value="">Todas as ações</option>{Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
        <select className="select" style={{ maxWidth: 190 }} value={f.entity} onChange={(e) => setF({ ...f, entity: e.target.value })} aria-label="Entidade"><option value="">Todas as entidades</option>{['development', 'developer', 'organization', 'membership', 'invitation', 'team', 'material', 'subscription', 'plan', 'integration', 'user', 'settings', 'announcement'].map((x) => <option key={x}>{x}</option>)}</select>
        {L.isSuper && <select className="select" style={{ maxWidth: 190 }} value={f.developer} onChange={(e) => setF({ ...f, developer: e.target.value })} aria-label="Construtora"><option value="">Todas as construtoras</option>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>}
        <select className="select" style={{ maxWidth: 200 }} value={f.org} onChange={(e) => setF({ ...f, org: e.target.value })} aria-label="Organização"><option value="">Todas as organizações</option>{L.organizations?.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select>
        <label className="inline-field">De <input className="input" type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value })} /></label>
        <label className="inline-field">Até <input className="input" type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} /></label>
        <label className="check"><input type="checkbox" checked={f.support} onChange={(e) => setF({ ...f, support: e.target.checked })} /> Só modo suporte</label>
      </div>
      <ErrorBox error={error} retry={reload} />
      {loading && !data ? <Loading /> : !data?.length ? <Empty title="Nenhum registro" /> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Data</th><th>Usuário</th><th>Ação</th><th>Descrição</th><th>IP</th></tr></thead>
          <tbody>{data.map((r) => (
            <tr key={r.id} className={r.impersonator_id ? 'row-support' : ''}>
              <td className="small">{fmtDate(r.created_at, true)}</td><td>{r.user_name}{r.impersonator_id ? <div className="stag t-amber">modo suporte</div> : null}</td>
              <td><span className="stag t-gray">{ACTIONS[r.action] || r.action}</span> <span className="muted small">{r.entity}{r.entity_id ? ` #${r.entity_id}` : ''}</span></td>
              <td>{r.summary}{r.changes && <button className="link-btn small" onClick={() => setOpen(r)}> ver alterações</button>}</td><td className="small muted">{r.ip || '—'}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
      {open && <Modal title="Alterações" onClose={() => setOpen(null)}><pre className="code-block">{(() => { try { return JSON.stringify(JSON.parse(open.changes), null, 2); } catch { return open.changes; } })()}</pre></Modal>}
    </>
  );
}

// ---------------- Configurações ----------------
export function MasterSettings() {
  const L = useLookups();
  const { data, loading, error, reload } = useApi('/master/settings');
  const [v, setV] = useState(null);
  const [ann, setAnn] = useState({ title: '', body: '', link: '', audience: 'all', target_id: '' });
  const a = useAction();
  const b = useAction();
  useEffect(() => { if (data) setV({ legal_terms_text: data.legal_terms_text || '', legal_privacy_text: data.legal_privacy_text || '', support_email: data.support_email || '', support_whatsapp: data.support_whatsapp || '', default_developer_id: data.default_developer_id || '' }); }, [data]);
  return (
    <>
      <PageHead title="Configurações" sub="Textos legais, suporte, comunicados e estado técnico da instalação" />
      <ErrorBox error={error} retry={reload} />
      {loading || !v ? <Loading /> : (
        <>
          <section className="panel">
            <h2>Geral e textos legais</h2>
            {a.msg}
            <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await a.run(() => api('/master/settings', { method: 'PUT', body: v }), (r) => (r.changed.length ? 'Configurações salvas' : 'Nada mudou')))reload(); }}>
              <Field label="E-mail de suporte"><input className="input" type="email" value={v.support_email} onChange={(e) => setV({ ...v, support_email: e.target.value })} /></Field>
              <Field label="WhatsApp de suporte"><input className="input" value={v.support_whatsapp} onChange={(e) => setV({ ...v, support_whatsapp: e.target.value })} /></Field>
              <Field label="Construtora padrão" hint="Recebe empreendimentos novos sem construtora definida"><select className="select" value={v.default_developer_id} onChange={(e) => setV({ ...v, default_developer_id: e.target.value })}>{L.developers?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></Field>
              <Field label={`Termos de uso (versão ${data.legal_terms_version || 0})`} span="all" hint="Texto aceito no cadastro. Cada alteração gera uma nova versão. Deve ser revisado pelo jurídico da WeEstate."><textarea className="textarea" rows={8} value={v.legal_terms_text} onChange={(e) => setV({ ...v, legal_terms_text: e.target.value })} /></Field>
              <Field label={`Política de privacidade (versão ${data.legal_privacy_version || 0})`} span="all"><textarea className="textarea" rows={8} value={v.legal_privacy_text} onChange={(e) => setV({ ...v, legal_privacy_text: e.target.value })} /></Field>
              <div className="span-all row-gap"><button className="btn btn-primary" disabled={a.busy}>Salvar</button><Link className="btn btn-ghost" to="/termos" target="_blank">Ver termos</Link><Link className="btn btn-ghost" to="/privacidade" target="_blank">Ver privacidade</Link></div>
            </form>
          </section>
          <section className="panel">
            <h2>Enviar comunicado</h2>
            {b.msg}
            <form className="form-grid" onSubmit={async (e) => { e.preventDefault(); if (await b.run(() => api('/master/announcements', { method: 'POST', body: ann }), (r) => `Comunicado enviado para ${r.sent} usuário(s)`)) setAnn({ ...ann, title: '', body: '', link: '' }); }}>
              <Field label="Público"><select className="select" value={ann.audience} onChange={(e) => setAnn({ ...ann, audience: e.target.value, target_id: '' })}><option value="all">Todos os usuários</option><option value="developer">Usuários de uma construtora</option><option value="organization">Uma organização</option></select></Field>
              {ann.audience !== 'all' && <Field label={ann.audience === 'developer' ? 'Construtora' : 'Organização'}><select className="select" value={ann.target_id} onChange={(e) => setAnn({ ...ann, target_id: e.target.value })} required><option value="">Escolha</option>{(ann.audience === 'developer' ? L.developers : L.organizations)?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></Field>}
              <Field label="Título" span="all"><input className="input" value={ann.title} onChange={(e) => setAnn({ ...ann, title: e.target.value })} required /></Field>
              <Field label="Mensagem" span="all"><textarea className="textarea" rows={3} value={ann.body} onChange={(e) => setAnn({ ...ann, body: e.target.value })} /></Field>
              <Field label="Link (opcional)" span="all" hint="Caminho interno, ex.: /materiais"><input className="input" value={ann.link} onChange={(e) => setAnn({ ...ann, link: e.target.value })} /></Field>
              <div className="span-all"><button className="btn btn-primary" disabled={b.busy}>Enviar comunicado</button></div>
            </form>
          </section>
          <section className="panel">
            <h2>Equipe WeEstate</h2>
            <p className="muted small">Contas da plataforma (Master, operadores e consulta) são geridas em <Link to="/admin/usuarios">Usuários e permissões</Link>.</p>
          </section>
          <div className="grid-2">
            <section className="panel">
              <h2>Instalação</h2>
              <dl className="kv">
                <dt>Endereço</dt><dd>{data.env.app_url}</dd>
                <dt>APP_KEY</dt><dd>{data.env.app_key ? 'configurada' : <span className="tone-amber">ausente (usando chave derivada)</span>}</dd>
                <dt>CRON_KEY</dt><dd>{data.env.cron_key ? 'configurada' : <span className="tone-amber">ausente (o cron usa a INSTALL_KEY)</span>}</dd>
                <dt>Pasta de materiais</dt><dd>{data.env.materials_dir_writable ? 'gravável' : <span className="tone-red">sem permissão de escrita</span>}</dd>
                <dt>ZipArchive</dt><dd>{data.env.zip ? 'disponível' : <span className="tone-red">indisponível</span>}</dd>
                <dt>cURL</dt><dd>{data.env.curl ? 'disponível' : <span className="tone-red">indisponível</span>}</dd>
                <dt>OpenSSL</dt><dd>{data.env.openssl ? 'disponível' : <span className="tone-red">indisponível</span>}</dd>
              </dl>
            </section>
            <section className="panel">
              <h2>Migrações e backups</h2>
              <ul className="simple-list">{data.migrations.map((m) => <li key={m.version}><b>{m.version}</b><span className="muted small">{fmtDate(m.applied_at, true)}</span></li>)}</ul>
              <p className="muted small">{data.backups.length} backup(s) automático(s) em _backups (último: {data.backups[0] ? `${fmtDate(data.backups[0].at, true)}, ${fmtSize(data.backups[0].size)}` : 'nenhum'}). Para desfazer uma migração use instalar.php ou <code>php _app/cli.php rollback</code>.</p>
            </section>
          </div>
        </>
      )}
    </>
  );
}
