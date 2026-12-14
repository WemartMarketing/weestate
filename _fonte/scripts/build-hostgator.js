// Atualiza o site no repositório weestate a partir deste código-fonte (pasta _fonte do próprio repositório).
//   npm run hostgator              -> compila o site e atualiza a raiz do repositório (um nível acima de _fonte)
//   npm run hostgator -- --sql     -> idem, e regera _sql/weestate.sql com os dados de data/app.db
// Depois: git add -A, git commit, git push; no servidor: git pull (ou "Update from Remote" + "Deploy HEAD Commit" no cPanel).
// Preserva: .git, .env (chaves e senhas), _fonte, _sql/weestate.sql e uploads/.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const argv = process.argv.slice(2);
const argVal = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv[i + 1] : null; };
const repo = path.resolve(argVal('--repo') || path.join(root, '..'));

// 1. .env do site: criado uma vez, depois mantido.
const envFile = path.join(repo, '.env');
if (!fs.existsSync(envFile)) {
  const rnd = (n) => crypto.randomBytes(n).toString('base64url').replace(/[-_]/g, 'x');
  fs.writeFileSync(envFile, `# Configuração do site (lida pelo PHP em _app/env.php e pelo agente em _fonte). O .htaccess bloqueia o acesso a este arquivo.
APP_URL=https://SEU-DOMINIO.com.br

# Banco MySQL criado no cPanel › Bancos de dados MySQL. O cPanel acrescenta "usuariocpanel_" na frente
# do nome do banco e do usuário; \${CPANEL_USER} é trocado por esse prefixo automaticamente.
DB_HOST=localhost
DB_PORT=3306
DB_NAME=\${CPANEL_USER}_weestate
DB_USER=\${CPANEL_USER}_weestate
DB_PASS=Wee_${rnd(12)}9!

# Administrador do painel (/admin), criado automaticamente
ADMIN_NAME=Administrador
ADMIN_EMAIL=admin@weestate.com.br
ADMIN_PASSWORD=Wee-${rnd(9)}

# Chave do agente do escritório e da página instalar.php
AGENT_TOKEN=${rnd(32)}
INSTALL_KEY=${rnd(18)}

# Mapa base CARTO Positron: chave em https://carto.com/basemaps/apikey/ (restrinja ao seu domínio)
CARTO_BASEMAPS_KEY=

# Criptografia de segredos (integrações, links de convite). Não troque depois de em uso.
APP_KEY=${crypto.randomBytes(32).toString('base64')}
# Tarefa agendada: /api/cron?key=CRON_KEY ou php _app/cli.php cron
CRON_KEY=${rnd(24)}
# Opcional: pasta privada dos materiais (padrão _privado/materiais)
# MATERIALS_DIR=
`);
}

// 2. Frontend.
console.log('• Compilando o site (vite build)…');
const b = spawnSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit', shell: process.platform === 'win32' });
if (b.status !== 0) process.exit(b.status || 1);

// 3. Atualiza a raiz do repositório.
const KEEP = new Set(['.git', '.env', '_fonte', 'uploads', '.well-known', '_sql']);
for (const e of fs.readdirSync(repo)) if (!KEEP.has(e)) fs.rmSync(path.join(repo, e), { recursive: true, force: true });
fs.rmSync(path.join(repo, 'assets'), { recursive: true, force: true });
fs.cpSync(path.join(root, 'web', 'dist'), repo, { recursive: true });
fs.cpSync(path.join(root, 'hostgator'), repo, { recursive: true });

// 4. Banco em .sql (opcional).
if (argv.includes('--sql')) {
  const r = spawnSync(process.execPath, [path.join(root, 'scripts', 'exportar-sql.js'), path.join(repo, '_sql', 'weestate.sql')], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
console.log(`\n✓ Site atualizado em ${repo}. Agora: git add -A; git commit -m "Nova versão"; git push`);
