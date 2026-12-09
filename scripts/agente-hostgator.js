// Agente do escritório para a versão hospedada na HostGator (Plano M: só PHP, sem navegador no servidor).
// Roda no computador, todo dia às 7h (scripts/sync-diario.cmd), e envia ao site:
//   1. a coleta do Tabelão Online (mesma leitura pública e mesma normalização da versão local);
//   2. o material das pastas do Drive (imagens são baixadas aqui e enviadas só as que faltarem no site);
//   3. coordenadas de endereços novos (OpenStreetMap).
// Uso:  node scripts/agente-hostgator.js                 -> tudo
//       node scripts/agente-hostgator.js --so-tabelao    -> só a coleta da fonte
//       node scripts/agente-hostgator.js --so-drive      -> só o material do Drive
//       node scripts/agente-hostgator.js --enviar-arquivos -> envia todos os arquivos de data/uploads que faltam no site
//       node scripts/agente-hostgator.js --enviar-banco  -> envia o banco local (data/app.db) para um site vazio (primeira carga)
//                                         --enviar-banco --forcar  -> substitui o banco do site (perde edições feitas online)
//       node scripts/agente-hostgator.js --teste         -> só confere a conexão
// Configuração: data/hostgator.json  {"url": "https://vitrine.seudominio.com.br", "token": "..."} (gerado por npm run hostgator)
import fs from 'node:fs';
import path from 'node:path';
import { DATA_DIR, UPLOAD_DIR } from '../server/db.js';
import { collectFromSource } from '../server/tabelao/sync.js';
import { normalize } from '../server/tabelao/parse.js';
import { planDrive } from '../server/drive/import.js';

const args = new Set(process.argv.slice(2));
const cfgFile = [path.join(DATA_DIR, 'hostgator.json'), path.join(path.dirname(DATA_DIR), 'config', 'hostgator.json')].find((f) => fs.existsSync(f));
if (!cfgFile) {
  console.error('Configuração ausente: crie data/hostgator.json ou config/hostgator.json com {"url", "token"}.');
  process.exit(2);
}
const cfg = JSON.parse(fs.readFileSync(cfgFile, 'utf8'));
if (!cfg.url || /SEU-SITE/i.test(cfg.url)) {
  console.error(`Preencha "url" em ${cfgFile} com o endereço do site na HostGator.`);
  process.exit(2);
}
const base = cfg.url.replace(/\/+$/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();
const log = (...a) => console.log(`[${new Date().toLocaleTimeString('pt-BR')}]`, ...a);

async function call(method, p, body, { form, tries = 4 } = {}) {
  for (let attempt = 1; ; attempt++) {
    try {
      const r = await fetch(`${base}/api${p}`, {
        method,
        headers: { 'X-Agent-Token': cfg.token, ...(form ? {} : body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
        body: form || (body !== undefined ? JSON.stringify(body) : undefined),
      });
      const text = await r.text();
      let data;
      try { data = JSON.parse(text); } catch { data = { error: text.slice(0, 300) }; }
      if (!r.ok) {
        const err = new Error(`${method} ${p}: HTTP ${r.status} ${data?.error || ''}`.trim());
        err.status = r.status;
        throw err;
      }
      return data;
    } catch (e) {
      // 4xx (exceto 429) não melhora com nova tentativa.
      if (attempt >= tries || (e.status && e.status < 500 && e.status !== 429)) throw e;
      await sleep(2000 * attempt);
    }
  }
}

async function uploadMissing(names) {
  const unique = [...new Set(names)];
  let missing = [];
  for (let i = 0; i < unique.length; i += 400) {
    missing.push(...(await call('POST', '/agent/files/missing', { names: unique.slice(i, i + 400) })).missing);
  }
  let sent = 0;
  for (const name of missing) {
    const file = path.join(UPLOAD_DIR, name);
    if (!fs.existsSync(file)) { log(`  arquivo local ausente: ${name}`); continue; }
    const form = new FormData();
    form.append('name', name);
    form.append('file', new Blob([fs.readFileSync(file)]), name);
    await call('POST', '/agent/upload', undefined, { form });
    sent++;
    if (sent % 25 === 0) log(`  ${sent}/${missing.length} arquivos enviados`);
  }
  return { checked: unique.length, sent };
}

async function stepTabelao() {
  log('Tabelão Online: coletando (≈3–4 min)…');
  let raw;
  try {
    raw = await collectFromSource((s) => log(`  ${s}`));
  } catch (e) {
    await call('POST', '/agent/sync-error', { error: `Coleta no computador falhou: ${e.message}` }).catch(() => {});
    throw e;
  }
  const records = raw.records.map(normalize).filter((r) => r.name);
  const expected = Number((raw.totalLabel || '').match(/\d+/)?.[0]) || null;
  const dir = path.join(DATA_DIR, 'raw');
  fs.mkdirSync(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  fs.writeFileSync(path.join(dir, `tabelao-${stamp}.json`), JSON.stringify({ collectedAt: new Date().toISOString(), ...raw }, null, 2));
  fs.writeFileSync(path.join(dir, `tabelao-${stamp}-normalizado.json`), JSON.stringify({ records }, null, 2));
  log(`  ${records.length} lidos (fonte informa ${raw.totalLabel ?? '?'}). Enviando ao site…`);
  const st = await call('POST', '/agent/tabelao', { records, expected });
  log(`  site: ${st.created} novos, ${st.updated} alterados, ${st.unchanged} iguais, ${st.unpublished} ocultados${st.errors?.length ? `, erros: ${st.errors.join('; ')}` : ''}`);
}

async function stepDrive() {
  log('Drive: lendo pastas e baixando imagens novas…');
  const devs = await call('GET', '/agent/developments');
  const stats = await planDrive(devs, {
    log: (l) => log(`  ${l}`),
    onPlan: async (plan) => {
      const files = plan.records.filter((r) => r.url.startsWith('/uploads/')).map((r) => r.url.slice(9));
      if (plan.cover?.startsWith('/uploads/')) files.push(plan.cover.slice(9));
      const up = await uploadMissing(files);
      if (up.sent) log(`  ${plan.dev.name}: ${up.sent} imagem(ns) enviada(s)`);
      await call('POST', '/agent/media', { development_id: plan.dev.id, records: plan.records, cover_url: plan.cover, root_title: plan.rootTitle });
    },
  });
  await call('POST', '/agent/drive-stats', { stats });
  log(`  Drive: ${stats.images} imagens, ${stats.links} documentos/vídeos, ${stats.covers} capas, ${stats.failed} falhas`);
}

async function stepGeocode() {
  const rows = await call('GET', '/agent/missing-coords');
  if (!rows.length) return;
  log(`Mapa: ${rows.length} endereço(s) sem coordenadas…`);
  const clean = (a) => a.replace(/\bs\/n\b/i, '').replace(/\s+e\s+\d+/, '').replace(/\s{2,}/g, ' ').trim();
  for (const d of rows) {
    const city = d.city || 'SP';
    const tries = [`${clean(d.address)}, ${city}, Brasil`, `${clean(d.address.split(',')[0])}, ${city}, Brasil`, d.neighborhood ? `${d.neighborhood}, ${city}, Brasil` : null].filter(Boolean);
    for (const q of tries) {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'vitrine-empreendimentos-geocoder/1.0', 'Accept-Language': 'pt-BR' } });
        const j = r.ok ? await r.json() : [];
        await sleep(1100);
        if (j[0]) { await call('POST', '/agent/coords', { id: d.id, lat: Number(j[0].lat), lng: Number(j[0].lon) }); log(`  ✓ ${d.name}`); break; }
      } catch { /* tenta a próxima forma do endereço */ }
    }
  }
}

async function stepDatabase() {
  const { DatabaseSync } = await import('node:sqlite');
  const zlib = await import('node:zlib');
  const tmp = path.join(DATA_DIR, `envio-${Date.now()}.db`);
  const db = new DatabaseSync(path.join(DATA_DIR, 'app.db'));
  db.exec(`VACUUM INTO '${tmp.replace(/'/g, "''")}'`);
  db.close();
  const c = new DatabaseSync(tmp);
  c.exec('PRAGMA journal_mode = DELETE; DELETE FROM sessions;');
  c.close();
  const gz = zlib.gzipSync(fs.readFileSync(tmp), { level: 9 });
  fs.rmSync(tmp);
  log(`Banco: enviando ${(gz.length / 1024).toFixed(0)} KB…`);
  const form = new FormData();
  form.append('file', new Blob([gz]), 'app.db.gz');
  if (args.has('--forcar')) form.append('force', '1');
  const r = await call('POST', '/agent/import-db', undefined, { form, tries: 1 });
  log(`  site agora com ${r.developments} empreendimentos`);
}

async function stepAllFiles() {
  const names = fs.readdirSync(UPLOAD_DIR).filter((n) => !n.startsWith('.') && fs.statSync(path.join(UPLOAD_DIR, n)).isFile());
  log(`Arquivos: conferindo ${names.length} arquivos de ${UPLOAD_DIR}…`);
  const r = await uploadMissing(names);
  log(`  ${r.sent} enviados (${r.checked - r.sent} já estavam no site)`);
}

let failed = false;
const step = async (name, fn) => {
  try { await fn(); } catch (e) { failed = true; log(`✗ ${name}: ${e.message}`); }
};

const ping = await call('GET', '/agent/ping').catch((e) => { console.error(`✗ Sem conexão com ${base}: ${e.message}`); process.exit(1); });
log(`Conectado a ${base} (PHP ${ping.php}, ${ping.developments} empreendimentos, envio máx. ${ping.upload_max})`);
if (args.has('--teste')) process.exit(0);

const only = ['--so-tabelao', '--so-drive', '--enviar-arquivos', '--enviar-banco'].filter((a) => args.has(a));
if (args.has('--enviar-banco')) await step('Banco', stepDatabase);
if (!only.length || args.has('--so-tabelao')) await step('Tabelão', stepTabelao);
if (!only.length || args.has('--so-drive')) await step('Drive', stepDrive);
if (args.has('--enviar-arquivos')) await step('Arquivos', stepAllFiles);
if (!only.length) await step('Mapa', stepGeocode);
log(`Fim em ${Math.round((Date.now() - t0) / 1000)}s${failed ? ' (com erros)' : ''}`);
process.exit(failed ? 1 : 0);
