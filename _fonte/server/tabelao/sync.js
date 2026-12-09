// Sincronização com o Tabelão Online pela interface pública, usando Playwright
// (playwright-core + Edge/Chrome já instalados na máquina; nenhum download de navegador).
import fs from 'node:fs';
import path from 'node:path';
import { db, DATA_DIR } from '../db.js';
import { audit } from '../audit.js';
import { normalize } from './parse.js';
import { upsertFromSource } from '../developments.js';
import { collectInPage } from './collector.browser.js';

export const SOURCE_URL = 'https://tabelao-online.web.app/';
let running = null;

export function syncState() {
  return running ? { running: true, since: running.since, step: running.step } : { running: false };
}

function findBrowser() {
  const candidates = [
    process.env.BROWSER_PATH,
    'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Microsoft/Edge/Application/msedge.exe',
    'C:/Program Files/Google/Chrome/Application/chrome.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p));
}

export async function collectFromSource(log = () => {}) {
  const { chromium } = await import('playwright-core');
  const executablePath = findBrowser();
  if (!executablePath) throw new Error('Nenhum Chrome/Edge encontrado. Defina BROWSER_PATH.');
  const browser = await chromium.launch({ executablePath, headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    log('Abrindo a fonte');
    await page.goto(SOURCE_URL, { waitUntil: 'networkidle', timeout: 90000 });
    await page.waitForSelector('flt-semantics-placeholder, flt-semantics', { state: 'attached', timeout: 60000 });
    await page.waitForTimeout(2500);
    log('Lendo fichas');
    const result = await page.evaluate(`(${collectInPage.toString()})()`);
    return result;
  } finally {
    await browser.close();
  }
}

export function runSync(user) {
  if (running) return false;
  const run = db.prepare("INSERT INTO sync_runs (source) VALUES ('tabelao')").run();
  const runId = Number(run.lastInsertRowid);
  running = { since: new Date().toISOString(), step: 'iniciando' };
  (async () => {
    try {
      const raw = await collectFromSource((s) => (running.step = s));
      fs.writeFileSync(path.join(DATA_DIR, `tabelao-raw-${Date.now()}.json`), JSON.stringify(raw, null, 2));
      const records = raw.records.map(normalize).filter((r) => r.name);
      const expected = Number((raw.totalLabel || '').match(/\d+/)?.[0]) || null;
      // Só oculta registros ausentes se a coleta trouxe a lista completa.
      const fullSync = expected ? records.length >= expected : false;
      running.step = 'gravando';
      const stats = upsertFromSource(records, user, { source: 'tabelao', fullSync });
      const final = { ...stats, collected: records.length, expected, fullSync };
      db.prepare("UPDATE sync_runs SET finished_at = datetime('now'), status = 'ok', stats = ? WHERE id = ?").run(JSON.stringify(final), runId);
      audit(user, 'sync', 'sync', runId, `Sincronização: ${records.length} lidos, ${stats.created} novos, ${stats.updated} alterados`, null);
    } catch (e) {
      db.prepare("UPDATE sync_runs SET finished_at = datetime('now'), status = 'erro', error = ? WHERE id = ?").run(String(e.message || e), runId);
    } finally {
      running = null;
    }
  })();
  return true;
}
