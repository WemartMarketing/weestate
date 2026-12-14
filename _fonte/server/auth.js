// Autenticação por sessão (cookie httpOnly) + controle de permissões por papel.
import crypto from 'node:crypto';
import { db } from './db.js';

const COOKIE = 'ti_session';
const SESSION_DAYS = 7;

export const ROLES = {
  admin: ['read', 'write', 'import', 'sync', 'users'],
  editor: ['read', 'write', 'import', 'sync'],
  leitor: ['read'],
  corretor: [], // vê preços e materiais no site; sem acesso ao painel
};

// Corretores aprovados e equipe interna veem preços, disponibilidade e materiais de vendas.
export const canSeeCommercial = (user) => !!user;

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(pw, salt, 64);
  return `scrypt$${salt.toString('hex')}$${hash.toString('hex')}`;
}

export function verifyPassword(pw, stored) {
  const [alg, saltHex, hashHex] = String(stored).split('$');
  if (alg !== 'scrypt') return false;
  const hash = crypto.scryptSync(pw, Buffer.from(saltHex, 'hex'), 64);
  return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
}

const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

export function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('base64url');
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5);
  db.prepare('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)').run(sha(token), userId, expires.toISOString());
  res.cookie(COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    expires,
    path: '/',
  });
}

export function destroySession(req, res) {
  const t = req.cookies?.[COOKIE];
  if (t) db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(sha(t));
  res.clearCookie(COOKIE, { path: '/' });
}

export function loadUser(req, _res, next) {
  const t = req.cookies?.[COOKIE];
  if (t) {
    const row = db
      .prepare(
        `SELECT u.id, u.name, u.email, u.role, u.active, u.status, s.expires_at FROM sessions s
         JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?`
      )
      .get(sha(t));
    if (row && row.active && row.status === 'ativo' && new Date(row.expires_at) > new Date()) {
      req.user = { id: row.id, name: row.name, email: row.email, role: row.role };
    }
  }
  next();
}

export function can(user, perm) {
  return !!user && (ROLES[user.role] || []).includes(perm);
}

export const requirePerm = (perm) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Não autenticado' });
  if (!can(req.user, perm)) return res.status(403).json({ error: 'Sem permissão' });
  next();
};

// Limite simples de tentativas de login por IP (memória).
const attempts = new Map();
export function loginRateLimit(req, res, next) {
  const k = req.ip;
  const now = Date.now();
  const a = (attempts.get(k) || []).filter((t) => now - t < 15 * 60e3);
  if (a.length >= 10) return res.status(429).json({ error: 'Muitas tentativas. Tente novamente em alguns minutos.' });
  a.push(now);
  attempts.set(k, a);
  next();
}
