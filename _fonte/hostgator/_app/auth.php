<?php
// Sessão por cookie httpOnly + permissões por papel (mesmas regras da versão Node).
declare(strict_types=1);

const COOKIE = 'ti_session';
const SESSION_DAYS = 7;
const ROLES = [
    'admin' => ['read', 'write', 'import', 'sync', 'users'],
    'editor' => ['read', 'write', 'import', 'sync'],
    'leitor' => ['read'],
    'corretor' => [], // corretor aprovado: vê valores e materiais no site, sem acesso ao painel
];

/** Corretores aprovados e equipe interna veem valores, espelho, plantas e materiais de vendas. */
function canSeeCommercial(): bool { return currentUser() !== null; }

function hashPassword(string $pw): string { return password_hash($pw, PASSWORD_DEFAULT); }

/** Senhas criadas na versão Node (scrypt) não são verificáveis aqui: o administrador redefine. */
function verifyPassword(string $pw, string $stored): bool
{
    if (str_starts_with($stored, 'scrypt$')) return false;
    return password_verify($pw, $stored);
}

function isHttps(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') == 443);
}

function b64url(string $b): string { return rtrim(strtr(base64_encode($b), '+/', '-_'), '='); }

function createSession(int $userId): void
{
    $token = b64url(random_bytes(32));
    $expires = time() + SESSION_DAYS * 86400;
    q('INSERT INTO sessions (token_hash, user_id, expires_at) VALUES (?, ?, ?)', [hash('sha256', $token), $userId, gmdate('Y-m-d\TH:i:s.000\Z', $expires)]);
    setcookie(COOKIE, $token, ['expires' => $expires, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => isHttps()]);
}

function destroySession(): void
{
    $t = $_COOKIE[COOKIE] ?? null;
    if ($t) q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $t)]);
    setcookie(COOKIE, '', ['expires' => 1, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => isHttps()]);
}

function currentUser(): ?array
{
    static $loaded = false, $user = null;
    if ($loaded) return $user;
    $loaded = true;
    $t = $_COOKIE[COOKIE] ?? null;
    if (!$t) return null;
    $row = one('SELECT u.id, u.name, u.email, u.role, u.active, u.status, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', [hash('sha256', $t)]);
    if ($row && $row['active'] && $row['status'] === 'ativo' && strtotime($row['expires_at']) > time()) {
        $user = ['id' => (int)$row['id'], 'name' => $row['name'], 'email' => $row['email'], 'role' => $row['role']];
    }
    return $user;
}

function can(?array $user, string $perm): bool
{
    return $user !== null && in_array($perm, ROLES[$user['role']] ?? [], true);
}

function requirePerm(string $perm): array
{
    $u = currentUser();
    if (!$u) fail(401, 'Não autenticado');
    if (!can($u, $perm)) fail(403, 'Sem permissão');
    return $u;
}

function clientIp(): string { return $_SERVER['REMOTE_ADDR'] ?? '?'; }

function loginRateLimit(): void
{
    $now = time();
    q('DELETE FROM login_attempts WHERE at < ?', [$now - 900]);
    $n = (int)one('SELECT COUNT(*) n FROM login_attempts WHERE ip = ?', [clientIp()])['n'];
    if ($n >= 10) fail(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    q('INSERT INTO login_attempts (ip, at) VALUES (?, ?)', [clientIp(), $now]);
}
