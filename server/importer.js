// Importação de planilhas (XLSX/CSV) e JSON.
// Aba "empreendimentos" (ou primeira aba) e, opcionalmente, aba "unidades".
import ExcelJS from 'exceljs';
import { db, tx } from './db.js';
import { audit } from './audit.js';
import { normalize, parseBRL, slugify } from './tabelao/parse.js';
import { upsertFromSource } from './developments.js';

export const DEV_COLUMNS = [
  ['nome', 'name'], ['incorporadora', 'developer'], ['status', 'status'], ['regiao', 'region'],
  ['endereco', 'address'], ['bairro', 'neighborhood'], ['cidade', 'city'], ['valor_minimo', 'min_price'],
  ['area', 'area_label'], ['dormitorios', 'dorms_label'], ['vagas', 'parking_label'], ['area_externa', 'outdoor_area'],
  ['entrega', 'delivery_label'], ['unidades_disponiveis', 'units_available'], ['faixas_renda', 'income_bands'],
  ['link_tabela_book', 'book_url'], ['foto_capa', 'cover_url'], ['descricao', 'description'],
  ['condicoes_comerciais', 'commercial_conditions'], ['promocao', 'promotion'], ['atualizado_em', 'source_updated_at'],
  ['latitude', 'lat'], ['longitude', 'lng'],
];
export const UNIT_COLUMNS = [
  ['empreendimento', 'development'], ['torre', 'tower'], ['unidade', 'number'], ['andar', 'floor'], ['area', 'area'],
  ['dormitorios', 'dorms'], ['vagas', 'parking'], ['valor', 'price'], ['status', 'status'], ['faixa_renda', 'income_band'],
  ['observacoes', 'notes'],
];

const norm = (s) => slugify(String(s ?? '')).replace(/-/g, '_');

function cellValue(v) {
  if (v == null) return null;
  if (typeof v === 'object') {
    if (v instanceof Date) return v.toISOString().slice(0, 10);
    if ('result' in v) return v.result;
    if ('text' in v) return v.text;
    if ('hyperlink' in v) return v.hyperlink;
    if (v.richText) return v.richText.map((t) => t.text).join('');
  }
  return v;
}

function sheetRows(ws) {
  const rows = [];
  let header = null;
  ws.eachRow({ includeEmpty: false }, (row) => {
    const vals = row.values.slice(1).map(cellValue);
    if (!header) { header = vals.map(norm); return; }
    const o = {};
    header.forEach((h, i) => { if (h) o[h] = vals[i] ?? null; });
    if (Object.values(o).some((v) => v !== null && v !== '')) rows.push(o);
  });
  return rows;
}

function parseCSV(text) {
  const sep = (text.split('\n')[0].match(/;/g) || []).length > (text.split('\n')[0].match(/,/g) || []).length ? ';' : ',';
  const out = [];
  let row = [], field = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((x) => x !== '')) out.push(row);
      row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); out.push(row); }
  const header = out.shift().map(norm);
  return out.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] === '' ? null : r[i]])));
}

function parseBands(v) {
  if (!v) return [];
  return String(v).split(/[;|]/).map((s) => s.trim()).filter(Boolean).map((s) => {
    const [code, lim] = s.split(':');
    return { code: code.trim().toUpperCase(), income_limit: lim ? parseBRL(lim) : null };
  });
}

function toDev(row) {
  const d = {};
  for (const [col, field] of DEV_COLUMNS) {
    if (!(col in row)) continue;
    let v = row[col];
    if (field === 'income_bands') v = parseBands(v);
    else if (field === 'min_price') v = typeof v === 'number' ? v : parseBRL(v);
    else if (['units_available', 'lat', 'lng'].includes(field)) v = v === null || v === '' ? null : Number(String(v).replace(',', '.'));
    else if (field === 'source_updated_at' && v && /^\d{2}\/\d{2}\/\d{4}$/.test(v)) v = v.split('/').reverse().join('-');
    else if (v != null) v = String(v).trim();
    d[field] = v;
  }
  if (d.name) d.source_key = slugify(`${d.name}-${d.address || ''}`);
  return d;
}

export async function parseUpload(buffer, filename) {
  const ext = filename.toLowerCase().split('.').pop();
  let devRows = [], unitRows = [];
  if (ext === 'json') {
    const j = JSON.parse(buffer.toString('utf8'));
    const list = Array.isArray(j) ? j : j.records || j.developments || [];
    // Aceita tanto o formato exportado pelo coletor ({card, det, link}) quanto registros já normalizados.
    const devs = list.map((x) => (x.card || x.det ? normalize(x) : x));
    return { developments: devs, units: j.units || [] };
  }
  if (ext === 'csv') devRows = parseCSV(buffer.toString('utf8').replace(/^﻿/, ''));
  else if (ext === 'xlsx') {
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buffer);
    const devWs = wb.worksheets.find((w) => norm(w.name).startsWith('empreend')) || wb.worksheets[0];
    devRows = sheetRows(devWs);
    const uWs = wb.worksheets.find((w) => norm(w.name).startsWith('unidade'));
    if (uWs) unitRows = sheetRows(uWs);
  } else throw new Error('Formato não suportado. Use .xlsx, .csv ou .json');

  const units = unitRows.map((r) => {
    const u = {};
    for (const [col, f] of UNIT_COLUMNS) if (col in r) u[f] = r[col];
    if (u.price != null && typeof u.price !== 'number') u.price = parseBRL(u.price);
    if (u.status) u.status = norm(u.status).replace('disponível', 'disponivel');
    return u;
  });
  return { developments: devRows.map(toDev).filter((d) => d.name), units };
}

export function commitImport({ developments, units }, user, source = 'planilha') {
  const stats = developments.length ? upsertFromSource(developments, user, { source }) : { created: 0, updated: 0, unchanged: 0, errors: [] };
  let unitsUpserted = 0;
  const unitErrors = [];
  if (units?.length) {
    tx(() => {
      const findDev = db.prepare('SELECT id FROM developments WHERE name = ? COLLATE NOCASE OR slug = ?');
      const up = db.prepare(
        `INSERT INTO units (development_id, tower, number, floor, area, dorms, parking, price, status, income_band, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(development_id, tower, number) DO UPDATE SET floor=excluded.floor, area=excluded.area, dorms=excluded.dorms,
           parking=excluded.parking, price=excluded.price, status=excluded.status, income_band=excluded.income_band,
           notes=excluded.notes, updated_at=datetime('now')`
      );
      for (const u of units) {
        const dev = findDev.get(String(u.development || ''), slugify(u.development || ''));
        if (!dev || !u.number) { unitErrors.push(`Unidade ${u.number ?? '?'}: empreendimento "${u.development}" não encontrado`); continue; }
        up.run(dev.id, u.tower ?? '', String(u.number), u.floor ?? null, u.area ?? null, u.dorms ?? null, u.parking ?? null,
          u.price ?? null, ['disponivel', 'reservado', 'vendido', 'bloqueado'].includes(u.status) ? u.status : 'disponivel',
          u.income_band ?? null, u.notes ?? null);
        unitsUpserted++;
      }
    });
  }
  audit(user, 'import', 'import', null, `Importação: ${stats.created} novos, ${stats.updated} atualizados, ${unitsUpserted} unidades`, null);
  return { ...stats, unitsUpserted, errors: [...stats.errors, ...unitErrors] };
}

export async function buildTemplate() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('empreendimentos');
  ws.addRow(DEV_COLUMNS.map((c) => c[0]));
  ws.getRow(1).font = { bold: true };
  ws.columns.forEach((c) => (c.width = 20));
  const us = wb.addWorksheet('unidades');
  us.addRow(UNIT_COLUMNS.map((c) => c[0]));
  us.getRow(1).font = { bold: true };
  us.columns.forEach((c) => (c.width = 16));
  const help = wb.addWorksheet('instrucoes');
  [
    ['Preencha uma linha por empreendimento na aba "empreendimentos".'],
    ['faixas_renda: códigos separados por ";" com limite opcional. Ex.: HIS2:9726;HMP:16210'],
    ['entrega: mês abreviado/ano. Ex.: dez./27'],
    ['status (aba unidades): disponivel | reservado | vendido | bloqueado'],
    ['A coluna "empreendimento" da aba unidades deve trazer o nome exato do empreendimento.'],
  ].forEach((r) => help.addRow(r));
  return wb.xlsx.writeBuffer();
}

export async function exportWorkbook() {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet('empreendimentos');
  ws.addRow(DEV_COLUMNS.map((c) => c[0]));
  ws.getRow(1).font = { bold: true };
  const devs = db.prepare('SELECT * FROM developments ORDER BY name').all();
  for (const d of devs) {
    const bands = db.prepare('SELECT code, income_limit FROM income_bands WHERE development_id = ?').all(d.id)
      .map((b) => (b.income_limit != null ? `${b.code}:${b.income_limit}` : b.code)).join(';');
    ws.addRow(DEV_COLUMNS.map(([, f]) => (f === 'income_bands' ? bands : d[f] ?? null)));
  }
  const us = wb.addWorksheet('unidades');
  us.addRow(UNIT_COLUMNS.map((c) => c[0]));
  us.getRow(1).font = { bold: true };
  const units = db.prepare('SELECT u.*, d.name development FROM units u JOIN developments d ON d.id = u.development_id ORDER BY d.name, tower, number').all();
  for (const u of units) us.addRow(UNIT_COLUMNS.map(([, f]) => u[f] ?? null));
  return wb.xlsx.writeBuffer();
}
