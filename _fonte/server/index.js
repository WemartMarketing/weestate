import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { db, UPLOAD_DIR } from './db.js';
import { loadUser, verifyPassword, hashPassword, createSession, destroySession, loginRateLimit, ROLES } from './auth.js';
import { audit } from './audit.js';
import publicRoutes from './routes/public.js';
import adminRoutes from './routes/admin.js';
import { startBootstrap } from './bootstrap.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());
app.use(loadUser);

// Cabeçalhos de segurança básicos.
app.use((_req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  next();
});

// Proteção CSRF simples: requisições que alteram dados precisam vir do próprio site.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const origin = req.get('origin');
  if (origin && new URL(origin).host !== req.get('host')) return res.status(403).json({ error: 'Origem inválida' });
  next();
});

app.post('/api/auth/login', loginRateLimit, (req, res) => {
  const { email, password } = req.body || {};
  const u = db.prepare('SELECT * FROM users WHERE email = ?').get(String(email || ''));
  if (!u || !u.active || !verifyPassword(String(password || ''), u.password_hash)) {
    return res.status(401).json({ error: 'E-mail ou senha inválidos' });
  }
  if (u.status === 'pendente') return res.status(403).json({ error: 'Seu cadastro está em análise. Você receberá acesso assim que for aprovado.' });
  if (u.status !== 'ativo') return res.status(403).json({ error: 'Seu cadastro não foi aprovado. Fale com a equipe comercial.' });
  createSession(res, u.id);
  audit({ id: u.id, name: u.name }, 'login', 'user', u.id, u.role === 'corretor' ? 'Entrou no site' : 'Entrou no painel', null);
  res.json({ id: u.id, name: u.name, email: u.email, role: u.role, permissions: ROLES[u.role] });
});
// Cadastro público de corretores: a conta fica pendente até um administrador aprovar.
app.post('/api/auth/register', loginRateLimit, (req, res) => {
  const b = req.body || {};
  const clean = (v, max = 120) => String(v ?? '').trim().slice(0, max);
  const name = clean(b.name), email = clean(b.email, 160).toLowerCase(), phone = clean(b.phone, 30);
  const creci = clean(b.creci, 30), agency = clean(b.agency), password = String(b.password || '');
  if (name.length < 3) return res.status(400).json({ error: 'Informe seu nome completo' });
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'E-mail inválido' });
  if (phone.replace(/\D/g, '').length < 10) return res.status(400).json({ error: 'Informe um telefone com DDD' });
  if (!creci) return res.status(400).json({ error: 'Informe seu CRECI' });
  if (password.length < 8) return res.status(400).json({ error: 'A senha precisa ter pelo menos 8 caracteres' });
  if (db.prepare('SELECT 1 FROM users WHERE email = ?').get(email)) return res.status(409).json({ error: 'Já existe um cadastro com este e-mail' });
  const x = db.prepare("INSERT INTO users (name, email, password_hash, role, phone, creci, agency, status) VALUES (?, ?, ?, 'corretor', ?, ?, ?, 'pendente')")
    .run(name, email, hashPassword(password), phone, creci, agency || null);
  audit({ id: Number(x.lastInsertRowid), name }, 'register', 'user', Number(x.lastInsertRowid), `Cadastro solicitado (CRECI ${creci})`, null);
  res.status(201).json({ ok: true });
});
app.post('/api/auth/logout', (req, res) => {
  destroySession(req, res);
  res.json({ ok: true });
});
app.get('/api/auth/me', (req, res) => {
  if (!req.user) return res.status(401).json({ error: 'Não autenticado' });
  res.json({ ...req.user, permissions: ROLES[req.user.role] });
});

app.use('/api', publicRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Rota não encontrada' }));
app.use((err, _req, res, _next) => {
  console.error(err);
  res.status(err.status || 500).json({ error: err.message || 'Erro interno' });
});

app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', setHeaders: (res) => res.setHeader('Content-Security-Policy', "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'") }));

const dist = path.join(root, 'web', 'dist');
if (fs.existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api|uploads).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const port = Number(process.env.PORT) || 3001;
app.listen(port, () => {
  console.log(`API pronta em http://localhost:${port}`);
  if (process.env.NODE_ENV === 'production') startBootstrap();
});
