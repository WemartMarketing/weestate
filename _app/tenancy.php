<?php
// RBAC multi-tenant. Toda autorização é decidida aqui, no servidor, a partir da sessão e dos vínculos gravados no banco.
// Identificadores enviados pelo navegador (slug na URL, ids em formulários) nunca concedem acesso: são sempre conferidos
// contra os vínculos ativos do usuário (memberships) e o estado da organização/assinatura.
declare(strict_types=1);

const PLATFORM_ROLES = ['SUPER_ADMIN', 'PLATFORM_OPERATOR', 'PLATFORM_VIEWER'];
const TENANT_ROLES = ['DEVELOPER_ADMIN', 'TEAM_MANAGER', 'BROKER'];
const ROLE_LABELS = [
    'SUPER_ADMIN' => 'Master WeEstate', 'PLATFORM_OPERATOR' => 'Operacional WeEstate', 'PLATFORM_VIEWER' => 'Consulta (painel)',
    'DEVELOPER_ADMIN' => 'Administrador da construtora', 'TEAM_MANAGER' => 'Gerente comercial', 'BROKER' => 'Corretor',
];
// Permissões por papel. '*' = todas. As de construtora/organização valem só no escopo do vínculo.
const ROLE_PERMISSIONS = [
    'SUPER_ADMIN' => ['*'],
    'PLATFORM_OPERATOR' => ['read', 'write', 'import', 'sync', 'catalog.read', 'catalog.write', 'materials.manage', 'materials.download', 'favorites'],
    'PLATFORM_VIEWER' => ['read', 'catalog.read', 'materials.download', 'favorites'],
    'DEVELOPER_ADMIN' => ['read', 'write', 'catalog.read', 'catalog.write', 'materials.manage', 'materials.download', 'managers.create', 'orgs.read', 'reports.developer', 'developer.customize', 'favorites'],
    'TEAM_MANAGER' => ['catalog.read', 'materials.download', 'team.manage', 'invites.manage', 'members.manage', 'reports.team', 'subscription.view', 'favorites'],
    'BROKER' => ['catalog.read', 'materials.download', 'favorites'],
];
// Assinaturas que liberam o acesso da organização (inadimplente = período de tolerância).
const SUB_STATUSES = ['trial', 'active', 'pending', 'past_due', 'suspended', 'canceled'];
const SUB_ACCESS = ['trial', 'active', 'past_due'];
const MEMBER_STATUSES = ['pending', 'active', 'suspended', 'rejected', 'removed'];

function resetCtx(): void { ctx(true); }

/** Situação de acesso de uma organização: status, assinatura vigente e vencimento. */
function orgAccess(int $orgId): array
{
    static $cache = [];
    if (isset($cache[$orgId])) return $cache[$orgId];
    $o = one('SELECT id, status, expires_at FROM organizations WHERE id = ?', [$orgId]);
    if (!$o) return $cache[$orgId] = ['ok' => false, 'reason' => 'Organização não encontrada', 'subscription' => null];
    $s = one('SELECT * FROM subscriptions WHERE organization_id = ? ORDER BY id DESC LIMIT 1', [$orgId]);
    $today = date('Y-m-d');
    $reason = null;
    if ($o['status'] !== 'active') $reason = 'Organização suspensa';
    elseif ($o['expires_at'] && $o['expires_at'] < $today) $reason = 'Contrato vencido';
    elseif (!$s) $reason = 'Organização sem assinatura';
    elseif (!in_array($s['status'], SUB_ACCESS, true)) $reason = 'Assinatura ' . subStatusLabel($s['status']);
    elseif ($s['status'] === 'trial' && $s['trial_ends_at'] && $s['trial_ends_at'] < $today) $reason = 'Período de teste encerrado';
    elseif ($s['status'] !== 'trial' && $s['current_period_end'] && $s['current_period_end'] < $today) $reason = 'Assinatura vencida';
    return $cache[$orgId] = ['ok' => $reason === null, 'reason' => $reason, 'subscription' => $s];
}

function subStatusLabel(string $s): string
{
    return ['trial' => 'em teste', 'active' => 'ativa', 'pending' => 'pendente', 'past_due' => 'inadimplente', 'suspended' => 'suspensa', 'canceled' => 'cancelada'][$s] ?? $s;
}

/** Contexto de autorização da requisição: usuário, vínculos (com validade efetiva) e permissões. */
function ctx(bool $reset = false): array
{
    static $c = null;
    if ($reset) { $c = null; return []; }
    if ($c !== null) return $c;
    $u = currentUser();
    $c = ['user' => $u, 'memberships' => [], 'perms' => [], 'platform' => $u['platform_role'] ?? null];
    if (!$u) return $c;
    $perms = $c['platform'] ? (ROLE_PERMISSIONS[$c['platform']] ?? []) : [];
    $rows = all("SELECT m.id, m.role, m.status, m.developer_id, m.organization_id, m.team_id, m.created_at,
                        o.name AS organization_name, o.status AS organization_status, d.slug AS developer_slug, d.name AS developer_name,
                        d.status AS developer_status, d.logo_url AS developer_logo, d.color_primary AS developer_color, t.name AS team_name
                   FROM memberships m
                   LEFT JOIN organizations o ON o.id = m.organization_id
                   LEFT JOIN developers d ON d.id = m.developer_id
                   LEFT JOIN teams t ON t.id = m.team_id
                  WHERE m.user_id = ? ORDER BY m.id", [$u['id']]);
    foreach ($rows as $m) {
        $m['id'] = (int)$m['id'];
        foreach (['developer_id', 'organization_id', 'team_id'] as $k) $m[$k] = $m[$k] === null ? null : (int)$m[$k];
        $reason = null;
        if ($m['status'] !== 'active') $reason = $m['status'] === 'pending' ? 'Cadastro aguardando aprovação do gerente' : 'Acesso ' . ['suspended' => 'suspenso', 'rejected' => 'recusado', 'removed' => 'removido'][$m['status']];
        elseif ($m['developer_id'] && $m['developer_status'] !== 'active') $reason = 'Construtora inativa';
        elseif ($m['organization_id']) {
            $a = orgAccess($m['organization_id']);
            if (!$a['ok']) $reason = $a['reason'];
        }
        $m['effective'] = $reason === null;
        $m['blocked_reason'] = $reason;
        // Gerente com assinatura suspensa ainda entra no painel para ver a situação da assinatura.
        $m['panel_access'] = $m['status'] === 'active' && ($m['organization_status'] ?? 'active') !== 'canceled';
        if ($m['effective']) $perms = array_merge($perms, ROLE_PERMISSIONS[$m['role']] ?? []);
        $c['memberships'][] = $m;
    }
    $c['perms'] = array_values(array_unique($perms));
    return $c;
}

function isSuper(): bool { return (ctx()['platform'] ?? null) === 'SUPER_ADMIN'; }
function isPlatformStaff(): bool { return in_array(ctx()['platform'] ?? null, ['SUPER_ADMIN', 'PLATFORM_OPERATOR'], true); }
function isPlatformAny(): bool { return in_array(ctx()['platform'] ?? null, PLATFORM_ROLES, true); }
function hasPerm(string $p): bool { $perms = ctx()['perms']; return in_array('*', $perms, true) || in_array($p, $perms, true); }
/** Compatibilidade com o painel /admin existente. */
function can(?array $user, string $perm): bool { return $user !== null && hasPerm($perm); }

function requireAuth(): array
{
    $u = currentUser();
    if (!$u) fail(401, 'Não autenticado');
    return $u;
}
function requirePerm(string $perm): array
{
    $u = requireAuth();
    if (!hasPerm($perm)) fail(403, 'Sem permissão');
    return $u;
}
function requireSuper(): array
{
    $u = requireAuth();
    if (!isSuper()) fail(403, 'Acesso restrito ao Master WeEstate');
    return $u;
}

function membershipsWhere(callable $fn): array { return array_values(array_filter(ctx()['memberships'], $fn)); }

/** Construtoras cujo catálogo o usuário administra. null = todas (equipe WeEstate). */
function adminDeveloperIds(): ?array
{
    if (isPlatformStaff()) return null;
    return array_values(array_unique(array_map(fn($m) => $m['developer_id'], membershipsWhere(fn($m) => $m['role'] === 'DEVELOPER_ADMIN' && $m['effective']))));
}
function canWriteDeveloper(?int $developerId): bool
{
    $ids = adminDeveloperIds();
    return $ids === null || ($developerId !== null && in_array($developerId, $ids, true));
}
function requireDeveloperWrite(?int $developerId): void
{
    requireAuth();
    if (!canWriteDeveloper($developerId)) fail(403, 'Sem permissão para esta construtora');
}

/** Organizações administradas pelo usuário como gerente. null = todas (Master). */
function managedOrgIds(bool $requireAccess = false): ?array
{
    if (isSuper()) return null;
    $ms = membershipsWhere(fn($m) => $m['role'] === 'TEAM_MANAGER' && ($requireAccess ? $m['effective'] : $m['panel_access']));
    return array_values(array_unique(array_map(fn($m) => $m['organization_id'], $ms)));
}
/** Garante que a organização está no escopo do gerente. Fora do escopo responde 404 (não revela que existe). */
function requireOrgManage(int $orgId, bool $requireAccess = false): void
{
    requireAuth();
    $ids = managedOrgIds();
    if ($ids !== null && !in_array($orgId, $ids, true)) fail(404, 'Não encontrado');
    if ($requireAccess && $ids !== null) { $a = orgAccess($orgId); if (!$a['ok']) fail(403, $a['reason'] . '. Regularize a assinatura para continuar.'); }
}
/** Master, ou administrador de uma construtora vinculada à organização. */
function canAdminOrg(int $orgId): bool
{
    if (isSuper()) return true;
    $devs = adminDeveloperIds();
    if (!$devs) return false;
    $ph = implode(',', array_fill(0, count($devs), '?'));
    return (bool)one("SELECT 1 FROM organization_developers WHERE organization_id = ? AND developer_id IN ($ph) LIMIT 1", array_merge([$orgId], $devs));
}

/** Construtoras cujo catálogo o usuário pode consultar (inclui as de catálogo público). null = todas. */
function visibleDeveloperIds(): ?array
{
    static $cache = [];
    $key = (string)(currentUser()['id'] ?? 0);
    if (array_key_exists($key, $cache)) return $cache[$key];
    if (isPlatformAny()) return $cache[$key] = null;
    $ids = array_map('intval', array_column(all("SELECT id FROM developers WHERE status = 'active' AND public_catalog = 1"), 'id'));
    foreach (ctx()['memberships'] as $m) {
        if (!$m['effective']) continue;
        if ($m['role'] === 'DEVELOPER_ADMIN' && $m['developer_id']) $ids[] = $m['developer_id'];
        if ($m['organization_id']) {
            foreach (all("SELECT od.developer_id FROM organization_developers od JOIN developers d ON d.id = od.developer_id WHERE od.organization_id = ? AND d.status = 'active'", [$m['organization_id']]) as $r) $ids[] = (int)$r['developer_id'];
        }
    }
    return $cache[$key] = array_values(array_unique($ids));
}
function canReadDeveloper(?int $developerId): bool
{
    $ids = visibleDeveloperIds();
    return $ids === null || ($developerId !== null && in_array($developerId, $ids, true));
}
/** Trecho SQL que restringe empreendimentos (alias d) às construtoras visíveis. */
function catalogScope(string $alias = 'd'): array
{
    $ids = visibleDeveloperIds();
    if ($ids === null) return ['1=1', []];
    if (!$ids) return ['1=0', []];
    return ["$alias.developer_id IN (" . implode(',', array_fill(0, count($ids), '?')) . ')', $ids];
}

/** Organização "atual" do usuário (para registros de acesso). */
function primaryOrgId(): ?int
{
    foreach (ctx()['memberships'] as $m) if ($m['effective'] && $m['organization_id']) return $m['organization_id'];
    return null;
}

function mePayload(): array
{
    $c = ctx();
    $u = $c['user'];
    $imp = $u['impersonator_id'] ? one('SELECT id, name, email FROM users WHERE id = ?', [$u['impersonator_id']]) : null;
    return $u + [
        'permissions' => $c['perms'],
        'role_label' => ROLE_LABELS[$c['platform'] ?? ''] ?? null,
        'memberships' => array_map(fn($m) => $m + ['role_label' => ROLE_LABELS[$m['role']] ?? $m['role']], $c['memberships']),
        'areas' => [
            'master' => isPlatformAny() || (bool)membershipsWhere(fn($m) => $m['role'] === 'DEVELOPER_ADMIN' && $m['effective']),
            'manager' => isSuper() || (bool)membershipsWhere(fn($m) => $m['role'] === 'TEAM_MANAGER' && $m['panel_access']),
            'catalog' => true,
        ],
        'impersonator' => $imp,
    ];
}

// ---------- Segredos (tokens de integração, links de convite) ----------
function appKey(): string
{
    $k = env('APP_KEY');
    if ($k === '') $k = env('DB_PASS') . '|' . env('INSTALL_KEY') . '|' . env('AGENT_TOKEN');
    return hash('sha256', 'weestate:' . $k, true);
}
function encryptSecret(string $plain): string
{
    $iv = random_bytes(12);
    $tag = '';
    $ct = openssl_encrypt($plain, 'aes-256-gcm', appKey(), OPENSSL_RAW_DATA, $iv, $tag);
    if ($ct === false) throw new RuntimeException('Falha ao proteger o segredo');
    return 'v1:' . base64_encode($iv . $tag . $ct);
}
function decryptSecret(?string $enc): ?string
{
    if (!$enc || !str_starts_with($enc, 'v1:')) return null;
    $raw = base64_decode(substr($enc, 3), true);
    if ($raw === false || strlen($raw) < 29) return null;
    $p = openssl_decrypt(substr($raw, 28), 'aes-256-gcm', appKey(), OPENSSL_RAW_DATA, substr($raw, 0, 12), substr($raw, 12, 16));
    return $p === false ? null : $p;
}

// ---------- Notificações ----------
function notifyUsers(array $userIds, string $type, string $title, ?string $body = null, ?string $link = null, ?int $devId = null, ?int $orgId = null): int
{
    $userIds = array_values(array_unique(array_filter(array_map('intval', $userIds))));
    foreach (array_chunk($userIds, 300) as $chunk) {
        $vals = implode(',', array_fill(0, count($chunk), '(?, ?, ?, ?, ?, ?, ?)'));
        $args = [];
        foreach ($chunk as $uid) array_push($args, $uid, $type, mb_substr($title, 0, 500), $body, $link, $devId, $orgId);
        q("INSERT INTO notifications (user_id, type, title, body, link, developer_id, organization_id) VALUES $vals", $args);
    }
    return count($userIds);
}
/** Todos que têm acesso ao catálogo da construtora (corretores, gerentes e administradores da construtora). */
function developerAudience(int $devId): array
{
    return array_map('intval', array_column(all(
        "SELECT DISTINCT m.user_id AS id FROM memberships m
           JOIN organization_developers od ON od.organization_id = m.organization_id AND od.developer_id = ?
           JOIN organizations o ON o.id = m.organization_id AND o.status = 'active'
           JOIN users u ON u.id = m.user_id AND u.active = 1
          WHERE m.status = 'active' AND m.role IN ('BROKER', 'TEAM_MANAGER')
         UNION
         SELECT m.user_id FROM memberships m JOIN users u ON u.id = m.user_id AND u.active = 1
          WHERE m.role = 'DEVELOPER_ADMIN' AND m.developer_id = ? AND m.status = 'active'", [$devId, $devId]), 'id'));
}
function orgManagers(int $orgId): array
{
    return array_map('intval', array_column(all("SELECT DISTINCT m.user_id id FROM memberships m JOIN users u ON u.id = m.user_id AND u.active = 1 WHERE m.organization_id = ? AND m.role = 'TEAM_MANAGER' AND m.status = 'active'", [$orgId]), 'id'));
}
function developerAdmins(int $devId): array
{
    return array_map('intval', array_column(all("SELECT DISTINCT m.user_id id FROM memberships m JOIN users u ON u.id = m.user_id AND u.active = 1 WHERE m.developer_id = ? AND m.role = 'DEVELOPER_ADMIN' AND m.status = 'active'", [$devId]), 'id'));
}
function platformUsers(array $roles = ['SUPER_ADMIN']): array
{
    $ph = implode(',', array_fill(0, count($roles), '?'));
    return array_map('intval', array_column(all("SELECT id FROM users WHERE active = 1 AND platform_role IN ($ph)", $roles), 'id'));
}
function notifyDeveloper(int $devId, string $type, string $title, ?string $body, ?string $link): int
{
    return notifyUsers(developerAudience($devId), $type, $title, $body, $link, $devId);
}

// ---------- Registros de acesso (indicadores reais dos painéis) ----------
function logAccess(string $action, ?string $entity = null, ?int $entityId = null, ?int $devId = null, ?int $orgId = null): void
{
    $u = currentUser();
    if (!$u || $u['impersonator_id']) return; // modo suporte não conta como uso
    q('INSERT INTO access_logs (user_id, organization_id, developer_id, action, entity, entity_id, ip) VALUES (?, ?, ?, ?, ?, ?, ?)',
        [$u['id'], $orgId ?? primaryOrgId(), $devId, $action, $entity, $entityId, clientIp()]);
}

function defaultDeveloperId(): ?int
{
    $v = getSetting('default_developer_id');
    return $v ? (int)$v : null;
}

/** Limites efetivos da organização (os da organização têm prioridade sobre os do plano). */
function orgLimits(int $orgId): array
{
    $o = one('SELECT o.max_users, o.max_teams, p.max_brokers, p.max_managers, p.max_teams AS plan_teams FROM organizations o LEFT JOIN subscription_plans p ON p.id = o.plan_id WHERE o.id = ?', [$orgId]);
    $used = one("SELECT SUM(role = 'BROKER' AND status IN ('active','pending')) brokers, SUM(role = 'TEAM_MANAGER' AND status = 'active') managers,
                        SUM(status IN ('active','pending')) users FROM memberships WHERE organization_id = ?", [$orgId]);
    $teams = (int)one("SELECT COUNT(*) n FROM teams WHERE organization_id = ? AND status = 'active'", [$orgId])['n'];
    $n = fn($v) => $v === null ? null : (int)$v;
    return [
        'max_users' => $n($o['max_users'] ?? null), 'max_brokers' => $n($o['max_brokers'] ?? null), 'max_managers' => $n($o['max_managers'] ?? null),
        'max_teams' => $n($o['max_teams'] ?? null) ?? $n($o['plan_teams'] ?? null),
        'used_users' => (int)$used['users'], 'used_brokers' => (int)$used['brokers'], 'used_managers' => (int)$used['managers'], 'used_teams' => $teams,
    ];
}
function assertCanAddMember(int $orgId, string $role): void
{
    $l = orgLimits($orgId);
    if ($l['max_users'] !== null && $l['used_users'] >= $l['max_users']) fail(409, 'Limite de usuários do plano atingido. Fale com o gerente responsável.');
    if ($role === 'BROKER' && $l['max_brokers'] !== null && $l['used_brokers'] >= $l['max_brokers']) fail(409, 'Limite de corretores do plano atingido. Fale com o gerente responsável.');
    if ($role === 'TEAM_MANAGER' && $l['max_managers'] !== null && $l['used_managers'] >= $l['max_managers']) fail(409, 'Limite de gerentes do plano atingido');
}
