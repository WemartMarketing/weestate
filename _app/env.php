<?php
// Lê o .env da raiz do site (DB_HOST, DB_NAME, DB_USER, DB_PASS, ADMIN_*, AGENT_TOKEN, ...).
// ${CPANEL_USER} é trocado pelo usuário da hospedagem (o cPanel coloca esse prefixo no nome do banco e do usuário).
declare(strict_types=1);

function cpanelUser(): string
{
    if (preg_match('#^/home\d*/([^/]+)/#', __DIR__, $m)) return $m[1];
    if (function_exists('posix_getpwuid') && function_exists('posix_geteuid')) return posix_getpwuid(posix_geteuid())['name'] ?? '';
    return get_current_user();
}

function env(string $key, string $default = ''): string
{
    static $vars = null;
    if ($vars === null) {
        $vars = [];
        $file = dirname(__DIR__) . '/.env';
        if (is_file($file)) {
            foreach (file($file, FILE_IGNORE_NEW_LINES) as $line) {
                $line = trim($line);
                if ($line === '' || $line[0] === '#' || !str_contains($line, '=')) continue;
                [$k, $v] = array_map('trim', explode('=', $line, 2));
                if (strlen($v) >= 2 && ($v[0] === '"' || $v[0] === "'") && $v[-1] === $v[0]) $v = substr($v, 1, -1);
                $vars[$k] = str_replace('${CPANEL_USER}', cpanelUser(), $v);
            }
        }
    }
    $v = $vars[$key] ?? getenv($key);
    return $v === false || $v === null || $v === '' ? $default : (string)$v;
}
