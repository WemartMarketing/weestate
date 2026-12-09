// Preenche latitude/longitude dos empreendimentos sem coordenadas usando o Nominatim (OpenStreetMap).
// Respeita o limite de 1 requisição/segundo. Coordenadas podem ser corrigidas no painel.
import { db } from '../server/db.js';

const rows = db.prepare('SELECT id, name, address, neighborhood, city, region FROM developments WHERE lat IS NULL AND address IS NOT NULL').all();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const clean = (a) => a.replace(/\bs\/n\b/i, '').replace(/\s+e\s+\d+/, '').replace(/\s{2,}/g, ' ').trim();
async function search(q) {
  const u = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&viewbox=-47.25,-23.15,-45.95,-24.05&bounded=1&q=${encodeURIComponent(q)}`;
  const r = await fetch(u, { headers: { 'User-Agent': 'tabelao-imoveis-geocoder/1.0', 'Accept-Language': 'pt-BR' } });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  const j = await r.json();
  return j[0] ? { lat: Number(j[0].lat), lng: Number(j[0].lon) } : null;
}
let ok = 0;
for (const d of rows) {
  const city = d.city || 'São Paulo, SP';
  const street = clean(d.address.split(',')[0]);
  const tries = [`${clean(d.address)}, ${city}, Brasil`, `${street}, ${city}, Brasil`, d.neighborhood ? `${d.neighborhood}, ${city}, Brasil` : null].filter(Boolean);
  let hit = null;
  for (const q of tries) {
    try { hit = await search(q); } catch (e) { console.warn(d.name, e.message); }
    await sleep(1100);
    if (hit) break;
  }
  if (hit) { db.prepare('UPDATE developments SET lat = ?, lng = ? WHERE id = ?').run(hit.lat, hit.lng, d.id); ok++; }
  console.log(hit ? '✓' : '✗', d.name);
}
console.log(`${ok}/${rows.length} geocodificados`);
