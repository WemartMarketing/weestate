import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api } from '../../lib/api.js';
import { dateBR } from '../../lib/format.js';
import { AuditList } from './Audit.jsx';

export default function Dashboard() {
  const [devs, setDevs] = useState([]);
  const [meta, setMeta] = useState(null);
  const [sync, setSync] = useState(null);
  const [log, setLog] = useState([]);
  useEffect(() => {
    api('/admin/developments').then(setDevs);
    api('/meta').then(setMeta);
    api('/admin/sync').then(setSync);
    api('/admin/audit?limit=8').then(setLog);
  }, []);
  const pub = devs.filter((d) => d.published);
  const lastRun = sync?.runs?.[0];
  const noPrice = pub.filter((d) => !d.min_price).length;
  const noPhoto = pub.filter((d) => !d.cover_url).length;
  return (
    <>
      <div className="admin-top">
        <div><h1>Visão geral</h1><p>Situação do catálogo e das atualizações.</p></div>
        <Link className="btn btn-primary" to="/admin/empreendimentos/novo">Novo empreendimento</Link>
      </div>
      <div className="stats">
        <div className="stat"><div className="k">Publicados</div><div className="v">{pub.length}</div></div>
        <div className="stat"><div className="k">Ocultos</div><div className="v">{devs.length - pub.length}</div></div>
        <div className="stat"><div className="k">Unidades disponíveis (fonte)</div><div className="v tnum">{pub.reduce((s, d) => s + (d.units_available || 0), 0).toLocaleString('pt-BR')}</div></div>
        <div className="stat"><div className="k">Atualização da fonte</div><div className="v" style={{ fontSize: 18 }}>{dateBR(meta?.lastSourceUpdate) || '—'}</div></div>
        <div className="stat"><div className="k">Última sincronização</div><div className="v" style={{ fontSize: 18 }}>{lastRun ? dateBR(lastRun.started_at, true) : dateBR(meta?.lastCommercialUpdate, true) || '—'}</div></div>
      </div>
      <div className="panel">
        <h2>Pendências de conteúdo</h2>
        <ul style={{ margin: 0, paddingLeft: 18, color: 'var(--ink-2)', fontSize: 14, display: 'grid', gap: 6 }}>
          <li>{noPhoto} empreendimentos sem fotografia (a fonte não publica imagens acessíveis).</li>
          <li>{noPrice} empreendimentos sem valor mínimo informado.</li>
          <li>Plantas, tipologias, espelho de unidades e condições comerciais podem ser cadastrados em cada empreendimento ou por planilha.</li>
        </ul>
      </div>
      <div className="panel">
        <h2>Alterações recentes</h2>
        <AuditList rows={log} />
        <Link className="link-btn" to="/admin/historico" style={{ display: 'inline-block', marginTop: 12 }}>Ver histórico completo</Link>
      </div>
    </>
  );
}
