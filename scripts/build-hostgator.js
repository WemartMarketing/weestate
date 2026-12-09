// Gera o pacote para a HostGator (hospedagem compartilhada com PHP):
//   npm run hostgator -- --url https://vitrine.seudominio.com.br [--com-uploads]
// Saída em deploy/hostgator/:
//   site/                   conteúdo a enviar para a pasta do domínio (public_html ou a pasta do subdomínio)
//   vitrine-hostgator.zip   o mesmo conteúdo compactado, para enviar e extrair pelo Gerenciador de Arquivos do cPanel
//   ACESSO-HOSTGATOR.txt    chaves e passo a passo (não compartilhe)
// O banco atual (data/app.db) vai junto. As fotos (data/uploads) NÃO vão no .zip por padrão:
// o agente envia as que faltarem (node scripts/agente-hostgator.js --enviar-arquivos).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argVal = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const withUploads = argv.includes('--com-uploads');
const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');
const out = path.join(root, 'deploy', 'hostgator');
const site = path.join(out, 'site');

// 1. Chaves (mantidas entre gerações para o agente continuar funcionando).
fs.mkdirSync(DATA_DIR, { recursive: true });
const cfgFile = path.join(DATA_DIR, 'hostgator.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : {};
cfg.url = (argVal('--url') || cfg.url || 'https://SEU-SITE.com.br').replace(/\/+$/, '');
cfg.token ||= crypto.randomBytes(32).toString('base64url');
cfg.installKey ||= crypto.randomBytes(18).toString('base64url');
fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2));

// 2. Frontend.
console.log('• Gerando o site (vite build)…');
const b = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (b.status !== 0) process.exit(b.status || 1);

// 3. Monta a pasta.
fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(site, { recursive: true });
fs.cpSync(path.join(root, 'web', 'dist'), site, { recursive: true });
fs.cpSync(path.join(root, 'hostgator'), site, { recursive: true });
fs.rmSync(path.join(site, '_app', 'config.sample.php'));
const sample = fs.readFileSync(path.join(root, 'hostgator', '_app', 'config.sample.php'), 'utf8');
fs.writeFileSync(path.join(site, '_app', 'config.php'), sample.replace('__AGENT_TOKEN__', cfg.token).replace('__INSTALL_KEY__', cfg.installKey));

// 4. Banco atual (cópia limpa, sem sessões abertas).
const src = path.join(DATA_DIR, 'app.db');
if (fs.existsSync(src)) {
  const dest = path.join(site, '_dados', 'app.db');
  const db = new DatabaseSync(src);
  db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
  db.close();
  const copy = new DatabaseSync(dest);
  copy.exec('PRAGMA journal_mode = DELETE; DELETE FROM sessions;');
  const n = copy.prepare('SELECT (SELECT COUNT(*) FROM developments) d, (SELECT COUNT(*) FROM media) m').get();
  copy.close();
  console.log(`• Banco incluído: ${n.d} empreendimentos, ${n.m} mídias`);
} else {
  console.log('• Sem data/app.db: o site começa vazio e o agente faz a primeira carga.');
}
if (withUploads && fs.existsSync(path.join(DATA_DIR, 'uploads'))) {
  fs.cpSync(path.join(DATA_DIR, 'uploads'), path.join(site, 'uploads'), { recursive: true });
  console.log('• Fotos incluídas no pacote');
}

// 5. Compacta.
const zip = path.join(out, 'vitrine-hostgator.zip');
const z = process.platform === 'win32'
  ? spawnSync('tar.exe', ['-a', '-c', '-f', zip, '-C', site, '.'], { stdio: 'inherit' })
  : spawnSync('zip', ['-qr', zip, '.'], { cwd: site, stdio: 'inherit' });
const zipped = z.status === 0 && fs.existsSync(zip);

// 6. Instruções.
const txt = `VITRINE NA HOSTGATOR — ACESSO E PASSO A PASSO (não compartilhe este arquivo)

Site: ${cfg.url}
Chave de instalação: ${cfg.installKey}
Página de instalação: ${cfg.url}/instalar.php?chave=${cfg.installKey}
Chave do agente: guardada em data/hostgator.json e em _app/config.php no servidor.

1. cPanel › Selecionar versão do PHP: escolha 8.2 ou 8.3 e confirme as extensões pdo_sqlite, zip e mbstring.
2. cPanel › SSL/TLS Status: rode o AutoSSL para o domínio (o site força https).
3. cPanel › Gerenciador de Arquivos: abra a pasta do domínio (public_html, ou a pasta do subdomínio),
   envie ${zipped ? 'vitrine-hostgator.zip e use "Extract"' : 'todo o conteúdo de deploy/hostgator/site'}.
   Ative "Mostrar arquivos ocultos" e confira que .htaccess e .user.ini estão lá.
4. Abra a página de instalação acima, confira os itens e crie o administrador.
5. No computador do escritório: node scripts/agente-hostgator.js --teste
   Depois envie as fotos (uma vez, pode levar 20–60 min): node scripts/agente-hostgator.js --enviar-arquivos
6. A tarefa "Vitrine - Sincronizacao diaria" (7h) passa a usar o agente automaticamente.
`;
fs.writeFileSync(path.join(out, 'ACESSO-HOSTGATOR.txt'), txt);
console.log(`\n✓ Pacote pronto em ${out}${zipped ? ' (vitrine-hostgator.zip)' : ''}\n`);
console.log(txt);
