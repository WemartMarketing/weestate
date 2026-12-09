// Importa o material das pastas públicas do Google Drive (link "Tabela/Book" da fonte).
// - Imagens (fotos, perspectivas, plantas, implantação): baixadas em 1600px para data/uploads (carregam rápido no celular).
// - PDFs (tabelas, books, memoriais), vídeos e documentos: vinculados ao visualizador do Drive,
//   para que o corretor sempre abra a versão vigente mantida pela fonte.
// Pastas compartilhadas por vários empreendimentos (ex.: Ares do Horto) são distribuídas pelo nome:
// um arquivo que cita outro empreendimento irmão não entra; arquivos gerais entram em todos.
import fs from 'node:fs';
import path from 'node:path';
import { db, UPLOAD_DIR, setSetting } from '../db.js';
import { audit } from '../audit.js';
import { crawl, folderId } from './list.js';

const STOP = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'residencial', 'nr', 'plano', 'mais', 'the']);
const norm = (s) => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const tokens = (s) => norm(s).split(' ').filter((t) => t.length >= 3 && !STOP.has(t));
const MAX_IMAGES = 60;

function classify(f) {
  const n = norm(`${f.path.join(' ')} ${f.name}`);
  const isImg = /^image\//.test(f.mime || '') || /\.(jpe?g|png|webp)$/i.test(f.name);
  if (isImg) {
    if (/\bplanta|\bimplanta|\bpavimento|\btipo\b|prumada/.test(n)) return 'planta';
    if (/\bficha|tabela|espelho|regra|visita|apresenta|terreno|memorial|informativo|comunicado/.test(n)) return 'documento-img';
    if (/perspectiva|fachada|\bvista\b|aerea|render/.test(n)) return 'perspectiva';
    return 'foto';
  }
  if (/^video\//.test(f.mime || '') || /\.(mp4|mov)$/i.test(f.name)) return 'video';
  if (/tabela|espelho|precos?\b/.test(n)) return 'tabela';
  return 'documento';
}

const prettyTitle = (name) =>
  name.replace(/\.(jpe?g|png|webp|pdf|mp4|docx?)$/i, '').replace(/\s*\.\s*mp4$/i, '').replace(/^[A-Z]?\s*-\s*/, '').replace(/^-\s*/, '').replace(/\s{2,}/g, ' ').trim();

async function downloadImage(id, width = 1600) {
  const name = width === 1600 ? `drive-${id}.jpg` : `drive-${id}-w${width}.jpg`;
  const file = path.join(UPLOAD_DIR, name);
  if (fs.existsSync(file) && fs.statSync(file).size > 1000) return `/uploads/${name}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const r = await fetch(`https://drive.google.com/thumbnail?id=${id}&sz=w${width}`);
    if (r.ok && (r.headers.get('content-type') || '').startsWith('image/')) {
      fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      return `/uploads/${name}`;
    }
    await new Promise((res) => setTimeout(res, 1500 * (attempt + 1)));
  }
  return null;
}

async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

const COVER_SCORE = (f) => {
  const n = norm(`${f.path.join(' ')} ${f.name}`);
  if (/fachada/.test(n)) return 0;
  if (/perspectiva|aerea|vista|portaria/.test(n)) return 1;
  if (/galeria|geral|imagem|imagens/.test(n)) return 2;
  return 3;
};

/**
 * Lê as pastas do Drive e baixa as imagens para data/uploads (cache local), sem gravar no banco.
 * Devolve, por empreendimento, os registros de mídia e a capa sugerida. Usado pela importação local
 * (applyDrivePlan) e pelo agente da HostGator (que envia o plano ao servidor).
 * @param {{id:number,name:string,book_url:string,cover_url:string|null}[]} devs
 */
export async function planDrive(devs, { log = console.log, dry = false, onPlan } = {}) {
  const groups = new Map();
  for (const d of devs) {
    const fid = folderId(d.book_url);
    if (!fid) continue;
    if (!groups.has(fid)) groups.set(fid, []);
    groups.get(fid).push(d);
  }
  const stats = { folders: 0, emptyFolders: [], images: 0, links: 0, covers: 0, failed: 0 };

  for (const [fid, siblings] of groups) {
    let tree;
    try { tree = await crawl(fid); } catch (e) { log(`✗ ${siblings[0].name}: ${e.message}`); continue; }
    stats.folders++;
    if (!tree.files.length) { stats.emptyFolders.push(siblings.map((s) => s.name).join(', ')); log(`· ${tree.rootTitle}: pasta vazia`); continue; }

    // Tokens que distinguem cada irmão dos demais.
    const all = siblings.map((s) => new Set(tokens(s.name)));
    const distinct = siblings.map((_, i) => [...all[i]].filter((t) => siblings.length === 1 || all.filter((x) => x.has(t)).length === 1));

    for (const [i, dev] of siblings.entries()) {
      const mine = tree.files.filter((f) => {
        if (siblings.length === 1) return true;
        const text = ` ${norm(`${f.path.join(' ')} ${f.name}`)} `;
        const hit = (toks) => toks.some((t) => text.includes(` ${t} `));
        if (hit(distinct[i])) return true;
        return !distinct.some((toks, j) => j !== i && hit(toks)); // arquivo geral
      });

      const imgs = mine.filter((f) => ['foto', 'perspectiva', 'planta', 'documento-img'].includes(classify(f)));
      const docs = mine.filter((f) => ['tabela', 'documento', 'video'].includes(classify(f)));
      let gallery = imgs.filter((f) => ['foto', 'perspectiva'].includes(classify(f))).slice(0, MAX_IMAGES);
      const other = imgs.filter((f) => !['foto', 'perspectiva'].includes(classify(f)));

      // Sem fotos próprias numa pasta de conjunto: usa a galeria do conjunto (fotos dos irmãos),
      // identificada no título como "Conjunto ·" para não ser confundida com imagem do próprio prédio.
      let fromSet = false;
      if (!gallery.length && siblings.length > 1) {
        gallery = tree.files.filter((f) => ['foto', 'perspectiva'].includes(classify(f))).slice(0, MAX_IMAGES);
        fromSet = gallery.length > 0;
      }
      const setIds = new Set(fromSet ? gallery.map((f) => f.id) : []);

      if (dry) {
        log(`${dev.name.padEnd(42)} fotos ${gallery.length}${fromSet ? ' (conjunto)' : ''}  plantas/fichas ${other.length}  docs ${docs.length}  ex: ${gallery.slice(0, 2).map((f) => f.name).join(' | ')}`);
        continue;
      }
      const records = [];
      const sorted = [...gallery].sort((a, b) => COVER_SCORE(a) - COVER_SCORE(b));
      const imgUrls = await pool([...sorted, ...other], 6, async (f) => ({ f, url: await downloadImage(f.id) }));
      for (const { f, url } of imgUrls) {
        if (!url) { stats.failed++; continue; }
        const k = classify(f);
        records.push({ kind: k === 'documento-img' ? 'documento' : k, title: `${setIds.has(f.id) ? 'Conjunto · ' : ''}${prettyTitle(f.name)}`, url });
      }
      for (const f of docs) records.push({ kind: classify(f), title: prettyTitle(f.name), url: `https://drive.google.com/file/d/${f.id}/view` });

      // Capa leve (640 px) para cards e mapa; a galeria usa a versão de 1600 px.
      let cover = null;
      const firstPhoto = records.find((r) => r.kind === 'foto' || r.kind === 'perspectiva');
      if (firstPhoto && (!dev.cover_url || dev.cover_url.startsWith('/uploads/drive-'))) {
        const fileId = firstPhoto.url.match(/drive-(.+)\.jpg$/)[1];
        cover = (await downloadImage(fileId, 640)) || firstPhoto.url;
        stats.covers++;
      }
      const nImg = records.filter((r) => r.url.startsWith('/uploads/')).length;
      stats.images += nImg;
      stats.links += records.length - nImg;
      const plan = { dev, rootTitle: tree.rootTitle, records, cover };
      if (onPlan) await onPlan(plan);
      log(`✓ ${dev.name}: ${nImg} imagens, ${records.length - nImg} documentos`);
    }
  }
  return stats;
}

/** Grava no banco local o plano de um empreendimento. Substitui só o que veio do Drive; mídia manual é preservada. */
export function applyDrivePlan({ dev, rootTitle, records, cover }, user) {
  const keep = new Set(records.map((r) => r.url));
  const existing = db.prepare("SELECT id, url FROM media WHERE development_id = ? AND (url LIKE '/uploads/drive-%' OR url LIKE 'https://drive.google.com/file/d/%')").all(dev.id);
  for (const m of existing) if (!keep.has(m.url)) db.prepare('DELETE FROM media WHERE id = ?').run(m.id);
  const have = new Set(existing.map((m) => m.url));
  const ins = db.prepare('INSERT INTO media (development_id, kind, title, url, sort) VALUES (?, ?, ?, ?, ?)');
  const upd = db.prepare('UPDATE media SET kind = ?, title = ?, sort = ? WHERE development_id = ? AND url = ?');
  records.forEach((r, s) => (have.has(r.url) ? upd.run(r.kind, r.title, s, dev.id, r.url) : ins.run(dev.id, r.kind, r.title, r.url, s)));
  if (cover) db.prepare('UPDATE developments SET cover_url = ? WHERE id = ?').run(cover, dev.id);
  const nImg = records.filter((r) => r.url.startsWith('/uploads/')).length;
  audit(user, 'import', 'development', dev.id, `Drive: ${nImg} imagens, ${records.length - nImg} documentos/vídeos de "${rootTitle}"`, null);
}

export async function importDrive(user, { log = console.log, onlyIds, dry = false } = {}) {
  const devs = db.prepare('SELECT id, name, book_url, cover_url FROM developments').all().filter((d) => !onlyIds || onlyIds.includes(d.id));
  const stats = await planDrive(devs, { log, dry, onPlan: (plan) => applyDrivePlan(plan, user) });
  if (!dry) setSetting('last_drive_import', new Date().toISOString());
  return stats;
}
