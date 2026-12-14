<?php
// Central de materiais comerciais: arquivos privados (fora do acesso direto), versões, publicação e downloads autorizados.
declare(strict_types=1);

const MATERIAL_CATEGORIES = [
    'book' => 'Book digital', 'apresentacao' => 'Apresentação comercial', 'tabela_precos' => 'Tabela de preços',
    'espelho_vendas' => 'Espelho de vendas', 'disponibilidade' => 'Disponibilidade', 'plantas' => 'Plantas',
    'implantacao' => 'Implantação', 'perspectivas' => 'Perspectivas', 'fotos' => 'Fotografias', 'videos' => 'Vídeos',
    'tour_virtual' => 'Tour virtual', 'memorial' => 'Memorial descritivo', 'condicoes' => 'Condições comerciais',
    'campanhas' => 'Campanhas', 'redes_sociais' => 'Artes para redes sociais', 'documentos' => 'Documentos complementares',
];
const MATERIAL_STATUSES = ['draft', 'published', 'archived'];
const MATERIAL_EXT = '/\.(pdf|jpe?g|png|webp|gif|avif|mp4|mov|docx?|xlsx?|xlsm|csv|pptx?|zip|txt)$/i';
const INLINE_MIME = ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'video/mp4'];

function materialsDir(): string
{
    $dir = env('MATERIALS_DIR') ?: dirname(__DIR__) . '/_privado/materiais';
    if (!is_dir($dir)) mkdir($dir, 0750, true);
    $root = dirname($dir);
    foreach ([$dir, $root] as $d) if (!is_file("$d/.htaccess")) @file_put_contents("$d/.htaccess", "Require all denied\n");
    return $dir;
}

function mimeOf(string $path, string $name): string
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $map = ['pdf' => 'application/pdf', 'jpg' => 'image/jpeg', 'jpeg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp', 'gif' => 'image/gif',
        'avif' => 'image/avif', 'mp4' => 'video/mp4', 'mov' => 'video/quicktime', 'doc' => 'application/msword', 'zip' => 'application/zip', 'txt' => 'text/plain',
        'docx' => 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 'xls' => 'application/vnd.ms-excel',
        'xlsx' => 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'xlsm' => 'application/vnd.ms-excel.sheet.macroEnabled.12',
        'csv' => 'text/csv', 'ppt' => 'application/vnd.ms-powerpoint', 'pptx' => 'application/vnd.openxmlformats-officedocument.presentationml.presentation'];
    return $map[$ext] ?? 'application/octet-stream';
}

/** Adivinha a categoria pelo nome do arquivo/pasta (usado na importação de ZIP e SharePoint; o administrador revisa). */
function guessCategory(string $path): string
{
    $p = strtolower(stripAccents($path));
    $rules = [
        'tabela_precos' => ['tabela', 'preco', 'precos', 'price'], 'espelho_vendas' => ['espelho'], 'disponibilidade' => ['disponib', 'estoque'],
        'book' => ['book'], 'apresentacao' => ['apresenta', 'treinamento'], 'plantas' => ['planta', 'plantas'], 'implantacao' => ['implanta'],
        'perspectivas' => ['perspectiva', 'render'], 'videos' => ['.mp4', '.mov', 'video'], 'tour_virtual' => ['tour', '360'],
        'memorial' => ['memorial'], 'condicoes' => ['condic', 'fluxo', 'regulamento'], 'campanhas' => ['campanha', 'promoc'],
        'redes_sociais' => ['social', 'instagram', 'story', 'stories', 'post', 'feed'], 'fotos' => ['foto', '.jpg', '.jpeg', '.png', '.webp'],
    ];
    foreach ($rules as $cat => $keys) foreach ($keys as $k) if (str_contains($p, $k)) return $cat;
    return 'documentos';
}

/** Associa uma pasta a um empreendimento da construtora pelo nome (sem inventar: sem correspondência, fica sem empreendimento). */
function matchDevelopment(int $developerId, string $folder): ?int
{
    static $cache = [];
    if (!isset($cache[$developerId])) $cache[$developerId] = all('SELECT id, name, slug FROM developments WHERE developer_id = ?', [$developerId]);
    $f = slugify(preg_replace('/^(vivaz|plano\s*&?\s*plano)\s*[-–]?\s*/i', '', $folder));
    if ($f === '') return null;
    $best = null; $bestLen = 0;
    foreach ($cache[$developerId] as $d) {
        $n = slugify(preg_replace('/^(vivaz|plano\s*&?\s*plano)\s*[-–]?\s*/i', '', $d['name']));
        if ($n === '') continue;
        if ($n === $f) return (int)$d['id'];
        if ((str_contains($f, $n) || str_contains($n, $f)) && strlen($n) > $bestLen && min(strlen($n), strlen($f)) >= 6) { $best = (int)$d['id']; $bestLen = strlen($n); }
    }
    return $best;
}

/** Grava bytes na área privada e cria uma nova versão do material (ou um material novo). Ignora duplicatas idênticas. */
function storeMaterialFile(array $opts): array
{
    $src = $opts['tmp_path']; $name = $opts['name'];
    if (!preg_match(MATERIAL_EXT, $name)) return ['skipped' => 'tipo não permitido'];
    $sha = hash_file('sha256', $src);
    $materialId = $opts['material_id'] ?? null;
    if ($materialId) {
        $cur = one('SELECT v.sha256 FROM materials m JOIN material_versions v ON v.id = m.current_version_id WHERE m.id = ?', [$materialId]);
        if ($cur && $cur['sha256'] === $sha) return ['skipped' => 'arquivo idêntico à versão atual', 'material_id' => $materialId];
    } elseif (!empty($opts['dedupe'])) {
        $dup = one('SELECT m.id FROM material_versions v JOIN materials m ON m.id = v.material_id WHERE v.sha256 = ? AND m.developer_id = ? LIMIT 1', [$sha, $opts['developer_id']]);
        if ($dup) return ['skipped' => 'arquivo já cadastrado', 'material_id' => (int)$dup['id']];
    }
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $rel = date('Y/m') . '/' . bin2hex(random_bytes(16)) . '.' . $ext;
    $dest = materialsDir() . '/' . $rel;
    if (!is_dir(dirname($dest))) mkdir(dirname($dest), 0750, true);
    $moved = !empty($opts['uploaded']) ? move_uploaded_file($src, $dest) : (rename($src, $dest) || copy($src, $dest));
    if (!$moved) throw new RuntimeException('Não foi possível gravar o arquivo');
    $uid = $opts['user']['id'] ?? null;
    return tx(function () use ($opts, $materialId, $name, $rel, $dest, $sha, $uid) {
        if (!$materialId) {
            $materialId = insert('INSERT INTO materials (developer_id, development_id, category, title, description, status, source, integration_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)', [
                $opts['developer_id'], $opts['development_id'] ?? null, $opts['category'] ?? guessCategory($name), $opts['title'] ?? pathinfo($name, PATHINFO_FILENAME),
                $opts['description'] ?? null, $opts['status'] ?? 'draft', $opts['source'] ?? 'manual', $opts['integration_id'] ?? null, $uid,
            ]);
        }
        $ver = (int)one('SELECT COALESCE(MAX(version), 0) + 1 v FROM material_versions WHERE material_id = ?', [$materialId])['v'];
        $vid = insert('INSERT INTO material_versions (material_id, version, storage_path, original_name, mime, size, sha256, notes, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [$materialId, $ver, $rel, mb_substr($name, 0, 500), mimeOf($dest, $name), filesize($dest), $sha, $opts['notes'] ?? null, $uid]);
        q('UPDATE materials SET current_version_id = ?, updated_at = UTC_TIMESTAMP() WHERE id = ?', [$vid, $materialId]);
        queueExtraction($vid, $name, $dest);
        return ['material_id' => (int)$materialId, 'version_id' => $vid, 'version' => $ver];
    });
}

/**
 * Extração inteligente (arquitetura): cada versão de tabela/disponibilidade entra numa fila de validação.
 * Hoje lê planilhas .xlsx/.csv (abas e prévia das linhas). Dados extraídos NUNCA são publicados sem aprovação humana.
 */
function queueExtraction(int $versionId, string $name, string $path): void
{
    $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
    $cat = one('SELECT m.category FROM material_versions v JOIN materials m ON m.id = v.material_id WHERE v.id = ?', [$versionId])['category'] ?? '';
    if (!in_array($cat, ['tabela_precos', 'espelho_vendas', 'disponibilidade'], true)) return;
    $payload = null; $error = null; $extractor = 'manual-review';
    try {
        if (in_array($ext, ['xlsx', 'xlsm'], true) && class_exists('ZipArchive')) {
            $extractor = 'xlsx-preview';
            $sheets = xlsxRead($path);
            $payload = ['sheets' => array_map(fn($rows) => ['rows' => count($rows), 'preview' => array_slice($rows, 0, 12)], array_slice($sheets, 0, 5, true))];
        } elseif ($ext === 'csv') {
            $extractor = 'csv-preview';
            $lines = array_slice(file($path, FILE_IGNORE_NEW_LINES) ?: [], 0, 15);
            $payload = ['preview' => array_map(fn($l) => str_getcsv($l, str_contains($l, ';') ? ';' : ','), $lines)];
        }
    } catch (Throwable $e) {
        $error = $e->getMessage();
    }
    insert('INSERT INTO material_extractions (material_version_id, extractor, status, payload, error) VALUES (?, ?, ?, ?, ?)',
        [$versionId, $extractor, 'pending_review', $payload ? json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE) : null, $error]);
}

/** Materiais publicados de um empreendimento, para quem pode consultar o catálogo. */
function publicMaterialsFor(int $developmentId): array
{
    return all("SELECT m.id, m.category, m.title, m.description, m.updated_at, m.published_at, v.version, v.original_name, v.mime, v.size, v.external_url
                  FROM materials m LEFT JOIN material_versions v ON v.id = m.current_version_id
                 WHERE m.development_id = ? AND m.status = 'published' ORDER BY m.category, m.title", [$developmentId]);
}

function materialRow(int $id): ?array
{
    return one('SELECT m.*, v.version, v.original_name, v.mime, v.size, v.external_url, v.storage_path, d.name AS development_name, d.slug AS development_slug, dv.name AS developer_name
                  FROM materials m LEFT JOIN material_versions v ON v.id = m.current_version_id
                  LEFT JOIN developments d ON d.id = m.development_id JOIN developers dv ON dv.id = m.developer_id WHERE m.id = ?', [$id]);
}

/** Pode baixar: equipe/admin da construtora (qualquer status) ou usuário com acesso ao catálogo (só publicados). */
function canDownloadMaterial(array $m): bool
{
    if (!currentUser()) return false;
    if (canWriteDeveloper((int)$m['developer_id']) && hasPerm('materials.manage')) return true;
    return $m['status'] === 'published' && hasPerm('materials.download') && canReadDeveloper((int)$m['developer_id']);
}

function streamMaterial(array $m, ?int $versionId, bool $inline): never
{
    $v = $versionId ? one('SELECT * FROM material_versions WHERE id = ? AND material_id = ?', [$versionId, $m['id']]) : one('SELECT * FROM material_versions WHERE id = ?', [$m['current_version_id']]);
    if (!$v) fail(404, 'Arquivo não encontrado');
    if ($versionId && $versionId !== (int)$m['current_version_id'] && !canWriteDeveloper((int)$m['developer_id'])) fail(404, 'Arquivo não encontrado');
    if ($v['external_url']) { header('Location: ' . $v['external_url'], true, 302); exit; }
    $path = materialsDir() . '/' . $v['storage_path'];
    if (!$v['storage_path'] || str_contains($v['storage_path'], '..') || !is_file($path)) fail(404, 'Arquivo não encontrado no servidor');
    $mime = $v['mime'] ?: 'application/octet-stream';
    $inline = $inline && in_array($mime, INLINE_MIME, true);
    $fname = preg_replace('/[^\w.\- ()]+/u', '_', $v['original_name'] ?: ('material-' . $m['id']));
    while (ob_get_level()) ob_end_clean();
    header('Content-Type: ' . $mime);
    header('Content-Length: ' . filesize($path));
    header('Content-Disposition: ' . ($inline ? 'inline' : 'attachment') . '; filename="' . $fname . '"; filename*=UTF-8\'\'' . rawurlencode($v['original_name'] ?: $fname));
    header("Content-Security-Policy: default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox");
    header('Cache-Control: private, no-store');
    readfile($path);
    exit;
}

/** Importação manual por ZIP: a 1ª pasta vira o empreendimento; tudo entra como rascunho para validação. */
function importMaterialsZip(string $zipPath, int $developerId, ?array $user, ?int $forceDevelopment = null): array
{
    if (!class_exists('ZipArchive')) fail(500, 'Extensão zip do PHP não está ativa');
    $zip = new ZipArchive();
    if ($zip->open($zipPath) !== true) fail(400, 'ZIP inválido');
    $stats = ['created' => 0, 'skipped' => 0, 'unmatched_folders' => [], 'errors' => []];
    $tmpDir = sys_get_temp_dir() . '/we-zip-' . bin2hex(random_bytes(6));
    mkdir($tmpDir, 0700, true);
    try {
        for ($i = 0; $i < $zip->numFiles; $i++) {
            $st = $zip->statIndex($i);
            $entry = $st['name'];
            if (str_ends_with($entry, '/') || str_contains($entry, '__MACOSX') || basename($entry)[0] === '.') continue;
            if (str_contains($entry, '..')) { $stats['errors'][] = "$entry: caminho inválido"; continue; }
            if ($st['size'] > 200 * 1024 * 1024) { $stats['errors'][] = "$entry: acima de 200 MB"; continue; }
            $parts = array_values(array_filter(explode('/', $entry)));
            $name = end($parts);
            if (!preg_match(MATERIAL_EXT, $name)) { $stats['skipped']++; continue; }
            $folder = count($parts) > 1 ? $parts[0] : '';
            $devId = $forceDevelopment ?? ($folder ? matchDevelopment($developerId, $folder) : null);
            if ($folder && !$devId && !$forceDevelopment) $stats['unmatched_folders'][$folder] = true;
            $tmp = $tmpDir . '/' . $i;
            $in = $zip->getStream($entry);
            $out = fopen($tmp, 'wb');
            stream_copy_to_stream($in, $out);
            fclose($in); fclose($out);
            try {
                $r = storeMaterialFile(['tmp_path' => $tmp, 'name' => $name, 'developer_id' => $developerId, 'development_id' => $devId,
                    'category' => guessCategory(implode('/', $parts)), 'title' => pathinfo($name, PATHINFO_FILENAME) . ($folder && !$devId ? " ($folder)" : ''),
                    'status' => 'draft', 'source' => 'zip', 'user' => $user, 'dedupe' => true]);
                isset($r['skipped']) ? $stats['skipped']++ : $stats['created']++;
            } catch (Throwable $e) {
                $stats['errors'][] = "$entry: " . $e->getMessage();
            }
            @unlink($tmp);
        }
    } finally {
        $zip->close();
        @rmdir($tmpDir);
    }
    $stats['unmatched_folders'] = array_keys($stats['unmatched_folders']);
    return $stats;
}

/** Ao publicar: notifica quem tem acesso (tabela nova vira "nova tabela comercial"). */
function notifyMaterialPublished(array $m): void
{
    $isTable = in_array($m['category'], ['tabela_precos', 'espelho_vendas', 'disponibilidade'], true);
    $title = ($isTable ? 'Nova tabela comercial' : 'Novo material') . ': ' . $m['title'];
    $body = $m['development_name'] ?? $m['developer_name'];
    notifyDeveloper((int)$m['developer_id'], $isTable ? 'new_price_table' : 'new_material', $title, $body, '/materiais?m=' . $m['id']);
}
