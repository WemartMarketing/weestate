import { useState } from 'react';
import { Upload, Download, FileSpreadsheet } from 'lucide-react';
import { api } from '../../lib/api.js';
import { money } from '../../lib/format.js';

export default function Import() {
  const [file, setFile] = useState(null);
  const [preview, setPreview] = useState(null);
  const [result, setResult] = useState(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);

  const run = async (f, dry) => {
    setErr(''); setBusy(true);
    const fd = new FormData();
    fd.append('file', f);
    try {
      const r = await api(`/admin/import${dry ? '?dryRun=1' : ''}`, { method: 'POST', form: fd });
      dry ? setPreview(r) : (setResult(r), setPreview(null), setFile(null));
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };
  const pick = (f) => { if (!f) return; setFile(f); setResult(null); run(f, true); };

  return (
    <>
      <div className="admin-top">
        <div><h1>Importar planilha</h1><p>Atualize empreendimentos, valores, faixas de renda e o espelho de unidades em lote.</p></div>
        <div className="toolbar" style={{ margin: 0 }}>
          <a className="btn" href="/api/admin/import/template.xlsx"><Download size={16} /> Baixar modelo</a>
          <a className="btn" href="/api/admin/export.xlsx"><FileSpreadsheet size={16} /> Exportar dados atuais</a>
        </div>
      </div>
      <div className="panel">
        <label className={`dropzone ${over ? 'over' : ''}`} style={{ display: 'block', cursor: 'pointer' }}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); pick(e.dataTransfer.files[0]); }}>
          <Upload size={24} style={{ margin: '0 auto 8px' }} />
          <div><strong style={{ color: 'var(--ink)' }}>{file ? file.name : 'Arraste o arquivo ou clique para escolher'}</strong></div>
          <div style={{ fontSize: 12.5, marginTop: 4 }}>.xlsx (abas “empreendimentos” e “unidades”), .csv ou .json exportado pelo sincronizador</div>
          <input type="file" accept=".xlsx,.csv,.json" hidden onChange={(e) => pick(e.target.files[0])} />
        </label>
        <ul className="muted" style={{ fontSize: 13, margin: '14px 0 0', paddingLeft: 18 }}>
          <li>Empreendimentos são reconhecidos por nome + endereço. Existentes são atualizados; novos são criados.</li>
          <li>Nada é apagado pela importação. Toda alteração entra no histórico com valores anteriores.</li>
          <li>Unidades são reconhecidas por empreendimento + torre + número.</li>
        </ul>
      </div>
      {err && <div className="error-box" style={{ marginTop: 16 }}>{err}</div>}
      {preview && (
        <div className="panel">
          <h2>Pré-visualização · {preview.developments} empreendimentos, {preview.units} unidades</h2>
          <div className="table-wrap" style={{ maxHeight: 360, overflowY: 'auto' }}>
            <table className="table">
              <thead><tr><th>Nome</th><th>Região</th><th>Status</th><th className="num">Valor mínimo</th><th>Ação</th></tr></thead>
              <tbody>{preview.preview.map((d, i) => (
                <tr key={i}><td>{d.name}</td><td>{d.region || '—'}</td><td>{d.status || '—'}</td><td className="num">{money(d.min_price, true) || '—'}</td><td>{d.isNew ? <span className="tone-blue">Novo</span> : 'Atualizar'}</td></tr>
              ))}</tbody>
            </table>
          </div>
          <div className="toolbar" style={{ marginTop: 14 }}>
            <button className="btn btn-primary" disabled={busy} onClick={() => run(file, false)}>{busy ? 'Importando…' : 'Confirmar importação'}</button>
            <button className="btn" onClick={() => { setPreview(null); setFile(null); }}>Cancelar</button>
          </div>
        </div>
      )}
      {result && (
        <div className="panel">
          <div className="ok-box">Importação concluída: {result.created} novos, {result.updated} atualizados, {result.unchanged} sem alteração, {result.unitsUpserted} unidades gravadas.</div>
          {result.errors?.length > 0 && <div className="error-box" style={{ marginTop: 10 }}>{result.errors.map((e, i) => <div key={i}>{e}</div>)}</div>}
        </div>
      )}
    </>
  );
}
