// Testes automatizados da plataforma multi-tenant (API PHP). Rodam contra um site de TESTE com banco de teste — nunca produção.
//   TEST_URL=http://localhost:8099 ADMIN_EMAIL=... ADMIN_PASSWORD=... node --test tests/saas-api.test.mjs
// Cenários de expiração de convite usam o cliente "mysql" local (TEST_DB) para mover a data de validade para o passado.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const BASE = process.env.TEST_URL || 'http://localhost:8099';
const DB = process.env.TEST_DB || 'www-data_weestate';
const RND = Date.now().toString(36);
const PW = 'Senha1234';

class Client {
  constructor() { this.cookie = ''; }
  async req(method, path, body, { form, csrf = true, raw = false } = {}) {
    const headers = {};
    if (this.cookie) headers.Cookie = this.cookie;
    if (csrf) headers['X-Requested-With'] = 'weestate';
    let payload;
    if (form) payload = form;
    else if (body !== undefined) { headers['Content-Type'] = 'application/json'; payload = JSON.stringify(body); }
    const r = await fetch(BASE + '/api' + path, { method, headers, body: payload, redirect: 'manual' });
    const sc = r.headers.getSetCookie?.() || [];
    for (const c of sc) {
      const [kv] = c.split(';');
      if (kv.startsWith('ti_session=')) this.cookie = kv.endsWith('=') ? '' : kv;
    }
    if (raw) return r;
    const ct = r.headers.get('content-type') || '';
    const data = ct.includes('json') ? await r.json() : await r.text();
    return { status: r.status, data };
  }
  get(p) { return this.req('GET', p); }
  post(p, b, o) { return this.req('POST', p, b, o); }
  put(p, b) { return this.req('PUT', p, b); }
  async login(email, password = PW) {
    const r = await this.post('/auth/login', { email, password });
    assert.equal(r.status, 200, `login ${email}: ${JSON.stringify(r.data)}`);
    return r.data;
  }
}
const sql = (q) => execFileSync('mysql', ['-N', '-e', q, DB], { encoding: 'utf8' }).trim();
const ok = (r, code = 200) => { assert.equal(r.status, code, JSON.stringify(r.data)); return r.data; };

const master = new Client();
const S = {};
// Ambiente de teste: zera os contadores de tentativas (todas as requisições saem do mesmo IP).
sql('DELETE FROM login_attempts');

test('Plano&Plano preservado para visitantes (catálogo, mapa, detalhe)', async () => {
  const anon = new Client();
  const meta = ok(await anon.get('/meta'));
  assert.ok(meta.total >= 69, 'catálogo público da Plano&Plano');
  const list = ok(await anon.get('/developments'));
  assert.ok(list.length >= 69);
  assert.ok(list.every((d) => d.developer_slug === 'planoeplano'), 'visitante só vê catálogos públicos');
  const map = ok(await anon.get('/map?bbox=-47.2,-24.1,-45.6,-23.1'));
  assert.ok(map.total > 0 && map.items.length > 0);
  const det = ok(await anon.get('/developments/' + list[0].slug));
  assert.equal(det.slug, list[0].slug);
  assert.ok(Array.isArray(det.units) && Array.isArray(det.media));
  S.ppSlug = list[0].slug; S.ppId = list[0].id;
});

test('CSRF: escrita sem o cabeçalho do site é recusada', async () => {
  const r = await new Client().post('/auth/login', { email: 'x@x.com', password: 'y' }, { csrf: false });
  assert.equal(r.status, 403);
});

test('Master cadastra construtora, plano, organizações e gerentes', async () => {
  const me = await master.login(process.env.ADMIN_EMAIL, process.env.ADMIN_PASSWORD);
  assert.equal(me.platform_role, 'SUPER_ADMIN');
  const look = ok(await master.get('/master/lookups'));
  S.vivaz = look.developers.find((d) => d.slug === 'vivaz').id;
  S.pp = look.developers.find((d) => d.slug === 'planoeplano').id;
  const dev = ok(await master.post('/master/developers', { name: `Construtora Teste ${RND}`, slug: `teste-${RND}`, cnpj: '11.222.333/0001-81', color_primary: '#123456', public_catalog: false }), 201);
  assert.equal(dev.slug, `teste-${RND}`);
  assert.equal((await master.post('/master/developers', { name: 'X', slug: 'admin' })).status, 400, 'slug reservado');
  assert.equal((await master.post('/master/developers', { name: 'X', cnpj: '11.111.111/1111-11' })).status, 400, 'CNPJ inválido');
  const plan = ok(await master.post('/master/plans', { name: `Plano teste ${RND}`, price_monthly: '199,90', max_brokers: 2, max_teams: 2, features: ['catalogo', 'convites'] }), 201);
  S.plan = plan.id;
  const today = new Date().toISOString().slice(0, 10);
  const next = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  const mk = async (name, developer_id, extra = {}) => ok(await master.post('/master/organizations', { name, developer_id, plan_id: S.plan, email: `org-${RND}@ex.com`, subscription: { status: 'active', current_period_end: next, started_at: today }, ...extra }), 201).id;
  S.orgA = await mk(`Org A ${RND}`, S.vivaz, { max_users: 3 });
  S.orgB = await mk(`Org B ${RND}`, S.vivaz);
  S.orgC = await mk(`Org C ${RND}`, S.pp);
  const mgr = async (org, n) => ok(await master.post('/master/managers', { org_id: org, name: `Gerente ${n}`, email: `ger${n}-${RND}@ex.com`, password: PW, team_name: `Equipe ${n}` }), 201);
  S.mgrA = await mgr(S.orgA, 'A'); S.mgrB = await mgr(S.orgB, 'B'); S.mgrC = await mgr(S.orgC, 'C');
  assert.ok(S.mgrA.team_id);
  // Empreendimento da Vivaz (dados de teste, não publicados em produção)
  const v = ok(await master.post('/admin/developments', { name: `Teste Vivaz ${RND}`, developer_id: S.vivaz, min_price: 300000, neighborhood: 'Teste', city: 'São Paulo', published: 1 }), 201);
  S.vivDev = v; 
  const ov = ok(await master.get('/master/overview'));
  assert.ok(ov.counts.organizations_active >= 3 && ov.counts.managers_active >= 3);
  assert.ok(typeof ov.counts.mrr === 'number');
});

const mA = new Client(), mB = new Client(), mC = new Client();
test('Gerente gera convites (token seguro, não sequencial)', async () => {
  await mA.login(`gerA-${RND}@ex.com`); await mB.login(`gerB-${RND}@ex.com`); await mC.login(`gerC-${RND}@ex.com`);
  const ctx = ok(await mA.get('/manager/context'));
  assert.equal(ctx.organizations.length, 1);
  assert.equal(ctx.organizations[0].id, S.orgA);
  const inv = ok(await mA.post('/manager/invites', { org_id: S.orgA, team_id: S.mgrA.team_id, label: 'WhatsApp', expires_days: 7 }), 201);
  assert.match(inv.url, /\/vivaz\/convite\/[A-Za-z0-9_-]{30,}$/);
  S.invA = inv; S.tokA = inv.url.split('/').pop();
  const invB = ok(await mB.post('/manager/invites', { org_id: S.orgB, auto_approve: true, max_uses: 5 }), 201);
  S.tokB = invB.url.split('/').pop(); S.invB = invB;
  const invC = ok(await mC.post('/manager/invites', { org_id: S.orgC, auto_approve: true }), 201);
  S.tokC = invC.url.split('/').pop();
  assert.notEqual(S.tokA, String(inv.id));
  const info = ok(await new Client().get('/invites/' + S.tokA));
  assert.equal(info.developer.slug, 'vivaz');
  assert.equal(info.manager, 'Gerente A');
});

const b1 = new Client(), b2 = new Client(), b3 = new Client(), bC = new Client();
const signup = (c, tok, n, extra = {}) => c.post(`/invites/${tok}/accept`, { name: `Corretor ${n} Teste`, email: `cor${n}-${RND}@ex.com`, phone: '11999990000', creci: '12345-F', password: PW, password_confirm: PW, accept_terms: true, accept_privacy: true, ...extra });

test('Cadastro pelo convite: aprovação manual', async () => {
  assert.equal((await signup(new Client(), S.tokA, 'x', { accept_terms: false })).status, 400, 'termos obrigatórios');
  const r = ok(await signup(b1, S.tokA, 1), 201);
  assert.equal(r.status, 'pending');
  const t = ok(await b1.get('/tenants/vivaz'));
  assert.equal(t.can_read, false, 'pendente não acessa o catálogo');
  assert.equal((await b1.get('/developments/' + S.vivDev.slug)).status, 404);
  const members = ok(await mA.get(`/manager/members?org=${S.orgA}&status=pending`));
  const mem = members.find((x) => x.email === `cor1-${RND}@ex.com`);
  assert.ok(mem);
  S.mem1 = mem.id;
  const notif = ok(await mA.get('/me/notifications'));
  assert.ok(notif.items.some((n) => n.type === 'member_pending'));
  ok(await mA.put(`/manager/members/${mem.id}`, { status: 'active' }));
  const t2 = ok(await b1.get('/tenants/vivaz'));
  assert.equal(t2.can_read, true);
  ok(await b1.get('/developments/' + S.vivDev.slug));
  const n1 = ok(await b1.get('/me/notifications'));
  assert.ok(n1.items.some((n) => n.type === 'member_approved'));
});

test('Cadastro pelo convite: aprovação automática e conta única com vários vínculos', async () => {
  const r = ok(await signup(b2, S.tokB, 2), 201);
  assert.equal(r.status, 'active');
  ok(await b2.get('/developments/' + S.vivDev.slug));
  // O mesmo e-mail entrando em outra equipe exige a senha da conta existente (sem contas duplicadas)
  assert.equal((await signup(new Client(), S.tokC, 2, { password: 'Errada123', password_confirm: 'Errada123' })).status, 409);
  const r2 = ok(await signup(new Client(), S.tokC, 2), 201);
  assert.equal(r2.me.memberships.length, 2);
});

test('Corretor acessa só catálogos autorizados; troca de IDs/URLs não dá acesso', async () => {
  ok(await signup(bC, S.tokC, 'c'), 201);
  const list = ok(await bC.get('/developments'));
  assert.ok(list.every((d) => d.developer_slug === 'planoeplano'), 'corretor da Plano&Plano não vê Vivaz');
  assert.equal((await bC.get('/developments/' + S.vivDev.slug)).status, 404);
  assert.equal(ok(await bC.get('/tenants/vivaz')).can_read, false);
  assert.ok(!ok(await bC.get('/developments?cons=vivaz')).length);
  assert.equal((await new Client().get('/developments/' + S.vivDev.slug)).status, 401);
  assert.equal((await bC.post(`/me/favorites/${S.vivDev.id}`)).status, 404);
  ok(await bC.post(`/me/favorites/${S.ppId}`));
  assert.equal(ok(await bC.get('/me/favorites')).length, 1);
});

test('Isolamento entre equipes e escalonamento de privilégio', async () => {
  assert.equal((await mA.get(`/manager/members?org=${S.orgB}`)).status, 404);
  const bm = ok(await mB.get(`/manager/members?org=${S.orgB}`))[0];
  assert.equal((await mA.put(`/manager/members/${bm.id}`, { status: 'suspended' })).status, 404);
  assert.equal((await mA.get(`/manager/invites?org=${S.orgB}`)).status, 404);
  assert.equal((await mA.post(`/manager/invites/${S.invB.id}/revoke`)).status, 404);
  assert.equal((await mA.get('/master/organizations')).status, 403);
  assert.equal((await b1.get('/manager/context')).status, 403);
  assert.equal((await b1.get('/master/overview')).status, 403);
  assert.equal((await b1.put('/admin/users/1', { role: 'SUPER_ADMIN' })).status, 403);
  assert.equal((await b1.get('/admin/developments')).status, 403);
  // Gerente não altera outro gerente (apenas corretores)
  const mgrs = ok(await master.get(`/master/members?role=TEAM_MANAGER&org=${S.orgA}`));
  assert.equal((await mA.put(`/manager/members/${mgrs[0].id}`, { status: 'removed' })).status, 404);
});

test('Convite expirado, revogado e limite de usuários', async () => {
  sql(`UPDATE invitations SET expires_at = UTC_TIMESTAMP() - INTERVAL 1 DAY WHERE id = ${S.invA.id}`);
  assert.equal((await new Client().get('/invites/' + S.tokA)).status, 410);
  sql(`UPDATE invitations SET expires_at = UTC_TIMESTAMP() + INTERVAL 1 DAY WHERE id = ${S.invA.id}`);
  // limite org A = 3 usuários: gerente + corretor 1 + corretor 3 → o 4º falha
  ok(await signup(b3, S.tokA, 3), 201);
  const r = await signup(new Client(), S.tokA, 4);
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Limite/);
  ok(await mA.post(`/manager/invites/${S.invA.id}/revoke`));
  assert.equal((await new Client().get('/invites/' + S.tokA)).status, 410);
  assert.equal((await signup(new Client(), S.tokA, 5)).status, 410);
});

test('Assinatura suspensa bloqueia o acesso e os convites', async () => {
  ok(await master.put(`/master/organizations/${S.orgA}`, { status: 'suspended' }));
  assert.equal(ok(await b1.get('/tenants/vivaz')).can_read, false);
  assert.equal((await b1.get('/developments/' + S.vivDev.slug)).status, 404);
  assert.equal((await mA.post('/manager/invites', { org_id: S.orgA })).status, 403);
  const ctx = ok(await mA.get('/manager/context'));
  assert.equal(ctx.organizations[0].access.ok, false, 'gerente ainda vê a situação da assinatura');
  ok(await master.put(`/master/organizations/${S.orgA}`, { status: 'active' }));
  ok(await master.post(`/master/organizations/${S.orgA}/subscription`, { status: 'past_due' }), 201);
  assert.equal(ok(await b1.get('/tenants/vivaz')).can_read, true, 'inadimplente: período de tolerância');
  ok(await master.post(`/master/organizations/${S.orgA}/subscription`, { status: 'suspended' }), 201);
  assert.equal(ok(await b1.get('/tenants/vivaz')).can_read, false);
  ok(await master.post(`/master/organizations/${S.orgA}/subscription`, { status: 'active', current_period_end: new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10) }), 201);
});

test('Atualização centralizada do empreendimento chega a todas as equipes autorizadas', async () => {
  ok(await master.put(`/admin/developments/${S.vivDev.id}`, { min_price: 315000 }));
  for (const c of [b1, b2]) {
    const d = ok(await c.get('/developments/' + S.vivDev.slug));
    assert.equal(d.min_price, 315000);
  }
  const n = ok(await b2.get('/me/notifications'));
  assert.ok(n.items.some((x) => x.type === 'price_update'));
  assert.ok(!ok(await bC.get('/me/notifications')).items.some((x) => x.type === 'price_update'), 'outra construtora não é notificada');
});

test('Materiais: upload, publicação, versões e download autorizado', async () => {
  const fd = new FormData();
  fd.set('developer_id', String(S.vivaz));
  fd.set('development_id', String(S.vivDev.id));
  fd.set('category', 'tabela_precos');
  fd.set('status', 'draft');
  fd.append('files', new Blob(['%PDF-1.4 teste ' + RND], { type: 'application/pdf' }), `tabela-${RND}.pdf`);
  const up = ok(await master.post('/master/materials', undefined, { form: fd }), 201);
  const mid = up.items[0].material_id;
  assert.equal((await b2.req('GET', `/materials/${mid}/download`, undefined, { raw: true })).status, 404, 'rascunho não é baixável');
  ok(await master.put(`/master/materials/${mid}`, { status: 'published' }));
  const dl = await b2.req('GET', `/materials/${mid}/download`, undefined, { raw: true });
  assert.equal(dl.status, 200);
  assert.match(dl.headers.get('content-disposition'), /attachment/);
  assert.match(await dl.text(), new RegExp(RND));
  assert.equal((await bC.req('GET', `/materials/${mid}/download`, undefined, { raw: true })).status, 404, 'outra construtora');
  assert.equal((await new Client().req('GET', `/materials/${mid}/download`, undefined, { raw: true })).status, 401);
  const fd2 = new FormData();
  fd2.append('file', new Blob(['%PDF-1.4 v2 ' + RND], { type: 'application/pdf' }), `tabela-${RND}-v2.pdf`);
  const v2 = ok(await master.post(`/master/materials/${mid}/versions`, undefined, { form: fd2 }), 201);
  assert.equal(v2.version, 2);
  const det = ok(await master.get(`/master/materials/${mid}`));
  assert.equal(det.versions.length, 2);
  assert.ok(ok(await b2.get('/me/notifications')).items.some((x) => x.type === 'new_price_table'));
  assert.ok(ok(await b2.get('/me/materials')).items.some((x) => x.id === mid));
  assert.ok(!ok(await bC.get('/me/materials')).items.some((x) => x.id === mid));
  // Arquivo privado não é servido diretamente
  const priv = await fetch(BASE + '/_privado/materiais/');
  assert.ok([403, 404].includes(priv.status));
});

test('Administrador da construtora: só o próprio catálogo', async () => {
  ok(await master.post('/master/developer-admins', { developer_id: S.vivaz, name: 'Admin Vivaz', email: `admviv-${RND}@ex.com`, password: PW }), 201);
  const da = new Client();
  await da.login(`admviv-${RND}@ex.com`);
  ok(await da.put(`/admin/developments/${S.vivDev.id}`, { description: 'Editado pelo admin da construtora' }));
  assert.equal((await da.put(`/admin/developments/${S.ppId}`, { description: 'x' })).status, 404);
  assert.equal((await da.post('/admin/developments', { name: 'Invasão', developer_id: S.pp })).status, 403);
  const list = ok(await da.get('/admin/developments'));
  assert.ok(list.every((d) => d.developer_id === S.vivaz));
  assert.equal((await da.get('/master/plans')).status, 403);
  assert.equal((await da.get('/admin/export.xlsx')).status, 403);
});

test('Modo suporte auditado', async () => {
  const bm = ok(await master.get(`/master/members?role=BROKER&org=${S.orgB}`))[0];
  assert.equal((await master.post(`/master/support/${bm.user_id}`, {})).status, 400, 'motivo obrigatório');
  const me = ok(await master.post(`/master/support/${bm.user_id}`, { reason: 'Teste automatizado' }));
  assert.equal(me.id, bm.user_id);
  assert.ok(me.impersonator);
  const back = ok(await master.post('/auth/support/stop'));
  assert.equal(back.platform_role, 'SUPER_ADMIN');
  const aud = ok(await master.get('/master/audit?support=1'));
  assert.ok(aud.some((a) => a.action === 'support_start'));
});

test('Rate limiting no login', async () => {
  const c = new Client();
  let last;
  for (let i = 0; i < 12; i++) last = await c.post('/auth/login', { email: `nao-existe-${RND}@ex.com`, password: 'errada' });
  assert.equal(last.status, 429);
  sql(`DELETE FROM login_attempts WHERE ip LIKE 'login|%'`);
});

test('Cadastro pelo site: pendente até aprovação; visitante sem valores; corretor aprovado vê valores', async () => {
  const anon = new Client();
  const list = ok(await anon.get('/developments'));
  assert.ok(list.every((d) => d.min_price === null && d.locked === true), 'visitante não recebe preços');
  const det = ok(await anon.get('/developments/' + S.ppSlug));
  assert.equal(det.locked, true); assert.equal(det.units.length, 0);
  assert.equal(ok(await anon.get('/meta')).priceMin, null);
  const email = `site-${RND}@ex.com`;
  assert.equal((await anon.post('/auth/register', { name: 'Corretor Site', email, phone: '11977776666', creci: '99999-F', agency: 'Imob X', password: 'curta' })).status, 400);
  ok(await anon.post('/auth/register', { name: 'Corretor Site', email, phone: '11977776666', creci: '99999-F', agency: 'Imob X', password: PW }), 201);
  assert.equal((await anon.post('/auth/register', { name: 'Corretor Site', email, phone: '11977776666', creci: '99999-F', password: PW })).status, 409);
  const c = new Client();
  assert.equal((await c.post('/auth/login', { email, password: PW })).status, 403, 'pendente não entra');
  const users = ok(await master.get('/admin/users')).users;
  const u = users.find((x) => x.email === email);
  assert.equal(u.status, 'pendente'); assert.equal(u.role, 'corretor');
  const notif = ok(await master.get('/me/notifications'));
  assert.ok(notif.items.some((n) => n.type === 'pending_signup' && n.title.includes('Corretor Site')), 'Master avisado do cadastro');
  ok(await master.post(`/admin/users/${u.id}/review`, { decision: 'ativo' }));
  const me = await c.login(email);
  assert.equal(me.areas.master, false); assert.equal(me.areas.manager, false);
  assert.equal((await c.get('/admin/users')).status, 403, 'corretor sem acesso ao painel');
  const seen = ok(await c.get('/developments'));
  assert.ok(seen.some((d) => d.min_price !== null), 'aprovado vê valores');
  assert.ok(seen.every((d) => d.developer_slug === 'planoeplano'), 'sem vínculo: só catálogos públicos');
  ok(await master.post(`/admin/users/${u.id}/review`, { decision: 'recusado' }));
  assert.equal((await c.get('/auth/me')).status, 401, 'recusado perde a sessão');
});
