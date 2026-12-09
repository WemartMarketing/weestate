import { db } from './db.js';

export function audit(user, action, entity, entityId, summary, diff) {
  db.prepare(
    `INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, summary, diff)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(user?.id ?? null, user?.name ?? 'sistema', action, entity, entityId ?? null, summary ?? null, diff ? JSON.stringify(diff) : null);
}

export function diffObjects(before, after, fields) {
  const d = {};
  for (const f of fields) {
    const a = before?.[f] ?? null;
    const b = after?.[f] ?? null;
    if (String(a) !== String(b)) d[f] = [a, b];
  }
  return d;
}
