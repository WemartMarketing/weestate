import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, Download, Search } from 'lucide-react';
import { api } from '../../lib/api.js';
import { money, dateBR } from '../../lib/format.js';
import { useAuth } from './AdminLayout.jsx';

export default function DevList() {
  const { can } = useAuth();
  const [rows, setRows] = useState(null);
  const [q, setQ] = useState('');
  const [st, setSt] = useState('');
  useEffect(() => { api('/admin/developments?sort=nome').then(setRows); }, []);
  const list = useMemo(() => {
    const n = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
    return (rows || []).filter((d) => (!q || n(`${d.name} ${d.address}`).includes(n(q))) && (!st || (st === 'oculto' ? !d.published : d.status === st)));
  }, [rows, q, st]);
  return (
    <>
      <div className="admin-top">
        <div><h1>Empreendimentos</h1><p>{rows ? `${rows.length} cadastrados` : 'Carregando…'}</p></div>
        <div className="toolbar" style={{ margin: 0 }}>
          <a className="btn" href="/api/admin/export.xlsx"><Download size={16} /> Exportar planilha</a>
          {can('write') && <Link className="btn btn-primary" to="/admin/empreendimentos/novo"><Plus size={16} /> Novo</Link>}
        </div>
      </div>
      <div className="toolbar">
        <div style={{ position: 'relative', flex: 1, maxWidth: 360 }}>
          <Search size={16} style={{ position: 'absolute', left: 12, top: 12, color: 'var(--muted)' }} />
          <input className="input" style={{ paddingLeft: 36, maxWidth: 'none' }} placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="select" style={{ maxWidth: 200 }} value={st} onChange={(e) => setSt(e.target.value)}>
          <option value="">Todos</option>
          {['Novidade', 'Lançamento', 'Lançado', 'Em Obras', 'Entregue', 'Esgotado'].map((s) => <option key={s}>{s}</option>)}
          <option value="oculto">Ocultos</option>
        </select>
      </div>
      <div className="table-wrap" style={{ background: '#fff' }}>
        <table className="table">
          <thead><tr><th>Nome</th><th>Região</th><th>Status</th><th className="num">Valor mínimo</th><th className="num">Unid.</th><th>Fonte</th><th>Atualizado</th><th>Publicado</th></tr></thead>
          <tbody>
            {list.map((d) => (
              <tr key={d.id}>
                <td><Link to={`/admin/empreendimentos/${d.id}`} style={{ fontWeight: 600 }}>{d.name}</Link><div className="muted" style={{ fontSize: 12 }}>{d.neighborhood}</div></td>
                <td>{d.region}</td>
                <td>{d.status}</td>
                <td className="num">{money(d.min_price, true) || '—'}</td>
                <td className="num">{d.units_available ?? '—'}</td>
                <td>{d.source === 'tabelao' ? 'Tabelão' : d.source}</td>
                <td>{dateBR(d.source_updated_at) || dateBR(d.updated_at)}</td>
                <td>{d.published ? 'Sim' : <span className="tone-red">Não</span>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
