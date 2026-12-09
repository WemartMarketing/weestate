import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { dateBR } from '../../lib/format.js';

const ACTIONS = { create: 'Criação', update: 'Edição', delete: 'Exclusão', import: 'Importação', sync: 'Sincronização', login: 'Acesso' };
const FIELD_NAMES = {
  min_price: 'valor mínimo', units_available: 'unidades', status: 'status', name: 'nome', address: 'endereço', area_label: 'área',
  dorms_label: 'dorms', parking_label: 'vagas', delivery_label: 'entrega', book_url: 'link tabela/book', income_bands: 'faixas de renda',
  source_updated_at: 'atualização na fonte', published: 'publicado', commercial_conditions: 'condições comerciais', promotion: 'promoção',
};
const short = (v) => (v == null ? '∅' : String(v).length > 60 ? `${String(v).slice(0, 60)}…` : String(v));

export function AuditList({ rows }) {
  if (!rows.length) return <p className="muted" style={{ fontSize: 14 }}>Nenhum registro.</p>;
  return (
    <div className="table-wrap">
      <table className="table">
        <thead><tr><th>Quando</th><th>Quem</th><th>Ação</th><th>Descrição</th></tr></thead>
        <tbody>
          {rows.map((r) => {
            const diff = r.diff ? JSON.parse(r.diff) : null;
            return (
              <tr key={r.id}>
                <td>{dateBR(r.created_at, true)}</td>
                <td>{r.user_name}</td>
                <td>{ACTIONS[r.action] || r.action}</td>
                <td style={{ whiteSpace: 'normal', minWidth: 260 }}>
                  {r.summary}
                  {diff && Object.keys(diff).length > 0 && (
                    <div className="diff">
                      {Object.entries(diff).slice(0, 8).map(([k, [a, b]]) => (
                        <div key={k}>{FIELD_NAMES[k] || k}: <del>{short(a)}</del> → <ins>{short(b)}</ins></div>
                      ))}
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default function Audit({ entityId }) {
  const [rows, setRows] = useState([]);
  const [action, setAction] = useState('');
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const qs = new URLSearchParams({ limit: 100, offset });
    if (action) qs.set('action', action);
    if (entityId) { qs.set('entity', 'development'); qs.set('entityId', entityId); }
    api(`/admin/audit?${qs}`).then(setRows);
  }, [action, offset, entityId]);
  return (
    <>
      {!entityId && <div className="admin-top"><div><h1>Histórico de alterações</h1><p>Toda criação, edição, importação e sincronização fica registrada com autor e valores anteriores.</p></div></div>}
      <div className="toolbar">
        <select className="select" style={{ maxWidth: 220 }} value={action} onChange={(e) => { setAction(e.target.value); setOffset(0); }}>
          <option value="">Todas as ações</option>
          {Object.entries(ACTIONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      <AuditList rows={rows} />
      <div className="toolbar" style={{ marginTop: 12 }}>
        <button className="btn btn-sm" disabled={!offset} onClick={() => setOffset(Math.max(0, offset - 100))}>Anteriores</button>
        <button className="btn btn-sm" disabled={rows.length < 100} onClick={() => setOffset(offset + 100)}>Próximos</button>
      </div>
    </>
  );
}
