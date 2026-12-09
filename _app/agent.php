<?php
// Rotas usadas pelo agente do computador do escritório (scripts/agente-hostgator.js).
// A hospedagem compartilhada não roda navegador nem processos longos: o agente coleta a fonte e o Drive
// e envia o resultado para cá. Autenticação pelo cabeçalho X-Agent-Token (chave em _app/config.php).
declare(strict_types=1);

const AGENT_USER = ['id' => null, 'name' => 'agente do escritório'];
const UPLOAD_NAME = '/^[A-Za-z0-9][A-Za-z0-9._-]{0,150}\.(jpe?g|png|webp|gif|avif|pdf|docx?|xlsx?|pptx?|mp4|zip)$/i';

function agentRoute(string $method, string $path): void
{
    $token = $_SERVER['HTTP_X_AGENT_TOKEN'] ?? '';
    if (!defined('AGENT_TOKEN') || strlen(AGENT_TOKEN) < 32 || !hash_equals(AGENT_TOKEN, $token)) fail(401, 'Chave do agente inválida');
    setSetting('agent_last_seen', nowIso());
    $b = $method === 'POST' && !str_starts_with($_SERVER['CONTENT_TYPE'] ?? '', 'multipart/') ? body() : [];

    switch ("$method $path") {
        case 'GET /agent/ping':
            send(['ok' => true, 'php' => PHP_VERSION, 'developments' => (int)one('SELECT COUNT(*) n FROM developments')['n'],
                  'upload_max' => ini_get('upload_max_filesize'), 'post_max' => ini_get('post_max_size')]);

        // Registros já normalizados pelo agente (mesma função normalize() da versão Node).
        case 'POST /agent/tabelao':
            $records = $b['records'] ?? null;
            if (!is_array($records)) fail(400, 'records ausente');
            $expected = isset($b['expected']) ? (int)$b['expected'] : null;
            $runId = insert("INSERT INTO sync_runs (source) VALUES ('tabelao')");
            try {
                $fullSync = $expected ? count($records) >= $expected : false;
                $stats = upsertFromSource($records, AGENT_USER, 'tabelao', $fullSync);
                $final = $stats + ['collected' => count($records), 'expected' => $expected, 'fullSync' => $fullSync];
                q("UPDATE sync_runs SET finished_at = datetime('now'), status = 'ok', stats = ? WHERE id = ?", [json_encode($final, JSON_UNESCAPED_UNICODE), $runId]);
                audit(AGENT_USER, 'sync', 'sync', $runId, 'Sincronização: ' . count($records) . " lidos, {$stats['created']} novos, {$stats['updated']} alterados", null);
                send($final);
            } catch (Throwable $e) {
                q("UPDATE sync_runs SET finished_at = datetime('now'), status = 'erro', error = ? WHERE id = ?", [$e->getMessage(), $runId]);
                throw $e;
            }

        case 'POST /agent/sync-error':
            $runId = insert("INSERT INTO sync_runs (source, status, error, finished_at) VALUES ('tabelao', 'erro', ?, datetime('now'))", [mb_substr((string)($b['error'] ?? 'erro'), 0, 2000)]);
            send(['ok' => true, 'id' => $runId]);

        // Banco inteiro vindo do computador (gzip). Só substitui um banco vazio, a menos que force=1.
        case 'POST /agent/import-db':
            $f = uploadedFiles('file')[0] ?? null;
            if (!$f || $f['error'] !== UPLOAD_ERR_OK) fail(400, $f ? uploadErrorMessage((int)$f['error']) : 'Envie o arquivo');
            $n = (int)one('SELECT COUNT(*) n FROM developments')['n'];
            if ($n > 0 && ($_POST['force'] ?? '') !== '1') fail(409, "O site já tem $n empreendimentos. Use --forcar para substituir (as edições feitas no painel online serão perdidas).");
            $raw = gzdecode((string)file_get_contents($f['tmp_name']));
            if ($raw === false || !str_starts_with($raw, "SQLite format 3\0")) fail(400, 'Arquivo não é um banco SQLite');
            $tmp = DATA_DIR . '/app.db.novo';
            file_put_contents($tmp, $raw);
            $check = new PDO('sqlite:' . $tmp);
            $devs = (int)$check->query('SELECT COUNT(*) FROM developments')->fetchColumn();
            $check->exec('DELETE FROM sessions');
            $check = null;
            if (is_file(DATA_DIR . '/app.db')) copy(DATA_DIR . '/app.db', DATA_DIR . '/app-antes-' . date('Ymd-His') . '.db');
            rename($tmp, DATA_DIR . '/app.db');
            send(['ok' => true, 'developments' => $devs]);

        case 'GET /agent/developments':
            send(all('SELECT id, name, book_url, cover_url FROM developments'));

        case 'POST /agent/files/missing':
            $missing = [];
            foreach ($b['names'] ?? [] as $n) {
                if (!is_string($n) || !preg_match(UPLOAD_NAME, $n)) continue;
                if (!is_file(UPLOAD_DIR . '/' . $n)) $missing[] = $n;
            }
            send(['missing' => $missing]);

        case 'POST /agent/upload':
            $name = (string)($_POST['name'] ?? '');
            if (!preg_match(UPLOAD_NAME, $name)) fail(400, 'Nome de arquivo inválido');
            $f = uploadedFiles('file')[0] ?? null;
            if (!$f) fail(400, ($_SERVER['CONTENT_LENGTH'] ?? 0) > 0 ? 'Arquivo acima do limite do servidor (post_max_size)' : 'Envie o arquivo');
            if ($f['error'] !== UPLOAD_ERR_OK) fail(400, uploadErrorMessage((int)$f['error']));
            if (!is_dir(UPLOAD_DIR)) mkdir(UPLOAD_DIR, 0755, true);
            if (!move_uploaded_file($f['tmp_name'], UPLOAD_DIR . '/' . $name)) fail(500, 'Não foi possível gravar o arquivo');
            send(['ok' => true]);

        // Material do Drive de um empreendimento: substitui só o que veio do Drive; mídia manual é preservada.
        case 'POST /agent/media':
            $devId = (int)($b['development_id'] ?? 0);
            $dev = one('SELECT id, name, cover_url FROM developments WHERE id = ?', [$devId]);
            if (!$dev) fail(404, 'Empreendimento não encontrado');
            $records = [];
            foreach ($b['records'] ?? [] as $r) {
                $url = (string)($r['url'] ?? '');
                $okUrl = preg_match('#^/uploads/drive-[A-Za-z0-9_-]+\.jpg$#', $url) || preg_match('#^https://drive\.google\.com/file/d/[A-Za-z0-9_-]+/view$#', $url);
                if (!$okUrl || !in_array($r['kind'] ?? '', MEDIA_KINDS, true)) continue;
                $records[] = ['kind' => $r['kind'], 'title' => mb_substr((string)($r['title'] ?? ''), 0, 300), 'url' => $url];
            }
            tx(function () use ($devId, $dev, $records, $b) {
                $keep = array_flip(array_column($records, 'url'));
                $existing = all("SELECT id, url FROM media WHERE development_id = ? AND (url LIKE '/uploads/drive-%' OR url LIKE 'https://drive.google.com/file/d/%')", [$devId]);
                foreach ($existing as $x) if (!isset($keep[$x['url']])) q('DELETE FROM media WHERE id = ?', [$x['id']]);
                $have = array_flip(array_column($existing, 'url'));
                foreach ($records as $s => $r) {
                    if (isset($have[$r['url']])) q('UPDATE media SET kind = ?, title = ?, sort = ? WHERE development_id = ? AND url = ?', [$r['kind'], $r['title'], $s, $devId, $r['url']]);
                    else q('INSERT INTO media (development_id, kind, title, url, sort) VALUES (?, ?, ?, ?, ?)', [$devId, $r['kind'], $r['title'], $r['url'], $s]);
                }
                $cover = $b['cover_url'] ?? null;
                if ($cover && preg_match('#^/uploads/drive-[A-Za-z0-9_-]+\.jpg$#', $cover) && (!$dev['cover_url'] || str_starts_with($dev['cover_url'], '/uploads/drive-'))) {
                    q('UPDATE developments SET cover_url = ? WHERE id = ?', [$cover, $devId]);
                }
                $nImg = count(array_filter($records, fn($r) => str_starts_with($r['url'], '/uploads/')));
                audit(AGENT_USER, 'import', 'development', $devId, "Drive: $nImg imagens, " . (count($records) - $nImg) . ' documentos/vídeos de "' . ($b['root_title'] ?? '') . '"', null);
            });
            send(['ok' => true, 'saved' => count($records)]);

        case 'POST /agent/drive-stats':
            setSetting('last_drive_stats', json_encode($b['stats'] ?? null, JSON_UNESCAPED_UNICODE));
            setSetting('last_drive_import', nowIso());
            send(['ok' => true]);

        case 'GET /agent/missing-coords':
            send(all('SELECT id, name, address, neighborhood, city, region FROM developments WHERE lat IS NULL AND address IS NOT NULL'));

        case 'POST /agent/coords':
            q('UPDATE developments SET lat = ?, lng = ? WHERE id = ? AND lat IS NULL', [(float)$b['lat'], (float)$b['lng'], (int)$b['id']]);
            send(['ok' => true]);
    }
    fail(404, 'Rota não encontrada');
}
