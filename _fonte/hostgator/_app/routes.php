<?php
// Rotas da API — mesmas URLs e respostas da versão Node (server/index.js, routes/public.js, routes/admin.js),
// mais as rotas /api/agent/* usadas pelo agente que roda no computador do escritório.
declare(strict_types=1);

const ALLOWED_UPLOAD = '/\.(jpe?g|png|webp|gif|avif|pdf|docx?|xlsx?|pptx?|mp4|zip)$/i';
const TYPO = ['name', 'area', 'dorms', 'suites', 'parking', 'price_from', 'floorplan_url', 'notes', 'sort'];
const UNIT = ['typology_id', 'tower', 'number', 'floor', 'area', 'dorms', 'parking', 'price', 'status', 'income_band', 'notes'];
const MEDIA_KINDS = ['foto', 'perspectiva', 'planta', 'documento', 'link', 'video', 'tabela'];

function storeUpload(array $f): string
{
    if ($f['error'] !== UPLOAD_ERR_OK) fail(400, uploadErrorMessage((int)$f['error']));
    if (!preg_match(ALLOWED_UPLOAD, $f['name'])) fail(400, 'Tipo de arquivo não permitido');
    if ($f['size'] > 50 * 1024 * 1024) fail(400, 'Arquivo acima de 50 MB');
    $name = (int)(microtime(true) * 1000) . '-' . bin2hex(random_bytes(4)) . '.' . strtolower(pathinfo($f['name'], PATHINFO_EXTENSION));
    if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0755, true);
    if (!move_uploaded_file($f['tmp_name'], UPLOAD_DIR . '/' . $name)) fail(500, 'Não foi possível gravar o arquivo');
    return $name;
}

function legacyRole(?string $platformRole): string
{
    return ['SUPER_ADMIN' => 'admin', 'PLATFORM_OPERATOR' => 'editor'][$platformRole ?? ''] ?? 'leitor';
}

/** O empreendimento precisa pertencer a uma construtora que o usuário administra. */
function requireDevelopmentWrite(int $developmentId): void
{
    $d = one('SELECT developer_id FROM developments WHERE id = ?', [$developmentId]);
    if (!$d) fail(404, 'Não encontrado');
    if (!canWriteDeveloper($d['developer_id'] === null ? null : (int)$d['developer_id'])) fail(404, 'Não encontrado');
}

function route(string $method, string $path): void
{
    $id = null;
    $m = function (string $verb, string $pattern) use ($method, $path, &$id): bool {
        if ($verb !== $method) return false;
        if (!preg_match('#^' . $pattern . '$#', $path, $mm)) return false;
        $id = isset($mm[1]) ? $mm[1] : null;
        return true;
    };

    // ---------- Autenticação ----------
    if ($m('POST', '/auth/login')) {
        loginRateLimit();
        $b = body();
        $u = one('SELECT * FROM users WHERE email = ? AND deleted_at IS NULL', [mb_strtolower(trim((string)($b['email'] ?? '')))]);
        if (!$u || !verifyPassword((string)($b['password'] ?? ''), $u['password_hash'])) fail(401, 'E-mail ou senha inválidos');
        if (!$u['active']) fail(403, 'Acesso desativado. Fale com o administrador.');
        if (($u['status'] ?? 'ativo') === 'pendente') fail(403, 'Seu cadastro está em análise. Você terá acesso assim que for aprovado.');
        if (($u['status'] ?? 'ativo') !== 'ativo') fail(403, 'Seu cadastro não foi aprovado. Fale com a equipe comercial.');
        createSession((int)$u['id']);
        q('UPDATE users SET last_login_at = UTC_TIMESTAMP() WHERE id = ?', [$u['id']]);
        audit(['id' => $u['id'], 'name' => $u['name']], 'login', 'user', $u['id'], 'Entrou na plataforma', null);
        logAccess('login', 'user', (int)$u['id']);
        send(mePayload());
    }
    // Cadastro público de corretores: a conta fica pendente até um administrador aprovar.
    if ($m('POST', '/auth/register')) {
        loginRateLimit();
        $b = body();
        $clean = fn($k, $max = 120) => mb_substr(trim((string)($b[$k] ?? '')), 0, $max);
        $name = $clean('name'); $email = mb_strtolower($clean('email', 160)); $phone = $clean('phone', 30);
        $creci = $clean('creci', 30); $agency = $clean('agency', 160); $pw = (string)($b['password'] ?? '');
        if (mb_strlen($name) < 3) fail(400, 'Informe seu nome completo');
        if (!filter_var($email, FILTER_VALIDATE_EMAIL)) fail(400, 'E-mail inválido');
        if (strlen(preg_replace('/\D/', '', $phone)) < 10) fail(400, 'Informe um telefone com DDD');
        if ($creci === '') fail(400, 'Informe seu CRECI');
        validatePassword($pw);
        if (one('SELECT id FROM users WHERE email = ?', [$email])) fail(409, 'Já existe um cadastro com este e-mail');
        $x = insert("INSERT INTO users (name, email, password_hash, role, phone, creci, agency, status) VALUES (?, ?, ?, 'corretor', ?, ?, ?, 'pendente')",
            [$name, $email, hashPassword($pw), $phone, $creci, $agency ?: null]);
        audit(['id' => $x, 'name' => $name], 'register', 'user', $x, "Cadastro solicitado (CRECI $creci)", null);
        $staff = array_map('intval', array_column(all("SELECT id FROM users WHERE platform_role = 'SUPER_ADMIN' AND active = 1 AND deleted_at IS NULL"), 'id'));
        notifyUsers($staff, 'pending_signup', "Novo cadastro de corretor: $name", "CRECI $creci" . ($agency ? " · $agency" : ''), '/admin/usuarios');
        send(['ok' => true], 201);
    }
    if ($m('POST', '/auth/logout')) { destroySession(); send(['ok' => true]); }
    if ($m('GET', '/auth/me')) {
        requireAuth();
        send(mePayload());
    }

    // ---------- Público ----------
    if ($m('GET', '/meta')) {
        [$sc, $sa] = catalogScope('d');
        $base = "FROM developments d WHERE d.published = 1 AND $sc";
        $c = one("SELECT COUNT(*) n, MIN(min_price) pmin, MAX(min_price) pmax $base", $sa);
        $last = one("SELECT MAX(source_updated_at) v $base", $sa)['v'];
        $distinct = fn($col) => array_column(all("SELECT DISTINCT d.$col v $base AND d.$col IS NOT NULL AND d.$col <> '' ORDER BY 1", $sa), 'v');
        $vis = visibleDeveloperIds();
        $devRows = all("SELECT id, slug, name, logo_url, color_primary, public_catalog FROM developers WHERE status = 'active'" . ($vis === null ? '' : ($vis ? ' AND id IN (' . implode(',', array_map('intval', $vis)) . ')' : ' AND 0')) . ' ORDER BY name');
        send([
            'total' => $c['n'], 'priceMin' => canSeeCommercial() ? $c['pmin'] : null, 'priceMax' => canSeeCommercial() ? $c['pmax'] : null,
            'locked' => !canSeeCommercial(),
            'lastCommercialUpdate' => getSetting('last_commercial_update'), 'lastSourceUpdate' => $last,
            'regions' => $distinct('region'), 'statuses' => $distinct('status'), 'outdoor' => $distinct('outdoor_area'),
            'bands' => array_column(all("SELECT DISTINCT code v FROM income_bands b JOIN developments d ON d.id = b.development_id WHERE d.published = 1 AND $sc ORDER BY 1", $sa), 'v'),
            'developers' => array_values(array_unique(array_merge($distinct('developer'), array_column($devRows, 'name')))),
            'tenants' => $devRows, 'stages' => $distinct('construction_stage'), 'programs' => $distinct('housing_program'), 'neighborhoods' => $distinct('neighborhood'), 'cities' => $distinct('city'),
            'typologies' => array_column(all("SELECT DISTINCT t.name v FROM typologies t JOIN developments d ON d.id = t.development_id WHERE d.published = 1 AND $sc ORDER BY 1", $sa), 'v'),
            // Mapa base (público por natureza: a chave de basemaps vai na URL dos tiles; restrinja-a ao domínio no CARTO).
            'map' => [
                'cartoKey' => env('CARTO_BASEMAPS_KEY') ?: null,
                'url' => env('MAP_TILES_URL') ?: null,
                'attribution' => env('MAP_TILES_ATTRIBUTION') ?: null,
            ],
        ]);
    }
    if ($m('GET', '/developments')) {
        if (canSeeCommercial()) send(listDevelopments($_GET));
        send(array_map('stripCommercialItem', listDevelopments(publicQuery($_GET))));
    }
    if ($m('GET', '/map')) {
        if (canSeeCommercial()) send(mapSearch($_GET));
        $r = mapSearch(publicQuery($_GET));
        $r['items'] = array_map('stripCommercialItem', $r['items']);
        send($r);
    }
    if ($m('GET', '/developments/([^/]+)')) {
        $d = getDevelopmentFull('slug', urldecode($id));
        if (!$d) fail(404, 'Empreendimento não encontrado');
        $devId = $d['developer_id'] ? (int)$d['developer_id'] : null;
        $staffView = currentUser() && canWriteDeveloper($devId);
        if (!$d['published'] && !$staffView) fail(404, 'Empreendimento não encontrado');
        if (!$staffView && !canReadDeveloper($devId)) {
            if (!currentUser()) fail(401, 'Entre com sua conta para ver este empreendimento');
            fail(404, 'Empreendimento não encontrado');
        }
        $d['can_edit'] = $staffView;
        $d['favorite'] = currentUser() ? (bool)one('SELECT 1 FROM favorites WHERE user_id = ? AND development_id = ?', [currentUser()['id'], $d['id']]) : false;
        $d['materials'] = currentUser() ? publicMaterialsFor((int)$d['id']) : [];
        logAccess('view_development', 'development', (int)$d['id'], $devId);
        send(canSeeCommercial() ? $d : stripCommercialFull($d));
    }

    if (str_starts_with($path, '/agent/')) { agentRoute($method, $path); return; }
    saasRoute($method, $path);
    if (!str_starts_with($path, '/admin/')) return;

    // ---------- Empreendimentos ----------
    if ($m('GET', '/admin/developments')) { requirePerm('read'); send(listDevelopments($_GET, true)); }
    if ($m('GET', '/admin/developments/(\d+)')) {
        requirePerm('read');
        $d = getDevelopmentFull('id', (int)$id);
        if (!$d || !canWriteDeveloper($d['developer_id'] ? (int)$d['developer_id'] : null)) fail(404, 'Não encontrado');
        send($d);
    }
    if ($m('POST', '/admin/developments')) {
        $user = requirePerm('write');
        $b = body();
        if (empty($b['name'])) fail(400, 'Nome é obrigatório');
        $own = adminDeveloperIds();
        if (empty($b['developer_id'])) $b['developer_id'] = $own === null ? defaultDeveloperId() : ($own[0] ?? null);
        requireDeveloperWrite((int)$b['developer_id']);
        $newId = createDevelopment(pick($b, DEV_FIELDS) + ['income_bands' => $b['income_bands'] ?? null], $user);
        send(getDevelopmentFull('id', $newId), 201);
    }
    if ($m('PUT', '/admin/developments/(\d+)')) {
        $user = requirePerm('write');
        $b = body();
        $data = pick($b, DEV_FIELDS);
        requireDevelopmentWrite((int)$id);
        if (array_key_exists('developer_id', $data)) { if (!$data['developer_id']) unset($data['developer_id']); else requireDeveloperWrite((int)$data['developer_id']); }
        if (array_key_exists('income_bands', $b) && $b['income_bands'] !== null) $data['income_bands'] = $b['income_bands'];
        $diff = updateDevelopment((int)$id, $data, $user);
        if ($diff === null) fail(404, 'Não encontrado');
        send(getDevelopmentFull('id', (int)$id));
    }
    if ($m('DELETE', '/admin/developments/(\d+)')) {
        $user = requirePerm('write');
        requireDevelopmentWrite((int)$id);
        $d = one('SELECT id, name FROM developments WHERE id = ?', [(int)$id]);
        if (!$d) fail(404, 'Não encontrado');
        q('DELETE FROM developments WHERE id = ?', [$d['id']]);
        audit($user, 'delete', 'development', $d['id'], "Excluiu {$d['name']}", null);
        send(['ok' => true]);
    }

    // ---------- Tipologias ----------
    if ($m('POST', '/admin/developments/(\d+)/typologies')) {
        $user = requirePerm('write');
        requireDevelopmentWrite((int)$id);
        $t = pick(body(), TYPO);
        if (empty($t['name'])) fail(400, 'Nome da tipologia é obrigatório');
        $cols = array_keys($t);
        $x = insert('INSERT INTO typologies (development_id, ' . implode(',', $cols) . ') VALUES (?' . str_repeat(', ?', count($cols)) . ')', array_merge([(int)$id], array_values($t)));
        audit($user, 'create', 'typology', $x, "Tipologia {$t['name']}", null);
        send(one('SELECT * FROM typologies WHERE id = ?', [$x]), 201);
    }
    if ($m('PUT', '/admin/typologies/(\d+)')) {
        $user = requirePerm('write');
        $before = one('SELECT * FROM typologies WHERE id = ?', [(int)$id]);
        if (!$before) fail(404, 'Não encontrado');
        requireDevelopmentWrite((int)$before['development_id']);
        $t = pick(body(), TYPO);
        if ($t) q('UPDATE typologies SET ' . implode(',', array_map(fn($c) => "$c = ?", array_keys($t))) . ' WHERE id = ?', array_merge(array_values($t), [$before['id']]));
        audit($user, 'update', 'typology', $before['id'], "Tipologia {$before['name']}", diffObjects($before, $t, array_keys($t)));
        send(one('SELECT * FROM typologies WHERE id = ?', [$before['id']]));
    }
    if ($m('DELETE', '/admin/typologies/(\d+)')) {
        $user = requirePerm('write');
        $t = one('SELECT * FROM typologies WHERE id = ?', [(int)$id]);
        if ($t) requireDevelopmentWrite((int)$t['development_id']);
        if ($t) { q('DELETE FROM typologies WHERE id = ?', [$t['id']]); audit($user, 'delete', 'typology', $t['id'], "Tipologia {$t['name']}", null); }
        send(['ok' => true]);
    }

    // ---------- Unidades ----------
    if ($m('POST', '/admin/developments/(\d+)/units/bulk')) {
        $user = requirePerm('write');
        requireDevelopmentWrite((int)$id);
        $b = body();
        $ids = array_map('intval', $b['ids'] ?? []);
        if (!$ids) fail(400, 'Selecione unidades');
        $ph = implode(',', array_fill(0, count($ids), '?'));
        $status = $b['status'] ?? null; $adj = $b['adjustPercent'] ?? null;
        if ($status) q("UPDATE units SET status = ?, updated_at = UTC_TIMESTAMP() WHERE development_id = ? AND id IN ($ph)", array_merge([$status, (int)$id], $ids));
        if ($adj) q("UPDATE units SET price = ROUND(price * (1 + ? / 100.0), 2), updated_at = UTC_TIMESTAMP() WHERE development_id = ? AND id IN ($ph) AND price IS NOT NULL", array_merge([(float)$adj, (int)$id], $ids));
        audit($user, 'update', 'unit', null, 'Atualização em massa de ' . count($ids) . ' unidades' . ($status ? " → $status" : '') . ($adj ? " reajuste $adj%" : ''), null);
        send(['ok' => true]);
    }
    if ($m('POST', '/admin/developments/(\d+)/units')) {
        $user = requirePerm('write');
        requireDevelopmentWrite((int)$id);
        $u = pick(body(), UNIT);
        if (empty($u['number'])) fail(400, 'Número da unidade é obrigatório');
        $u['tower'] ??= '';
        try {
            $x = insert('INSERT INTO units (development_id, ' . implode(',', array_keys($u)) . ') VALUES (?' . str_repeat(', ?', count($u)) . ')', array_merge([(int)$id], array_values($u)));
        } catch (PDOException $e) {
            if (($e->errorInfo[1] ?? 0) !== 1062) throw $e;
            fail(409, 'Unidade já cadastrada nesta torre');
        }
        audit($user, 'create', 'unit', $x, "Unidade {$u['tower']} {$u['number']}", null);
        send(one('SELECT * FROM units WHERE id = ?', [$x]), 201);
    }
    if ($m('PUT', '/admin/units/(\d+)')) {
        $user = requirePerm('write');
        $before = one('SELECT * FROM units WHERE id = ?', [(int)$id]);
        if (!$before) fail(404, 'Não encontrado');
        requireDevelopmentWrite((int)$before['development_id']);
        $u = pick(body(), UNIT);
        if ($u) q('UPDATE units SET ' . implode(',', array_map(fn($c) => "$c = ?", array_keys($u))) . ", updated_at = UTC_TIMESTAMP() WHERE id = ?", array_merge(array_values($u), [$before['id']]));
        audit($user, 'update', 'unit', $before['id'], "Unidade {$before['tower']} {$before['number']}", diffObjects($before, $u, array_keys($u)));
        send(one('SELECT * FROM units WHERE id = ?', [$before['id']]));
    }
    if ($m('DELETE', '/admin/units/(\d+)')) {
        $user = requirePerm('write');
        $u = one('SELECT * FROM units WHERE id = ?', [(int)$id]);
        if ($u) requireDevelopmentWrite((int)$u['development_id']);
        if ($u) { q('DELETE FROM units WHERE id = ?', [$u['id']]); audit($user, 'delete', 'unit', $u['id'], "Unidade {$u['tower']} {$u['number']}", null); }
        send(['ok' => true]);
    }

    // ---------- Mídia ----------
    if ($m('POST', '/admin/developments/(\d+)/media')) {
        $user = requirePerm('write');
        $devId = (int)$id;
        requireDevelopmentWrite($devId);
        $kind = $_POST['kind'] ?? 'foto';
        $title = $_POST['title'] ?? '';
        $files = array_merge(uploadedFiles('files'), uploadedFiles('files[]'));
        $out = [];
        foreach ($files as $f) {
            $name = storeUpload($f);
            $out[] = insert('INSERT INTO media (development_id, kind, title, url, sort) VALUES (?, ?, ?, ?, 0)', [$devId, $kind, $title ?: $f['name'], "/uploads/$name"]);
        }
        if (!empty($_POST['url'])) {
            if (!preg_match('#^https?://#i', $_POST['url'])) fail(400, 'URL inválida');
            $out[] = insert('INSERT INTO media (development_id, kind, title, url, sort) VALUES (?, ?, ?, ?, 0)', [$devId, $kind, $title ?: $_POST['url'], $_POST['url']]);
        }
        if (!$files && empty($_POST['url']) && ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST)) fail(400, 'Envio acima do limite do servidor (post_max_size)');
        audit($user, 'create', 'media', $devId, count($out) . " arquivo(s) em $kind", null);
        send(['ids' => $out], 201);
    }
    if ($m('PUT', '/admin/media/(\d+)')) {
        requirePerm('write');
        $x = one('SELECT development_id FROM media WHERE id = ?', [(int)$id]);
        if (!$x) fail(404, 'Não encontrado');
        requireDevelopmentWrite((int)$x['development_id']);
        $mm = pick(body(), ['kind', 'title', 'sort']);
        if ($mm) q('UPDATE media SET ' . implode(',', array_map(fn($c) => "$c = ?", array_keys($mm))) . ' WHERE id = ?', array_merge(array_values($mm), [(int)$id]));
        send(['ok' => true]);
    }
    if ($m('DELETE', '/admin/media/(\d+)')) {
        $user = requirePerm('write');
        $x = one('SELECT * FROM media WHERE id = ?', [(int)$id]);
        if ($x) requireDevelopmentWrite((int)$x['development_id']);
        if ($x) { q('DELETE FROM media WHERE id = ?', [$x['id']]); audit($user, 'delete', 'media', $x['development_id'], "Removeu {$x['title']}", null); }
        send(['ok' => true]);
    }

    // ---------- Importação / exportação ----------
    $xlsxType = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    if ($m('GET', '/admin/import/template.xlsx')) { requirePerm('import'); sendFile(buildTemplate(), 'modelo-importacao.xlsx', $xlsxType); }
    if ($m('GET', '/admin/export.xlsx')) { requirePerm('read'); if (!isPlatformAny()) fail(403, 'Exportação completa restrita à equipe WeEstate'); sendFile(exportWorkbook(), 'empreendimentos-' . date('Y-m-d') . '.xlsx', $xlsxType); }
    if ($m('POST', '/admin/import')) {
        $user = requirePerm('import');
        $f = uploadedFiles('file')[0] ?? null;
        if (!$f) fail(400, 'Envie um arquivo');
        if ($f['error'] !== UPLOAD_ERR_OK) fail(400, uploadErrorMessage((int)$f['error']));
        try {
            $parsed = parseUpload($f['tmp_name'], $f['name']);
        } catch (RuntimeException $e) {
            fail(400, $e->getMessage());
        }
        if (($_GET['dryRun'] ?? '') === '1') {
            $existing = array_flip(array_filter(array_column(all('SELECT source_key FROM developments'), 'source_key')));
            send([
                'preview' => array_map(fn($d) => ['name' => $d['name'], 'region' => $d['region'] ?? null, 'status' => $d['status'] ?? null, 'min_price' => $d['min_price'] ?? null, 'isNew' => !isset($existing[$d['source_key'] ?? ''])], array_slice($parsed['developments'], 0, 200)),
                'developments' => count($parsed['developments']),
                'units' => count($parsed['units']),
            ]);
        }
        send(commitImport($parsed, $user, str_ends_with(strtolower($f['name']), '.json') ? 'tabelao' : 'planilha'));
    }

    // ---------- Sincronização (feita pelo agente no computador do escritório) ----------
    if ($m('GET', '/admin/sync')) {
        requirePerm('read');
        send(['mode' => 'agente', 'agentLastSeen' => getSetting('agent_last_seen'), 'state' => ['running' => false], 'runs' => all('SELECT * FROM sync_runs ORDER BY id DESC LIMIT 20')]);
    }
    if ($m('POST', '/admin/sync') || $m('POST', '/admin/drive-import')) {
        requirePerm('sync');
        fail(409, 'Nesta hospedagem a coleta é feita pelo computador do escritório (todo dia às 7h). Para rodar agora, execute "Vitrine - Sincronizacao diaria" no Agendador de Tarefas desse computador.');
    }
    if ($m('GET', '/admin/drive-import')) {
        requirePerm('read');
        send(['mode' => 'agente', 'running' => false, 'last' => getSetting('last_drive_import'), 'lastStats' => json_decode(getSetting('last_drive_stats') ?? 'null', true)]);
    }

    // ---------- Usuários ----------
    if ($m('GET', '/admin/users')) {
        requirePerm('users');
        // Equipe da plataforma + corretores que se cadastraram pelo site (/cadastro). Quem entrou por convite fica no painel Master.
        $users = all("SELECT id, name, email, COALESCE(platform_role, 'corretor') AS role, active, status, phone, creci, agency, created_at, reviewed_at, password_hash
                        FROM users WHERE deleted_at IS NULL AND (platform_role IS NOT NULL OR status <> 'ativo' OR reviewed_at IS NOT NULL)
                       ORDER BY status = 'pendente' DESC, platform_role IS NULL, name");
        foreach ($users as &$u) { $u['needs_password'] = str_starts_with($u['password_hash'], 'scrypt$'); unset($u['password_hash']); }
        send(['roles' => PLATFORM_ROLES, 'labels' => ROLE_LABELS, 'users' => $users]);
    }
    if ($m('GET', '/admin/users/pending-count')) {
        requirePerm('users');
        send(['n' => (int)one("SELECT COUNT(*) n FROM users WHERE status = 'pendente'")['n']]);
    }
    if ($m('POST', '/admin/users/(\d+)/review')) {
        $user = requirePerm('users');
        $uid = (int)$id;
        $decision = body()['decision'] ?? '';
        if (!in_array($decision, ['ativo', 'recusado'], true)) fail(400, 'Decisão inválida');
        $u = one('SELECT id, email, status FROM users WHERE id = ?', [$uid]);
        if (!$u) fail(404, 'Não encontrado');
        if ($uid === $user['id']) fail(400, 'Você não pode alterar a própria aprovação');
        q('UPDATE users SET status = ?, reviewed_at = UTC_TIMESTAMP(), reviewed_by = ? WHERE id = ?', [$decision, $user['id'], $uid]);
        if ($decision !== 'ativo') q('DELETE FROM sessions WHERE user_id = ?', [$uid]);
        audit($user, $decision === 'ativo' ? 'approve' : 'reject', 'user', $uid, "Cadastro {$u['email']} " . ($decision === 'ativo' ? 'aprovado' : 'recusado'), ['status' => [$u['status'], $decision]]);
        send(['ok' => true]);
    }
    if ($m('POST', '/admin/users')) {
        $user = requirePerm('users');
        $b = body();
        $name = trim((string)($b['name'] ?? '')); $email = mb_strtolower(trim((string)($b['email'] ?? ''))); $pw = (string)($b['password'] ?? ''); $role = $b['role'] ?? 'PLATFORM_OPERATOR';
        if (!$name || !filter_var($email, FILTER_VALIDATE_EMAIL)) fail(400, 'Nome e e-mail válidos são obrigatórios');
        validatePassword($pw);
        if (!in_array($role, PLATFORM_ROLES, true)) fail(400, 'Papel inválido');
        try {
            $x = insert('INSERT INTO users (name, email, password_hash, role, platform_role) VALUES (?, ?, ?, ?, ?)', [$name, $email, hashPassword($pw), legacyRole($role), $role]);
        } catch (PDOException $e) {
            fail(409, 'E-mail já cadastrado');
        }
        audit($user, 'create', 'user', $x, "Usuário $email ($role)", null);
        send(['id' => $x], 201);
    }
    if ($m('PUT', '/admin/users/(\d+)')) {
        $user = requirePerm('users');
        $uid = (int)$id;
        $b = body();
        $before = one('SELECT id, name, email, platform_role AS role, active FROM users WHERE id = ?', [$uid]);
        if (!$before) fail(404, 'Não encontrado');
        $u = pick($b, ['name', 'role', 'active']);
        if (array_key_exists('role', $u) && $u['role'] !== null && !in_array($u['role'], PLATFORM_ROLES, true)) fail(400, 'Papel inválido');
        if ($uid === $user['id'] && ((array_key_exists('role', $u) && $u['role'] !== 'SUPER_ADMIN') || (array_key_exists('active', $u) && !$u['active']))) fail(400, 'Você não pode remover seu próprio acesso de administrador');
        if (array_key_exists('active', $u)) $u['active'] = $u['active'] ? 1 : 0;
        if (array_key_exists('role', $u)) { $u['platform_role'] = $u['role']; $u['role'] = legacyRole($u['role']); }
        if ($u) q('UPDATE users SET ' . implode(',', array_map(fn($c) => "$c = ?", array_keys($u))) . ' WHERE id = ?', array_merge(array_values($u), [$uid]));
        if (!empty($b['password'])) {
            validatePassword((string)$b['password']);
            q('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword((string)$b['password']), $uid]);
            q('DELETE FROM sessions WHERE user_id = ?', [$uid]);
        }
        if (($u['active'] ?? null) === 0) q('DELETE FROM sessions WHERE user_id = ?', [$uid]);
        audit($user, 'update', 'user', $uid, "Usuário {$before['email']}", diffObjects($before, $u, array_keys($u)) + (!empty($b['password']) ? ['senha' => ['***', 'alterada']] : []));
        send(['ok' => true]);
    }

    // ---------- Histórico ----------
    if ($m('GET', '/admin/audit')) {
        requirePerm('read');
        $where = []; $args = [];
        $own = adminDeveloperIds();
        if ($own !== null) { $where[] = $own ? 'developer_id IN (' . implode(',', array_map('intval', $own)) . ')' : '0'; }
        if (!empty($_GET['entity'])) { $where[] = 'entity = ?'; $args[] = $_GET['entity']; }
        if (!empty($_GET['entityId'])) { $where[] = 'entity_id = ?'; $args[] = (int)$_GET['entityId']; }
        if (!empty($_GET['action'])) { $where[] = 'action = ?'; $args[] = $_GET['action']; }
        $limit = min((int)($_GET['limit'] ?? 0) ?: 100, 500);
        $offset = (int)($_GET['offset'] ?? 0);
        send(all('SELECT * FROM audit_log ' . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . ' ORDER BY id DESC LIMIT ? OFFSET ?', array_merge($args, [$limit, $offset])));
    }
}
