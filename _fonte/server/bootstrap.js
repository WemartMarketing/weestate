// Inicialização em servidor (Render/Docker):
// 1. Cria o administrador a partir de ADMIN_EMAIL / ADMIN_PASSWORD (variáveis secretas do serviço) se não houver usuários.
// 2. Banco vazio → carga inicial em segundo plano: sincroniza a fonte, importa o Drive e geocodifica.
// 3. Agenda a sincronização diária (SYNC_HOUR, padrão 7h, horário de São Paulo) no próprio processo,
//    já que o disco persistente só é acessível pelo serviço web.
import { db, getSetting, setSetting } from './db.js';
import { hashPassword } from './auth.js';
import { runSync } from './tabelao/sync.js';
import { importDrive } from './drive/import.js';

const SYSTEM = { id: null, name: 'agendamento' };

function ensureAdmin() {
  const n = db.prepare('SELECT COUNT(*) n FROM users').get().n;
  const { ADMIN_EMAIL, ADMIN_PASSWORD, ADMIN_NAME } = process.env;
  if (n === 0 && ADMIN_EMAIL && ADMIN_PASSWORD) {
    if (ADMIN_PASSWORD.length < 8) return console.warn('ADMIN_PASSWORD precisa de 8+ caracteres');
    db.prepare("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')").run(ADMIN_NAME || 'Administrador', ADMIN_EMAIL, hashPassword(ADMIN_PASSWORD));
    console.log(`Administrador ${ADMIN_EMAIL} criado.`);
  } else if (n === 0) {
    console.warn('Nenhum usuário: defina ADMIN_EMAIL e ADMIN_PASSWORD para criar o administrador.');
  }
}

async function geocodeMissing() {
  const rows = db.prepare('SELECT id, address, neighborhood, city FROM developments WHERE lat IS NULL AND address IS NOT NULL').all();
  for (const d of rows) {
    const city = d.city || 'São Paulo, SP';
    const qs = [`${d.address.replace(/\bs\/n\b/i, '')}, ${city}, Brasil`, d.neighborhood ? `${d.neighborhood}, ${city}, Brasil` : null].filter(Boolean);
    for (const q of qs) {
      try {
        const r = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&countrycodes=br&viewbox=-47.25,-23.15,-45.95,-24.05&bounded=1&q=${encodeURIComponent(q)}`, { headers: { 'User-Agent': 'tabelao-imoveis-geocoder/1.0' } });
        const j = r.ok ? await r.json() : [];
        await new Promise((res) => setTimeout(res, 1100));
        if (j[0]) { db.prepare('UPDATE developments SET lat = ?, lng = ? WHERE id = ?').run(Number(j[0].lat), Number(j[0].lon), d.id); break; }
      } catch { /* tenta o próximo */ }
    }
  }
}

let busy = false;
export async function fullRefresh(reason) {
  if (busy) return;
  busy = true;
  console.log(`[atualização] início (${reason})`);
  try {
    await new Promise((resolve) => {
      if (!runSync(SYSTEM)) return resolve();
      const t = setInterval(() => {
        const last = db.prepare('SELECT status FROM sync_runs ORDER BY id DESC LIMIT 1').get();
        if (last && last.status !== 'running') { clearInterval(t); resolve(); }
      }, 5000);
    });
    const st = await importDrive(SYSTEM, { log: () => {} });
    setSetting('last_drive_stats', JSON.stringify(st));
    await geocodeMissing();
    console.log('[atualização] concluída');
  } catch (e) {
    console.error('[atualização] erro', e);
  } finally {
    busy = false;
  }
}

function spNow() {
  const p = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false }).formatToParts(new Date());
  const g = (t) => p.find((x) => x.type === t).value;
  return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 };
}

export function startBootstrap() {
  ensureAdmin();
  const empty = db.prepare('SELECT COUNT(*) n FROM developments').get().n === 0;
  if (empty && process.env.AUTO_SEED !== '0') setTimeout(() => fullRefresh('carga inicial'), 3000);

  if (process.env.SCHEDULE_SYNC === '0') return;
  const hour = Number(process.env.SYNC_HOUR ?? 7);
  setInterval(() => {
    const now = spNow();
    if (now.hour >= hour && getSetting('last_scheduled_day') !== now.day) {
      setSetting('last_scheduled_day', now.day);
      fullRefresh('agendada');
    }
  }, 60_000);
}
