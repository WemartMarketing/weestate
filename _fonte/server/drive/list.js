// Lista o conteúdo de pastas públicas do Google Drive pela visualização incorporada
// (embeddedfolderview), a mesma página que o Drive serve a quem tem o link. Sem chaves/API.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

export const folderId = (url) => String(url || '').match(/folders\/([A-Za-z0-9_-]+)/)?.[1] || null;

export async function listFolder(id) {
  const r = await fetch(`https://drive.google.com/embeddedfolderview?id=${id}`, { headers: { 'Accept-Language': 'pt-BR' } });
  if (!r.ok) throw new Error(`Drive ${r.status} na pasta ${id}`);
  const html = await r.text();
  const title = decode(html.match(/<title>([^<]*)<\/title>/)?.[1] || '');
  const entries = [];
  const re = /<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"[\s\S]*?aria-label="([^"]*)"|<div class="flip-entry" id="entry-([^"]+)"[\s\S]*?<a href="([^"]+)"/g;
  for (const block of html.split('<div class="flip-entry" ').slice(1)) {
    const eid = block.match(/^id="entry-([^"]+)"/)?.[1];
    const href = decode(block.match(/<a href="([^"]+)"/)?.[1] || '');
    const name = decode(block.match(/<div class="flip-entry-title">([^<]*)<\/div>/)?.[1] || '').trim();
    const isFolder = href.includes('/drive/folders/');
    const mime = block.match(/\/type\/([a-z0-9.+-]+\/[a-z0-9.+-]+)/i)?.[1] || (isFolder ? 'folder' : null);
    entries.push({ id: eid, name, href, isFolder, mime });
  }
  void re;
  return { id, title, entries };
}

/** Percorre a árvore (profundidade limitada) devolvendo arquivos com o caminho de pastas. */
export async function crawl(rootId, { maxDepth = 4, delay = 250 } = {}) {
  const files = [];
  const seen = new Set();
  let rootTitle = null;
  async function walk(id, pathParts, depth) {
    if (seen.has(id) || depth > maxDepth) return;
    seen.add(id);
    const f = await listFolder(id);
    if (rootTitle === null) rootTitle = f.title;
    await sleep(delay);
    for (const e of f.entries) {
      if (e.isFolder) await walk(e.id, [...pathParts, e.name], depth + 1);
      else files.push({ ...e, path: pathParts });
    }
  }
  await walk(rootId, [], 0);
  return { rootTitle, files };
}
