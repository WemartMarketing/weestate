// Gera a versão que roda na HostGator (hospedagem compartilhada com PHP).
//
//   npm run hostgator -- --repo ../weestate-deploy   -> atualiza a cópia local do repositório de deploy (branch main do weestate);
//                                                       depois: git add -A && git commit && git push, e "git pull" no cPanel
//   npm run hostgator                                -> deploy/hostgator/site + vitrine-hostgator.zip (envio manual, com o banco atual)
//
// Chaves e senhas ficam em config/hostgator.json (url, token do agente, chave de instalação, administrador).
// O banco (_dados) e as fotos (uploads) nunca entram no repositório de deploy: vivem só no servidor,
// para que um git pull não apague o que foi editado no painel. A primeira carga vai pelo agente:
//   npm run agente -- --enviar-banco    e    npm run agente -- --enviar-arquivos
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argVal = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const repoDir = argVal('--repo') ? path.resolve(argVal('--repo')) : null;
const DATA_DIR = process.env.DATA_DIR || path.join(root, 'data');

// 1. Configuração (mantida entre gerações para o agente e o login continuarem válidos).
const cfgFile = path.join(root, 'config', 'hostgator.json');
const legacy = path.join(DATA_DIR, 'hostgator.json');
const cfg = fs.existsSync(cfgFile) ? JSON.parse(fs.readFileSync(cfgFile, 'utf8')) : fs.existsSync(legacy) ? JSON.parse(fs.readFileSync(legacy, 'utf8')) : {};
const rnd = (n) => crypto.randomBytes(n).toString('base64url');
cfg.url = (argVal('--url') || cfg.url || 'https://SEU-SITE.com.br').replace(/\/+$/, '');
cfg.token ||= rnd(32);
cfg.installKey ||= rnd(18);
cfg.adminName ||= 'Administrador';
cfg.adminEmail = argVal('--admin-email') || cfg.adminEmail || 'admin@weestate.com.br';
cfg.adminPassword ||= `Wee-${rnd(9)}`;
fs.mkdirSync(path.dirname(cfgFile), { recursive: true });
fs.writeFileSync(cfgFile, JSON.stringify(cfg, null, 2) + '\n');

// 2. Frontend.
console.log('• Gerando o site (vite build)…');
const b = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (b.status !== 0) process.exit(b.status || 1);

// 3. Limpa o destino preservando .git e os dados do servidor.
const out = repoDir || path.join(root, 'deploy', 'hostgator', 'site');
fs.mkdirSync(out, { recursive: true });
for (const e of fs.readdirSync(out)) {
  if (e === '.git') continue;
  if (e === '_dados' || e === 'uploads') {
    for (const f of fs.readdirSync(path.join(out, e))) if (f === '.htaccess') fs.rmSync(path.join(out, e, f));
    continue;
  }
  fs.rmSync(path.join(out, e), { recursive: true, force: true });
}
fs.cpSync(path.join(root, 'web', 'dist'), out, { recursive: true });
fs.cpSync(path.join(root, 'hostgator'), out, { recursive: true });
fs.rmSync(path.join(out, '_app', 'config.sample.php'));

const php = (s) => String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
const sample = fs.readFileSync(path.join(root, 'hostgator', '_app', 'config.sample.php'), 'utf8');
fs.writeFileSync(path.join(out, '_app', 'config.php'), sample
  .replace('__AGENT_TOKEN__', php(cfg.token)).replace('__INSTALL_KEY__', php(cfg.installKey))
  .replace('__ADMIN_NAME__', php(cfg.adminName)).replace('__ADMIN_EMAIL__', php(cfg.adminEmail)).replace('__ADMIN_PASSWORD__', php(cfg.adminPassword)));
fs.writeFileSync(path.join(out, '.env'), [
  '# Referência das chaves desta instalação (o PHP lê _app/config.php). O .htaccess bloqueia o acesso a este arquivo.',
  `VITRINE_URL=${cfg.url}`, `ADMIN_NAME=${cfg.adminName}`, `ADMIN_EMAIL=${cfg.adminEmail}`, `ADMIN_PASSWORD=${cfg.adminPassword}`,
  `AGENT_TOKEN=${cfg.token}`, `INSTALL_KEY=${cfg.installKey}`, '',
].join('\n'));

const guide = `VITRINE NA HOSTGATOR — ACESSO

Painel: ${cfg.url}/admin
  E-mail: ${cfg.adminEmail}
  Senha:  ${cfg.adminPassword}
Verificação do servidor: ${cfg.url}/instalar.php?chave=${cfg.installKey}
Chave do agente (computador do escritório): ${cfg.token}

Implantação pelo cPanel › Git Version Control: o repositório fica clonado na pasta do domínio; cada "Update from Remote"
(git pull) atualiza o site. O banco (_dados/) e as fotos (uploads/) não estão no Git e nunca são sobrescritos.

Primeira carga, no computador do escritório (pasta do código-fonte, branch "fonte"):
  npm run agente -- --teste
  npm run agente -- --enviar-banco
  npm run agente -- --enviar-arquivos
Depois disso, a tarefa "Vitrine - Sincronizacao diaria" (7h) mantém o site atualizado.

Requisitos: PHP 8.1+ (cPanel › Selecionar versão do PHP) com pdo_sqlite, zip e mbstring; SSL ativo (o site força https).
`;
fs.writeFileSync(path.join(out, '_app', 'ACESSO.txt'), guide);

// 4. Pacote manual (fora do modo repositório): inclui o banco atual e gera o .zip.
if (!repoDir) {
  const src = path.join(DATA_DIR, 'app.db');
  if (fs.existsSync(src)) {
    const { DatabaseSync } = await import('node:sqlite');
    const dest = path.join(out, '_dados', 'app.db');
    const db = new DatabaseSync(src);
    db.exec(`VACUUM INTO '${dest.replace(/'/g, "''")}'`);
    db.close();
    const copy = new DatabaseSync(dest);
    copy.exec('PRAGMA journal_mode = DELETE; DELETE FROM sessions;');
    copy.close();
  }
  const zip = path.join(root, 'deploy', 'hostgator', 'vitrine-hostgator.zip');
  fs.rmSync(zip, { force: true });
  if (process.platform === 'win32') spawnSync('tar.exe', ['-a', '-c', '-f', zip, '-C', out, '.'], { stdio: 'inherit' });
  else spawnSync('zip', ['-qr', zip, '.'], { cwd: out, stdio: 'inherit' });
}
console.log(`\n✓ Versão HostGator pronta em ${out}\n\n${guide}`);
