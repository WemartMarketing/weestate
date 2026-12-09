// Uso: npm run create-admin -- "Nome" email@dominio.com "senha-forte"
// Cria (ou redefine a senha de) um administrador. A senha nunca vai para o frontend nem para o repositório.
import { db } from '../server/db.js';
import { hashPassword } from '../server/auth.js';

const [name, email, password] = process.argv.slice(2);
if (!name || !email || !password || password.length < 8) {
  console.error('Uso: npm run create-admin -- "Nome" email senha(mín. 8)');
  process.exit(1);
}
const ex = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
if (ex) db.prepare("UPDATE users SET name = ?, password_hash = ?, role = 'admin', active = 1 WHERE id = ?").run(name, hashPassword(password), ex.id);
else db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')").run(name, email, hashPassword(password));
console.log(`Administrador ${email} ${ex ? 'atualizado' : 'criado'}.`);
