import { useEffect, useState, useCallback } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ExternalLink, Trash2, Plus, Upload, FileText, Save } from 'lucide-react';
import { api } from '../../lib/api.js';
import { money, UNIT_STATUS, dateBR } from '../../lib/format.js';
import { Toast } from '../../components/ui.jsx';
import { useAuth } from './AdminLayout.jsx';
import Audit from './Audit.jsx';

const STATUSES = ['Novidade', 'Lançamento', 'Lançado', 'Em Obras', 'Entregue', 'Esgotado'];
const REGIONS = ['ZL', 'ZN', 'ZO', 'ZS', 'Centro', 'Grande SP'];
const BANDS = ['FAIXA1', 'HIS1', 'HIS2', 'HMP', 'R2V', 'SFH'];
const MEDIA_KINDS = [['foto', 'Foto'], ['perspectiva', 'Perspectiva'], ['planta', 'Planta'], ['tabela', 'Tabela de preços'], ['documento', 'Documento'], ['link', 'Link'], ['video', 'Vídeo']];

const EMPTY = { name: '', status: 'Lançamento', region: 'ZL', address: '', neighborhood: '', city: 'São Paulo', developer: '', published: 1, income_bands: [] };

function F({ label, children, hint, span }) {
  return <label className={`field ${span || ''}`}><span>{label}</span>{children}{hint && <small>{hint}</small>}</label>;
}

function DataForm({ d, setD, readOnly }) {
  const set = (k) => (e) => setD({ ...d, [k]: e.target.type === 'checkbox' ? (e.target.checked ? 1 : 0) : e.target.value });
  const bandOf = (c) => d.income_bands?.find((b) => b.code === c);
  const toggleBand = (c) => setD({ ...d, income_bands: bandOf(c) ? d.income_bands.filter((b) => b.code !== c) : [...(d.income_bands || []), { code: c, income_limit: null }] });
  const setLimit = (c, v) => setD({ ...d, income_bands: d.income_bands.map((b) => (b.code === c ? { ...b, income_limit: v === '' ? null : Number(v) } : b)) });
  return (
    <fieldset disabled={readOnly} style={{ border: 0, padding: 0, margin: 0, display: 'grid', gap: 16 }}>
      <div className="panel">
        <h2>Identificação</h2>
        <div className="form-grid">
          <F label="Nome" span="span-2"><input className="input" value={d.name || ''} onChange={set('name')} required /></F>
          <F label="Incorporadora"><input className="input" value={d.developer || ''} onChange={set('developer')} /></F>
          <F label="Status"><select className="select" value={d.status || ''} onChange={set('status')}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select></F>
          <F label="Região"><select className="select" value={d.region || ''} onChange={set('region')}>{REGIONS.map((s) => <option key={s}>{s}</option>)}</select></F>
          <F label="Endereço" span="span-2"><input className="input" value={d.address || ''} onChange={set('address')} /></F>
          <F label="Bairro"><input className="input" value={d.neighborhood || ''} onChange={set('neighborhood')} /></F>
          <F label="Cidade"><input className="input" value={d.city || ''} onChange={set('city')} /></F>
          <F label="Latitude"><input className="input" value={d.lat ?? ''} onChange={set('lat')} inputMode="decimal" /></F>
          <F label="Longitude"><input className="input" value={d.lng ?? ''} onChange={set('lng')} inputMode="decimal" /></F>
          <label className="check span-all"><input type="checkbox" checked={!!d.published} onChange={set('published')} /> Publicado no site</label>
        </div>
      </div>
      <div className="panel">
        <h2>Produto</h2>
        <div className="form-grid">
          <F label="Área (m²)" hint="Ex.: 26-35m²"><input className="input" value={d.area_label || ''} onChange={(e) => setD({ ...d, area_label: e.target.value, area_min: null, area_max: null })} /></F>
          <F label="Dormitórios" hint="Ex.: 1-2"><input className="input" value={d.dorms_label || ''} onChange={(e) => setD({ ...d, dorms_label: e.target.value, dorms_min: null, dorms_max: null })} /></F>
          <F label="Vagas" hint="Ex.: 0-1"><input className="input" value={d.parking_label ?? ''} onChange={(e) => setD({ ...d, parking_label: e.target.value, parking_min: null, parking_max: null })} /></F>
          <F label="Área externa"><select className="select" value={d.outdoor_area || ''} onChange={set('outdoor_area')}><option value="">—</option><option>Varanda</option><option>Sacada</option></select></F>
          <F label="Entrega" hint="Ex.: dez./27"><input className="input" value={d.delivery_label || ''} onChange={(e) => setD({ ...d, delivery_label: e.target.value, delivery_date: null })} /></F>
          <F label="Foto de capa (URL)" span="span-2" hint="Ou envie fotos na aba Mídia"><input className="input" value={d.cover_url || ''} onChange={set('cover_url')} /></F>
          <F label="Descrição" span="span-all"><textarea className="textarea" value={d.description || ''} onChange={set('description')} /></F>
        </div>
      </div>
      <div className="panel">
        <h2>Valores e disponibilidade</h2>
        <div className="form-grid">
          <F label="Valor mínimo (R$)"><input className="input tnum" type="number" step="0.01" value={d.min_price ?? ''} onChange={set('min_price')} /></F>
          <F label="Unidades disponíveis"><input className="input" type="number" value={d.units_available ?? ''} onChange={set('units_available')} /></F>
          <F label="Atualizado na fonte em"><input className="input" type="date" value={d.source_updated_at || ''} onChange={set('source_updated_at')} /></F>
          <F label="Link Tabela/Book" span="span-2"><input className="input" value={d.book_url || ''} onChange={set('book_url')} /></F>
        </div>
        <h2 style={{ marginTop: 20 }}>Faixas de renda</h2>
        <div className="form-grid">
          {BANDS.map((c) => (
            <div key={c} className="field">
              <label className="check"><input type="checkbox" checked={!!bandOf(c)} onChange={() => toggleBand(c)} /> <strong>{c}</strong></label>
              {bandOf(c) && <input className="input" type="number" placeholder="Teto de renda (R$)" value={bandOf(c).income_limit ?? ''} onChange={(e) => setLimit(c, e.target.value)} />}
            </div>
          ))}
        </div>
      </div>
      <div className="panel">
        <h2>Informações comerciais</h2>
        <div className="form-grid">
          <F label="Condições comerciais" span="span-all"><textarea className="textarea" value={d.commercial_conditions || ''} onChange={set('commercial_conditions')} placeholder="Entrada, parcelas, fluxo de pagamento, comissão… (somente o que constar na tabela oficial)" /></F>
          <F label="Promoção vigente" span="span-all"><textarea className="textarea" style={{ minHeight: 70 }} value={d.promotion || ''} onChange={set('promotion')} /></F>
        </div>
      </div>
    </fieldset>
  );
}

function Typologies({ dev, reload, readOnly }) {
  const [n, setN] = useState({ name: '' });
  const add = async (e) => { e.preventDefault(); await api(`/admin/developments/${dev.id}/typologies`, { method: 'POST', body: n }); setN({ name: '' }); reload(); };
  const del = async (id) => { if (confirm('Excluir tipologia?')) { await api(`/admin/typologies/${id}`, { method: 'DELETE' }); reload(); } };
  const s = (k) => (e) => setN({ ...n, [k]: e.target.value });
  return (
    <div className="panel">
      <h2>Tipologias</h2>
      {dev.typologies.length > 0 && (
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table className="table">
            <thead><tr><th>Nome</th><th className="num">Área</th><th className="num">Dorms</th><th className="num">Suítes</th><th className="num">Vagas</th><th className="num">A partir de</th><th>Planta</th><th /></tr></thead>
            <tbody>{dev.typologies.map((t) => (
              <tr key={t.id}><td>{t.name}</td><td className="num">{t.area ?? '—'}</td><td className="num">{t.dorms ?? '—'}</td><td className="num">{t.suites ?? '—'}</td><td className="num">{t.parking ?? '—'}</td><td className="num">{money(t.price_from) || '—'}</td>
                <td>{t.floorplan_url ? <a href={t.floorplan_url} target="_blank" rel="noreferrer"><ExternalLink size={14} /></a> : '—'}</td>
                <td>{!readOnly && <button className="btn btn-sm btn-ghost btn-danger" onClick={() => del(t.id)}><Trash2 size={14} /></button>}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {!readOnly && (
        <form className="form-grid" onSubmit={add}>
          <F label="Nome"><input className="input" value={n.name} onChange={s('name')} required placeholder="Ex.: 2 dorms com varanda" /></F>
          <F label="Área (m²)"><input className="input" type="number" step="0.01" value={n.area || ''} onChange={s('area')} /></F>
          <F label="Dorms"><input className="input" type="number" value={n.dorms || ''} onChange={s('dorms')} /></F>
          <F label="Suítes"><input className="input" type="number" value={n.suites || ''} onChange={s('suites')} /></F>
          <F label="Vagas"><input className="input" type="number" value={n.parking || ''} onChange={s('parking')} /></F>
          <F label="A partir de (R$)"><input className="input" type="number" step="0.01" value={n.price_from || ''} onChange={s('price_from')} /></F>
          <F label="URL da planta" span="span-2"><input className="input" value={n.floorplan_url || ''} onChange={s('floorplan_url')} /></F>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn btn-primary"><Plus size={16} /> Adicionar</button></div>
        </form>
      )}
    </div>
  );
}

function Units({ dev, reload, readOnly }) {
  const [n, setN] = useState({ number: '', tower: '', status: 'disponivel' });
  const [sel, setSel] = useState([]);
  const [pct, setPct] = useState('');
  const [err, setErr] = useState('');
  const s = (k) => (e) => setN({ ...n, [k]: e.target.value });
  const add = async (e) => {
    e.preventDefault(); setErr('');
    try { await api(`/admin/developments/${dev.id}/units`, { method: 'POST', body: n }); setN({ number: '', tower: n.tower, status: 'disponivel' }); reload(); } catch (x) { setErr(x.message); }
  };
  const patch = async (u, body) => { await api(`/admin/units/${u.id}`, { method: 'PUT', body }); reload(); };
  const bulk = async (body) => { await api(`/admin/developments/${dev.id}/units/bulk`, { method: 'POST', body: { ids: sel, ...body } }); setSel([]); setPct(''); reload(); };
  const tog = (id) => setSel(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  return (
    <div className="panel">
      <h2>Espelho de unidades e preços</h2>
      <p className="muted" style={{ fontSize: 13.5, marginBottom: 14 }}>Cadastre unidade a unidade aqui ou importe a aba “unidades” de uma planilha. Status e preços aparecem na aba “Disponibilidade e valores” do site.</p>
      {sel.length > 0 && !readOnly && (
        <div className="toolbar" style={{ background: 'var(--bg-soft)', padding: 10, borderRadius: 10 }}>
          <strong style={{ fontSize: 13.5 }}>{sel.length} selecionada(s)</strong>
          {Object.entries(UNIT_STATUS).map(([k, v]) => <button key={k} className="btn btn-sm" onClick={() => bulk({ status: k })}>Marcar {v.label.toLowerCase()}</button>)}
          <input className="input" style={{ width: 110, height: 32 }} type="number" step="0.01" placeholder="Reajuste %" value={pct} onChange={(e) => setPct(e.target.value)} />
          <button className="btn btn-sm" disabled={!pct} onClick={() => bulk({ adjustPercent: Number(pct) })}>Aplicar reajuste</button>
        </div>
      )}
      {dev.units.length > 0 && (
        <div className="table-wrap" style={{ marginBottom: 16 }}>
          <table className="table">
            <thead><tr><th><input type="checkbox" aria-label="Selecionar todas" checked={sel.length === dev.units.length} onChange={(e) => setSel(e.target.checked ? dev.units.map((u) => u.id) : [])} /></th><th>Torre</th><th>Unidade</th><th>Andar</th><th className="num">Área</th><th>Faixa</th><th className="num">Valor</th><th>Status</th><th /></tr></thead>
            <tbody>{dev.units.map((u) => (
              <tr key={u.id}>
                <td><input type="checkbox" checked={sel.includes(u.id)} onChange={() => tog(u.id)} /></td>
                <td>{u.tower || '—'}</td><td><strong>{u.number}</strong></td><td>{u.floor || '—'}</td><td className="num">{u.area ?? '—'}</td><td>{u.income_band || '—'}</td>
                <td className="num">{readOnly ? money(u.price, true) : <input className="input tnum" style={{ width: 130, height: 32, textAlign: 'right' }} type="number" step="0.01" defaultValue={u.price ?? ''} onBlur={(e) => String(e.target.value) !== String(u.price ?? '') && patch(u, { price: e.target.value === '' ? null : Number(e.target.value) })} />}</td>
                <td>{readOnly ? UNIT_STATUS[u.status]?.label : (
                  <select className="select" style={{ height: 32, width: 130 }} value={u.status} onChange={(e) => patch(u, { status: e.target.value })}>
                    {Object.entries(UNIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                  </select>
                )}</td>
                <td>{!readOnly && <button className="btn btn-sm btn-ghost btn-danger" aria-label="Excluir" onClick={async () => { if (confirm('Excluir unidade?')) { await api(`/admin/units/${u.id}`, { method: 'DELETE' }); reload(); } }}><Trash2 size={14} /></button>}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
      {err && <div className="error-box" style={{ marginBottom: 12 }}>{err}</div>}
      {!readOnly && (
        <form className="form-grid" onSubmit={add}>
          <F label="Torre"><input className="input" value={n.tower} onChange={s('tower')} /></F>
          <F label="Unidade"><input className="input" value={n.number} onChange={s('number')} required /></F>
          <F label="Andar"><input className="input" value={n.floor || ''} onChange={s('floor')} /></F>
          <F label="Área (m²)"><input className="input" type="number" step="0.01" value={n.area || ''} onChange={s('area')} /></F>
          <F label="Dorms"><input className="input" type="number" value={n.dorms || ''} onChange={s('dorms')} /></F>
          <F label="Vagas"><input className="input" type="number" value={n.parking || ''} onChange={s('parking')} /></F>
          <F label="Valor (R$)"><input className="input" type="number" step="0.01" value={n.price || ''} onChange={s('price')} /></F>
          <F label="Faixa"><select className="select" value={n.income_band || ''} onChange={s('income_band')}><option value="">—</option>{BANDS.map((b) => <option key={b}>{b}</option>)}</select></F>
          <F label="Status"><select className="select" value={n.status} onChange={s('status')}>{Object.entries(UNIT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</select></F>
          <div className="field" style={{ alignSelf: 'end' }}><button className="btn btn-primary"><Plus size={16} /> Adicionar unidade</button></div>
        </form>
      )}
    </div>
  );
}

function Media({ dev, reload, readOnly }) {
  const [kind, setKind] = useState('foto');
  const [url, setUrl] = useState('');
  const [title, setTitle] = useState('');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const send = async (files) => {
    setBusy(true); setErr('');
    const fd = new FormData();
    fd.append('kind', kind);
    if (title) fd.append('title', title);
    for (const f of files || []) fd.append('files[]', f);
    if (!files && url) fd.append('url', url);
    try { await api(`/admin/developments/${dev.id}/media`, { method: 'POST', form: fd }); setUrl(''); setTitle(''); reload(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const isImg = (u) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(u);
  return (
    <div className="panel">
      <h2>Fotos, plantas e documentos</h2>
      {!readOnly && (
        <>
          <div className="form-grid" style={{ marginBottom: 12 }}>
            <F label="Tipo"><select className="select" value={kind} onChange={(e) => setKind(e.target.value)}>{MEDIA_KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
            <F label="Título (opcional)"><input className="input" value={title} onChange={(e) => setTitle(e.target.value)} /></F>
            <F label="Ou adicionar por URL" span="span-2"><div style={{ display: 'flex', gap: 8 }}><input className="input" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" /><button type="button" className="btn" disabled={!url || busy} onClick={() => send(null)}>Adicionar</button></div></F>
          </div>
          <label className={`dropzone ${over ? 'over' : ''}`} style={{ display: 'block', cursor: 'pointer', marginBottom: 16 }}
            onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
            onDrop={(e) => { e.preventDefault(); setOver(false); send(e.dataTransfer.files); }}>
            <Upload size={22} style={{ margin: '0 auto 6px' }} />
            <div><strong style={{ color: 'var(--ink)' }}>{busy ? 'Enviando…' : 'Arraste arquivos ou clique para enviar'}</strong></div>
            <div style={{ fontSize: 12.5 }}>JPG, PNG, WEBP, PDF, DOCX, XLSX, PPTX, MP4 · até 50 MB · somente materiais com autorização de uso</div>
            <input type="file" multiple hidden onChange={(e) => send(e.target.files)} />
          </label>
          {err && <div className="error-box" style={{ marginBottom: 12 }}>{err}</div>}
        </>
      )}
      {dev.media.length ? (
        <div className="thumbs">
          {dev.media.map((m) => (
            <div key={m.id} className="thumb">
              <div className="im">{isImg(m.url) ? <img src={m.url} alt={m.title} loading="lazy" /> : <FileText size={26} />}</div>
              <div className="cap">
                <span title={m.title}><a href={m.url} target="_blank" rel="noreferrer">{m.title}</a><br /><small className="muted">{MEDIA_KINDS.find((k) => k[0] === m.kind)?.[1] || m.kind}</small></span>
                {!readOnly && <button className="btn btn-sm btn-ghost btn-danger btn-icon" aria-label="Remover" onClick={async () => { if (confirm('Remover arquivo?')) { await api(`/admin/media/${m.id}`, { method: 'DELETE' }); reload(); } }}><Trash2 size={14} /></button>}
              </div>
            </div>
          ))}
        </div>
      ) : <p className="muted" style={{ fontSize: 14 }}>Nenhum arquivo.</p>}
    </div>
  );
}

export default function DevEdit() {
  const { id } = useParams();
  const isNew = id === 'novo';
  const nav = useNavigate();
  const { can } = useAuth();
  const readOnly = !can('write');
  const [dev, setDev] = useState(isNew ? null : undefined);
  const [form, setForm] = useState(EMPTY);
  const [tab, setTab] = useState('dados');
  const [toast, setToast] = useState('');
  const [err, setErr] = useState('');

  const reload = useCallback(() => api(`/admin/developments/${id}`).then((d) => { setDev(d); setForm(d); }), [id]);
  useEffect(() => { if (!isNew) reload(); }, [isNew, reload]);

  const save = async (e) => {
    e?.preventDefault();
    setErr('');
    const body = { ...form };
    for (const k of ['min_price', 'units_available', 'lat', 'lng']) body[k] = body[k] === '' || body[k] == null ? null : Number(body[k]);
    for (const k of ['id', 'slug', 'typologies', 'units', 'media', 'created_at', 'updated_at', 'source', 'source_key']) delete body[k];
    try {
      if (isNew) {
        const d = await api('/admin/developments', { method: 'POST', body });
        nav(`/admin/empreendimentos/${d.id}`, { replace: true });
      } else {
        const d = await api(`/admin/developments/${id}`, { method: 'PUT', body });
        setDev(d); setForm(d); setToast('Alterações salvas');
      }
    } catch (x) { setErr(x.message); }
  };
  const remove = async () => {
    if (!confirm(`Excluir "${dev.name}" definitivamente? Unidades, tipologias e arquivos vinculados também serão removidos.`)) return;
    await api(`/admin/developments/${id}`, { method: 'DELETE' });
    nav('/admin/empreendimentos');
  };

  if (dev === undefined) return <div className="sk" style={{ height: 300 }} />;
  return (
    <div>
      <div className="admin-top">
        <div>
          <Link to="/admin/empreendimentos" className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13.5, marginBottom: 6 }}><ArrowLeft size={15} /> Empreendimentos</Link>
          <h1>{isNew ? 'Novo empreendimento' : dev.name}</h1>
          {!isNew && <p>{dev.source === 'tabelao' ? 'Sincronizado do Tabelão Online — campos da fonte são atualizados a cada sincronização; descrição, condições, fotos e coordenadas são preservados.' : 'Cadastro manual'} · Alterado em {dateBR(dev.updated_at, true)}</p>}
        </div>
        <div className="toolbar" style={{ margin: 0 }}>
          {!isNew && <a className="btn" href={`/empreendimentos/${dev.slug}`} target="_blank" rel="noreferrer"><ExternalLink size={16} /> Ver no site</a>}
          {!isNew && can('write') && <button type="button" className="btn btn-danger" onClick={remove}><Trash2 size={16} /> Excluir</button>}
          {!readOnly && (isNew || tab === 'dados') && <button type="button" className="btn btn-primary" onClick={save}><Save size={16} /> Salvar</button>}
        </div>
      </div>
      {err && <div className="error-box" style={{ marginBottom: 14 }}>{err}</div>}
      {!isNew && (
        <div className="subtabs">
          {[['dados', 'Dados e valores'], ['tipologias', `Tipologias (${dev.typologies.length})`], ['unidades', `Unidades (${dev.units.length})`], ['midia', `Mídia e documentos (${dev.media.length})`], ['historico', 'Histórico']].map(([k, l]) => (
            <button type="button" key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>
          ))}
        </div>
      )}
      {(isNew || tab === 'dados') && <form onSubmit={save}><DataForm d={form} setD={setForm} readOnly={readOnly} /></form>}
      {!isNew && tab === 'tipologias' && <Typologies dev={dev} reload={reload} readOnly={readOnly} />}
      {!isNew && tab === 'unidades' && <Units dev={dev} reload={reload} readOnly={readOnly} />}
      {!isNew && tab === 'midia' && <Media dev={dev} reload={reload} readOnly={readOnly} />}
      {!isNew && tab === 'historico' && <div className="panel"><Audit entityId={dev.id} /></div>}
      <Toast msg={toast} onDone={() => setToast('')} />
    </div>
  );
}
