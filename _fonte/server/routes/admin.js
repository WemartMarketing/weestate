import { Router } from 'express';
import multer from 'multer';
import path from 'node:path';
import crypto from 'node:crypto';
import { db, UPLOAD_DIR, setSetting } from '../db.js';
import { requirePerm, hashPassword, ROLES } from '../auth.js';
import { audit, diffObjects } from '../audit.js';
import { createDevelopment, updateDevelopment, DEV_FIELDS } from '../developments.js';
import { listDevelopments, getDevelopmentFull } from './public.js';
import { parseUpload, commitImport, buildTemplate, exportWorkbook } from '../importer.js';
import { runSync, syncState } from '../tabelao/sync.js';
import { importDrive } from '../drive/import.js';
import { getSetting } from '../db.js';

const r = Router();
const memUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });
const ALLOWED = /\.(jpe?g|png|webp|gif|avif|pdf|docx?|xlsx?|pptx?|mp4|zip)$/i;
const diskUpload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (_req, f, cb) => cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${path.extname(f.originalname).toLowerCase()}`),
  }),
  limits: { fileSize: 50 * 1024 * 1024 },
  fileFilter: (_req, f, cb) => cb(ALLOWED.test(f.originalname) ? null : new Error('Tipo de arquivo não permitido'), ALLOWED.test(f.originalname)),
});

const pick = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k] === '' ? null : o[k]]));
const num = (v) => (v === '' || v == null ? null : Number(v));

// ---------- Empreendimentos ----------
r.get('/developments', requirePerm('read'), (req, res) => res.json(listDevelopments(req.query, { includeUnpublished: true })));

r.get('/developments/:id', requirePerm('read'), (req, res) => {
  const d = getDevelopmentFull('id', Number(req.params.id));
  d ? res.json(d) : res.status(404).json({ error: 'Não encontrado' });
});

r.post('/developments', requirePerm('write'), (req, res) => {
  if (!req.body?.name) return res.status(400).json({ error: 'Nome é obrigatório' });
  const id = createDevelopment({ ...pick(req.body, DEV_FIELDS), income_bands: req.body.income_bands }, req.user);
  res.status(201).json(getDevelopmentFull('id', id));
});

r.put('/developments/:id', requirePerm('write'), (req, res) => {
  const diff = updateDevelopment(Number(req.params.id), { ...pick(req.body, DEV_FIELDS), income_bands: req.body.income_bands }, req.user);
  if (diff === null) return res.status(404).json({ error: 'Não encontrado' });
  res.json(getDevelopmentFull('id', Number(req.params.id)));
});

r.delete('/developments/:id', requirePerm('write'), (req, res) => {
  const d = db.prepare('SELECT id, name FROM developments WHERE id = ?').get(Number(req.params.id));
  if (!d) return res.status(404).json({ error: 'Não encontrado' });
  db.prepare('DELETE FROM developments WHERE id = ?').run(d.id);
  audit(req.user, 'delete', 'development', d.id, `Excluiu ${d.name}`, null);
  res.json({ ok: true });
});

// ---------- Tipologias ----------
const TYPO = ['name', 'area', 'dorms', 'suites', 'parking', 'price_from', 'floorplan_url', 'notes', 'sort'];
r.post('/developments/:id/typologies', requirePerm('write'), (req, res) => {
  const t = pick(req.body, TYPO);
  if (!t.name) return res.status(400).json({ error: 'Nome da tipologia é obrigatório' });
  const cols = Object.keys(t);
  const x = db.prepare(`INSERT INTO typologies (development_id, ${cols.join(',')}) VALUES (?, ${cols.map(() => '?').join(',')})`).run(Number(req.params.id), ...cols.map((c) => t[c]));
  audit(req.user, 'create', 'typology', Number(x.lastInsertRowid), `Tipologia ${t.name}`, null);
  res.status(201).json(db.prepare('SELECT * FROM typologies WHERE id = ?').get(x.lastInsertRowid));
});
r.put('/typologies/:id', requirePerm('write'), (req, res) => {
  const before = db.prepare('SELECT * FROM typologies WHERE id = ?').get(Number(req.params.id));
  if (!before) return res.status(404).json({ error: 'Não encontrado' });
  const t = pick(req.body, TYPO);
  const cols = Object.keys(t);
  if (cols.length) db.prepare(`UPDATE typologies SET ${cols.map((c) => `${c} = ?`).join(',')} WHERE id = ?`).run(...cols.map((c) => t[c]), before.id);
  audit(req.user, 'update', 'typology', before.id, `Tipologia ${before.name}`, diffObjects(before, t, cols));
  res.json(db.prepare('SELECT * FROM typologies WHERE id = ?').get(before.id));
});
r.delete('/typologies/:id', requirePerm('write'), (req, res) => {
  const t = db.prepare('SELECT * FROM typologies WHERE id = ?').get(Number(req.params.id));
  if (t) { db.prepare('DELETE FROM typologies WHERE id = ?').run(t.id); audit(req.user, 'delete', 'typology', t.id, `Tipologia ${t.name}`, null); }
  res.json({ ok: true });
});

// ---------- Unidades / disponibilidade / valores ----------
const UNIT = ['typology_id', 'tower', 'number', 'floor', 'area', 'dorms', 'parking', 'price', 'status', 'income_band', 'notes'];
r.post('/developments/:id/units', requirePerm('write'), (req, res) => {
  const u = pick(req.body, UNIT);
  if (!u.number) return res.status(400).json({ error: 'Número da unidade é obrigatório' });
  u.tower ??= '';
  const cols = Object.keys(u);
  try {
    const x = db.prepare(`INSERT INTO units (development_id, ${cols.join(',')}) VALUES (?, ${cols.map(() => '?').join(',')})`).run(Number(req.params.id), ...cols.map((c) => u[c]));
    audit(req.user, 'create', 'unit', Number(x.lastInsertRowid), `Unidade ${u.tower} ${u.number}`, null);
    res.status(201).json(db.prepare('SELECT * FROM units WHERE id = ?').get(x.lastInsertRowid));
  } catch (e) {
    res.status(409).json({ error: 'Unidade já cadastrada nesta torre' });
  }
});
r.put('/units/:id', requirePerm('write'), (req, res) => {
  const before = db.prepare('SELECT * FROM units WHERE id = ?').get(Number(req.params.id));
  if (!before) return res.status(404).json({ error: 'Não encontrado' });
  const u = pick(req.body, UNIT);
  const cols = Object.keys(u);
  if (cols.length) db.prepare(`UPDATE units SET ${cols.map((c) => `${c} = ?`).join(',')}, updated_at = datetime('now') WHERE id = ?`).run(...cols.map((c) => u[c]), before.id);
  audit(req.user, 'update', 'unit', before.id, `Unidade ${before.tower} ${before.number}`, diffObjects(before, u, cols));
  res.json(db.prepare('SELECT * FROM units WHERE id = ?').get(before.id));
});
// Atualização em massa: status e/ou reajuste percentual de preços.
r.post('/developments/:id/units/bulk', requirePerm('write'), (req, res) => {
  const { ids = [], status, adjustPercent } = req.body || {};
  if (!ids.length) return res.status(400).json({ error: 'Selecione unidades' });
  const ph = ids.map(() => '?').join(',');
  if (status) db.prepare(`UPDATE units SET status = ?, updated_at = datetime('now') WHERE development_id = ? AND id IN (${ph})`).run(status, Number(req.params.id), ...ids);
  if (adjustPercent) db.prepare(`UPDATE units SET price = ROUND(price * (1 + ? / 100.0), 2), updated_at = datetime('now') WHERE development_id = ? AND id IN (${ph}) AND price IS NOT NULL`).run(Number(adjustPercent), Number(req.params.id), ...ids);
  audit(req.user, 'update', 'unit', null, `Atualização em massa de ${ids.length} unidades${status ? ` → ${status}` : ''}${adjustPercent ? ` reajuste ${adjustPercent}%` : ''}`, null);
  res.json({ ok: true });
});
r.delete('/units/:id', requirePerm('write'), (req, res) => {
  const u = db.prepare('SELECT * FROM units WHERE id = ?').get(Number(req.params.id));
  if (u) { db.prepare('DELETE FROM units WHERE id = ?').run(u.id); audit(req.user, 'delete', 'unit', u.id, `Unidade ${u.tower} ${u.number}`, null); }
  res.json({ ok: true });
});

// ---------- Fotos, plantas e documentos ----------
r.post('/developments/:id/media', requirePerm('write'), diskUpload.array('files[]', 30), (req, res) => {
  const devId = Number(req.params.id);
  const kind = req.body.kind || 'foto';
  const ins = db.prepare('INSERT INTO media (development_id, kind, title, url, sort) VALUES (?, ?, ?, ?, ?)');
  const out = [];
  for (const f of req.files || []) {
    const x = ins.run(devId, kind, req.body.title || f.originalname, `/uploads/${f.filename}`, 0);
    out.push(Number(x.lastInsertRowid));
  }
  if (req.body.url) {
    if (!/^https?:\/\//i.test(req.body.url)) return res.status(400).json({ error: 'URL inválida' });
    out.push(Number(ins.run(devId, kind, req.body.title || req.body.url, req.body.url, 0).lastInsertRowid));
  }
  audit(req.user, 'create', 'media', devId, `${out.length} arquivo(s) em ${kind}`, null);
  res.status(201).json({ ids: out });
});
r.put('/media/:id', requirePerm('write'), (req, res) => {
  const m = pick(req.body, ['kind', 'title', 'sort']);
  const cols = Object.keys(m);
  if (cols.length) db.prepare(`UPDATE media SET ${cols.map((c) => `${c} = ?`).join(',')} WHERE id = ?`).run(...cols.map((c) => m[c]), Number(req.params.id));
  res.json({ ok: true });
});
r.delete('/media/:id', requirePerm('write'), (req, res) => {
  const m = db.prepare('SELECT * FROM media WHERE id = ?').get(Number(req.params.id));
  if (m) { db.prepare('DELETE FROM media WHERE id = ?').run(m.id); audit(req.user, 'delete', 'media', m.development_id, `Removeu ${m.title}`, null); }
  res.json({ ok: true });
});

// ---------- Importação ----------
r.get('/import/template.xlsx', requirePerm('read'), async (_req, res) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', 'attachment; filename="modelo-importacao.xlsx"');
  res.send(Buffer.from(await buildTemplate()));
});
r.get('/export.xlsx', requirePerm('read'), async (_req, res) => {
  res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  res.setHeader('Content-Disposition', `attachment; filename="empreendimentos-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  res.send(Buffer.from(await exportWorkbook()));
});
r.post('/import', requirePerm('import'), memUpload.single('file'), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Envie um arquivo' });
  try {
    const parsed = await parseUpload(req.file.buffer, req.file.originalname);
    if (req.query.dryRun === '1') {
      const existing = new Set(db.prepare('SELECT source_key FROM developments').all().map((x) => x.source_key));
      return res.json({
        preview: parsed.developments.slice(0, 200).map((d) => ({ name: d.name, region: d.region, status: d.status, min_price: d.min_price, isNew: !existing.has(d.source_key) })),
        developments: parsed.developments.length,
        units: parsed.units.length,
      });
    }
    res.json(commitImport(parsed, req.user, req.file.originalname.endsWith('.json') ? 'tabelao' : 'planilha'));
  } catch (e) {
    res.status(400).json({ error: e.message });
  }
});

// ---------- Sincronização com o Tabelão Online ----------
r.get('/sync', requirePerm('read'), (_req, res) => {
  res.json({ mode: 'local', state: syncState(), runs: db.prepare('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 20').all() });
});
r.post('/sync', requirePerm('sync'), (req, res) => {
  const started = runSync(req.user);
  if (!started) return res.status(409).json({ error: 'Já existe uma sincronização em andamento' });
  res.status(202).json({ ok: true });
});

// ---------- Material do Google Drive (pastas "Tabela/Book") ----------
let driveJob = null;
r.get('/drive-import', requirePerm('read'), (_req, res) => res.json({ running: !!driveJob, step: driveJob?.step, last: driveJob?.last || getSetting('last_drive_import'), lastStats: JSON.parse(getSetting('last_drive_stats') || 'null') }));
r.post('/drive-import', requirePerm('sync'), (req, res) => {
  if (driveJob) return res.status(409).json({ error: 'Importação do Drive já em andamento' });
  driveJob = { step: 'iniciando' };
  importDrive(req.user, { log: (l) => (driveJob.step = l) })
    .then((st) => setSetting('last_drive_stats', JSON.stringify(st)))
    .catch((e) => setSetting('last_drive_stats', JSON.stringify({ error: e.message })))
    .finally(() => { driveJob = null; });
  res.status(202).json({ ok: true });
});

// ---------- Usuários e permissões ----------
r.get('/users', requirePerm('users'), (_req, res) => {
  res.json({ roles: Object.keys(ROLES), users: db.prepare("SELECT id, name, email, role, active, status, phone, creci, agency, created_at, reviewed_at FROM users ORDER BY status = 'pendente' DESC, name").all() });
});
// Aprovação de cadastros de corretores.
r.get('/users/pending-count', requirePerm('users'), (_req, res) => res.json({ n: db.prepare("SELECT COUNT(*) n FROM users WHERE status = 'pendente'").get().n }));
r.post('/users/:id/review', requirePerm('users'), (req, res) => {
  const id = Number(req.params.id);
  const decision = req.body?.decision;
  if (!['ativo', 'recusado'].includes(decision)) return res.status(400).json({ error: 'Decisão inválida' });
  const u = db.prepare('SELECT id, email, status FROM users WHERE id = ?').get(id);
  if (!u) return res.status(404).json({ error: 'Não encontrado' });
  db.prepare("UPDATE users SET status = ?, reviewed_at = datetime('now'), reviewed_by = ? WHERE id = ?").run(decision, req.user.id, id);
  if (decision !== 'ativo') db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  audit(req.user, decision === 'ativo' ? 'approve' : 'reject', 'user', id, `Cadastro ${u.email} ${decision === 'ativo' ? 'aprovado' : 'recusado'}`, { status: [u.status, decision] });
  res.json({ ok: true });
});
r.post('/users', requirePerm('users'), (req, res) => {
  const { name, email, password, role = 'editor' } = req.body || {};
  if (!name || !email || !password || password.length < 8) return res.status(400).json({ error: 'Nome, e-mail e senha (mín. 8 caracteres) são obrigatórios' });
  if (!ROLES[role]) return res.status(400).json({ error: 'Papel inválido' });
  try {
    const x = db.prepare('INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)').run(name, email, hashPassword(password), role);
    audit(req.user, 'create', 'user', Number(x.lastInsertRowid), `Usuário ${email} (${role})`, null);
    res.status(201).json({ id: Number(x.lastInsertRowid) });
  } catch {
    res.status(409).json({ error: 'E-mail já cadastrado' });
  }
});
r.put('/users/:id', requirePerm('users'), (req, res) => {
  const id = Number(req.params.id);
  const before = db.prepare('SELECT id, name, email, role, active FROM users WHERE id = ?').get(id);
  if (!before) return res.status(404).json({ error: 'Não encontrado' });
  const u = pick(req.body, ['name', 'role', 'active']);
  if (u.role && !ROLES[u.role]) return res.status(400).json({ error: 'Papel inválido' });
  if (id === req.user.id && (u.role && u.role !== 'admin' || u.active === 0 || u.active === false)) return res.status(400).json({ error: 'Você não pode remover seu próprio acesso de administrador' });
  if (u.active !== undefined) u.active = u.active ? 1 : 0;
  const cols = Object.keys(u);
  if (cols.length) db.prepare(`UPDATE users SET ${cols.map((c) => `${c} = ?`).join(',')} WHERE id = ?`).run(...cols.map((c) => u[c]), id);
  if (req.body.password) {
    if (String(req.body.password).length < 8) return res.status(400).json({ error: 'Senha muito curta' });
    db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hashPassword(req.body.password), id);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  }
  if (u.active === 0) db.prepare('DELETE FROM sessions WHERE user_id = ?').run(id);
  audit(req.user, 'update', 'user', id, `Usuário ${before.email}`, { ...diffObjects(before, u, cols), ...(req.body.password ? { senha: ['***', 'alterada'] } : {}) });
  res.json({ ok: true });
});

// ---------- Histórico ----------
r.get('/audit', requirePerm('read'), (req, res) => {
  const where = [];
  const args = [];
  if (req.query.entity) { where.push('entity = ?'); args.push(req.query.entity); }
  if (req.query.entityId) { where.push('entity_id = ?'); args.push(num(req.query.entityId)); }
  if (req.query.action) { where.push('action = ?'); args.push(req.query.action); }
  const limit = Math.min(Number(req.query.limit) || 100, 500);
  const offset = Number(req.query.offset) || 0;
  res.json(db.prepare(`SELECT * FROM audit_log ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT ? OFFSET ?`).all(...args, limit, offset));
});

export default r;
