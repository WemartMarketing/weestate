// Sincronização SharePoint contra o Graph simulado (tests/graph-mock.php). Requer GRAPH_BASE_URL/GRAPH_LOGIN_URL apontando para o mock
// no .env do site de TESTE. Nunca rode contra produção.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';

const BASE = process.env.TEST_URL || 'http://localhost:8099';
let cookie = '';
const req = async (method, path, body) => {
  const r = await fetch(BASE + '/api' + path, { method, headers: { Cookie: cookie, 'X-Requested-With': 'weestate', ...(body ? { 'Content-Type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
  for (const c of r.headers.getSetCookie()) if (c.startsWith('ti_session=')) cookie = c.split(';')[0];
  return { status: r.status, data: await r.json() };
};

test('SharePoint: teste de conexão, importação inicial, detecção de alterações e sem duplicidade', async () => {
  const sql = (q) => execFileSync('mysql', ['-e', q, process.env.TEST_DB || 'www-data_weestate']);
  sql('DELETE FROM login_attempts');
  // Repetível: remove o que execuções anteriores deste teste criaram (banco de TESTE).
  sql("DELETE FROM materials WHERE source = 'sharepoint' AND id IN (SELECT material_id FROM integration_items WHERE integration_id IN (SELECT id FROM integrations WHERE name LIKE 'SharePoint teste %'))");
  sql("DELETE FROM integrations WHERE name LIKE 'SharePoint teste %'");
  assert.equal((await req('POST', '/auth/login', { email: process.env.ADMIN_EMAIL, password: process.env.ADMIN_PASSWORD })).status, 200);
  const vivaz = (await req('GET', '/master/lookups')).data.developers.find((d) => d.slug === 'vivaz').id;
  const cfg = { site_url: 'https://empresa.sharepoint.com/sites/MktTeste', library: 'Documentos Partilhados', folder: 'Vivaz - Materiais de Vendas', tenant_id: 't', client_id: 'c' };
  const bad = await req('POST', '/master/integrations', { developer_id: vivaz, name: 'SP', config: { ...cfg, site_url: 'https://evil.com/x' } });
  assert.equal(bad.status, 400);
  const created = await req('POST', '/master/integrations', { developer_id: vivaz, name: `SharePoint teste ${Date.now()}`, config: cfg, client_secret: 'errado' });
  assert.equal(created.status, 201);
  const id = created.data.id;
  const list = (await req('GET', '/master/integrations')).data.find((i) => i.id === id);
  assert.equal(list.has_secret, true);
  assert.ok(!('secret_enc' in list) && !JSON.stringify(list).includes('errado'), 'segredo nunca vai para o navegador');
  const t1 = (await req('POST', `/master/integrations/${id}/test`)).data;
  assert.equal(t1.ok, false);
  assert.match(t1.error, /401/);
  await req('PUT', `/master/integrations/${id}`, { client_secret: 'segredo-teste' });
  const t2 = (await req('POST', `/master/integrations/${id}/test`)).data;
  assert.equal(t2.ok, true, JSON.stringify(t2));
  assert.equal(t2.folders[0].folder, 'Empreendimento Exemplo');
  writeFileSync('/tmp/graph-mock-rev', '1');
  const s1 = (await req('POST', `/master/integrations/${id}/sync`)).data;
  assert.equal(s1.found, 2); assert.equal(s1.new, 2, JSON.stringify(s1));
  const s2 = (await req('POST', `/master/integrations/${id}/sync`)).data;
  assert.equal(s2.unchanged, 2); assert.equal(s2.new, 0);
  writeFileSync('/tmp/graph-mock-rev', '2');
  const s3 = (await req('POST', `/master/integrations/${id}/sync`)).data;
  assert.equal(s3.updated, 1); assert.equal(s3.unchanged, 1);
  const logs = (await req('GET', `/master/integrations/${id}/logs`)).data;
  assert.equal(logs.length, 3);
  const mats = (await req('GET', `/master/materials?source=sharepoint&status=draft&developer=${vivaz}`)).data;
  const table = mats.find((m) => m.integration_id === id && m.category === 'tabela_precos');
  assert.ok(table, 'tabela identificada pela categoria');
  assert.equal(table.version, 2, 'alteração vira nova versão');
  const notif = (await req('GET', '/me/notifications')).data.items;
  assert.ok(notif.some((n) => n.type === 'table_review'), 'administrador avisado para validar a nova tabela');
});
