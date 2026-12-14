<?php
// Integrações de materiais por construtora. Provedor disponível: SharePoint/OneDrive via Microsoft Graph
// (OAuth 2.0 client credentials, permissão de aplicativo Sites.Selected ou Sites.Read.All concedida pelo administrador do tenant Microsoft).
// O segredo do aplicativo fica criptografado no banco (AES-256-GCM) e nunca é devolvido ao navegador.
declare(strict_types=1);

const SP_MAX_FILES_PER_RUN = 150;
const SP_TIME_BUDGET = 240; // segundos por execução (hospedagem compartilhada)

function graphBase(): string { return rtrim(env('GRAPH_BASE_URL', 'https://graph.microsoft.com/v1.0'), '/'); }
function graphLogin(): string { return rtrim(env('GRAPH_LOGIN_URL', 'https://login.microsoftonline.com'), '/'); }

function httpRequest(string $method, string $url, array $headers = [], $body = null, ?string $saveTo = null): array
{
    $ch = curl_init($url);
    $fh = $saveTo ? fopen($saveTo, 'wb') : null;
    curl_setopt_array($ch, [
        CURLOPT_CUSTOMREQUEST => $method, CURLOPT_HTTPHEADER => $headers, CURLOPT_FOLLOWLOCATION => true, CURLOPT_MAXREDIRS => 5,
        CURLOPT_CONNECTTIMEOUT => 15, CURLOPT_TIMEOUT => $saveTo ? 300 : 60, CURLOPT_PROTOCOLS => CURLPROTO_HTTPS | CURLPROTO_HTTP,
    ]);
    if ($body !== null) curl_setopt($ch, CURLOPT_POSTFIELDS, $body);
    if ($fh) curl_setopt($ch, CURLOPT_FILE, $fh); else curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    $res = curl_exec($ch);
    $status = (int)curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err = curl_error($ch);
    curl_close($ch);
    if ($fh) fclose($fh);
    if ($res === false) throw new RuntimeException("Falha de conexão: $err");
    $data = $fh ? null : json_decode((string)$res, true);
    if ($status >= 400) {
        $msg = $data['error_description'] ?? ($data['error']['message'] ?? null) ?? ($fh ? 'download recusado' : substr((string)$res, 0, 200));
        throw new RuntimeException("HTTP $status: $msg");
    }
    return ['status' => $status, 'data' => $data];
}

function integrationConfig(array $int): array { return json_decode($int['config'] ?? '{}', true) ?: []; }

function graphToken(array $cfg, string $secret): string
{
    if (empty($cfg['tenant_id']) || empty($cfg['client_id']) || $secret === '') throw new RuntimeException('Configure tenant, client ID e segredo do aplicativo Microsoft');
    $r = httpRequest('POST', graphLogin() . '/' . rawurlencode($cfg['tenant_id']) . '/oauth2/v2.0/token', ['Content-Type: application/x-www-form-urlencoded'],
        http_build_query(['grant_type' => 'client_credentials', 'client_id' => $cfg['client_id'], 'client_secret' => $secret, 'scope' => 'https://graph.microsoft.com/.default']));
    if (empty($r['data']['access_token'])) throw new RuntimeException('Token não recebido');
    return $r['data']['access_token'];
}

function graphGet(string $token, string $pathOrUrl): array
{
    $url = str_starts_with($pathOrUrl, 'http') ? $pathOrUrl : graphBase() . $pathOrUrl;
    return httpRequest('GET', $url, ['Authorization: Bearer ' . $token, 'Accept: application/json'])['data'] ?? [];
}

/** Resolve site, biblioteca e pasta a partir da URL do site (ex.: https://cyrela.sharepoint.com/sites/MktVivazSP). */
function spResolve(array $cfg, string $token): array
{
    $u = parse_url((string)($cfg['site_url'] ?? ''));
    if (empty($u['host']) || empty($u['path'])) throw new RuntimeException('URL do site SharePoint inválida');
    if (!preg_match('#^(/(?:sites|teams)/[^/]+)#i', $u['path'], $mm)) throw new RuntimeException('Informe a URL do site (…/sites/NOME)');
    $site = graphGet($token, '/sites/' . $u['host'] . ':' . $mm[1]);
    $drives = graphGet($token, '/sites/' . rawurlencode($site['id']) . '/drives')['value'] ?? [];
    $want = mb_strtolower(trim((string)($cfg['library'] ?? '')));
    $drive = null;
    foreach ($drives as $d) if ($want === '' ? ($d['name'] ?? '') !== '' : mb_strtolower($d['name']) === $want) { $drive = $d; break; }
    if (!$drive) throw new RuntimeException('Biblioteca não encontrada. Disponíveis: ' . implode(', ', array_column($drives, 'name')));
    return ['site_id' => $site['id'], 'site_name' => $site['displayName'] ?? '', 'drive_id' => $drive['id'], 'drive_name' => $drive['name'], 'libraries' => array_column($drives, 'name')];
}

function spChildrenUrl(string $driveId, string $folder): string
{
    $folder = trim($folder, '/');
    return '/drives/' . rawurlencode($driveId) . ($folder === '' ? '/root/children' : '/root:/' . implode('/', array_map('rawurlencode', explode('/', $folder))) . ':/children') . '?$top=200';
}

/** Lista arquivos da pasta (recursivo, com paginação). */
function spListFiles(string $token, string $driveId, string $folder, int $depth = 0, string $prefix = ''): array
{
    if ($depth > 6) return [];
    $out = [];
    $url = spChildrenUrl($driveId, $folder);
    while ($url) {
        $page = graphGet($token, $url);
        foreach ($page['value'] ?? [] as $it) {
            $rel = ltrim($prefix . '/' . $it['name'], '/');
            if (isset($it['folder'])) $out = array_merge($out, spListFiles($token, $driveId, trim($folder, '/') . '/' . $it['name'], $depth + 1, $rel));
            elseif (isset($it['file'])) $out[] = ['id' => $it['id'], 'name' => $it['name'], 'path' => $rel, 'etag' => $it['cTag'] ?? $it['eTag'] ?? '', 'size' => $it['size'] ?? 0, 'modified' => $it['lastModifiedDateTime'] ?? null];
        }
        $url = $page['@odata.nextLink'] ?? null;
        if (count($out) > 5000) break;
    }
    return $out;
}

function testIntegration(array $int): array
{
    $cfg = integrationConfig($int);
    $token = graphToken($cfg, (string)decryptSecret($int['secret_enc']));
    $r = spResolve($cfg, $token);
    $top = graphGet($token, spChildrenUrl($r['drive_id'], (string)($cfg['folder'] ?? '')))['value'] ?? [];
    $folders = array_values(array_map(fn($i) => $i['name'], array_filter($top, fn($i) => isset($i['folder']))));
    $matched = array_map(fn($f) => ['folder' => $f, 'development_id' => matchDevelopment((int)$int['developer_id'], $f)], $folders);
    return $r + ['folders' => $matched, 'files_at_root' => count(array_filter($top, fn($i) => isset($i['file'])))];
}

/** Sincroniza: novos arquivos viram materiais em rascunho; alterados viram nova versão; idênticos são ignorados. */
function syncIntegration(int $integrationId, string $trigger = 'manual', ?array $user = null): array
{
    $int = one('SELECT * FROM integrations WHERE id = ?', [$integrationId]);
    if (!$int) fail(404, 'Integração não encontrada');
    $logId = insert('INSERT INTO integration_sync_logs (integration_id, trigger_type) VALUES (?, ?)', [$integrationId, $trigger]);
    $stats = ['found' => 0, 'new' => 0, 'updated' => 0, 'unchanged' => 0, 'skipped' => 0, 'errors' => [], 'pending' => 0];
    $start = time();
    $newTables = [];
    try {
        if ($int['provider'] !== 'sharepoint') throw new RuntimeException('Provedor sem sincronização automática');
        $cfg = integrationConfig($int);
        $token = graphToken($cfg, (string)decryptSecret($int['secret_enc']));
        $r = spResolve($cfg, $token);
        $files = spListFiles($token, $r['drive_id'], (string)($cfg['folder'] ?? ''));
        $stats['found'] = count($files);
        $done = 0;
        foreach ($files as $f) {
            $item = one('SELECT * FROM integration_items WHERE integration_id = ? AND external_id = ?', [$integrationId, $f['id']]);
            if ($item && $item['etag'] === $f['etag'] && $item['material_id']) {
                q('UPDATE integration_items SET last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [$item['id']]);
                $stats['unchanged']++;
                continue;
            }
            if (!preg_match(MATERIAL_EXT, $f['name'])) { $stats['skipped']++; continue; }
            if ($done >= SP_MAX_FILES_PER_RUN || time() - $start > SP_TIME_BUDGET) { $stats['pending']++; continue; }
            $tmp = tempnam(sys_get_temp_dir(), 'we-sp');
            try {
                httpRequest('GET', graphBase() . '/drives/' . rawurlencode($r['drive_id']) . '/items/' . rawurlencode($f['id']) . '/content', ['Authorization: Bearer ' . $token], null, $tmp);
                $parts = explode('/', $f['path']);
                $folder = count($parts) > 1 ? $parts[0] : '';
                $devId = $folder ? matchDevelopment((int)$int['developer_id'], $folder) : null;
                $res = storeMaterialFile(['tmp_path' => $tmp, 'name' => $f['name'], 'developer_id' => (int)$int['developer_id'], 'development_id' => $devId,
                    'material_id' => $item['material_id'] ?? null, 'category' => guessCategory($f['path']),
                    'title' => pathinfo($f['name'], PATHINFO_FILENAME) . ($folder && !$devId ? " ($folder)" : ''),
                    'status' => 'draft', 'source' => 'sharepoint', 'integration_id' => $integrationId, 'user' => $user, 'dedupe' => !$item,
                    'notes' => 'SharePoint: ' . $f['path']]);
                $matId = $res['material_id'] ?? null;
                if ($item) q('UPDATE integration_items SET etag = ?, path = ?, material_id = COALESCE(?, material_id), last_seen_at = UTC_TIMESTAMP() WHERE id = ?', [$f['etag'], $f['path'], $matId, $item['id']]);
                else q('INSERT INTO integration_items (integration_id, external_id, path, etag, material_id, last_seen_at) VALUES (?, ?, ?, ?, ?, UTC_TIMESTAMP())', [$integrationId, $f['id'], $f['path'], $f['etag'], $matId]);
                if (isset($res['skipped'])) $stats['unchanged']++;
                else {
                    $item ? $stats['updated']++ : $stats['new']++;
                    if (in_array(guessCategory($f['path']), ['tabela_precos', 'espelho_vendas', 'disponibilidade'], true)) $newTables[] = $f['path'];
                }
                $done++;
            } catch (Throwable $e) {
                $stats['errors'][] = $f['path'] . ': ' . $e->getMessage();
            } finally {
                if (is_file($tmp)) @unlink($tmp);
            }
        }
        $status = $stats['errors'] ? 'partial' : 'ok';
        q('UPDATE integration_sync_logs SET finished_at = UTC_TIMESTAMP(), status = ?, stats = ?, error = ? WHERE id = ?',
            [$status, json_encode($stats, JSON_UNESCAPED_UNICODE), $stats['errors'] ? implode("\n", array_slice($stats['errors'], 0, 50)) : null, $logId]);
        q("UPDATE integrations SET last_sync_at = UTC_TIMESTAMP(), last_status = ?, last_error = ?, status = 'active' WHERE id = ?", [$status, $stats['errors'][0] ?? null, $integrationId]);
    } catch (Throwable $e) {
        q("UPDATE integration_sync_logs SET finished_at = UTC_TIMESTAMP(), status = 'error', stats = ?, error = ? WHERE id = ?", [json_encode($stats), $e->getMessage(), $logId]);
        q("UPDATE integrations SET last_sync_at = UTC_TIMESTAMP(), last_status = 'error', last_error = ? WHERE id = ?", [$e->getMessage(), $integrationId]);
        $stats['error'] = $e->getMessage();
    }
    if ($newTables) {
        $to = array_merge(developerAdmins((int)$int['developer_id']), platformUsers(['SUPER_ADMIN', 'PLATFORM_OPERATOR']));
        notifyUsers($to, 'table_review', count($newTables) . ' nova(s) tabela(s) comercial(is) para validar', implode("\n", array_slice($newTables, 0, 10)), '/master/materiais?status=draft', (int)$int['developer_id']);
    }
    audit($user, 'sync', 'integration', $integrationId, "Sincronização {$int['name']} ($trigger): {$stats['new']} novos, {$stats['updated']} atualizados", null, (int)$int['developer_id']);
    return $stats;
}
