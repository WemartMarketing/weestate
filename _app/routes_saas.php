<?php
// Rotas da plataforma multi-tenant: ambientes por construtora, convites, área do corretor, painel do gerente e Master WeEstate.
// Regra geral: cada rota confere sessão + vínculo + escopo no servidor. IDs da URL/formulário só são usados depois de conferidos.
declare(strict_types=1);

const DEV_EDIT = ['name', 'legal_name', 'cnpj', 'slug', 'logo_url', 'color_primary', 'color_secondary', 'website', 'description', 'regions',
    'contact_name', 'contact_email', 'contact_phone', 'status', 'public_catalog', 'signup_message', 'materials_source'];
const DEV_SELF_EDIT = ['logo_url', 'color_primary', 'color_secondary', 'website', 'description', 'signup_message', 'contact_name', 'contact_email', 'contact_phone'];
const ORG_EDIT = ['name', 'developer_id', 'responsible_name', 'document', 'email', 'whatsapp', 'plan_id', 'max_users', 'max_teams', 'contracted_at', 'expires_at', 'status', 'notes'];
const PLAN_EDIT = ['name', 'price_monthly', 'price_yearly', 'max_brokers', 'max_managers', 'max_teams', 'all_developers', 'developer_ids', 'features', 'trial_days', 'rules', 'status'];
const SUB_EDIT = ['plan_id', 'status', 'billing_cycle', 'amount', 'started_at', 'current_period_end', 'trial_ends_at', 'gateway', 'gateway_ref', 'notes'];
const PLAN_FEATURES = ['catalogo' => 'Catálogo e filtros', 'mapa' => 'Mapa', 'materiais' => 'Materiais comerciais', 'favoritos' => 'Favoritos e comparador',
    'convites' => 'Links de convite', 'relatorios' => 'Relatórios da equipe', 'multiequipes' => 'Várias equipes', 'notificacoes' => 'Notificações'];

// ---------- Validação ----------
function str(array $b, string $k, int $max = 255): ?string
{
    if (!array_key_exists($k, $b) || $b[$k] === null) return null;
    $v = trim((string)$b[$k]);
    return $v === '' ? null : mb_substr($v, 0, $max);
}
function validEmail(?string $e): string
{
    $e = mb_strtolower(trim((string)$e));
    if (!filter_var($e, FILTER_VALIDATE_EMAIL)) fail(400, 'E-mail inválido');
    return $e;
}
function onlyDigits(?string $s): ?string { $d = preg_replace('/\D+/', '', (string)$s); return $d === '' ? null : $d; }
function validDocument(?string $doc): ?string
{
    $d = onlyDigits($doc);
    if ($d === null) return null;
    if (strlen($d) === 11 ? !validCpf($d) : (strlen($d) === 14 ? !validCnpj($d) : true)) fail(400, 'CPF/CNPJ inválido');
    return $d;
}
function validCpf(string $c): bool
{
    if (preg_match('/^(\d)\1{10}$/', $c)) return false;
    for ($t = 9; $t < 11; $t++) {
        $s = 0;
        for ($i = 0; $i < $t; $i++) $s += (int)$c[$i] * (($t + 1) - $i);
        if ((int)$c[$t] !== ((10 * $s) % 11) % 10) return false;
    }
    return true;
}
function validCnpj(string $c): bool
{
    if (preg_match('/^(\d)\1{13}$/', $c)) return false;
    foreach ([12, 13] as $t) {
        $w = $t === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
        $s = 0;
        for ($i = 0; $i < $t; $i++) $s += (int)$c[$i] * $w[$i];
        $r = $s % 11;
        if ((int)$c[$t] !== ($r < 2 ? 0 : 11 - $r)) return false;
    }
    return true;
}
function validColor(?string $c): ?string
{
    if ($c === null || $c === '') return null;
    if (!preg_match('/^#[0-9a-fA-F]{6}$/', $c)) fail(400, 'Cor inválida (use #RRGGBB)');
    return strtoupper($c);
}
function validUrl(?string $u): ?string
{
    if ($u === null || $u === '') return null;
    if (!preg_match('#^(https?://|/uploads/)#i', $u)) fail(400, 'URL inválida (use https://)');
    return $u;
}
function validDate(?string $d): ?string
{
    if ($d === null || $d === '') return null;
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $d)) fail(400, 'Data inválida');
    return $d;
}
function intOrNull($v): ?int { return $v === null || $v === '' ? null : (int)$v; }
function updateRow(string $table, int $id, array $data): void
{
    if (!$data) return;
    q("UPDATE `$table` SET " . implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($data))) . ($table !== 'teams' && $table !== 'memberships' ? ', updated_at = UTC_TIMESTAMP()' : '') . ' WHERE id = ?', array_merge(array_values($data), [$id]));
}
function insertRow(string $table, array $data): int
{
    return insert("INSERT INTO `$table` (" . implode(', ', array_map(fn($c) => "`$c`", array_keys($data))) . ') VALUES (' . implode(', ', array_fill(0, count($data), '?')) . ')', array_values($data));
}
function periodArgs(): array
{
    $from = validDate($_GET['from'] ?? null) ?? date('Y-m-d', strtotime('-30 days'));
    $to = validDate($_GET['to'] ?? null) ?? date('Y-m-d');
    return [$from . ' 00:00:00', $to . ' 23:59:59', $from, $to];
}
function baseUrl(): string
{
    $app = env('APP_URL');
    if ($app && !str_contains($app, 'SEU-DOMINIO')) return rtrim($app, '/');
    return (isHttps() ? 'https' : 'http') . '://' . ($_SERVER['HTTP_HOST'] ?? 'localhost');
}

// ---------- Dados normalizados ----------
function developerInput(array $b, bool $self): array
{
    $d = pick($b, $self ? DEV_SELF_EDIT : DEV_EDIT);
    if (array_key_exists('name', $d) && !$d['name']) fail(400, 'Nome comercial é obrigatório');
    if (array_key_exists('slug', $d)) {
        $d['slug'] = slugify((string)$d['slug']);
        if (strlen($d['slug']) < 2) fail(400, 'Slug inválido');
        if (in_array($d['slug'], RESERVED_SLUGS, true)) fail(400, 'Esse endereço é reservado pelo sistema');
    }
    if (array_key_exists('cnpj', $d)) { $d['cnpj'] = onlyDigits($d['cnpj']); if ($d['cnpj'] && !validCnpj($d['cnpj'])) fail(400, 'CNPJ inválido'); }
    foreach (['color_primary', 'color_secondary'] as $k) if (array_key_exists($k, $d)) $d[$k] = validColor($d[$k]);
    foreach (['logo_url', 'website', 'materials_source'] as $k) if (array_key_exists($k, $d)) $d[$k] = validUrl($d[$k]);
    if (array_key_exists('contact_email', $d) && $d['contact_email']) $d['contact_email'] = validEmail($d['contact_email']);
    if (array_key_exists('status', $d) && !in_array($d['status'], ['active', 'inactive'], true)) fail(400, 'Status inválido');
    if (array_key_exists('public_catalog', $d)) $d['public_catalog'] = $d['public_catalog'] ? 1 : 0;
    return $d;
}
const RESERVED_SLUGS = ['admin', 'master', 'gestor', 'api', 'uploads', 'assets', 'entrar', 'empreendimentos', 'inicio', 'favoritos', 'comparar',
    'materiais', 'novidades', 'perfil', 'notificacoes', 'termos', 'privacidade', 'convite', 'sair', 'cadastro', '_app', '_sql', '_fonte', '_privado', '_backups'];

function orgInput(array $b): array
{
    $o = pick($b, ORG_EDIT);
    if (array_key_exists('name', $o) && !$o['name']) fail(400, 'Nome da organização é obrigatório');
    if (array_key_exists('document', $o)) $o['document'] = validDocument($o['document']);
    if (array_key_exists('email', $o) && $o['email']) $o['email'] = validEmail($o['email']);
    foreach (['contracted_at', 'expires_at'] as $k) if (array_key_exists($k, $o)) $o[$k] = validDate($o[$k]);
    foreach (['developer_id', 'plan_id', 'max_users', 'max_teams'] as $k) if (array_key_exists($k, $o)) $o[$k] = intOrNull($o[$k]);
    if (array_key_exists('status', $o) && !in_array($o['status'], ['active', 'suspended', 'canceled'], true)) fail(400, 'Status inválido');
    if (!empty($o['developer_id']) && !one('SELECT id FROM developers WHERE id = ?', [$o['developer_id']])) fail(400, 'Construtora inválida');
    if (!empty($o['plan_id']) && !one('SELECT id FROM subscription_plans WHERE id = ?', [$o['plan_id']])) fail(400, 'Plano inválido');
    return $o;
}
function planInput(array $b): array
{
    $p = pick($b, PLAN_EDIT);
    if (array_key_exists('name', $p) && !$p['name']) fail(400, 'Nome do plano é obrigatório');
    foreach (['price_monthly', 'price_yearly'] as $k) if (array_key_exists($k, $p)) $p[$k] = $p[$k] === null ? null : round((float)str_replace(',', '.', (string)$p[$k]), 2);
    foreach (['max_brokers', 'max_managers', 'max_teams'] as $k) if (array_key_exists($k, $p)) $p[$k] = intOrNull($p[$k]);
    if (array_key_exists('trial_days', $p)) $p['trial_days'] = max(0, (int)$p['trial_days']);
    if (array_key_exists('all_developers', $p)) $p['all_developers'] = $p['all_developers'] ? 1 : 0;
    if (array_key_exists('developer_ids', $p)) $p['developer_ids'] = json_encode(array_values(array_map('intval', (array)($b['developer_ids'] ?? []))));
    if (array_key_exists('features', $p)) $p['features'] = json_encode(array_values(array_intersect((array)($b['features'] ?? []), array_keys(PLAN_FEATURES))));
    if (array_key_exists('status', $p) && !in_array($p['status'], ['active', 'inactive'], true)) fail(400, 'Status inválido');
    return $p;
}
function subInput(array $b): array
{
    $s = pick($b, SUB_EDIT);
    if (array_key_exists('status', $s) && !in_array($s['status'], SUB_STATUSES, true)) fail(400, 'Status de assinatura inválido');
    if (array_key_exists('billing_cycle', $s) && !in_array($s['billing_cycle'], ['monthly', 'yearly'], true)) fail(400, 'Ciclo inválido');
    if (array_key_exists('amount', $s)) $s['amount'] = $s['amount'] === null ? null : round((float)str_replace(',', '.', (string)$s['amount']), 2);
    foreach (['started_at', 'current_period_end', 'trial_ends_at'] as $k) if (array_key_exists($k, $s)) $s[$k] = validDate($s[$k]);
    if (array_key_exists('plan_id', $s)) $s['plan_id'] = intOrNull($s['plan_id']);
    if (array_key_exists('gateway', $s) && $s['gateway'] === null) $s['gateway'] = 'manual';
    return $s;
}

/** Encontra ou cria a conta (um e-mail = uma conta, com vários vínculos). */
function findOrCreateUser(array $b, ?string $password = null): array
{
    $email = validEmail($b['email'] ?? '');
    $u = one('SELECT id, name, email, deleted_at FROM users WHERE email = ?', [$email]);
    if ($u && $u['deleted_at']) fail(409, 'Este e-mail pertence a uma conta excluída');
    if ($u) return ['id' => (int)$u['id'], 'created' => false, 'email' => $email, 'name' => $u['name']];
    $name = str($b, 'name', 191);
    if (!$name) fail(400, 'Nome é obrigatório');
    $pw = $password ?? (string)($b['password'] ?? '');
    $temp = false;
    if ($pw === '') { $pw = b64url(random_bytes(12)) . '1a'; $temp = true; }
    validatePassword($pw);
    $id = insert('INSERT INTO users (name, email, password_hash, role, phone, creci) VALUES (?, ?, ?, ?, ?, ?)',
        [$name, $email, hashPassword($pw), 'corretor', onlyDigits($b['phone'] ?? $b['whatsapp'] ?? null), str($b, 'creci', 40)]);
    return ['id' => $id, 'created' => true, 'email' => $email, 'name' => $name, 'temp_password' => $temp ? $pw : null];
}

function addMembership(int $userId, string $role, ?int $devId, ?int $orgId, ?int $teamId, string $status, ?int $inviteId = null): int
{
    $ex = one('SELECT id, status FROM memberships WHERE user_id = ? AND role = ? AND developer_id <=> ? AND organization_id <=> ?', [$userId, $role, $devId, $orgId]);
    $u = currentUser();
    if ($ex) {
        if (in_array($ex['status'], ['active', 'pending'], true)) return (int)$ex['id'];
        q('UPDATE memberships SET status = ?, team_id = ?, invitation_id = COALESCE(?, invitation_id), approved_by = ?, approved_at = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?',
            [$status, $teamId, $inviteId, $status === 'active' ? ($u['id'] ?? null) : null, $status === 'active' ? gmdate('Y-m-d H:i:s') : null, $ex['id']]);
        return (int)$ex['id'];
    }
    return insert('INSERT INTO memberships (user_id, role, developer_id, organization_id, team_id, status, invitation_id, approved_by, approved_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        [$userId, $role, $devId, $orgId, $teamId, $status, $inviteId, $status === 'active' ? ($u['id'] ?? null) : null, $status === 'active' ? gmdate('Y-m-d H:i:s') : null]);
}

function inviteLookup(string $token, bool $lock = false): array
{
    if (!preg_match('/^[A-Za-z0-9_-]{20,80}$/', $token)) fail(404, 'Convite inválido');
    $inv = one('SELECT i.*, o.name AS organization_name, o.status AS organization_status, t.name AS team_name, t.status AS team_status,
                       d.slug AS developer_slug, d.name AS developer_name, d.logo_url AS developer_logo, d.color_primary AS developer_color, d.status AS developer_status,
                       u.name AS manager_name
                  FROM invitations i JOIN organizations o ON o.id = i.organization_id JOIN developers d ON d.id = i.developer_id
                  LEFT JOIN teams t ON t.id = i.team_id LEFT JOIN users u ON u.id = COALESCE(t.manager_user_id, i.created_by)
                 WHERE i.token_hash = ?' . ($lock ? ' FOR UPDATE' : ''), [hash('sha256', $token)]);
    if (!$inv) fail(404, 'Convite inválido ou inexistente');
    if ($inv['revoked_at']) fail(410, 'Este convite foi revogado pelo gerente. Peça um novo link.');
    if ($inv['expires_at'] && strtotime($inv['expires_at'] . ' UTC') < time()) fail(410, 'Este convite expirou. Peça um novo link ao seu gerente.');
    if ($inv['max_uses'] !== null && (int)$inv['uses'] >= (int)$inv['max_uses']) fail(410, 'Este convite atingiu o limite de cadastros.');
    if ($inv['developer_status'] !== 'active' || ($inv['team_id'] && $inv['team_status'] !== 'active')) fail(410, 'Este convite não está mais disponível.');
    $a = orgAccess((int)$inv['organization_id']);
    if (!$a['ok']) fail(403, 'A assinatura desta equipe não está ativa. Fale com seu gerente.');
    return $inv;
}

function invitationOut(array $i): array
{
    $token = decryptSecret($i['token_enc']);
    $active = !$i['revoked_at'] && (!$i['expires_at'] || strtotime($i['expires_at'] . ' UTC') > time()) && ($i['max_uses'] === null || (int)$i['uses'] < (int)$i['max_uses']);
    unset($i['token_hash'], $i['token_enc']);
    return $i + ['url' => $token ? baseUrl() . '/' . $i['developer_slug'] . '/convite/' . $token : null, 'active' => $active];
}

function catalogHome(): array
{
    [$sc, $sa] = catalogScope('d');
    $u = currentUser();
    $cols = 'SELECT ' . DEV_LIST_COLUMNS . ' FROM developments d WHERE d.published = 1 AND ' . $sc;
    $rows = fn(string $extra, array $args = []) => array_map('devListRow', all("$cols $extra", array_merge($sa, $args)));
    $out = [
        'featured' => $rows("AND d.featured = 1 ORDER BY d.updated_at DESC LIMIT 12"),
        'launches' => $rows("AND d.status IN ('Lançamento','Novidade','Breve Lançamento') ORDER BY d.updated_at DESC LIMIT 12"),
        'updated' => $rows("ORDER BY d.updated_at DESC LIMIT 12"),
        'favorites' => [], 'recent' => [], 'tables' => [],
    ];
    if ($u) {
        $out['favorites'] = $rows("AND d.id IN (SELECT development_id FROM favorites WHERE user_id = ?) ORDER BY d.name LIMIT 24", [$u['id']]);
        $out['recent'] = $rows("AND d.id IN (SELECT entity_id FROM (SELECT entity_id, MAX(id) mx FROM access_logs WHERE user_id = ? AND action = 'view_development' GROUP BY entity_id ORDER BY mx DESC LIMIT 12) x) LIMIT 12", [$u['id']]);
        $vis = visibleDeveloperIds();
        $devScope = $vis === null ? '1=1' : ($vis ? 'm.developer_id IN (' . implode(',', array_map('intval', $vis)) . ')' : '0');
        $out['tables'] = all("SELECT m.id, m.title, m.category, m.published_at, m.updated_at, d.name development_name, d.slug development_slug, dv.name developer_name
                                FROM materials m LEFT JOIN developments d ON d.id = m.development_id JOIN developers dv ON dv.id = m.developer_id
                               WHERE m.status = 'published' AND m.category IN ('tabela_precos','espelho_vendas','disponibilidade') AND $devScope
                               ORDER BY COALESCE(m.published_at, m.updated_at) DESC LIMIT 8");
    }
    return $out;
}

function memberRows(string $where, array $args, int $limit = 500): array
{
    return all("SELECT m.id, m.user_id, m.role, m.status, m.status_reason, m.organization_id, m.team_id, m.developer_id, m.invitation_id, m.created_at, m.approved_at,
                       u.name, u.email, u.phone, u.creci, u.last_login_at, u.active AS user_active, o.name AS organization_name, t.name AS team_name, d.name AS developer_name,
                       (SELECT MAX(a.created_at) FROM access_logs a WHERE a.user_id = m.user_id) AS last_access
                  FROM memberships m JOIN users u ON u.id = m.user_id
                  LEFT JOIN organizations o ON o.id = m.organization_id LEFT JOIN teams t ON t.id = m.team_id LEFT JOIN developers d ON d.id = m.developer_id
                 WHERE u.deleted_at IS NULL AND $where ORDER BY FIELD(m.status, 'pending', 'active', 'suspended', 'rejected', 'removed'), u.name LIMIT $limit", $args);
}

function usageStats(string $scopeSql, array $scopeArgs, string $from, string $to): array
{
    $w = "a.created_at BETWEEN ? AND ? AND $scopeSql";
    $args = array_merge([$from, $to], $scopeArgs);
    return [
        'active_users' => (int)one("SELECT COUNT(DISTINCT a.user_id) n FROM access_logs a WHERE $w", $args)['n'],
        'logins' => (int)one("SELECT COUNT(*) n FROM access_logs a WHERE $w AND a.action = 'login'", $args)['n'],
        'views' => (int)one("SELECT COUNT(*) n FROM access_logs a WHERE $w AND a.action = 'view_development'", $args)['n'],
        'downloads' => (int)one("SELECT COUNT(*) n FROM access_logs a WHERE $w AND a.action = 'download_material'", $args)['n'],
        'top_developments' => all("SELECT d.id, d.name, d.slug, COUNT(*) views FROM access_logs a JOIN developments d ON d.id = a.entity_id
                                    WHERE $w AND a.action = 'view_development' GROUP BY d.id, d.name, d.slug ORDER BY views DESC LIMIT 10", $args),
        'top_materials' => all("SELECT m.id, m.title, m.category, COUNT(*) downloads FROM access_logs a JOIN materials m ON m.id = a.entity_id
                                 WHERE $w AND a.action = 'download_material' GROUP BY m.id, m.title, m.category ORDER BY downloads DESC LIMIT 10", $args),
        'daily' => all("SELECT DATE(a.created_at) day, COUNT(DISTINCT a.user_id) users, SUM(a.action = 'view_development') views, SUM(a.action = 'download_material') downloads
                         FROM access_logs a WHERE $w GROUP BY DATE(a.created_at) ORDER BY day", $args),
    ];
}

function latestSubSql(): string { return 's.id = (SELECT MAX(s2.id) FROM subscriptions s2 WHERE s2.organization_id = s.organization_id)'; }
function mrrSql(): string { return "COALESCE(SUM(CASE WHEN s.billing_cycle = 'yearly' THEN COALESCE(s.amount, p.price_yearly) / 12 ELSE COALESCE(s.amount, p.price_monthly) END), 0)"; }

function csvOut(string $name, array $rows): never
{
    header('Content-Type: text/csv; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $name . '"');
    $out = fopen('php://output', 'w');
    fwrite($out, "\xEF\xBB\xBF");
    if ($rows) fputcsv($out, array_keys($rows[0]), ';');
    foreach ($rows as $r) fputcsv($out, array_map(fn($v) => is_array($v) ? json_encode($v) : $v, $r), ';');
    fclose($out);
    exit;
}

function saasRoute(string $method, string $path): void
{
    $p = [];
    $m = function (string $verb, string $pattern) use ($method, $path, &$p): bool {
        if ($verb !== $method || !preg_match('#^' . $pattern . '$#', $path, $mm)) return false;
        $p = array_slice($mm, 1);
        return true;
    };

    // ================= Público =================
    if ($m('GET', '/tenants/([a-z0-9-]+)')) {
        $d = one("SELECT id, slug, name, logo_url, color_primary, color_secondary, website, description, signup_message, public_catalog FROM developers WHERE slug = ? AND status = 'active'", [$p[0]]);
        if (!$d) fail(404, 'Ambiente não encontrado');
        $d['can_read'] = canReadDeveloper((int)$d['id']);
        $d['developments'] = $d['can_read'] ? (int)one('SELECT COUNT(*) n FROM developments WHERE developer_id = ? AND published = 1', [$d['id']])['n'] : null;
        send($d);
    }
    if ($m('GET', '/legal/(termos|privacidade)')) {
        $k = $p[0] === 'termos' ? 'terms' : 'privacy';
        send(['text' => getSetting("legal_{$k}_text"), 'version' => getSetting("legal_{$k}_version"), 'updated_at' => getSetting("legal_{$k}_updated")]);
    }
    if ($m('GET', '/invites/([A-Za-z0-9_-]+)')) {
        rateLimit('invite-view', 60, 600);
        $i = inviteLookup($p[0]);
        $u = currentUser();
        send([
            'developer' => ['slug' => $i['developer_slug'], 'name' => $i['developer_name'], 'logo_url' => $i['developer_logo'], 'color' => $i['developer_color']],
            'organization' => $i['organization_name'], 'team' => $i['team_name'], 'manager' => $i['manager_name'],
            'welcome_message' => $i['welcome_message'], 'auto_approve' => (bool)$i['auto_approve'],
            'terms_version' => getSetting('legal_terms_version'), 'logged_as' => $u ? ['name' => $u['name'], 'email' => $u['email']] : null,
        ]);
    }
    if ($m('POST', '/invites/([A-Za-z0-9_-]+)/accept')) {
        rateLimit('invite-accept', 15, 900);
        $b = body();
        if (empty($b['accept_terms']) || empty($b['accept_privacy'])) fail(400, 'É preciso aceitar os termos de uso e a política de privacidade');
        $cur = currentUser();
        $email = $cur ? $cur['email'] : validEmail($b['email'] ?? '');
        $pw = (string)($b['password'] ?? '');
        $existing = one('SELECT id, password_hash, active, deleted_at FROM users WHERE email = ?', [$email]);
        if (!$cur) {
            if ($existing) {
                // Conta existente: só vincula com a senha dela (evita que alguém vincule a conta de outra pessoa).
                if ($existing['deleted_at'] || !$existing['active'] || !verifyPassword($pw, $existing['password_hash'])) fail(409, 'Este e-mail já tem uma conta na WeEstate. Informe a senha dessa conta para entrar na equipe.');
            } else {
                if ($pw !== (string)($b['password_confirm'] ?? '')) fail(400, 'A confirmação de senha não confere');
                validatePassword($pw);
                if (!str($b, 'name', 191) || mb_strlen(trim((string)$b['name'])) < 3) fail(400, 'Informe o nome completo');
                if (strlen((string)onlyDigits($b['phone'] ?? '')) < 10) fail(400, 'Informe um WhatsApp com DDD');
            }
        }
        $res = tx(function () use ($p, $b, $cur, $email, $pw, $existing) {
            $inv = inviteLookup($p[0], true);
            $orgId = (int)$inv['organization_id']; $devId = (int)$inv['developer_id'];
            if ($cur) $uid = $cur['id'];
            elseif ($existing) $uid = (int)$existing['id'];
            else $uid = findOrCreateUser(['name' => $b['name'], 'email' => $email, 'phone' => $b['phone'] ?? null, 'creci' => $b['creci'] ?? null], $pw)['id'];
            q('UPDATE users SET terms_accepted_at = UTC_TIMESTAMP(), privacy_accepted_at = UTC_TIMESTAMP(), creci = COALESCE(creci, ?), phone = COALESCE(phone, ?) WHERE id = ?',
                [str($b, 'creci', 40), onlyDigits($b['phone'] ?? null), $uid]);
            $prev = one("SELECT id, status FROM memberships WHERE user_id = ? AND role = 'BROKER' AND organization_id = ?", [$uid, $orgId]);
            if ($prev && in_array($prev['status'], ['active', 'pending'], true)) return ['user_id' => $uid, 'status' => $prev['status'], 'already' => true, 'inv' => $inv];
            if ($prev && $prev['status'] === 'suspended') fail(403, 'Seu acesso a esta equipe está suspenso. Fale com o gerente.');
            assertCanAddMember($orgId, 'BROKER');
            $status = $inv['auto_approve'] ? 'active' : 'pending';
            $mid = addMembership($uid, 'BROKER', $devId, $orgId, $inv['team_id'] ? (int)$inv['team_id'] : null, $status, (int)$inv['id']);
            if ($status === 'active') q('UPDATE memberships SET approved_by = NULL, status_reason = ? WHERE id = ?', ['Aprovação automática pelo convite', $mid]);
            q('UPDATE invitations SET uses = uses + 1 WHERE id = ?', [$inv['id']]);
            return ['user_id' => $uid, 'status' => $status, 'already' => false, 'inv' => $inv, 'membership_id' => $mid];
        });
        $inv = $res['inv'];
        $uname = one('SELECT name FROM users WHERE id = ?', [$res['user_id']])['name'];
        if (!$res['already']) {
            audit(['id' => $res['user_id'], 'name' => $uname], 'create', 'membership', $res['membership_id'], "Cadastro pelo convite {$inv['id']} ({$inv['organization_name']}) — " . ($res['status'] === 'active' ? 'aprovado automaticamente' : 'aguardando aprovação'), null, (int)$inv['developer_id'], (int)$inv['organization_id']);
            notifyUsers(orgManagers((int)$inv['organization_id']), $res['status'] === 'active' ? 'member_joined' : 'member_pending',
                $res['status'] === 'active' ? "$uname entrou na equipe" : "Cadastro pendente: $uname", $inv['team_name'] ?? $inv['organization_name'], '/gestor/corretores?status=' . ($res['status'] === 'active' ? 'active' : 'pending'), (int)$inv['developer_id'], (int)$inv['organization_id']);
        }
        if (!$cur) createSession($res['user_id']);
        send(['status' => $res['status'], 'already' => $res['already'], 'me' => mePayload()], 201);
    }

    // ================= Cron (agendador do cPanel) =================
    if ($m('GET', '/cron')) {
        $key = env('CRON_KEY') ?: env('INSTALL_KEY');
        if ($key === '' || !hash_equals($key, (string)($_GET['key'] ?? ''))) fail(403, 'Chave inválida');
        send(runScheduledTasks());
    }

    // ================= Área do usuário logado =================
    if ($m('GET', '/home')) send(catalogHome());
    if ($m('GET', '/materials/(\d+)/download')) {
        requireAuth();
        rateLimit('download', 120, 600);
        $mat = materialRow((int)$p[0]);
        if (!$mat || !canDownloadMaterial($mat)) fail(404, 'Material não encontrado');
        $inline = ($_GET['inline'] ?? '') === '1';
        if (!$inline) {
            q('UPDATE materials SET downloads = downloads + 1 WHERE id = ?', [$mat['id']]);
            logAccess('download_material', 'material', (int)$mat['id'], (int)$mat['developer_id']);
        }
        streamMaterial($mat, intOrNull($_GET['version'] ?? null), $inline);
    }
    if (!str_starts_with($path, '/me') && !str_starts_with($path, '/master') && !str_starts_with($path, '/manager') && !str_starts_with($path, '/auth/support')) return;
    $user = requireAuth();

    if ($m('POST', '/auth/support/stop')) {
        if (!$user['impersonator_id']) fail(400, 'Você não está em modo suporte');
        $sup = one("SELECT id, name FROM users WHERE id = ? AND platform_role = 'SUPER_ADMIN' AND active = 1", [$user['impersonator_id']]);
        audit($sup, 'support_end', 'user', $user['id'], "Encerrou o modo suporte de {$user['email']}", null);
        destroySession();
        if ($sup) createSession((int)$sup['id']);
        send($sup ? mePayload() : ['ok' => true]);
    }

    // ---------- Perfil, LGPD ----------
    if ($m('PUT', '/me/profile')) {
        $b = body();
        $d = [];
        if (array_key_exists('name', $b)) { $d['name'] = str($b, 'name', 191); if (!$d['name']) fail(400, 'Nome é obrigatório'); }
        if (array_key_exists('phone', $b)) $d['phone'] = onlyDigits($b['phone']);
        if (array_key_exists('creci', $b)) $d['creci'] = str($b, 'creci', 40);
        updateRowNoTs('users', $user['id'], $d);
        audit($user, 'update', 'user', $user['id'], 'Atualizou o próprio perfil', null);
        send(mePayload());
    }
    if ($m('PUT', '/me/password')) {
        rateLimit('password', 10, 900);
        $b = body();
        $row = one('SELECT password_hash FROM users WHERE id = ?', [$user['id']]);
        if (!verifyPassword((string)($b['current'] ?? ''), $row['password_hash'])) fail(400, 'Senha atual incorreta');
        validatePassword((string)($b['password'] ?? ''));
        q('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword((string)$b['password']), $user['id']]);
        q('DELETE FROM sessions WHERE user_id = ? AND token_hash <> ?', [$user['id'], hash('sha256', (string)$_COOKIE[COOKIE])]);
        audit($user, 'update', 'user', $user['id'], 'Alterou a própria senha', null);
        send(['ok' => true]);
    }
    if ($m('GET', '/me/export')) {
        $data = [
            'conta' => one('SELECT id, name, email, phone, creci, created_at, last_login_at, terms_accepted_at, privacy_accepted_at FROM users WHERE id = ?', [$user['id']]),
            'vinculos' => ctx()['memberships'],
            'favoritos' => all('SELECT d.name, d.slug, f.created_at FROM favorites f JOIN developments d ON d.id = f.development_id WHERE f.user_id = ?', [$user['id']]),
            'acessos' => all('SELECT action, entity, entity_id, ip, created_at FROM access_logs WHERE user_id = ? ORDER BY id DESC LIMIT 2000', [$user['id']]),
            'notificacoes' => all('SELECT type, title, created_at, read_at FROM notifications WHERE user_id = ? ORDER BY id DESC LIMIT 500', [$user['id']]),
        ];
        header('Content-Disposition: attachment; filename="meus-dados-weestate.json"');
        send($data);
    }
    if ($m('POST', '/me/delete')) {
        $b = body();
        $row = one('SELECT password_hash, platform_role FROM users WHERE id = ?', [$user['id']]);
        if ($row['platform_role'] === 'SUPER_ADMIN') fail(400, 'O Master não pode excluir a própria conta por aqui');
        if (!verifyPassword((string)($b['password'] ?? ''), $row['password_hash'])) fail(400, 'Senha incorreta');
        // Anonimiza (LGPD): mantém os registros de auditoria sem dados pessoais.
        q("UPDATE users SET name = 'Usuário removido', email = CONCAT('removido-', id, '@anonimo.invalid'), phone = NULL, creci = NULL, active = 0, deleted_at = UTC_TIMESTAMP(), password_hash = ? WHERE id = ?", [hashPassword(b64url(random_bytes(24))), $user['id']]);
        q("UPDATE memberships SET status = 'removed', status_reason = 'Conta excluída pelo titular' WHERE user_id = ?", [$user['id']]);
        q('DELETE FROM favorites WHERE user_id = ?', [$user['id']]);
        q('DELETE FROM notifications WHERE user_id = ?', [$user['id']]);
        audit($user, 'delete', 'user', $user['id'], 'Conta excluída e anonimizada a pedido do titular', null);
        revokeUserSessions($user['id']);
        destroySession();
        send(['ok' => true]);
    }

    // ---------- Favoritos ----------
    if ($m('GET', '/me/favorites')) {
        [$sc, $sa] = catalogScope('d');
        send(array_map('devListRow', all('SELECT ' . DEV_LIST_COLUMNS . " FROM developments d JOIN favorites f ON f.development_id = d.id AND f.user_id = ? WHERE d.published = 1 AND $sc ORDER BY f.created_at DESC", array_merge([$user['id']], $sa))));
    }
    if ($m('POST', '/me/favorites/(\d+)') || $m('DELETE', '/me/favorites/(\d+)')) {
        $d = one('SELECT id, developer_id FROM developments WHERE id = ? AND published = 1', [(int)$p[0]]);
        if (!$d || !canReadDeveloper($d['developer_id'] ? (int)$d['developer_id'] : null)) fail(404, 'Empreendimento não encontrado');
        if ($method === 'POST') q('INSERT IGNORE INTO favorites (user_id, development_id) VALUES (?, ?)', [$user['id'], $d['id']]);
        else q('DELETE FROM favorites WHERE user_id = ? AND development_id = ?', [$user['id'], $d['id']]);
        send(['ok' => true, 'favorite' => $method === 'POST']);
    }

    // ---------- Notificações ----------
    if ($m('GET', '/me/notifications')) {
        $rows = all('SELECT id, type, title, body, link, read_at, created_at FROM notifications WHERE user_id = ?' . (($_GET['unread'] ?? '') === '1' ? ' AND read_at IS NULL' : '') . ' ORDER BY id DESC LIMIT 100', [$user['id']]);
        send(['unread' => (int)one('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL', [$user['id']])['n'], 'items' => $rows]);
    }
    if ($m('POST', '/me/notifications/read')) {
        $ids = array_map('intval', (array)(body()['ids'] ?? []));
        if ($ids) q('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL AND id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', array_merge([$user['id']], $ids));
        else q('UPDATE notifications SET read_at = UTC_TIMESTAMP() WHERE user_id = ? AND read_at IS NULL', [$user['id']]);
        send(['ok' => true]);
    }

    // ---------- Materiais (corretor) ----------
    if ($m('GET', '/me/materials')) {
        $vis = visibleDeveloperIds();
        $where = ["m.status = 'published'"]; $args = [];
        if ($vis !== null) $where[] = $vis ? 'm.developer_id IN (' . implode(',', array_map('intval', $vis)) . ')' : '0';
        if (!empty($_GET['category'])) { $where[] = 'm.category = ?'; $args[] = $_GET['category']; }
        if (!empty($_GET['development'])) { $where[] = 'm.development_id = ?'; $args[] = (int)$_GET['development']; }
        if (!empty($_GET['cons'])) { $where[] = 'dv.slug = ?'; $args[] = $_GET['cons']; }
        if (!empty($_GET['q'])) { $where[] = '(m.title LIKE ? OR d.name LIKE ?)'; array_push($args, '%' . $_GET['q'] . '%', '%' . $_GET['q'] . '%'); }
        send(['categories' => MATERIAL_CATEGORIES, 'items' => all('SELECT m.id, m.title, m.category, m.description, m.updated_at, m.published_at, m.development_id, d.name development_name, d.slug development_slug, dv.name developer_name, dv.slug developer_slug, v.mime, v.size, v.version, v.external_url
            FROM materials m JOIN developers dv ON dv.id = m.developer_id LEFT JOIN developments d ON d.id = m.development_id LEFT JOIN material_versions v ON v.id = m.current_version_id
            WHERE ' . implode(' AND ', $where) . ' ORDER BY COALESCE(m.published_at, m.updated_at) DESC LIMIT 300', $args)]);
    }

    if (str_starts_with($path, '/manager')) { managerRoute($m, $method, $p, $user); return; }
    if (str_starts_with($path, '/master')) { masterRoute($m, $method, $p, $user, $path); return; }
}

function updateRowNoTs(string $table, int $id, array $data): void
{
    if (!$data) return;
    q("UPDATE `$table` SET " . implode(', ', array_map(fn($c) => "`$c` = ?", array_keys($data))) . ' WHERE id = ?', array_merge(array_values($data), [$id]));
}

// ======================= Painel do gerente =======================
function managerRoute(callable $m, string $method, array &$p, array $user): void
{
    $orgIds = managedOrgIds();
    if ($orgIds !== null && !$orgIds) fail(403, 'Área exclusiva para gerentes comerciais');
    $orgParam = function () use ($orgIds): int {
        $id = (int)($_GET['org'] ?? body()['org_id'] ?? 0);
        if (!$id && $orgIds) $id = $orgIds[0];
        if (!$id) fail(400, 'Informe a organização');
        requireOrgManage($id);
        return $id;
    };

    if ($m('GET', '/manager/context')) {
        $ids = $orgIds ?? array_map('intval', array_column(all("SELECT id FROM organizations WHERE status <> 'canceled' ORDER BY name LIMIT 200"), 'id'));
        $orgs = [];
        foreach ($ids as $id) {
            $o = one('SELECT o.id, o.name, o.status, o.expires_at, o.developer_id, d.name developer_name, d.slug developer_slug, d.logo_url developer_logo, p.name plan_name, p.features
                        FROM organizations o LEFT JOIN developers d ON d.id = o.developer_id LEFT JOIN subscription_plans p ON p.id = o.plan_id WHERE o.id = ?', [$id]);
            if (!$o) continue;
            $a = orgAccess($id);
            $o['access'] = ['ok' => $a['ok'], 'reason' => $a['reason']];
            $o['subscription'] = $a['subscription'];
            $o['limits'] = orgLimits($id);
            $o['features'] = json_decode($o['features'] ?? 'null', true);
            $o['teams'] = all("SELECT id, name, status, manager_user_id FROM teams WHERE organization_id = ? ORDER BY name", [$id]);
            $o['developers'] = all('SELECT d.id, d.slug, d.name FROM organization_developers od JOIN developers d ON d.id = od.developer_id WHERE od.organization_id = ? ORDER BY d.name', [$id]);
            $orgs[] = $o;
        }
        send(['organizations' => $orgs]);
    }
    if ($m('GET', '/manager/overview')) {
        $org = $orgParam();
        [$from, $to] = periodArgs();
        $c = one("SELECT SUM(role = 'BROKER' AND status IN ('active','pending','suspended')) brokers, SUM(role = 'BROKER' AND status = 'active') active,
                         SUM(role = 'BROKER' AND status = 'pending') pending, SUM(role = 'BROKER' AND created_at BETWEEN ? AND ?) new_members
                    FROM memberships WHERE organization_id = ?", [$from, $to, $org]);
        $usage = usageStats('a.organization_id = ?', [$org], $from, $to);
        send([
            'counts' => array_map('intval', $c),
            'limits' => orgLimits($org),
            'subscription' => orgAccess($org)['subscription'],
            'usage' => $usage,
            'last_accesses' => all("SELECT u.id, u.name, MAX(a.created_at) at FROM access_logs a JOIN users u ON u.id = a.user_id WHERE a.organization_id = ? GROUP BY u.id, u.name ORDER BY at DESC LIMIT 8", [$org]),
            'new_members' => memberRows("m.organization_id = ? AND m.role = 'BROKER'", [$org], 6),
        ]);
    }
    // ---------- Equipes ----------
    if ($m('GET', '/manager/teams')) {
        $org = $orgParam();
        send(all("SELECT t.*, u.name manager_name, (SELECT COUNT(*) FROM memberships m WHERE m.team_id = t.id AND m.role = 'BROKER' AND m.status = 'active') members
                    FROM teams t LEFT JOIN users u ON u.id = t.manager_user_id WHERE t.organization_id = ? ORDER BY t.name", [$org]));
    }
    if ($m('POST', '/manager/teams')) {
        $org = (int)(body()['org_id'] ?? 0);
        requireOrgManage($org, true);
        $name = str(body(), 'name', 191);
        if (!$name) fail(400, 'Nome da equipe é obrigatório');
        $l = orgLimits($org);
        if ($l['max_teams'] !== null && $l['used_teams'] >= $l['max_teams']) fail(409, 'Limite de equipes do plano atingido');
        $id = insertRow('teams', ['organization_id' => $org, 'name' => $name, 'manager_user_id' => $user['id']]);
        audit($user, 'create', 'team', $id, "Equipe $name", null, null, $org);
        send(['id' => $id], 201);
    }
    if ($m('PUT', '/manager/teams/(\d+)')) {
        $t = one('SELECT * FROM teams WHERE id = ?', [(int)$p[0]]);
        if (!$t) fail(404, 'Não encontrado');
        requireOrgManage((int)$t['organization_id']);
        $b = body();
        $d = [];
        if (array_key_exists('name', $b)) { $d['name'] = str($b, 'name', 191); if (!$d['name']) fail(400, 'Nome é obrigatório'); }
        if (array_key_exists('status', $b)) { if (!in_array($b['status'], ['active', 'archived'], true)) fail(400, 'Status inválido'); $d['status'] = $b['status']; }
        updateRowNoTs('teams', (int)$t['id'], $d);
        audit($user, 'update', 'team', $t['id'], "Equipe {$t['name']}", diffObjects($t, $d, array_keys($d)), null, (int)$t['organization_id']);
        send(['ok' => true]);
    }
    // ---------- Corretores ----------
    if ($m('GET', '/manager/members')) {
        $org = $orgParam();
        $w = ['m.organization_id = ?', "m.role = 'BROKER'"]; $a = [$org];
        if (!empty($_GET['status'])) { $w[] = 'm.status = ?'; $a[] = $_GET['status']; }
        if (!empty($_GET['team'])) { $w[] = 'm.team_id = ?'; $a[] = (int)$_GET['team']; }
        if (!empty($_GET['q'])) { $w[] = '(u.name LIKE ? OR u.email LIKE ? OR u.creci LIKE ? OR u.phone LIKE ?)'; $t = '%' . $_GET['q'] . '%'; array_push($a, $t, $t, $t, $t); }
        send(memberRows(implode(' AND ', $w), $a, 1000));
    }
    if ($m('GET', '/manager/members/(\d+)')) {
        $mem = one("SELECT * FROM memberships WHERE id = ? AND role = 'BROKER'", [(int)$p[0]]);
        if (!$mem) fail(404, 'Não encontrado');
        requireOrgManage((int)$mem['organization_id']);
        $row = memberRows('m.id = ?', [$mem['id']], 1)[0] ?? null;
        $row['history'] = all('SELECT action, entity, entity_id, created_at FROM access_logs WHERE user_id = ? AND organization_id = ? ORDER BY id DESC LIMIT 100', [$mem['user_id'], $mem['organization_id']]);
        $row['changes'] = all("SELECT user_name, summary, created_at FROM audit_log WHERE entity = 'membership' AND entity_id = ? ORDER BY id DESC LIMIT 30", [$mem['id']]);
        send($row);
    }
    if ($m('PUT', '/manager/members/(\d+)')) {
        $mem = one("SELECT m.*, u.name, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = ? AND m.role = 'BROKER'", [(int)$p[0]]);
        if (!$mem) fail(404, 'Não encontrado'); // gerentes só alteram corretores (nunca outros gerentes): sem escalonamento de privilégio
        $org = (int)$mem['organization_id'];
        requireOrgManage($org);
        $b = body();
        $d = [];
        if (array_key_exists('status', $b)) {
            $st = (string)$b['status'];
            if (!in_array($st, ['active', 'rejected', 'suspended', 'removed'], true)) fail(400, 'Status inválido');
            if ($st === 'active' && $mem['status'] !== 'active') {
                requireOrgManage($org, true);
                if (in_array($mem['status'], ['rejected', 'removed'], true)) assertCanAddMember($org, 'BROKER');
                $d['approved_by'] = $user['id']; $d['approved_at'] = gmdate('Y-m-d H:i:s');
            }
            $d['status'] = $st;
            $d['status_reason'] = str($b, 'reason', 500);
        }
        if (array_key_exists('team_id', $b)) {
            $tid = intOrNull($b['team_id']);
            if ($tid && !one('SELECT id FROM teams WHERE id = ? AND organization_id = ?', [$tid, $org])) fail(400, 'Equipe inválida');
            $d['team_id'] = $tid;
        }
        if (!$d) fail(400, 'Nada para alterar');
        $d['updated_at'] = gmdate('Y-m-d H:i:s');
        updateRowNoTs('memberships', (int)$mem['id'], $d);
        $labels = ['active' => $mem['status'] === 'pending' ? 'Aprovou' : 'Reativou', 'rejected' => 'Recusou', 'suspended' => 'Suspendeu', 'removed' => 'Removeu o vínculo de'];
        audit($user, 'update', 'membership', $mem['id'], ($labels[$d['status'] ?? ''] ?? 'Alterou') . " {$mem['name']} ({$mem['email']})", diffObjects($mem, $d, ['status', 'team_id']), $mem['developer_id'] ? (int)$mem['developer_id'] : null, $org);
        if (($d['status'] ?? null) === 'active' && $mem['status'] === 'pending') notifyUsers([(int)$mem['user_id']], 'member_approved', 'Seu cadastro foi aprovado', 'Você já pode consultar o catálogo.', '/inicio', $mem['developer_id'] ? (int)$mem['developer_id'] : null, $org);
        send(['ok' => true]);
    }
    // ---------- Convites ----------
    if ($m('GET', '/manager/invites')) {
        $org = $orgParam();
        $rows = all('SELECT i.*, d.slug developer_slug, d.name developer_name, t.name team_name, u.name created_by_name,
                            (SELECT COUNT(*) FROM memberships mm WHERE mm.invitation_id = i.id) signups,
                            (SELECT COUNT(*) FROM memberships mm WHERE mm.invitation_id = i.id AND mm.status = "pending") pending
                       FROM invitations i JOIN developers d ON d.id = i.developer_id LEFT JOIN teams t ON t.id = i.team_id LEFT JOIN users u ON u.id = i.created_by
                      WHERE i.organization_id = ? ORDER BY i.id DESC', [$org]);
        send(array_map('invitationOut', $rows));
    }
    if ($m('POST', '/manager/invites')) {
        $b = body();
        $org = (int)($b['org_id'] ?? 0);
        requireOrgManage($org, true);
        $o = one('SELECT developer_id FROM organizations WHERE id = ?', [$org]);
        $devId = intOrNull($b['developer_id'] ?? null) ?? ($o['developer_id'] ? (int)$o['developer_id'] : null);
        if (!$devId || !one('SELECT 1 FROM organization_developers WHERE organization_id = ? AND developer_id = ?', [$org, $devId])) fail(400, 'Construtora não autorizada para esta organização');
        $teamId = intOrNull($b['team_id'] ?? null);
        if ($teamId && !one("SELECT id FROM teams WHERE id = ? AND organization_id = ? AND status = 'active'", [$teamId, $org])) fail(400, 'Equipe inválida');
        $days = isset($b['expires_days']) && $b['expires_days'] !== '' ? max(1, min(365, (int)$b['expires_days'])) : null;
        $maxUses = intOrNull($b['max_uses'] ?? null);
        if ($maxUses !== null && $maxUses < 1) fail(400, 'Limite de usos inválido');
        $token = b64url(random_bytes(24)); // 192 bits, criptograficamente seguro; guardado só como hash + cópia criptografada
        $id = insertRow('invitations', [
            'token_hash' => hash('sha256', $token), 'token_enc' => encryptSecret($token), 'organization_id' => $org, 'team_id' => $teamId, 'developer_id' => $devId,
            'created_by' => $user['id'], 'label' => str($b, 'label', 191), 'welcome_message' => str($b, 'welcome_message', 2000),
            'auto_approve' => !empty($b['auto_approve']) ? 1 : 0, 'max_uses' => $maxUses,
            'expires_at' => $days ? gmdate('Y-m-d H:i:s', time() + $days * 86400) : null,
        ]);
        audit($user, 'create', 'invitation', $id, 'Criou convite' . (!empty($b['label']) ? " {$b['label']}" : ''), null, $devId, $org);
        $row = one('SELECT i.*, d.slug developer_slug, d.name developer_name, t.name team_name FROM invitations i JOIN developers d ON d.id = i.developer_id LEFT JOIN teams t ON t.id = i.team_id WHERE i.id = ?', [$id]);
        send(invitationOut($row + ['signups' => 0, 'pending' => 0]), 201);
    }
    if ($m('POST', '/manager/invites/(\d+)/revoke')) {
        $i = one('SELECT * FROM invitations WHERE id = ?', [(int)$p[0]]);
        if (!$i) fail(404, 'Não encontrado');
        requireOrgManage((int)$i['organization_id']);
        q('UPDATE invitations SET revoked_at = COALESCE(revoked_at, UTC_TIMESTAMP()) WHERE id = ?', [$i['id']]);
        audit($user, 'update', 'invitation', $i['id'], 'Revogou convite' . ($i['label'] ? " {$i['label']}" : ''), null, (int)$i['developer_id'], (int)$i['organization_id']);
        send(['ok' => true]);
    }
    if ($m('GET', '/manager/invites/(\d+)/signups')) {
        $i = one('SELECT organization_id FROM invitations WHERE id = ?', [(int)$p[0]]);
        if (!$i) fail(404, 'Não encontrado');
        requireOrgManage((int)$i['organization_id']);
        send(memberRows('m.invitation_id = ?', [(int)$p[0]]));
    }
    if ($m('GET', '/manager/reports')) {
        $org = $orgParam();
        [$from, $to] = periodArgs();
        $r = usageStats('a.organization_id = ?', [$org], $from, $to);
        $r['by_member'] = all("SELECT u.name, u.email, COUNT(*) total, SUM(a.action = 'login') logins, SUM(a.action = 'view_development') views, SUM(a.action = 'download_material') downloads, MAX(a.created_at) last_access
                                 FROM access_logs a JOIN users u ON u.id = a.user_id WHERE a.organization_id = ? AND a.created_at BETWEEN ? AND ? GROUP BY u.id, u.name, u.email ORDER BY total DESC LIMIT 500", [$org, $from, $to]);
        if (($_GET['format'] ?? '') === 'csv') csvOut('relatorio-equipe.csv', $r['by_member']);
        send($r);
    }
    fail(404, 'Rota não encontrada');
}

// ======================= Master WeEstate =======================
function masterRoute(callable $m, string $method, array &$p, array $user, string $path): void
{
    $devAdmin = adminDeveloperIds();           // null = equipe WeEstate
    if (!isPlatformAny() && !$devAdmin) fail(403, 'Área restrita');
    $super = isSuper();
    $needSuper = function () use ($super) { if (!$super) fail(403, 'Acesso restrito ao Master WeEstate'); };
    $devScope = function (string $col) use ($devAdmin): array {
        if ($devAdmin === null) return ['1=1', []];
        return ["$col IN (" . implode(',', array_fill(0, count($devAdmin), '?')) . ')', $devAdmin];
    };

    // ---------- Visão geral ----------
    if ($m('GET', '/master/overview')) {
        [$from, $to] = periodArgs();
        $devF = intOrNull($_GET['developer'] ?? null);
        $orgF = intOrNull($_GET['org'] ?? null);
        if ($devAdmin !== null) $devF = $devF && in_array($devF, $devAdmin, true) ? $devF : $devAdmin[0];
        $aw = ['1=1']; $aa = [];
        if ($devF) { $aw[] = '(a.developer_id = ? OR a.organization_id IN (SELECT organization_id FROM organization_developers WHERE developer_id = ?))'; array_push($aa, $devF, $devF); }
        if ($orgF) { $aw[] = 'a.organization_id = ?'; $aa[] = $orgF; }
        $orgW = $devF ? 'AND o.id IN (SELECT organization_id FROM organization_developers WHERE developer_id = ' . (int)$devF . ')' : '';
        if ($orgF) $orgW .= ' AND o.id = ' . (int)$orgF;
        $memW = str_replace('o.id', 'm.organization_id', $orgW);
        $c = [
            'developers' => (int)one("SELECT COUNT(*) n FROM developers WHERE status = 'active'" . ($devF ? ' AND id = ' . (int)$devF : ''))['n'],
            'organizations_active' => (int)one("SELECT COUNT(*) n FROM organizations o WHERE o.status = 'active' $orgW")['n'],
            'managers_active' => (int)one("SELECT COUNT(DISTINCT m.user_id) n FROM memberships m WHERE m.role = 'TEAM_MANAGER' AND m.status = 'active' $memW")['n'],
            'brokers' => (int)one("SELECT COUNT(DISTINCT m.user_id) n FROM memberships m WHERE m.role = 'BROKER' AND m.status IN ('active','pending','suspended') $memW")['n'],
            'brokers_pending' => (int)one("SELECT COUNT(*) n FROM memberships m WHERE m.role = 'BROKER' AND m.status = 'pending' $memW")['n'],
            'active_users_30d' => (int)one('SELECT COUNT(DISTINCT a.user_id) n FROM access_logs a WHERE a.created_at >= UTC_TIMESTAMP() - INTERVAL 30 DAY AND ' . implode(' AND ', $aw), $aa)['n'],
            'developments' => (int)one('SELECT COUNT(*) n FROM developments WHERE published = 1' . ($devF ? ' AND developer_id = ' . (int)$devF : ''))['n'],
            'new_signups' => (int)one('SELECT COUNT(*) n FROM users WHERE created_at BETWEEN ? AND ? AND deleted_at IS NULL' . ($devF || $orgF ? " AND id IN (SELECT user_id FROM memberships m WHERE 1=1 $memW" . ($devF ? ' AND (m.developer_id = ' . (int)$devF . ' OR m.organization_id IS NOT NULL)' : '') . ')' : ''), [$from, $to])['n'],
        ];
        if ($super) {
            $s = one("SELECT COUNT(*) n, " . mrrSql() . " mrr FROM subscriptions s JOIN organizations o ON o.id = s.organization_id LEFT JOIN subscription_plans p ON p.id = s.plan_id WHERE " . latestSubSql() . " AND s.status IN ('active','past_due') $orgW");
            $c['subscriptions_active'] = (int)$s['n'];
            $c['subscriptions_trial'] = (int)one("SELECT COUNT(*) n FROM subscriptions s JOIN organizations o ON o.id = s.organization_id WHERE " . latestSubSql() . " AND s.status = 'trial' $orgW")['n'];
            $c['mrr'] = round((float)$s['mrr'], 2);
        }
        $usage = usageStats(implode(' AND ', $aw), $aa, $from, $to);
        [$sc, $sa] = $devScope('developer_id');
        send(['counts' => $c, 'usage' => $usage, 'period' => [$from, $to],
            'recent' => all("SELECT id, user_name, action, entity, entity_id, summary, created_at FROM audit_log WHERE action <> 'login' AND $sc" . ($devF ? ' AND (developer_id = ' . (int)$devF . ' OR developer_id IS NULL)' : '') . ($orgF ? ' AND organization_id = ' . (int)$orgF : '') . ' ORDER BY id DESC LIMIT 15', $sa)]);
    }
    if ($m('GET', '/master/lookups')) {
        [$sc, $sa] = $devScope('id');
        $orgs = $devAdmin === null ? all('SELECT id, name, developer_id, status FROM organizations ORDER BY name')
            : all('SELECT DISTINCT o.id, o.name, o.developer_id, o.status FROM organizations o JOIN organization_developers od ON od.organization_id = o.id WHERE ' . str_replace('id IN', 'od.developer_id IN', $sc) . ' ORDER BY o.name', $sa);
        send([
            'developers' => all("SELECT id, slug, name, status, logo_url, color_primary FROM developers WHERE $sc ORDER BY name", $sa),
            'organizations' => $orgs,
            'plans' => $super ? all('SELECT id, name, status, price_monthly, price_yearly, trial_days FROM subscription_plans ORDER BY name') : [],
            'categories' => MATERIAL_CATEGORIES, 'features' => PLAN_FEATURES, 'sub_statuses' => SUB_STATUSES, 'roles' => ROLE_LABELS,
            'stages' => CONSTRUCTION_STAGES, 'is_super' => $super, 'developer_scope' => $devAdmin,
        ]);
    }

    // ---------- Construtoras ----------
    if ($m('GET', '/master/developers')) {
        [$sc, $sa] = $devScope('d.id');
        send(all("SELECT d.*, (SELECT COUNT(*) FROM developments x WHERE x.developer_id = d.id) developments,
                         (SELECT COUNT(*) FROM organization_developers od WHERE od.developer_id = d.id) organizations,
                         (SELECT COUNT(*) FROM materials mt WHERE mt.developer_id = d.id AND mt.status = 'published') materials
                    FROM developers d WHERE $sc ORDER BY d.name", $sa));
    }
    if ($m('POST', '/master/developers')) {
        $needSuper();
        $d = developerInput(body(), false);
        if (empty($d['name'])) fail(400, 'Nome comercial é obrigatório');
        $d['slug'] = $d['slug'] ?? slugify($d['name']);
        if (one('SELECT id FROM developers WHERE slug = ?', [$d['slug']])) fail(409, 'Já existe uma construtora com esse endereço (slug)');
        $id = insertRow('developers', $d);
        audit($user, 'create', 'developer', $id, "Construtora {$d['name']}", null, $id);
        send(one('SELECT * FROM developers WHERE id = ?', [$id]), 201);
    }
    if ($m('PUT', '/master/developers/(\d+)')) {
        $id = (int)$p[0];
        $before = one('SELECT * FROM developers WHERE id = ?', [$id]);
        if (!$before || !canWriteDeveloper($id)) fail(404, 'Não encontrado');
        $d = developerInput(body(), !$super);
        if (!$super && !hasPerm('developer.customize')) fail(403, 'Sem permissão');
        if (isset($d['slug']) && one('SELECT id FROM developers WHERE slug = ? AND id <> ?', [$d['slug'], $id])) fail(409, 'Slug já usado por outra construtora');
        updateRow('developers', $id, $d);
        audit($user, 'update', 'developer', $id, "Construtora {$before['name']}", diffObjects($before, $d, array_keys($d)), $id);
        send(one('SELECT * FROM developers WHERE id = ?', [$id]));
    }
    if ($m('POST', '/master/developers/(\d+)/logo')) {
        $id = (int)$p[0];
        if (!one('SELECT id FROM developers WHERE id = ?', [$id]) || !canWriteDeveloper($id)) fail(404, 'Não encontrado');
        $f = uploadedFiles('file')[0] ?? null;
        if (!$f) fail(400, 'Envie a imagem');
        if (!preg_match('/\.(png|jpe?g|webp)$/i', $f['name'])) fail(400, 'Use PNG, JPG ou WEBP');
        if ($f['size'] > 3 * 1024 * 1024) fail(400, 'Logo acima de 3 MB');
        if (!@getimagesize($f['tmp_name'])) fail(400, 'Imagem inválida');
        $name = storeUpload($f);
        q('UPDATE developers SET logo_url = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', ["/uploads/$name", $id]);
        audit($user, 'update', 'developer', $id, 'Atualizou o logotipo', null, $id);
        send(['logo_url' => "/uploads/$name"]);
    }
    if ($m('POST', '/master/developer-admins')) {
        $needSuper();
        $b = body();
        $dev = (int)($b['developer_id'] ?? 0);
        if (!one('SELECT id FROM developers WHERE id = ?', [$dev])) fail(400, 'Construtora inválida');
        $u = findOrCreateUser($b);
        $mid = addMembership($u['id'], 'DEVELOPER_ADMIN', $dev, null, null, 'active');
        audit($user, 'create', 'membership', $mid, "Administrador da construtora: {$u['email']}", null, $dev);
        send(['membership_id' => $mid, 'user' => $u], 201);
    }

    // ---------- Organizações ----------
    if ($m('GET', '/master/organizations')) {
        if (!$super && !hasPerm('orgs.read')) fail(403, 'Sem permissão');
        $w = ['1=1']; $a = [];
        if ($devAdmin !== null) { [$sc, $sa] = $devScope('od.developer_id'); $w[] = "o.id IN (SELECT od.organization_id FROM organization_developers od WHERE $sc)"; array_push($a, ...$sa); }
        if (!empty($_GET['developer'])) { $w[] = 'o.id IN (SELECT organization_id FROM organization_developers WHERE developer_id = ?)'; $a[] = (int)$_GET['developer']; }
        if (!empty($_GET['status'])) { $w[] = 'o.status = ?'; $a[] = $_GET['status']; }
        if (!empty($_GET['q'])) { $w[] = '(o.name LIKE ? OR o.responsible_name LIKE ? OR o.email LIKE ?)'; $t = '%' . $_GET['q'] . '%'; array_push($a, $t, $t, $t); }
        $rows = all('SELECT o.*, d.name developer_name, p.name plan_name,
                            (SELECT s.status FROM subscriptions s WHERE s.organization_id = o.id ORDER BY s.id DESC LIMIT 1) sub_status,
                            (SELECT COUNT(*) FROM memberships m WHERE m.organization_id = o.id AND m.status = "active") users_active,
                            (SELECT COUNT(*) FROM teams t WHERE t.organization_id = o.id AND t.status = "active") teams
                       FROM organizations o LEFT JOIN developers d ON d.id = o.developer_id LEFT JOIN subscription_plans p ON p.id = o.plan_id
                      WHERE ' . implode(' AND ', $w) . ' ORDER BY o.name', $a);
        if (!$super) foreach ($rows as &$r) unset($r['document'], $r['notes']);
        send($rows);
    }
    if ($m('GET', '/master/organizations/(\d+)')) {
        $id = (int)$p[0];
        if (!canAdminOrg($id)) fail(404, 'Não encontrado');
        $o = one('SELECT o.*, d.name developer_name, p.name plan_name FROM organizations o LEFT JOIN developers d ON d.id = o.developer_id LEFT JOIN subscription_plans p ON p.id = o.plan_id WHERE o.id = ?', [$id]);
        $o['developers'] = array_map('intval', array_column(all('SELECT developer_id FROM organization_developers WHERE organization_id = ?', [$id]), 'developer_id'));
        $o['limits'] = orgLimits($id);
        $o['access'] = orgAccess($id);
        $o['subscriptions'] = $super ? all('SELECT s.*, p.name plan_name FROM subscriptions s LEFT JOIN subscription_plans p ON p.id = s.plan_id WHERE s.organization_id = ? ORDER BY s.id DESC', [$id]) : [];
        $o['teams'] = all('SELECT t.*, u.name manager_name FROM teams t LEFT JOIN users u ON u.id = t.manager_user_id WHERE t.organization_id = ? ORDER BY t.name', [$id]);
        $o['managers'] = memberRows("m.organization_id = ? AND m.role = 'TEAM_MANAGER'", [$id]);
        if (!$super) unset($o['document'], $o['notes']);
        send($o);
    }
    if ($m('POST', '/master/organizations')) {
        $needSuper();
        $b = body();
        $o = orgInput($b);
        if (empty($o['name'])) fail(400, 'Nome da organização é obrigatório');
        if (empty($o['developer_id'])) fail(400, 'Escolha a construtora vinculada');
        $id = tx(function () use ($o, $b, $user) {
            $id = insertRow('organizations', $o + ['contracted_at' => $o['contracted_at'] ?? date('Y-m-d')]);
            $devs = array_unique(array_merge([(int)$o['developer_id']], array_map('intval', (array)($b['developers'] ?? []))));
            foreach ($devs as $d) q('INSERT IGNORE INTO organization_developers (organization_id, developer_id) VALUES (?, ?)', [$id, $d]);
            // Assinatura inicial (ativação manual pelo Master; gateway de pagamento fica para depois).
            $plan = !empty($o['plan_id']) ? one('SELECT * FROM subscription_plans WHERE id = ?', [$o['plan_id']]) : null;
            $s = subInput($b['subscription'] ?? []);
            $status = $s['status'] ?? ($plan && $plan['trial_days'] > 0 ? 'trial' : 'pending');
            insertRow('subscriptions', [
                'organization_id' => $id, 'plan_id' => $o['plan_id'] ?? null, 'status' => $status, 'billing_cycle' => $s['billing_cycle'] ?? 'monthly',
                'amount' => $s['amount'] ?? null, 'started_at' => $s['started_at'] ?? date('Y-m-d'),
                'current_period_end' => $s['current_period_end'] ?? $o['expires_at'] ?? null,
                'trial_ends_at' => $s['trial_ends_at'] ?? ($status === 'trial' && $plan ? date('Y-m-d', strtotime('+' . (int)$plan['trial_days'] . ' days')) : null),
                'gateway' => 'manual', 'notes' => $s['notes'] ?? null,
            ]);
            audit($user, 'create', 'organization', $id, "Organização {$o['name']} (assinatura $status)", null, (int)$o['developer_id'], $id);
            return $id;
        });
        send(['id' => $id], 201);
    }
    if ($m('PUT', '/master/organizations/(\d+)')) {
        $needSuper();
        $id = (int)$p[0];
        $before = one('SELECT * FROM organizations WHERE id = ?', [$id]);
        if (!$before) fail(404, 'Não encontrado');
        $b = body();
        $o = orgInput($b);
        tx(function () use ($id, $o, $b, $before) {
            updateRow('organizations', $id, $o);
            if (array_key_exists('developers', $b) || !empty($o['developer_id'])) {
                $devs = array_unique(array_filter(array_merge([(int)($o['developer_id'] ?? $before['developer_id'])], array_map('intval', (array)($b['developers'] ?? array_column(all('SELECT developer_id FROM organization_developers WHERE organization_id = ?', [$id]), 'developer_id'))))));
                q('DELETE FROM organization_developers WHERE organization_id = ?' . ($devs ? ' AND developer_id NOT IN (' . implode(',', $devs) . ')' : ''), [$id]);
                foreach ($devs as $d) q('INSERT IGNORE INTO organization_developers (organization_id, developer_id) VALUES (?, ?)', [$id, $d]);
            }
        });
        $label = isset($o['status']) && $o['status'] !== $before['status'] ? ($o['status'] === 'suspended' ? 'Suspendeu' : ($o['status'] === 'active' ? 'Reativou' : 'Cancelou')) . ' a organização' : 'Editou a organização';
        audit($user, 'update', 'organization', $id, "$label {$before['name']}", diffObjects($before, $o, array_keys($o)), $before['developer_id'] ? (int)$before['developer_id'] : null, $id);
        if (isset($o['status']) && $o['status'] !== $before['status'] && $o['status'] !== 'active') notifyUsers(orgManagers($id), 'subscription_suspended', "Acesso de {$before['name']} " . ($o['status'] === 'suspended' ? 'suspenso' : 'cancelado'), 'Fale com a WeEstate para regularizar.', '/gestor/assinatura', null, $id);
        send(['ok' => true]);
    }
    if ($m('POST', '/master/organizations/(\d+)/subscription')) {
        $needSuper();
        $id = (int)$p[0];
        $o = one('SELECT * FROM organizations WHERE id = ?', [$id]);
        if (!$o) fail(404, 'Não encontrado');
        $s = subInput(body());
        if (empty($s['status'])) fail(400, 'Informe o status');
        $sid = insertRow('subscriptions', $s + ['organization_id' => $id, 'gateway' => 'manual', 'plan_id' => $s['plan_id'] ?? $o['plan_id'], 'started_at' => $s['started_at'] ?? date('Y-m-d')]);
        if (!empty($s['plan_id'])) q('UPDATE organizations SET plan_id = ? WHERE id = ?', [$s['plan_id'], $id]);
        audit($user, 'create', 'subscription', $sid, "Assinatura de {$o['name']}: " . subStatusLabel($s['status']), $s, $o['developer_id'] ? (int)$o['developer_id'] : null, $id);
        notifyUsers(orgManagers($id), 'subscription_update', 'Assinatura ' . subStatusLabel($s['status']), $o['name'], '/gestor/assinatura', null, $id);
        send(['id' => $sid], 201);
    }
    if ($m('PUT', '/master/subscriptions/(\d+)')) {
        $needSuper();
        $before = one('SELECT * FROM subscriptions WHERE id = ?', [(int)$p[0]]);
        if (!$before) fail(404, 'Não encontrado');
        $s = subInput(body());
        if (($s['status'] ?? null) === 'canceled') $s['canceled_at'] = gmdate('Y-m-d H:i:s');
        updateRow('subscriptions', (int)$before['id'], $s);
        audit($user, 'update', 'subscription', $before['id'], 'Alterou assinatura', diffObjects($before, $s, array_keys($s)), null, (int)$before['organization_id']);
        if (isset($s['status']) && $s['status'] !== $before['status']) notifyUsers(orgManagers((int)$before['organization_id']), 'subscription_update', 'Assinatura ' . subStatusLabel($s['status']), null, '/gestor/assinatura', null, (int)$before['organization_id']);
        send(['ok' => true]);
    }
    if ($m('GET', '/master/subscriptions')) {
        $needSuper();
        $w = [latestSubSql()]; $a = [];
        if (!empty($_GET['status'])) { $w[] = 's.status = ?'; $a[] = $_GET['status']; }
        send(all('SELECT s.*, o.name organization_name, o.status organization_status, p.name plan_name, p.price_monthly, p.price_yearly
                    FROM subscriptions s JOIN organizations o ON o.id = s.organization_id LEFT JOIN subscription_plans p ON p.id = s.plan_id
                   WHERE ' . implode(' AND ', $w) . ' ORDER BY o.name', $a));
    }
    if ($m('GET', '/master/finance')) {
        $needSuper();
        $latest = 'FROM subscriptions s JOIN organizations o ON o.id = s.organization_id LEFT JOIN subscription_plans p ON p.id = s.plan_id WHERE ' . latestSubSql();
        $mrr = (float)one("SELECT " . mrrSql() . " v $latest AND s.status IN ('active','past_due')")['v'];
        send([
            'mrr' => round($mrr, 2), 'arr' => round($mrr * 12, 2),
            'by_status' => all("SELECT s.status, COUNT(*) n, " . mrrSql() . " mrr $latest GROUP BY s.status"),
            'by_plan' => all("SELECT COALESCE(p.name, 'Sem plano') plan, COUNT(*) n, " . mrrSql() . " mrr $latest AND s.status IN ('active','past_due') GROUP BY p.name"),
            'renewals' => all("SELECT s.id, o.name organization_name, s.status, s.current_period_end, s.trial_ends_at, COALESCE(s.amount, CASE s.billing_cycle WHEN 'yearly' THEN p.price_yearly ELSE p.price_monthly END) amount, s.billing_cycle
                                $latest AND s.status IN ('active','trial','past_due') AND COALESCE(CASE WHEN s.status = 'trial' THEN s.trial_ends_at END, s.current_period_end) <= CURDATE() + INTERVAL 30 DAY ORDER BY COALESCE(s.trial_ends_at, s.current_period_end)"),
            'past_due' => all("SELECT s.id, o.name organization_name, s.current_period_end, s.amount $latest AND s.status = 'past_due'"),
            'gateway' => 'Cobrança manual. A estrutura (subscriptions.gateway / gateway_ref) está pronta para um gateway de pagamento.',
        ]);
    }
    // ---------- Planos ----------
    if ($m('GET', '/master/plans')) {
        $needSuper();
        $rows = all('SELECT p.*, (SELECT COUNT(*) FROM organizations o WHERE o.plan_id = p.id) organizations FROM subscription_plans p ORDER BY p.name');
        foreach ($rows as &$r) { $r['features'] = json_decode($r['features'] ?? '[]', true) ?: []; $r['developer_ids'] = json_decode($r['developer_ids'] ?? '[]', true) ?: []; }
        send($rows);
    }
    if ($m('POST', '/master/plans')) {
        $needSuper();
        $pl = planInput(body());
        if (empty($pl['name'])) fail(400, 'Nome do plano é obrigatório');
        $id = insertRow('subscription_plans', $pl);
        audit($user, 'create', 'plan', $id, "Plano {$pl['name']}", null);
        send(['id' => $id], 201);
    }
    if ($m('PUT', '/master/plans/(\d+)')) {
        $needSuper();
        $before = one('SELECT * FROM subscription_plans WHERE id = ?', [(int)$p[0]]);
        if (!$before) fail(404, 'Não encontrado');
        $pl = planInput(body());
        updateRow('subscription_plans', (int)$before['id'], $pl);
        audit($user, 'update', 'plan', $before['id'], "Plano {$before['name']}", diffObjects($before, $pl, array_keys($pl)));
        send(['ok' => true]);
    }

    // ---------- Gerentes, equipes e usuários ----------
    if ($m('GET', '/master/members')) {
        $role = $_GET['role'] ?? 'BROKER';
        if (!in_array($role, TENANT_ROLES, true)) fail(400, 'Papel inválido');
        $w = ['m.role = ?']; $a = [$role];
        if ($devAdmin !== null) { [$sc, $sa] = $devScope('od.developer_id'); $w[] = "(m.organization_id IN (SELECT od.organization_id FROM organization_developers od WHERE $sc) OR m.developer_id IN (" . implode(',', array_map('intval', $devAdmin)) . '))'; array_push($a, ...$sa); }
        if (!empty($_GET['org'])) { $w[] = 'm.organization_id = ?'; $a[] = (int)$_GET['org']; }
        if (!empty($_GET['developer'])) { $w[] = 'm.developer_id = ?'; $a[] = (int)$_GET['developer']; }
        if (!empty($_GET['status'])) { $w[] = 'm.status = ?'; $a[] = $_GET['status']; }
        if (!empty($_GET['q'])) { $w[] = '(u.name LIKE ? OR u.email LIKE ? OR u.creci LIKE ?)'; $t = '%' . $_GET['q'] . '%'; array_push($a, $t, $t, $t); }
        send(memberRows(implode(' AND ', $w), $a, 2000));
    }
    if ($m('POST', '/master/managers')) {
        $b = body();
        $org = (int)($b['org_id'] ?? 0);
        if (!$org || !canAdminOrg($org) || !hasPerm('managers.create')) fail(404, 'Organização não encontrada');
        $o = one('SELECT * FROM organizations WHERE id = ?', [$org]);
        assertCanAddMember($org, 'TEAM_MANAGER');
        $res = tx(function () use ($b, $o, $org, $user) {
            $u = findOrCreateUser($b);
            $teamId = intOrNull($b['team_id'] ?? null);
            if ($teamId && !one('SELECT id FROM teams WHERE id = ? AND organization_id = ?', [$teamId, $org])) fail(400, 'Equipe inválida');
            if (!$teamId && !empty($b['team_name'])) $teamId = insertRow('teams', ['organization_id' => $org, 'name' => str($b, 'team_name', 191), 'manager_user_id' => $u['id']]);
            if ($teamId) q('UPDATE teams SET manager_user_id = COALESCE(manager_user_id, ?) WHERE id = ?', [$u['id'], $teamId]);
            $mid = addMembership($u['id'], 'TEAM_MANAGER', $o['developer_id'] ? (int)$o['developer_id'] : null, $org, $teamId, 'active');
            audit($user, 'create', 'membership', $mid, "Gerente {$u['email']} em {$o['name']}", null, $o['developer_id'] ? (int)$o['developer_id'] : null, $org);
            return ['membership_id' => $mid, 'user' => $u, 'team_id' => $teamId];
        });
        notifyUsers([$res['user']['id']], 'manager_access', "Você agora é gerente em {$o['name']}", 'Acesse o painel do gerente para convidar sua equipe.', '/gestor', null, $org);
        send($res, 201);
    }
    if ($m('GET', '/master/teams')) {
        $w = ['1=1']; $a = [];
        if ($devAdmin !== null) { [$sc, $sa] = $devScope('od.developer_id'); $w[] = "t.organization_id IN (SELECT od.organization_id FROM organization_developers od WHERE $sc)"; array_push($a, ...$sa); }
        if (!empty($_GET['org'])) { $w[] = 't.organization_id = ?'; $a[] = (int)$_GET['org']; }
        send(all('SELECT t.*, o.name organization_name, u.name manager_name,
                         (SELECT COUNT(*) FROM memberships m WHERE m.team_id = t.id AND m.role = "BROKER" AND m.status = "active") members
                    FROM teams t JOIN organizations o ON o.id = t.organization_id LEFT JOIN users u ON u.id = t.manager_user_id WHERE ' . implode(' AND ', $w) . ' ORDER BY o.name, t.name', $a));
    }
    if ($m('POST', '/master/teams')) {
        $b = body();
        $org = (int)($b['org_id'] ?? 0);
        if (!$org || !canAdminOrg($org)) fail(404, 'Organização não encontrada');
        $name = str($b, 'name', 191);
        if (!$name) fail(400, 'Nome da equipe é obrigatório');
        $l = orgLimits($org);
        if ($l['max_teams'] !== null && $l['used_teams'] >= $l['max_teams']) fail(409, 'Limite de equipes do plano atingido');
        $mgr = intOrNull($b['manager_user_id'] ?? null);
        if ($mgr && !one("SELECT id FROM memberships WHERE user_id = ? AND organization_id = ? AND role = 'TEAM_MANAGER' AND status = 'active'", [$mgr, $org])) fail(400, 'O responsável precisa ser gerente desta organização');
        $id = insertRow('teams', ['organization_id' => $org, 'name' => $name, 'manager_user_id' => $mgr]);
        audit($user, 'create', 'team', $id, "Equipe $name", null, null, $org);
        send(['id' => $id], 201);
    }
    if ($m('PUT', '/master/memberships/(\d+)')) {
        $mem = one('SELECT m.*, u.name, u.email FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = ?', [(int)$p[0]]);
        if (!$mem) fail(404, 'Não encontrado');
        $allowed = $super || ($mem['organization_id'] && canAdminOrg((int)$mem['organization_id']) && $mem['role'] !== 'DEVELOPER_ADMIN');
        if (!$allowed) fail(404, 'Não encontrado');
        $st = (string)(body()['status'] ?? '');
        if (!in_array($st, MEMBER_STATUSES, true)) fail(400, 'Status inválido');
        if ($st === 'active' && $mem['organization_id'] && in_array($mem['status'], ['rejected', 'removed'], true)) assertCanAddMember((int)$mem['organization_id'], $mem['role']);
        q('UPDATE memberships SET status = ?, status_reason = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$st, str(body(), 'reason', 500), $mem['id']]);
        audit($user, 'update', 'membership', $mem['id'], "Vínculo de {$mem['email']} ({$mem['role']}): {$mem['status']} → $st", null, $mem['developer_id'] ? (int)$mem['developer_id'] : null, $mem['organization_id'] ? (int)$mem['organization_id'] : null);
        send(['ok' => true]);
    }
    if ($m('GET', '/master/users/(\d+)')) {
        $uid = (int)$p[0];
        $u = one('SELECT id, name, email, phone, creci, platform_role, active, created_at, last_login_at, terms_accepted_at, privacy_accepted_at FROM users WHERE id = ? AND deleted_at IS NULL', [$uid]);
        if (!$u) fail(404, 'Não encontrado');
        $mems = memberRows('m.user_id = ?', [$uid]);
        if (!$super) {
            $mems = array_values(array_filter($mems, fn($x) => $x['organization_id'] && canAdminOrg((int)$x['organization_id'])));
            if (!$mems) fail(404, 'Não encontrado');
        }
        $u['memberships'] = $mems;
        $u['history'] = all('SELECT action, entity, entity_id, ip, created_at FROM access_logs WHERE user_id = ? ORDER BY id DESC LIMIT 100', [$uid]);
        send($u);
    }
    if ($m('PUT', '/master/users/(\d+)')) {
        $needSuper();
        $uid = (int)$p[0];
        $u = one('SELECT id, email, platform_role, active FROM users WHERE id = ?', [$uid]);
        if (!$u) fail(404, 'Não encontrado');
        $b = body();
        if (array_key_exists('active', $b)) {
            if ($uid === $user['id']) fail(400, 'Você não pode desativar a própria conta');
            q('UPDATE users SET active = ? WHERE id = ?', [$b['active'] ? 1 : 0, $uid]);
            if (!$b['active']) revokeUserSessions($uid);
        }
        if (!empty($b['password'])) { validatePassword((string)$b['password']); q('UPDATE users SET password_hash = ? WHERE id = ?', [hashPassword((string)$b['password']), $uid]); revokeUserSessions($uid); }
        audit($user, 'update', 'user', $uid, "Usuário {$u['email']}" . (array_key_exists('active', $b) ? ($b['active'] ? ' reativado' : ' desativado (sessões revogadas)') : '') . (!empty($b['password']) ? ' — senha redefinida' : ''), null);
        send(['ok' => true]);
    }
    if ($m('POST', '/master/support/(\d+)')) {
        $needSuper();
        if ($user['impersonator_id']) fail(400, 'Encerre o modo suporte atual primeiro');
        $target = one('SELECT id, name, email, platform_role, active FROM users WHERE id = ? AND deleted_at IS NULL', [(int)$p[0]]);
        if (!$target || !$target['active']) fail(404, 'Usuário não encontrado ou inativo');
        if ($target['platform_role'] === 'SUPER_ADMIN') fail(400, 'Não é possível acessar outro Master em modo suporte');
        $reason = str(body(), 'reason', 500);
        if (!$reason || mb_strlen($reason) < 5) fail(400, 'Informe o motivo do acesso de suporte (fica registrado na auditoria)');
        audit($user, 'support_start', 'user', $target['id'], "Modo suporte como {$target['email']}: $reason", null);
        createSession((int)$target['id'], $user['id']);
        send(mePayload());
    }

    // ---------- Materiais ----------
    if (preg_match('#^/master/(materials|extractions)#', $path) && !hasPerm('materials.manage')) fail(403, 'Sem permissão');
    if ($m('GET', '/master/materials')) {
        [$sc, $sa] = $devScope('m.developer_id');
        $w = [$sc]; $a = $sa;
        foreach (['developer' => 'm.developer_id', 'development' => 'm.development_id'] as $k => $col) if (!empty($_GET[$k])) { $w[] = "$col = ?"; $a[] = (int)$_GET[$k]; }
        foreach (['category' => 'm.category', 'status' => 'm.status', 'source' => 'm.source'] as $k => $col) if (!empty($_GET[$k])) { $w[] = "$col = ?"; $a[] = $_GET[$k]; }
        if (($_GET['unlinked'] ?? '') === '1') $w[] = 'm.development_id IS NULL';
        if (!empty($_GET['q'])) { $w[] = '(m.title LIKE ? OR d.name LIKE ? OR v.original_name LIKE ?)'; $t = '%' . $_GET['q'] . '%'; array_push($a, $t, $t, $t); }
        send(all('SELECT m.*, v.version, v.original_name, v.mime, v.size, v.external_url, d.name development_name, dv.name developer_name,
                         (SELECT COUNT(*) FROM material_extractions e JOIN material_versions vv ON vv.id = e.material_version_id WHERE vv.material_id = m.id AND e.status = "pending_review") pending_extractions
                    FROM materials m JOIN developers dv ON dv.id = m.developer_id LEFT JOIN developments d ON d.id = m.development_id LEFT JOIN material_versions v ON v.id = m.current_version_id
                   WHERE ' . implode(' AND ', $w) . ' ORDER BY m.updated_at DESC LIMIT 1000', $a));
    }
    if ($m('POST', '/master/materials')) {
        $dev = (int)($_POST['developer_id'] ?? 0);
        requireDeveloperWrite($dev);
        if (!one('SELECT id FROM developers WHERE id = ?', [$dev])) fail(400, 'Construtora inválida');
        $devt = intOrNull($_POST['development_id'] ?? null);
        if ($devt && !one('SELECT id FROM developments WHERE id = ? AND developer_id = ?', [$devt, $dev])) fail(400, 'Empreendimento não pertence a esta construtora');
        $cat = (string)($_POST['category'] ?? '');
        if ($cat !== '' && !isset(MATERIAL_CATEGORIES[$cat])) fail(400, 'Categoria inválida');
        $status = in_array($_POST['status'] ?? '', MATERIAL_STATUSES, true) ? $_POST['status'] : 'draft';
        $out = [];
        $files = array_merge(uploadedFiles('files'), uploadedFiles('files[]'));
        foreach ($files as $f) {
            if ($f['error'] !== UPLOAD_ERR_OK) fail(400, uploadErrorMessage((int)$f['error']));
            if (!preg_match(MATERIAL_EXT, $f['name'])) fail(400, "Tipo de arquivo não permitido: {$f['name']}");
            $out[] = storeMaterialFile(['tmp_path' => $f['tmp_name'], 'uploaded' => true, 'name' => $f['name'], 'developer_id' => $dev, 'development_id' => $devt,
                'category' => $cat ?: guessCategory($f['name']), 'title' => count($files) === 1 && !empty($_POST['title']) ? mb_substr((string)$_POST['title'], 0, 500) : pathinfo($f['name'], PATHINFO_FILENAME),
                'description' => $_POST['description'] ?? null, 'status' => $status, 'user' => $user]);
        }
        if (!empty($_POST['external_url'])) {
            $url = validUrl((string)$_POST['external_url']);
            $mid = insertRow('materials', ['developer_id' => $dev, 'development_id' => $devt, 'category' => $cat ?: 'documentos', 'title' => mb_substr((string)($_POST['title'] ?? $url), 0, 500), 'status' => $status, 'source' => 'link', 'created_by' => $user['id']]);
            $vid = insertRow('material_versions', ['material_id' => $mid, 'version' => 1, 'external_url' => $url, 'original_name' => $url, 'created_by' => $user['id']]);
            q('UPDATE materials SET current_version_id = ? WHERE id = ?', [$vid, $mid]);
            $out[] = ['material_id' => $mid, 'version_id' => $vid];
        }
        if (!$out) fail(400, ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 && empty($_POST) ? 'Envio acima do limite do servidor (post_max_size)' : 'Envie arquivos ou um link');
        foreach ($out as $o) if (!isset($o['skipped'])) {
            if ($status === 'published') { q('UPDATE materials SET published_at = UTC_TIMESTAMP() WHERE id = ?', [$o['material_id']]); notifyMaterialPublished(materialRow($o['material_id'])); }
        }
        audit($user, 'create', 'material', $out[0]['material_id'] ?? null, count($out) . ' material(is) enviado(s)', null, $dev);
        send(['items' => $out], 201);
    }
    if ($m('GET', '/master/materials/(\d+)')) {
        $mat = materialRow((int)$p[0]);
        if (!$mat || !canWriteDeveloper((int)$mat['developer_id'])) fail(404, 'Não encontrado');
        unset($mat['storage_path']);
        $mat['versions'] = all('SELECT v.id, v.version, v.original_name, v.mime, v.size, v.external_url, v.notes, v.created_at, u.name created_by_name FROM material_versions v LEFT JOIN users u ON u.id = v.created_by WHERE v.material_id = ? ORDER BY v.version DESC', [$mat['id']]);
        $mat['extractions'] = all('SELECT e.*, v.version FROM material_extractions e JOIN material_versions v ON v.id = e.material_version_id WHERE v.material_id = ? ORDER BY e.id DESC', [$mat['id']]);
        $mat['history'] = all("SELECT user_name, action, summary, created_at FROM audit_log WHERE entity = 'material' AND entity_id = ? ORDER BY id DESC LIMIT 50", [$mat['id']]);
        send($mat);
    }
    if ($m('PUT', '/master/materials/(\d+)')) {
        $mat = materialRow((int)$p[0]);
        if (!$mat || !canWriteDeveloper((int)$mat['developer_id'])) fail(404, 'Não encontrado');
        $b = body();
        $d = [];
        if (array_key_exists('title', $b)) { $d['title'] = str($b, 'title', 500); if (!$d['title']) fail(400, 'Título é obrigatório'); }
        if (array_key_exists('description', $b)) $d['description'] = str($b, 'description', 5000);
        if (array_key_exists('category', $b)) { if (!isset(MATERIAL_CATEGORIES[$b['category']])) fail(400, 'Categoria inválida'); $d['category'] = $b['category']; }
        if (array_key_exists('development_id', $b)) {
            $d['development_id'] = intOrNull($b['development_id']);
            if ($d['development_id'] && !one('SELECT id FROM developments WHERE id = ? AND developer_id = ?', [$d['development_id'], $mat['developer_id']])) fail(400, 'Empreendimento não pertence a esta construtora');
        }
        if (array_key_exists('status', $b)) {
            if (!in_array($b['status'], MATERIAL_STATUSES, true)) fail(400, 'Status inválido');
            $d['status'] = $b['status'];
            if ($b['status'] === 'published' && $mat['status'] !== 'published') $d['published_at'] = gmdate('Y-m-d H:i:s');
        }
        updateRow('materials', (int)$mat['id'], $d);
        $verb = isset($d['status']) && $d['status'] !== $mat['status'] ? ['published' => 'Publicou', 'draft' => 'Despublicou', 'archived' => 'Arquivou'][$d['status']] : 'Editou';
        audit($user, 'update', 'material', $mat['id'], "$verb {$mat['title']}", diffObjects($mat, $d, array_keys($d)), (int)$mat['developer_id']);
        if (($d['status'] ?? null) === 'published' && $mat['status'] !== 'published') notifyMaterialPublished(materialRow((int)$mat['id']));
        send(['ok' => true]);
    }
    if ($m('POST', '/master/materials/(\d+)/versions')) {
        $mat = materialRow((int)$p[0]);
        if (!$mat || !canWriteDeveloper((int)$mat['developer_id'])) fail(404, 'Não encontrado');
        $f = uploadedFiles('file')[0] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail(400, $f ? uploadErrorMessage((int)$f['error']) : 'Envie o arquivo');
        $r = storeMaterialFile(['tmp_path' => $f['tmp_name'], 'uploaded' => true, 'name' => $f['name'], 'developer_id' => (int)$mat['developer_id'], 'material_id' => (int)$mat['id'], 'notes' => $_POST['notes'] ?? null, 'user' => $user]);
        if (isset($r['skipped'])) fail(409, 'Arquivo idêntico à versão atual');
        audit($user, 'update', 'material', $mat['id'], "Nova versão (v{$r['version']}) de {$mat['title']}", null, (int)$mat['developer_id']);
        if ($mat['status'] === 'published') notifyMaterialPublished(materialRow((int)$mat['id']));
        send($r, 201);
    }
    if ($m('POST', '/master/materials/import-zip')) {
        $dev = (int)($_POST['developer_id'] ?? 0);
        requireDeveloperWrite($dev);
        $f = uploadedFiles('file')[0] ?? null;
        if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail(400, $f ? uploadErrorMessage((int)$f['error']) : 'Envie o arquivo ZIP');
        if (!preg_match('/\.zip$/i', $f['name'])) fail(400, 'Envie um arquivo .zip');
        $devt = intOrNull($_POST['development_id'] ?? null);
        if ($devt && !one('SELECT id FROM developments WHERE id = ? AND developer_id = ?', [$devt, $dev])) fail(400, 'Empreendimento inválido');
        $stats = importMaterialsZip($f['tmp_name'], $dev, $user, $devt);
        audit($user, 'import', 'material', null, "ZIP {$f['name']}: {$stats['created']} materiais (rascunho)", null, $dev);
        send($stats);
    }
    if ($m('PUT', '/master/extractions/(\d+)')) {
        $e = one('SELECT e.*, m.developer_id, m.id material_id, m.title FROM material_extractions e JOIN material_versions v ON v.id = e.material_version_id JOIN materials m ON m.id = v.material_id WHERE e.id = ?', [(int)$p[0]]);
        if (!$e || !canWriteDeveloper((int)$e['developer_id'])) fail(404, 'Não encontrado');
        $st = (string)(body()['status'] ?? '');
        if (!in_array($st, ['approved', 'rejected'], true)) fail(400, 'Status inválido');
        q('UPDATE material_extractions SET status = ?, reviewed_by = ?, reviewed_at = UTC_TIMESTAMP() WHERE id = ?', [$st, $user['id'], $e['id']]);
        audit($user, 'update', 'material', $e['material_id'], ($st === 'approved' ? 'Validou' : 'Rejeitou') . " os dados extraídos de {$e['title']}", null, (int)$e['developer_id']);
        send(['ok' => true]);
    }

    // ---------- Integrações ----------
    $intOut = function (array $i): array { $i['config'] = integrationConfig($i); $i['has_secret'] = !empty($i['secret_enc']); unset($i['secret_enc']); return $i; };
    $intInput = function (array $b): array {
        $d = [];
        if (array_key_exists('name', $b)) { $d['name'] = str($b, 'name', 191); if (!$d['name']) fail(400, 'Nome é obrigatório'); }
        if (array_key_exists('provider', $b)) { if (!in_array($b['provider'], ['sharepoint'], true)) fail(400, 'Provedor inválido'); $d['provider'] = $b['provider']; }
        if (array_key_exists('config', $b)) {
            $c = (array)$b['config'];
            $cfg = ['tenant_id' => trim((string)($c['tenant_id'] ?? '')), 'client_id' => trim((string)($c['client_id'] ?? '')), 'site_url' => trim((string)($c['site_url'] ?? '')),
                'library' => trim((string)($c['library'] ?? '')), 'folder' => trim((string)($c['folder'] ?? ''), " /")];
            if ($cfg['site_url'] && !preg_match('#^https://[a-z0-9.-]+\.sharepoint\.com/#i', $cfg['site_url'])) fail(400, 'A URL do site precisa ser https://<empresa>.sharepoint.com/sites/<site>');
            $d['config'] = json_encode($cfg, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }
        if (!empty($b['client_secret'])) $d['secret_enc'] = encryptSecret((string)$b['client_secret']);
        if (array_key_exists('auto_sync', $b)) $d['auto_sync'] = $b['auto_sync'] ? 1 : 0;
        if (array_key_exists('status', $b)) { if (!in_array($b['status'], ['draft', 'active', 'paused'], true)) fail(400, 'Status inválido'); $d['status'] = $b['status']; }
        return $d;
    };
    if ($m('GET', '/master/integrations')) {
        $needSuper();
        send(array_map($intOut, all('SELECT i.*, d.name developer_name FROM integrations i JOIN developers d ON d.id = i.developer_id ORDER BY d.name, i.name')));
    }
    if ($m('POST', '/master/integrations')) {
        $needSuper();
        $b = body();
        $dev = (int)($b['developer_id'] ?? 0);
        if (!one('SELECT id FROM developers WHERE id = ?', [$dev])) fail(400, 'Construtora inválida');
        $d = $intInput($b + ['provider' => 'sharepoint']);
        if (empty($d['name'])) fail(400, 'Nome é obrigatório');
        $id = insertRow('integrations', $d + ['developer_id' => $dev, 'created_by' => $user['id']]);
        audit($user, 'create', 'integration', $id, "Integração {$d['name']}", null, $dev);
        send(['id' => $id], 201);
    }
    if ($m('PUT', '/master/integrations/(\d+)')) {
        $needSuper();
        $i = one('SELECT * FROM integrations WHERE id = ?', [(int)$p[0]]);
        if (!$i) fail(404, 'Não encontrado');
        $d = $intInput(body());
        updateRow('integrations', (int)$i['id'], $d);
        audit($user, 'update', 'integration', $i['id'], "Integração {$i['name']}" . (isset($d['secret_enc']) ? ' (segredo substituído)' : ''), null, (int)$i['developer_id']);
        send(['ok' => true]);
    }
    if ($m('POST', '/master/integrations/(\d+)/test')) {
        $needSuper();
        $i = one('SELECT * FROM integrations WHERE id = ?', [(int)$p[0]]);
        if (!$i) fail(404, 'Não encontrado');
        try { send(['ok' => true] + testIntegration($i)); }
        catch (Throwable $e) { if ($e instanceof HttpError) throw $e; send(['ok' => false, 'error' => $e->getMessage()]); }
    }
    if ($m('POST', '/master/integrations/(\d+)/sync')) {
        $needSuper();
        if (!one('SELECT id FROM integrations WHERE id = ?', [(int)$p[0]])) fail(404, 'Não encontrado');
        @set_time_limit(300);
        send(syncIntegration((int)$p[0], 'manual', $user));
    }
    if ($m('GET', '/master/integrations/(\d+)/logs')) {
        $needSuper();
        send(all('SELECT * FROM integration_sync_logs WHERE integration_id = ? ORDER BY id DESC LIMIT 50', [(int)$p[0]]));
    }

    // ---------- Relatórios, auditoria, configurações ----------
    if ($m('GET', '/master/reports')) {
        if (!$super && !hasPerm('reports.developer')) fail(403, 'Sem permissão');
        [$from, $to] = periodArgs();
        $w = ['1=1']; $a = [];
        $devF = intOrNull($_GET['developer'] ?? null);
        if ($devAdmin !== null) $devF = $devF && in_array($devF, $devAdmin, true) ? $devF : $devAdmin[0];
        if ($devF) { $w[] = '(a.developer_id = ? OR a.organization_id IN (SELECT organization_id FROM organization_developers WHERE developer_id = ?))'; array_push($a, $devF, $devF); }
        if (!empty($_GET['org'])) { $w[] = 'a.organization_id = ?'; $a[] = (int)$_GET['org']; }
        $r = usageStats(implode(' AND ', $w), $a, $from, $to);
        $r['by_org'] = all('SELECT o.id, o.name, COUNT(DISTINCT a.user_id) users, COUNT(*) events, SUM(a.action = "view_development") views, SUM(a.action = "download_material") downloads
                              FROM access_logs a JOIN organizations o ON o.id = a.organization_id WHERE a.created_at BETWEEN ? AND ? AND ' . implode(' AND ', $w) . ' GROUP BY o.id, o.name ORDER BY events DESC', array_merge([$from, $to], $a));
        if (($_GET['format'] ?? '') === 'csv') csvOut('relatorio-organizacoes.csv', $r['by_org']);
        send($r);
    }
    if ($m('GET', '/master/audit')) {
        $w = ['1=1']; $a = [];
        if (!$super) { [$sc, $sa] = $devScope('developer_id'); $w[] = $sc; array_push($a, ...$sa); }
        foreach (['entity' => 'entity', 'action' => 'action'] as $k => $col) if (!empty($_GET[$k])) { $w[] = "$col = ?"; $a[] = $_GET[$k]; }
        foreach (['org' => 'organization_id', 'developer' => 'developer_id', 'entity_id' => 'entity_id'] as $k => $col) if (!empty($_GET[$k])) { $w[] = "$col = ?"; $a[] = (int)$_GET[$k]; }
        if (!empty($_GET['q'])) { $w[] = '(user_name LIKE ? OR summary LIKE ?)'; $t = '%' . $_GET['q'] . '%'; array_push($a, $t, $t); }
        if (!empty($_GET['from'])) { $w[] = 'created_at >= ?'; $a[] = validDate($_GET['from']) . ' 00:00:00'; }
        if (!empty($_GET['to'])) { $w[] = 'created_at <= ?'; $a[] = validDate($_GET['to']) . ' 23:59:59'; }
        if (($_GET['support'] ?? '') === '1') $w[] = "(impersonator_id IS NOT NULL OR action IN ('support_start','support_end'))";
        $limit = min((int)($_GET['limit'] ?? 200) ?: 200, 1000);
        $rows = all('SELECT * FROM audit_log WHERE ' . implode(' AND ', $w) . " ORDER BY id DESC LIMIT $limit", $a);
        if (($_GET['format'] ?? '') === 'csv') csvOut('auditoria.csv', $rows);
        send($rows);
    }
    if ($m('GET', '/master/settings')) {
        $needSuper();
        $keys = ['legal_terms_text', 'legal_terms_version', 'legal_privacy_text', 'legal_privacy_version', 'support_email', 'support_whatsapp', 'default_developer_id'];
        $out = [];
        foreach ($keys as $k) $out[$k] = getSetting($k);
        $out['migrations'] = all('SELECT * FROM schema_migrations ORDER BY version');
        $out['backups'] = array_map(fn($f) => ['file' => basename($f), 'size' => filesize($f), 'at' => gmdate('c', filemtime($f))], array_reverse(glob(backupDir() . '/*.sql.gz') ?: []));
        $out['env'] = ['app_url' => baseUrl(), 'app_key' => env('APP_KEY') !== '', 'cron_key' => env('CRON_KEY') !== '', 'materials_dir_writable' => is_writable(materialsDir()), 'zip' => class_exists('ZipArchive'), 'curl' => function_exists('curl_init'), 'openssl' => function_exists('openssl_encrypt')];
        send($out);
    }
    if ($m('PUT', '/master/settings')) {
        $needSuper();
        $b = body();
        $changed = [];
        foreach (['legal_terms_text', 'legal_privacy_text', 'support_email', 'support_whatsapp'] as $k) {
            if (!array_key_exists($k, $b)) continue;
            $v = $b[$k] === null ? null : mb_substr((string)$b[$k], 0, 100000);
            if ($v !== getSetting($k)) {
                setSetting($k, $v);
                $changed[] = $k;
                if (str_starts_with($k, 'legal_')) {
                    $base = substr($k, 0, -5);
                    setSetting($base . '_version', (string)((int)getSetting($base . '_version') + 1));
                    setSetting($base . '_updated', nowIso());
                }
            }
        }
        if (array_key_exists('default_developer_id', $b) && one('SELECT id FROM developers WHERE id = ?', [(int)$b['default_developer_id']])) { setSetting('default_developer_id', (string)(int)$b['default_developer_id']); $changed[] = 'default_developer_id'; }
        if ($changed) audit($user, 'update', 'settings', null, 'Configurações: ' . implode(', ', $changed), null);
        send(['ok' => true, 'changed' => $changed]);
    }
    if ($m('POST', '/master/announcements')) {
        $b = body();
        $title = str($b, 'title', 300);
        if (!$title) fail(400, 'Título é obrigatório');
        $aud = (string)($b['audience'] ?? 'all');
        $target = intOrNull($b['target_id'] ?? null);
        if ($aud === 'all') { $needSuper(); $ids = array_map('intval', array_column(all('SELECT id FROM users WHERE active = 1 AND deleted_at IS NULL'), 'id')); }
        elseif ($aud === 'developer') { if (!$target || !canWriteDeveloper($target)) fail(404, 'Construtora não encontrada'); $ids = developerAudience($target); }
        elseif ($aud === 'organization') { if (!$target || !canAdminOrg($target)) fail(404, 'Organização não encontrada'); $ids = array_map('intval', array_column(all("SELECT user_id FROM memberships WHERE organization_id = ? AND status = 'active'", [$target]), 'user_id')); }
        else fail(400, 'Público inválido');
        $n = notifyUsers($ids, 'announcement', $title, str($b, 'body', 5000), str($b, 'link', 500), $aud === 'developer' ? $target : null, $aud === 'organization' ? $target : null);
        audit($user, 'create', 'announcement', null, "Comunicado \"$title\" para $n usuário(s)", null, $aud === 'developer' ? $target : null, $aud === 'organization' ? $target : null);
        send(['sent' => $n]);
    }
    fail(404, 'Rota não encontrada');
}

/** Tarefas agendadas: sincronização automática, avisos de vencimento e de convites expirados. */
function runScheduledTasks(): array
{
    $out = ['integrations' => [], 'expiring' => 0, 'expired_invites' => 0];
    foreach (all("SELECT id FROM integrations WHERE auto_sync = 1 AND status = 'active' AND (last_sync_at IS NULL OR last_sync_at < UTC_TIMESTAMP() - INTERVAL 6 HOUR) ORDER BY last_sync_at LIMIT 1") as $i) {
        $out['integrations'][$i['id']] = syncIntegration((int)$i['id'], 'auto');
    }
    foreach (all("SELECT s.*, o.name FROM subscriptions s JOIN organizations o ON o.id = s.organization_id WHERE " . latestSubSql() . " AND s.status IN ('active','trial')
                    AND COALESCE(CASE WHEN s.status = 'trial' THEN s.trial_ends_at END, s.current_period_end) BETWEEN CURDATE() AND CURDATE() + INTERVAL 7 DAY") as $s) {
        $k = 'notified_expiring_' . $s['id'] . '_' . ($s['current_period_end'] ?? $s['trial_ends_at']);
        if (getSetting($k)) continue;
        setSetting($k, nowIso());
        notifyUsers(array_merge(orgManagers((int)$s['organization_id']), platformUsers()), 'subscription_expiring', "Assinatura de {$s['name']} vence em breve", 'Vencimento: ' . ($s['status'] === 'trial' ? $s['trial_ends_at'] : $s['current_period_end']), '/gestor/assinatura', null, (int)$s['organization_id']);
        $out['expiring']++;
    }
    foreach (all("SELECT i.id, i.organization_id, i.label, i.created_by FROM invitations i WHERE i.expired_notified = 0 AND i.revoked_at IS NULL AND i.expires_at IS NOT NULL AND i.expires_at < UTC_TIMESTAMP()") as $i) {
        q('UPDATE invitations SET expired_notified = 1 WHERE id = ?', [$i['id']]);
        notifyUsers(orgManagers((int)$i['organization_id']), 'invite_expired', 'Convite expirado' . ($i['label'] ? ": {$i['label']}" : ''), 'Gere um novo link se ainda precisar.', '/gestor/convites', null, (int)$i['organization_id']);
        $out['expired_invites']++;
    }
    setSetting('cron_last_run', (string)time());
    return $out;
}

/**
 * Roda as tarefas agendadas sozinho, no máximo uma vez por hora, depois de responder a uma visita
 * (assim não é preciso configurar o cron do cPanel). CRON_AUTO=0 no .env desliga.
 */
function autoScheduledTasks(): void
{
    try {
        if (env('CRON_AUTO', '1') === '0') return;
        if ((int)(getSetting('cron_last_run') ?? 0) > time() - 3600) return;
        if (!(int)db()->query("SELECT GET_LOCK('weestate_cron', 0)")->fetchColumn()) return;
        try {
            if ((int)(getSetting('cron_last_run') ?? 0) > time() - 3600) return;
            setSetting('cron_last_run', (string)time());
            if (function_exists('fastcgi_finish_request')) fastcgi_finish_request();
            elseif (function_exists('litespeed_finish_request')) litespeed_finish_request();
            ignore_user_abort(true);
            @set_time_limit(300);
            runScheduledTasks();
        } finally {
            db()->query("SELECT RELEASE_LOCK('weestate_cron')");
        }
    } catch (Throwable $e) {
        error_log('[weestate cron] ' . $e->getMessage());
    }
}
