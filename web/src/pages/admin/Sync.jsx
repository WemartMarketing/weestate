import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../lib/api.js';
import { dateBR } from '../../lib/format.js';
import { useAuth } from './AdminLayout.jsx';

export default function Sync() {
  const { can } = useAuth();
  const [s, setS] = useState(null);
  const [err, setErr] = useState('');
  const load = () => api('/admin/sync').then(setS);
  useEffect(() => { load(); }, []);
  useEffect(() => {
    if (!s?.state?.running) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [s?.state?.running]);
  const [dr, setDr] = useState(null);
  const loadDr = () => api('/admin/drive-import').then(setDr);
  useEffect(() => { loadDr(); }, []);
  useEffect(() => {
    if (!dr?.running) return;
    const t = setInterval(loadDr, 3000);
    return () => clearInterval(t);
  }, [dr?.running]);
  const startDrive = async () => { setErr(''); try { await api('/admin/drive-import', { method: 'POST' }); loadDr(); } catch (e) { setErr(e.message); } };
  const start = async () => { setErr(''); try { await api('/admin/sync', { method: 'POST' }); load(); } catch (e) { setErr(e.message); } };

  return (
    <>
      <div className="admin-top">
        <div><h1>Sincronização com o Tabelão Online</h1><p>Lê a interface pública da fonte e atualiza status, valores, metragens, entrega, unidades, faixas de renda e links.</p></div>
        {can('sync') && s?.mode !== 'agente' && (
          <button className="btn btn-primary" onClick={start} disabled={s?.state?.running}>
            <RefreshCw size={16} className={s?.state?.running ? 'spin' : ''} /> {s?.state?.running ? `Sincronizando (${s.state.step})…` : 'Sincronizar agora'}
          </button>
        )}
      </div>
      {err && <div className="error-box" style={{ marginBottom: 14 }}>{err}</div>}
      {s?.mode === 'agente' && (
        <div className="panel">
          <h2>Coleta pelo computador do escritório</h2>
          <p style={{ fontSize: 14, color: 'var(--ink-2)', margin: 0 }}>
            Esta hospedagem não roda navegador automatizado. Todo dia às 7h o computador do escritório lê a fonte e as pastas do Drive e envia o resultado para cá.
            Para atualizar fora do horário, execute a tarefa “Vitrine - Sincronizacao diaria” no Agendador de Tarefas desse computador.
          </p>
          <p style={{ fontSize: 13.5, marginTop: 8 }}>Último contato do agente: {s.agentLastSeen ? dateBR(s.agentLastSeen, true) : 'ainda não conectou'}</p>
        </div>
      )}
      <div className="panel">
        <h2>Como funciona</h2>
        <ul style={{ margin: 0, paddingLeft: 18, fontSize: 14, color: 'var(--ink-2)', display: 'grid', gap: 6 }}>
          <li>A fonte não oferece API pública autorizada. A sincronização abre o site com um navegador automatizado (Playwright) e lê o mesmo conteúdo exibido a qualquer visitante — sem credenciais e sem acesso direto ao banco da fonte.</li>
          <li>Duração típica: 3 a 4 minutos para ~66 empreendimentos. O arquivo bruto de cada coleta fica salvo em <code>data/raw/</code>.</li>
          <li>Campos editoriais (descrição, condições comerciais, promoção, fotos, coordenadas, tipologias e unidades) nunca são sobrescritos.</li>
          <li>Empreendimentos que deixam de aparecer na fonte são ocultados (não apagados) — somente quando a coleta trouxe a lista completa.</li>
          {s?.mode !== 'agente' && <li>Para rodar de forma agendada: <code>npm run sync</code> no Agendador de Tarefas do Windows ou cron.</li>}
        </ul>
      </div>
      <div className="panel">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginBottom: 12 }}>
          <h2 style={{ margin: 0 }}>Fotos, plantas e documentos do Google Drive</h2>
          {can('sync') && dr?.mode !== 'agente' && <button className="btn" onClick={startDrive} disabled={dr?.running}><RefreshCw size={16} className={dr?.running ? 'spin' : ''} /> {dr?.running ? 'Importando…' : 'Importar material do Drive'}</button>}
        </div>
        <p className="muted" style={{ fontSize: 13.5 }}>
          Lê a pasta pública "Tabela/Book" de cada empreendimento. Imagens são copiadas em 1600 px; tabelas, books, memoriais e vídeos ficam vinculados ao Drive para abrir sempre a versão vigente.
          Em pastas compartilhadas por vários empreendimentos, cada arquivo vai para o empreendimento citado no nome. Mídia enviada manualmente não é alterada.
        </p>
        {dr?.running && <p style={{ fontSize: 13.5, marginTop: 8 }}>{dr.step}</p>}
        {!dr?.running && dr?.last && <p style={{ fontSize: 13.5, marginTop: 8 }}>Última importação: {dateBR(dr.last, true)}{dr.lastStats && !dr.lastStats.error ? ` · ${dr.lastStats.images} imagens, ${dr.lastStats.links} documentos/vídeos, ${dr.lastStats.covers} capas` : ''}{dr.lastStats?.emptyFolders?.length ? ` · pastas vazias: ${dr.lastStats.emptyFolders.join('; ')}` : ''}</p>}
      </div>
      <div className="panel">
        <h2>Execuções</h2>
        {s?.runs?.length ? (
          <div className="table-wrap">
            <table className="table">
              <thead><tr><th>Início</th><th>Fim</th><th>Status</th><th>Resultado</th></tr></thead>
              <tbody>{s.runs.map((r) => {
                const st = r.stats ? JSON.parse(r.stats) : null;
                return (
                  <tr key={r.id}>
                    <td>{dateBR(r.started_at, true)}</td><td>{r.finished_at ? dateBR(r.finished_at, true) : '—'}</td>
                    <td className={r.status === 'ok' ? 'tone-green' : r.status === 'erro' ? 'tone-red' : 'tone-amber'}>{r.status}</td>
                    <td style={{ whiteSpace: 'normal' }}>{st ? `${st.collected}/${st.expected ?? '?'} lidos · ${st.created} novos · ${st.updated} alterados · ${st.unchanged} iguais · ${st.unpublished} ocultados` : r.error || 'em andamento'}</td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <p className="muted" style={{ fontSize: 14 }}>Nenhuma sincronização pelo painel ainda. A carga inicial foi feita pela linha de comando.</p>}
      </div>
    </>
  );
}
