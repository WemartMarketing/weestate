<?php
declare(strict_types=1);

const REGIONS = ['ZL', 'ZN', 'ZO', 'ZS', 'Centro', 'Grande SP'];
const MONTHS = ['jan' => 1, 'fev' => 2, 'mar' => 3, 'abr' => 4, 'mai' => 5, 'jun' => 6, 'jul' => 7, 'ago' => 8, 'set' => 9, 'out' => 10, 'nov' => 11, 'dez' => 12];

/** Remove acentos sem depender da extensão intl (nem sempre disponível em hospedagem compartilhada). */
function stripAccents(string $s): string
{
    static $map = null;
    if ($map === null) {
        $from = 'ÀÁÂÃÄÅàáâãäåÈÉÊËèéêëÌÍÎÏìíîïÒÓÔÕÖòóôõöÙÚÛÜùúûüÇçÑñÝýÿ';
        $to = 'AAAAAAaaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNnYyy';
        $map = [];
        $f = mb_str_split($from); $t = str_split($to);
        foreach ($f as $i => $ch) $map[$ch] = $t[$i];
    }
    return strtr($s, $map);
}

function slugify($s): string
{
    $s = strtolower(stripAccents((string)$s));
    $s = preg_replace('/[^a-z0-9]+/', '-', $s);
    return trim($s, '-');
}

function parseBRL($s): ?float
{
    if ($s === null) return null;
    if (is_int($s) || is_float($s)) return (float)$s;
    if (!preg_match('/-?[\d.]+(,\d+)?/', (string)$s, $m)) return null;
    $n = str_replace(',', '.', str_replace('.', '', $m[0]));
    return is_numeric($n) ? (float)$n : null;
}

function parseRange($s): array
{
    if ($s === null || $s === '') return [null, null];
    if (!preg_match_all('/\d+(?:[.,]\d+)?/', (string)$s, $m)) return [null, null];
    $v = array_map(fn($x) => num0(str_replace(',', '.', $x)), $m[0]);
    return [min($v), max($v)];
}

/** Número como em JS: inteiro quando não tem fração. */
function num0($x)
{
    $f = (float)$x;
    return floor($f) == $f && abs($f) < PHP_INT_MAX ? (int)$f : $f;
}

function parseDelivery($label): ?string
{
    if (!preg_match('/([a-zç]{3})\.?\/?\s*(\d{2,4})/u', mb_strtolower((string)$label), $m)) return null;
    if (!isset(MONTHS[$m[1]])) return null;
    $y = (int)$m[2];
    if ($y < 100) $y += 2000;
    return sprintf('%d-%02d', $y, MONTHS[$m[1]]);
}

/** Igual a String(v) do JavaScript, para comparar valores antigos e novos no histórico. */
function jsString($v): string
{
    if ($v === null) return 'null';
    if (is_bool($v)) return $v ? 'true' : 'false';
    if (is_float($v)) return floor($v) == $v && abs($v) < 1e15 ? (string)(int)$v : (string)$v;
    return (string)$v;
}

function diffObjects(?array $before, array $after, array $fields): array
{
    $d = [];
    foreach ($fields as $f) {
        $a = $before[$f] ?? null;
        $b = $after[$f] ?? null;
        if (jsString($a) !== jsString($b)) $d[$f] = [$a, $b];
    }
    return $d;
}

function audit(?array $user, string $action, string $entity, $entityId, ?string $summary, $diff, ?int $developerId = null, ?int $organizationId = null): void
{
    $cur = function_exists('currentUser') ? currentUser() : null;
    $imp = ($cur && $user && ($user['id'] ?? null) === $cur['id']) ? $cur['impersonator_id'] : null;
    q('INSERT INTO audit_log (user_id, user_name, action, entity, entity_id, summary, diff, developer_id, organization_id, ip, impersonator_id) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)', [
        $user['id'] ?? null, ($user['name'] ?? 'sistema') . ($imp ? ' (modo suporte)' : ''), $action, $entity, $entityId === null ? null : (int)$entityId, $summary,
        $diff ? json_encode($diff, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null, $developerId, $organizationId,
        php_sapi_name() === 'cli' ? 'cli' : substr($_SERVER['REMOTE_ADDR'] ?? '', 0, 64), $imp,
    ]);
}

/** pick() da versão Node: só as chaves enviadas; '' vira null. */
function pick(array $o, array $keys): array
{
    $r = [];
    foreach ($keys as $k) if (array_key_exists($k, $o)) $r[$k] = $o[$k] === '' ? null : $o[$k];
    return $r;
}
