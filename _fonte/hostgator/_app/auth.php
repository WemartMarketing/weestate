<?php
// Sessões (cookie httpOnly, token aleatório guardado só como hash), senhas e limites de tentativas.
// Papéis e permissões (RBAC multi-tenant) ficam em tenancy.php.
declare(strict_types=1);

const COOKIE = 'ti_session';
const SESSION_DAYS = 7;

/** Corretores aprovados e equipe interna veem valores, espelho, plantas e materiais de vendas. */
function canSeeCommercial(): bool { return currentUser() !== null; }

function hashPassword(string $pw): string { return password_hash($pw, PASSWORD_DEFAULT); }

/** Senhas criadas na versão Node (scrypt) não são verificáveis aqui: o administrador redefine. */
function verifyPassword(string $pw, string $stored): bool
{
    if (str_starts_with($stored, 'scrypt$')) return false;
    return password_verify($pw, $stored);
}

function validatePassword(string $pw): void
{
    if (strlen($pw) < 8) fail(400, 'A senha precisa ter pelo menos 8 caracteres');
    if (strlen($pw) > 200) fail(400, 'Senha muito longa');
    if (!preg_match('/[A-Za-z]/', $pw) || !preg_match('/\d/', $pw)) fail(400, 'Use letras e números na senha');
}

function isHttps(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https')
        || (($_SERVER['SERVER_PORT'] ?? '') == 443);
}

function b64url(string $b): string { return rtrim(strtr(base64_encode($b), '+/', '-_'), '='); }

function setSessionCookie(string $token, int $expires): void
{
    setcookie(COOKIE, $token, ['expires' => $expires, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => isHttps()]);
}

function createSession(int $userId, ?int $impersonatorId = null): void
{
    // Rotação: o token anterior deste navegador deixa de valer.
    $old = $_COOKIE[COOKIE] ?? null;
    if ($old) q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $old)]);
    $token = b64url(random_bytes(32));
    $expires = time() + ($impersonatorId ? 2 * 3600 : SESSION_DAYS * 86400);
    q('INSERT INTO sessions (token_hash, user_id, expires_at, impersonator_id, created_at, ip) VALUES (?, ?, ?, ?, UTC_TIMESTAMP(), ?)',
        [hash('sha256', $token), $userId, gmdate('Y-m-d\TH:i:s.000\Z', $expires), $impersonatorId, clientIp()]);
    q('DELETE FROM sessions WHERE expires_at < ?', [gmdate('Y-m-d\TH:i:s.000\Z')]);
    $_COOKIE[COOKIE] = $token;
    setSessionCookie($token, $expires);
    resetCurrentUser();
}

function destroySession(): void
{
    $t = $_COOKIE[COOKIE] ?? null;
    if ($t) q('DELETE FROM sessions WHERE token_hash = ?', [hash('sha256', $t)]);
    setcookie(COOKIE, '', ['expires' => 1, 'path' => '/', 'httponly' => true, 'samesite' => 'Lax', 'secure' => isHttps()]);
    unset($_COOKIE[COOKIE]);
    resetCurrentUser();
}

function revokeUserSessions(int $userId): void { q('DELETE FROM sessions WHERE user_id = ?', [$userId]); }

function resetCurrentUser(): void { currentUser(true); }

function currentUser(bool $reset = false): ?array
{
    static $loaded = false, $user = null;
    if ($reset) { $loaded = false; $user = null; if (function_exists('resetCtx')) resetCtx(); return null; }
    if ($loaded) return $user;
    $loaded = true;
    $t = $_COOKIE[COOKIE] ?? null;
    if (!$t) return null;
    $row = one('SELECT u.id, u.name, u.email, u.role, u.platform_role, u.phone, u.creci, u.active, u.status, u.deleted_at, s.expires_at, s.impersonator_id
                  FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?', [hash('sha256', $t)]);
    if ($row && $row['active'] && ($row['status'] ?? 'ativo') === 'ativo' && !$row['deleted_at'] && strtotime($row['expires_at']) > time()) {
        $user = [
            'id' => (int)$row['id'], 'name' => $row['name'], 'email' => $row['email'],
            'platform_role' => $row['platform_role'], 'role' => $row['platform_role'] ?: 'USER',
            'phone' => $row['phone'], 'creci' => $row['creci'],
            'impersonator_id' => $row['impersonator_id'] ? (int)$row['impersonator_id'] : null,
        ];
    }
    return $user;
}

function clientIp(): string { return substr($_SERVER['REMOTE_ADDR'] ?? '?', 0, 64); }

/** Limite de tentativas por IP e finalidade (janela deslizante). */
function rateLimit(string $bucket, int $max, int $windowSec): void
{
    $now = time();
    $key = substr($bucket . '|' . clientIp(), 0, 191);
    q('DELETE FROM login_attempts WHERE ip = ? AND at < ?', [$key, $now - $windowSec]);
    $n = (int)one('SELECT COUNT(*) n FROM login_attempts WHERE ip = ?', [$key])['n'];
    if ($n >= $max) fail(429, 'Muitas tentativas. Tente novamente em alguns minutos.');
    q('INSERT INTO login_attempts (ip, at) VALUES (?, ?)', [$key, $now]);
}

function loginRateLimit(): void
{
    q('DELETE FROM login_attempts WHERE at < ?', [time() - 3600]);
    rateLimit('login', 10, 900);
}
