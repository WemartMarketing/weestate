// Gera versões leves (640 px) das capas para os cards e o mapa; a galeria continua em 1600 px.
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR } from '../server/db.js';

const rows = db.prepare("SELECT id, cover_url FROM developments WHERE cover_url LIKE '/uploads/drive-%'").all();
let ok = 0;
for (const r of rows) {
  const id = r.cover_url.match(/drive-([A-Za-z0-9_-]+?)(?:-w640)?\.jpg$/)?.[1];
  if (!id) continue;
  const name = `drive-${id}-w640.jpg`;
  const file = path.join(UPLOAD_DIR, name);
  if (!fs.existsSync(file)) {
    const res = await fetch(`https://drive.google.com/thumbnail?id=${id}&sz=w640`);
    if (!res.ok || !(res.headers.get('content-type') || '').startsWith('image/')) { console.warn('falhou', r.id); continue; }
    fs.writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  db.prepare('UPDATE developments SET cover_url = ? WHERE id = ?').run(`/uploads/${name}`, r.id);
  ok++;
}
console.log(`${ok}/${rows.length} capas leves`);
