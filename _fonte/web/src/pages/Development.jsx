import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  ChevronRight, MapPin, Ruler, BedDouble, Car, Trees, CalendarClock, Building2, FolderOpen, Share2, Info, Images,
  FileText, Link2, Video, Download, ExternalLink, X, ChevronLeft, LayoutTemplate, Clock, Wallet, LayoutDashboard, Map as MapIcon, Megaphone,
} from 'lucide-react';
import { api } from '../lib/api.js';
import { Heart, Scale, Eye, Lock, PlayCircle, View } from 'lucide-react';
import { useSession } from '../lib/session.jsx';
import { toggleCompare } from '../lib/compare.js';
import { useCompareList, MaterialPreview } from './Broker.jsx';
import { fmtDate, fmtSize } from '../components/kit.jsx';
import { LockedPanel, LockedPrice } from '../components/Locked.jsx';
import { Photo, StatusBadge, Toast, Skeleton } from '../components/ui.jsx';
import {
  money, areaText, dormsText, parkingText, deliveryText, dateBR, incomeLimit, REGION_NAMES, UNIT_STATUS, BAND_INFO,
} from '../lib/format.js';

const MapView = lazy(() => import('../components/MapView.jsx'));

const isImg = (u) => /\.(jpe?g|png|webp|gif|avif)(\?|$)/i.test(u) || /^\/uploads\/.+\.(jpe?g|png|webp|gif|avif)$/i.test(u);

function mapsUrl(d) {
  if (d.lat && d.lng) return `https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lng}`;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${d.address}, ${d.city || 'São Paulo'}`)}`;
}

function Lightbox({ items, index, onClose }) {
  const [i, setI] = useState(index);
  useEffect(() => {
    const k = (e) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') setI((x) => (x + 1) % items.length);
      if (e.key === 'ArrowLeft') setI((x) => (x - 1 + items.length) % items.length);
    };
    window.addEventListener('keydown', k);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', k); document.body.style.overflow = ''; };
  }, [items.length, onClose]);
  const m = items[i];
  return (
    <div className="lightbox" role="dialog" aria-modal="true" aria-label="Galeria">
      <header>
        <span>{i + 1} / {items.length} · {m.title}</span>
        <button className="btn btn-sm" onClick={onClose}><X size={16} /> Fechar</button>
      </header>
      <div className="stage">
        <img src={m.url} alt={m.title || ''} />
        {items.length > 1 && (
          <>
            <button className="nav prev" aria-label="Anterior" onClick={() => setI((i - 1 + items.length) % items.length)}><ChevronLeft /></button>
            <button className="nav next" aria-label="Próxima" onClick={() => setI((i + 1) % items.length)}><ChevronRight /></button>
          </>
        )}
      </div>
      <div style={{ height: 20 }} />
    </div>
  );
}

const KIND_LABEL = { tabela: 'Tabela de preços', documento: 'Documento', video: 'Vídeo', planta: 'Planta', link: 'Link', foto: 'Imagem', perspectiva: 'Imagem' };
function docSubtitle(m) {
  if (m.url.startsWith('/uploads/')) return `${KIND_LABEL[m.kind] || 'Arquivo'} · arquivo`;
  if (m.url.includes('drive.google.com')) return `${KIND_LABEL[m.kind] || 'Arquivo'} · abre no Google Drive`;
  return new URL(m.url, location.origin).hostname;
}

function DocList({ items }) {
  const icon = { tabela: FileText, documento: FileText, link: Link2, video: Video, planta: LayoutTemplate };
  return (
    <div className="docs">
      {items.map((m) => {
        const Ic = icon[m.kind] || FileText;
        const ext = m.url.startsWith('/uploads/');
        return (
          <a key={m.id ?? m.url} className="doc" href={m.url} target="_blank" rel="noopener noreferrer">
            <span className="ic"><Ic size={18} /></span>
            <span style={{ minWidth: 0 }}>
              <span className="t">{m.title}</span>
              <span className="s" style={{ display: 'block' }}>{m.subtitle || docSubtitle(m)}</span>
            </span>
            <span className="go">{ext ? <Download size={18} /> : <ExternalLink size={18} />}</span>
          </a>
        );
      })}
    </div>
  );
}

function Empty({ children }) {
  return <div className="notice"><Info size={17} /><div>{children}</div></div>;
}

export default function Development() {
  const { slug } = useParams();
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  const [tab, setTab] = useState('geral');
  const [lb, setLb] = useState(null);
  const [toast, setToast] = useState('');
  const [unitFilter, setUnitFilter] = useState('disponivel');
  const { me } = useSession();
  const compareList = useCompareList();
  const [preview, setPreview] = useState(null);
  const toggleFav = async () => { const on = !d.favorite; setD({ ...d, favorite: on }); try { await api(`/me/favorites/${d.id}`, { method: on ? 'POST' : 'DELETE' }); } catch { setD((x) => ({ ...x, favorite: !on })); } };

  useEffect(() => {
    setD(null);
    setErr(null);
    setTab('geral');
    window.scrollTo(0, 0);
    api(`/developments/${slug}`).then(setD).catch((e) => setErr(e.status === 401 ? 'login' : e.message));
  }, [slug, me?.id]);
  useEffect(() => { if (d) document.title = `${d.name} · WeEstate`; }, [d]);

  const groups = useMemo(() => {
    const g = { fotos: [], plantas: [], docs: [], videos: [], tabelas: [] };
    for (const m of d?.media || []) {
      if (m.kind === 'foto' || m.kind === 'perspectiva') g.fotos.push(m);
      else if (m.kind === 'planta') g.plantas.push(m);
      else if (m.kind === 'video') g.videos.push(m);
      else if (m.kind === 'tabela') g.tabelas.push(m);
      else g.docs.push(m);
    }
    return g;
  }, [d]);

  if (err === 'login') return <main className="container"><div className="empty"><Lock size={34} /><h3>Empreendimento exclusivo para equipes autorizadas</h3><p>Entre com sua conta para ver os detalhes.</p><Link className="btn btn-primary" style={{ marginTop: 14 }} to={`/entrar?next=/empreendimentos/${slug}`}>Entrar</Link></div></main>;
  if (err) return <main className="container"><div className="empty"><h3>{err}</h3><Link className="btn" to="/">Voltar à lista</Link></div></main>;
  if (!d) {
    return (
      <main className="container" style={{ paddingTop: 20 }}>
        <Skeleton h={14} w={240} />
        <Skeleton h={420} r={18} style={{ marginTop: 16 }} />
        <Skeleton h={36} w="50%" style={{ marginTop: 24 }} />
      </main>
    );
  }

  const photos = groups.fotos.length ? groups.fotos : d.cover_url ? [{ id: 'cover', url: d.cover_url, title: d.name }] : [];
  const units = d.units.filter((u) => unitFilter === 'todas' || u.status === unitFilter);
  const unitCounts = d.units.reduce((a, u) => ({ ...a, [u.status]: (a[u.status] || 0) + 1 }), {});
  const materials = [
    ...(d.book_url ? [{ id: 'book', kind: 'link', title: 'Tabela de preços e book', subtitle: 'Pasta oficial com tabela, book e materiais (Google Drive)', url: d.book_url }] : []),
    ...groups.tabelas,
    ...groups.docs,
    ...groups.videos,
  ];

  const L = !!d.locked;
  const TABS = [
    ['geral', 'Visão geral', LayoutDashboard],
    ['valores', 'Disponibilidade e valores', Wallet, L ? null : d.units.length || null],
    ['plantas', 'Plantas e tipologias', LayoutTemplate, L ? null : d.typologies.length + groups.plantas.length || null],
    ['galeria', 'Galeria', Images, photos.length || null],
    ['local', 'Localização', MapIcon],
    ['materiais', 'Materiais de vendas', FolderOpen, L ? null : materials.length + (d.materials?.length || 0) || null],
    ['comercial', 'Informações comerciais', Megaphone],
  ];
  // Visitante sem login aprovado: abas comerciais mostram o convite para entrar ou se cadastrar.
  const lockedTab = L && ['valores', 'plantas', 'materiais', 'comercial'].includes(tab) ? tab : null;

  const share = async () => {
    const data = { title: d.name, url: location.href };
    try {
      if (navigator.share) await navigator.share(data);
      else { await navigator.clipboard.writeText(location.href); setToast('Link copiado'); }
    } catch { /* cancelado */ }
  };

  const facts = [
    ['Área privativa', areaText(d), Ruler],
    ['Dormitórios', dormsText(d.dorms_label), BedDouble],
    ['Vagas', parkingText(d.parking_label), Car],
    ['Área externa', d.outdoor_area, Trees],
    ['Entrega', deliveryText(d), CalendarClock],
    ['Unidades disponíveis', d.units_available != null ? String(d.units_available) : null, Building2],
  ].filter((x) => x[1]);

  const PriceBox = (
    <aside className="price-box">
      <div className="lbl">Valor a partir de</div>
      {L ? <div className="val"><LockedPrice /></div> : <div className="val tnum">{d.min_price ? money(d.min_price, true) : 'Sob consulta'}</div>}
      {d.units_available != null && <div className="muted" style={{ fontSize: 13.5 }}>{d.units_available} {d.units_available === 1 ? 'unidade disponível' : 'unidades disponíveis'}</div>}
      <div className="upd"><Clock size={14} /> Informações comerciais atualizadas em {dateBR(d.source_updated_at) || dateBR(d.updated_at)}</div>
      <div className="actions">
        {d.book_url && <a className="btn btn-primary" href={d.book_url} target="_blank" rel="noopener noreferrer"><FolderOpen size={17} /> Abrir tabela e book</a>}
        {L ? <Link className="btn btn-primary" to={`/cadastro?next=${encodeURIComponent(location.pathname)}`}>Cadastre-se para ver valores</Link>
          : <button className="btn" onClick={() => setTab('valores')}><Wallet size={16} /> Ver disponibilidade</button>}
        <button className="btn btn-ghost" onClick={share}><Share2 size={16} /> Compartilhar</button>
        <div className="row-gap">
          {me && <button className={`btn btn-sm ${d.favorite ? 'btn-on' : ''}`} onClick={toggleFav} aria-pressed={!!d.favorite}><Heart size={15} fill={d.favorite ? 'currentColor' : 'none'} /> {d.favorite ? 'Favorito' : 'Favoritar'}</button>}
          <button className={`btn btn-sm ${compareList.includes(d.slug) ? 'btn-on' : ''}`} onClick={() => toggleCompare(d.slug)} aria-pressed={compareList.includes(d.slug)}><Scale size={15} /> {compareList.includes(d.slug) ? 'No comparador' : 'Comparar'}</button>
          {compareList.length > 1 && <Link className="btn btn-sm btn-ghost" to="/comparar">Ver comparação ({compareList.length})</Link>}
        </div>
        {d.can_edit && <Link className="btn btn-sm btn-ghost" to={`/admin/empreendimentos/${d.id}`}>Editar no painel</Link>}
      </div>
    </aside>
  );

  return (
    <main className="dev-page">
      <div className="container">
        <nav className="crumbs" aria-label="Navegação">
          <Link to="/">Empreendimentos</Link><ChevronRight size={14} />
          <Link to={`/?region=${encodeURIComponent(d.region || '')}`}>{REGION_NAMES[d.region] || d.region}</Link><ChevronRight size={14} />
          <span style={{ color: 'var(--ink)' }}>{d.name}</span>
        </nav>

        <div className={`mosaic ${photos.length < 3 ? 'single' : ''}`}>
          {(photos.length ? photos.slice(0, photos.length < 3 ? 1 : 5) : [null]).map((m, i) => (
            <div key={m?.id ?? i} onClick={() => m && setLb(i)}>
              <Photo src={m?.url} name={d.name} eager={i === 0} />
            </div>
          ))}
          {photos.length > 1 && <button className="btn more" onClick={() => setLb(0)}><Images size={16} /> Ver fotos ({photos.length})</button>}
        </div>

        <div className="dev-head">
          <div>
            <div className="badges">
              <StatusBadge status={d.status} />
              {d.region && <span className="badge">{REGION_NAMES[d.region] || d.region}</span>}
              {d.promotion && <span className="badge solid">Promoção</span>}
            </div>
            <h1>{d.name}</h1>
            {d.developer && <div className="muted" style={{ marginTop: 4 }}>{d.developer}</div>}
            <a className="addr" href={mapsUrl(d)} target="_blank" rel="noopener noreferrer"><MapPin size={16} /> {d.address}{d.city ? ` · ${d.city}` : ''}</a>
            {facts.length > 0 && (
              <div className="keyfacts">
                {facts.map(([k, v, Ic]) => (
                  <div key={k}><div className="k"><Ic size={14} />{k}</div><div className="v">{v}</div></div>
                ))}
              </div>
            )}
          </div>
          {PriceBox}
        </div>
      </div>

      <div className="tabs">
        <div className="container inner" role="tablist">
          {TABS.map(([id, label, Ic, n]) => (
            <button key={id} role="tab" aria-selected={tab === id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              <Ic size={15} />{label}{n ? <span className="n">{n}</span> : null}
            </button>
          ))}
        </div>
      </div>

      <div className="container">
        <div className="tab-panel" role="tabpanel">
          {tab === 'geral' && (
            <>
              <section className="section">
                <h2 className="section-title">Ficha do empreendimento</h2>
                <table className="facts-table">
                  <tbody>
                    <tr><th>Estágio</th><td>{d.status || '—'}</td></tr>
                    <tr><th>Região</th><td>{REGION_NAMES[d.region] || d.region || '—'}</td></tr>
                    <tr><th>Endereço</th><td>{d.address || '—'}</td></tr>
                    <tr><th>Bairro</th><td>{d.neighborhood || '—'}</td></tr>
                    <tr><th>Valor mínimo</th><td className="tnum">{L ? <LockedPrice /> : d.min_price ? money(d.min_price, true) : 'Não informado'}</td></tr>
                    <tr><th>Metragem</th><td>{areaText(d) || 'Não informada'}</td></tr>
                    <tr><th>Dormitórios</th><td>{dormsText(d.dorms_label) || 'Não informado'}</td></tr>
                    <tr><th>Vagas</th><td>{parkingText(d.parking_label) || 'Não informado'}</td></tr>
                    <tr><th>Área externa</th><td>{d.outdoor_area || 'Não informada'}</td></tr>
                    <tr><th>Entrega prevista</th><td>{deliveryText(d) || 'Não informada'}</td></tr>
                    <tr><th>Unidades disponíveis</th><td>{d.units_available ?? 'Não informado'}</td></tr>
                    {d.developer && <tr><th>Construtora</th><td>{d.developer_info ? <Link to={`/${d.developer_info.slug}`}>{d.developer}</Link> : d.developer}</td></tr>}
                    {d.city && <tr><th>Cidade</th><td>{[d.city, d.state].filter(Boolean).join(' / ')}</td></tr>}
                    {d.price_max && <tr><th>Valor máximo</th><td className="tnum">{money(d.price_max, true)}</td></tr>}
                    {d.suites_label && <tr><th>Suítes</th><td>{d.suites_label}</td></tr>}
                    {d.bathrooms_label && <tr><th>Banheiros</th><td>{d.bathrooms_label}</td></tr>}
                    {d.towers && <tr><th>Torres</th><td>{d.towers}</td></tr>}
                    {d.total_units && <tr><th>Total de unidades</th><td>{d.total_units}</td></tr>}
                    {d.construction_stage && <tr><th>Estágio de obra</th><td>{d.construction_stage}</td></tr>}
                    {d.housing_program && <tr><th>Programa habitacional</th><td>{d.housing_program}</td></tr>}
                  </tbody>
                </table>
              </section>
              {d.description && (
                <section className="section"><h2 className="section-title">Descrição</h2><p className="prose">{d.description}</p></section>
              )}
              {d.differentials && <section className="section"><h2 className="section-title">Diferenciais</h2><p className="prose">{d.differentials}</p></section>}
              {d.leisure && <section className="section"><h2 className="section-title">Áreas de lazer</h2><p className="prose">{d.leisure}</p></section>}
              {(d.video_url || d.tour_url) && (
                <section className="section row-gap">
                  {d.video_url && <a className="btn" href={d.video_url} target="_blank" rel="noopener noreferrer"><PlayCircle size={16} /> Vídeo</a>}
                  {d.tour_url && <a className="btn" href={d.tour_url} target="_blank" rel="noopener noreferrer"><View size={16} /> Tour virtual</a>}
                </section>
              )}
              {d.income_bands.length > 0 && (
                <section className="section">
                  <h2 className="section-title">Faixas de renda atendidas</h2>
                  <div className="band-list">
                    {d.income_bands.map((b) => (
                      <div key={b.code} className="band-card"><strong>{BAND_INFO[b.code] || b.code}</strong><span>{incomeLimit(b.income_limit) || 'teto não informado'}</span></div>
                    ))}
                  </div>
                </section>
              )}
            </>
          )}

          {lockedTab && <LockedPanel what={lockedTab} count={lockedTab === 'valores' ? d.units_locked : lockedTab === 'materiais' ? d.locked_media : null} />}
          {tab === 'valores' && !lockedTab && (
            <>
              <section className="section">
                <h2 className="section-title">Valores</h2>
                <table className="facts-table">
                  <tbody>
                    <tr><th>Valor a partir de</th><td className="tnum"><strong>{d.min_price ? money(d.min_price, true) : 'Não informado pela fonte'}</strong></td></tr>
                    <tr><th>Unidades disponíveis</th><td>{d.units_available ?? 'Não informado'}</td></tr>
                    <tr><th>Atualizado em</th><td>{dateBR(d.source_updated_at) || dateBR(d.updated_at)}</td></tr>
                  </tbody>
                </table>
              </section>
              {groups.tabelas.length > 0 && (
                <section className="section">
                  <h2 className="section-title">Tabelas de preços e espelhos</h2>
                  <DocList items={groups.tabelas} />
                  <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Abre a versão vigente mantida pela fonte no Google Drive.</p>
                </section>
              )}
              <section className="section">
                <h2 className="section-title">Espelho de unidades</h2>
                {d.units.length ? (
                  <>
                    <div className="chips" style={{ marginBottom: 12 }}>
                      {[['disponivel', 'Disponíveis'], ['reservado', 'Reservadas'], ['vendido', 'Vendidas'], ['todas', 'Todas']].map(([v, l]) => (
                        <button key={v} className={`chip ${unitFilter === v ? 'on' : ''}`} onClick={() => setUnitFilter(v)}>
                          {l} {v === 'todas' ? d.units.length : unitCounts[v] || 0}
                        </button>
                      ))}
                    </div>
                    <div className="table-wrap">
                      <table className="table">
                        <thead><tr><th>Torre</th><th>Unidade</th><th>Andar</th><th className="num">Área</th><th className="num">Dorms</th><th className="num">Vagas</th><th>Faixa</th><th className="num">Valor</th><th>Status</th></tr></thead>
                        <tbody>
                          {units.map((u) => (
                            <tr key={u.id}>
                              <td>{u.tower || '—'}</td><td><strong>{u.number}</strong></td><td>{u.floor || '—'}</td>
                              <td className="num">{u.area ? `${u.area} m²` : '—'}</td><td className="num">{u.dorms ?? '—'}</td><td className="num">{u.parking ?? '—'}</td>
                              <td>{u.income_band || '—'}</td><td className="num">{money(u.price, true) || '—'}</td>
                              <td><span className={`tone-${UNIT_STATUS[u.status]?.tone}`} style={{ fontWeight: 600, fontSize: 13 }}>● </span>{UNIT_STATUS[u.status]?.label || u.status}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </>
                ) : (
                  <Empty>
                    A fonte informa {d.units_available != null ? <strong>{d.units_available} unidade(s) disponível(is)</strong> : 'a disponibilidade'}, mas não publica o espelho unidade a unidade.
                    {d.book_url && <> A tabela completa está na <a href={d.book_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>pasta oficial do empreendimento</a>.</>}
                  </Empty>
                )}
              </section>
            </>
          )}

          {tab === 'plantas' && !lockedTab && (
            <>
              <section className="section">
                <h2 className="section-title">Tipologias</h2>
                {d.typologies.length ? (
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Tipologia</th><th className="num">Área</th><th className="num">Dorms</th><th className="num">Suítes</th><th className="num">Vagas</th><th className="num">A partir de</th><th /></tr></thead>
                      <tbody>
                        {d.typologies.map((t) => (
                          <tr key={t.id}>
                            <td><strong>{t.name}</strong>{t.notes && <div className="muted" style={{ fontSize: 12.5, whiteSpace: 'normal' }}>{t.notes}</div>}</td>
                            <td className="num">{t.area ? `${t.area} m²` : '—'}</td><td className="num">{t.dorms ?? '—'}</td><td className="num">{t.suites ?? '—'}</td><td className="num">{t.parking ?? '—'}</td>
                            <td className="num">{money(t.price_from) || '—'}</td>
                            <td>{t.floorplan_url && <a href={t.floorplan_url} target="_blank" rel="noopener noreferrer" className="btn btn-sm">Planta</a>}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>Metragem informada pela fonte: <strong>{areaText(d) || 'não informada'}</strong>{d.dorms_label ? <>, {dormsText(d.dorms_label)}</> : null}. As tipologias detalhadas ainda não foram cadastradas.</Empty>
                )}
              </section>
              <section className="section">
                <h2 className="section-title">Plantas</h2>
                {groups.plantas.length ? (
                  <div className="gallery">
                    {groups.plantas.map((m) => isImg(m.url) ? (
                      <a key={m.id} href={m.url} target="_blank" rel="noopener noreferrer" style={{ borderRadius: 12, overflow: 'hidden', aspectRatio: '4/3', background: 'var(--bg-sunk)' }}><img src={m.url} alt={m.title} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'contain' }} /></a>
                    ) : <DocList key={m.id} items={[m]} />)}
                  </div>
                ) : <Empty>Nenhuma planta cadastrada. {d.book_url && <>Consulte a <a href={d.book_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>pasta oficial</a>.</>}</Empty>}
              </section>
            </>
          )}

          {tab === 'galeria' && (
            <section className="section">
              <h2 className="section-title">Fotos e perspectivas</h2>
              {photos.some((m) => m.title?.startsWith('Conjunto ·')) && (
                <div className="notice" style={{ marginBottom: 14 }}><Info size={17} /><div>Imagens do conjunto: fotos e perspectivas de empreendimento vizinho do mesmo complexo, publicadas na mesma pasta oficial. Áreas comuns e acabamentos podem diferir.</div></div>
              )}
              {photos.length ? (
                <div className="gallery">
                  {photos.map((m, i) => (
                    <button key={m.id} onClick={() => setLb(i)} aria-label={`Abrir ${m.title || 'foto'}`}><img src={m.url} alt={m.title || ''} loading="lazy" /></button>
                  ))}
                </div>
              ) : <Empty>A fonte não disponibiliza imagens públicas deste empreendimento. {d.book_url && <>Fotos e perspectivas podem estar na <a href={d.book_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>pasta oficial</a>.</>}</Empty>}
            </section>
          )}

          {tab === 'local' && (
            <section className="section">
              <h2 className="section-title">Localização</h2>
              <p style={{ marginBottom: 14 }}>{d.address}{d.neighborhood ? '' : ''}{d.city ? ` · ${d.city}` : ''} · {REGION_NAMES[d.region] || d.region}</p>
              {d.lat && d.lng ? (
                <div className="loc-map"><Suspense fallback={<div className="sk" style={{ height: '100%' }} />}><MapView items={[d]} activeId={d.id} single /></Suspense></div>
              ) : <Empty>Coordenadas ainda não cadastradas.</Empty>}
              <p className="muted" style={{ fontSize: 12.5, marginTop: 8 }}>Posição aproximada a partir do endereço.</p>
              <a className="btn" style={{ marginTop: 12 }} href={mapsUrl(d)} target="_blank" rel="noopener noreferrer"><MapPin size={16} /> Abrir no Google Maps</a>
            </section>
          )}

          {tab === 'materiais' && !lockedTab && (
            <section className="section">
              <h2 className="section-title">Materiais de vendas</h2>
              {d.materials?.length > 0 && (
                <div className="mat-official">
                  <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)', marginBottom: 10 }}>Materiais oficiais da construtora</h3>
                  <ul className="mat-list">{d.materials.map((m) => (
                    <li key={m.id}><FileText size={18} /><div className="mat-info"><b>{m.title}</b><span className="muted small">{fmtDate(m.published_at || m.updated_at)}{m.size ? ` · ${fmtSize(m.size)}` : ''}{m.version > 1 ? ` · v${m.version}` : ''}</span></div>
                      <button className="btn btn-sm btn-ghost" onClick={() => setPreview(m)} aria-label={`Visualizar ${m.title}`}><Eye size={15} /></button>
                      <a className="btn btn-sm" href={`/api/materials/${m.id}/download`}><Download size={14} /> Baixar</a></li>
                  ))}</ul>
                </div>
              )}
              {!me && <p className="muted small" style={{ margin: '8px 0 16px' }}><Lock size={13} /> <Link to={`/entrar?next=/empreendimentos/${d.slug}`}>Entre</Link> para ver os materiais oficiais autorizados para sua equipe.</p>}
              {preview && <MaterialPreview m={preview} onClose={() => setPreview(null)} />}
              {materials.length ? (
                <div style={{ display: 'grid', gap: 28 }}>
                  {[
                    ['Pasta oficial', materials.filter((m) => m.id === 'book')],
                    ['Tabelas de preços e espelhos', groups.tabelas],
                    ['Books, memoriais e apoio', groups.docs],
                    ['Vídeos', groups.videos],
                  ].filter(([, list]) => list.length).map(([title, list]) => (
                    <div key={title}>
                      <h3 style={{ fontSize: 14, fontWeight: 600, color: 'var(--muted)', marginBottom: 10 }}>{title}</h3>
                      <DocList items={list} />
                    </div>
                  ))}
                </div>
              ) : !d.materials?.length && <Empty>Nenhum material disponível na fonte para este empreendimento.</Empty>}
            </section>
          )}

          {tab === 'comercial' && !lockedTab && (
            <>
              {d.promotion && (
                <section className="section"><h2 className="section-title">Promoção vigente</h2><p className="prose">{d.promotion}</p></section>
              )}
              <section className="section">
                <h2 className="section-title">Condições comerciais</h2>
                {d.commercial_conditions ? <p className="prose">{d.commercial_conditions}</p> : <Empty>Condições comerciais não publicadas pela fonte. Confirme na tabela vigente{d.book_url ? <> (<a href={d.book_url} target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'underline' }}>pasta oficial</a>)</> : null}.</Empty>}
              </section>
              <section className="section">
                <h2 className="section-title">Faixas de renda e tetos</h2>
                {d.income_bands.length ? (
                  <div className="table-wrap">
                    <table className="table">
                      <thead><tr><th>Faixa</th><th>Teto de renda familiar</th></tr></thead>
                      <tbody>{d.income_bands.map((b) => <tr key={b.code}><td><strong>{BAND_INFO[b.code] || b.code}</strong></td><td>{b.income_limit == null ? '—' : b.income_limit >= 999999999 ? 'Sem teto' : money(b.income_limit, true)}</td></tr>)}</tbody>
                    </table>
                  </div>
                ) : <Empty>Sem faixas de renda informadas.</Empty>}
              </section>
              <section className="section">
                <h2 className="section-title">Origem dos dados</h2>
                <table className="facts-table">
                  <tbody>
                    <tr><th>Fonte</th><td>{d.source === 'tabelao' ? 'Tabelão Online' : d.source === 'planilha' ? 'Planilha importada' : 'Cadastro manual'}</td></tr>
                    <tr><th>Atualização informada pela fonte</th><td>{dateBR(d.source_updated_at) || '—'}</td></tr>
                    <tr><th>Última alteração nesta plataforma</th><td>{dateBR(d.updated_at, true)}</td></tr>
                  </tbody>
                </table>
              </section>
            </>
          )}
        </div>
      </div>

      <div className="mobile-cta">
        {L ? <div className="p"><LockedPrice /></div> : <div className="p"><small>a partir de</small><strong className="tnum">{d.min_price ? money(d.min_price) : 'Sob consulta'}</strong></div>}
        {L ? <Link className="btn btn-primary" to={`/cadastro?next=${encodeURIComponent(location.pathname)}`}>Cadastre-se</Link> : d.book_url ? <a className="btn btn-primary" href={d.book_url} target="_blank" rel="noopener noreferrer"><FolderOpen size={16} /> Tabela e book</a> : <button className="btn" onClick={share}><Share2 size={16} /> Compartilhar</button>}
      </div>

      {lb !== null && photos.length > 0 && <Lightbox items={photos} index={lb} onClose={() => setLb(null)} />}
      <Toast msg={toast} onDone={() => setToast('')} />
    </main>
  );
}
