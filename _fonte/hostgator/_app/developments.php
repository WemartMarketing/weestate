<?php
// Leitura/gravação de empreendimentos (porta de server/developments.js e routes/public.js).
declare(strict_types=1);

const DEV_FIELDS = [
    'name', 'developer', 'status', 'region', 'address', 'neighborhood', 'city', 'lat', 'lng',
    'min_price', 'area_label', 'area_min', 'area_max', 'dorms_label', 'dorms_min', 'dorms_max',
    'parking_label', 'parking_min', 'parking_max', 'outdoor_area', 'delivery_label', 'delivery_date',
    'units_available', 'book_url', 'cover_url', 'description', 'commercial_conditions', 'promotion',
    'source_updated_at', 'published',
    // Multi-tenant / catálogo completo
    'developer_id', 'state', 'price_max', 'suites_label', 'bathrooms_label', 'towers', 'total_units', 'construction_stage',
    'housing_program', 'differentials', 'leisure', 'video_url', 'tour_url', 'featured',
];
const CONSTRUCTION_STAGES = ['Lançamento', 'Fundação', 'Estrutura', 'Acabamento', 'Pronto para morar'];
// Campos vindos da fonte; editoriais (descrição, condições, capa, coordenadas) nunca são apagados pela sync.
const SYNC_FIELDS = [
    'name', 'status', 'region', 'address', 'neighborhood', 'city', 'min_price', 'area_label', 'area_min',
    'area_max', 'dorms_label', 'dorms_min', 'dorms_max', 'parking_label', 'parking_min', 'parking_max',
    'outdoor_area', 'delivery_label', 'delivery_date', 'units_available', 'book_url', 'source_updated_at',
];

const SORTS = [
    'relevancia' => "(min_price IS NULL), CASE status WHEN 'Novidade' THEN 0 WHEN 'Lançamento' THEN 1 WHEN 'Lançado' THEN 2 WHEN 'Em Obras' THEN 3 WHEN 'Entregue' THEN 4 ELSE 5 END, name",
    'preco_asc' => 'min_price IS NULL, min_price ASC',
    'preco_desc' => 'min_price IS NULL, min_price DESC',
    'entrega' => 'delivery_date IS NULL, delivery_date ASC',
    'nome' => 'name',
    'unidades' => 'units_available IS NULL, units_available DESC',
    'atualizacao' => 'source_updated_at DESC, updated_at DESC',
];

function csvParam($v): array { return $v === null || $v === '' ? [] : array_values(array_filter(explode(',', (string)$v), fn($x) => $x !== '')); }

/**
 * Filtros comuns à lista e ao mapa. Aceita as chaves da URL do site (web/src/lib/filters.js):
 * q, region, status, outdoor, band, dev, bairro, cidade, tipo, dorms, parking, min, max, amin, amax, until
 * e também os nomes antigos (minPrice, maxPrice, deliveryUntil).
 * @return array{0: string[], 1: array}
 */
function devFilters(array $q, bool $includeUnpublished = false): array
{
    $where = []; $args = [];
    if (!$includeUnpublished) $where[] = 'd.published = 1';
    // Isolamento por construtora: só catálogos autorizados para quem está consultando (decidido no servidor).
    [$scope, $scopeArgs] = $includeUnpublished && adminDeveloperIds() !== null ? adminCatalogScope() : catalogScope('d');
    $where[] = $scope;
    array_push($args, ...$scopeArgs);
    $inList = function (string $col, array $vals) use (&$where, &$args) {
        if (!$vals) return;
        $where[] = "$col IN (" . implode(',', array_fill(0, count($vals), '?')) . ')';
        array_push($args, ...$vals);
    };
    $q = array_map(fn($v) => is_array($v) ? implode(',', $v) : $v, $q);
    if (!empty($q['q'])) {
        // Cada palavra precisa aparecer em algum campo (igual à busca do site).
        foreach (preg_split('/\s+/', trim((string)$q['q'])) as $word) {
            if ($word === '') continue;
            $term = '%' . $word . '%';
            $where[] = '(d.name LIKE ? OR d.address LIKE ? OR d.neighborhood LIKE ? OR d.region LIKE ? OR d.status LIKE ? OR d.developer LIKE ?
              OR EXISTS (SELECT 1 FROM income_bands qb WHERE qb.development_id = d.id AND qb.code LIKE ?))';
            array_push($args, $term, $term, $term, $term, $term, $term, $term);
        }
    }
    $inList('d.region', csvParam($q['region'] ?? null));
    $inList('d.status', csvParam($q['status'] ?? null));
    $inList('d.outdoor_area', csvParam($q['outdoor'] ?? null));
    $devNames = csvParam($q['dev'] ?? null);
    if ($devNames) {
        $ph = implode(',', array_fill(0, count($devNames), '?'));
        $where[] = "(d.developer IN ($ph) OR d.developer_id IN (SELECT id FROM developers WHERE name IN ($ph)))";
        array_push($args, ...$devNames, ...$devNames);
    }
    // Construtora pelo slug do ambiente (/vivaz, /planoeplano). Só filtra: o acesso já foi limitado acima.
    $cons = csvParam($q['cons'] ?? null);
    if ($cons) {
        $where[] = 'd.developer_id IN (SELECT id FROM developers WHERE slug IN (' . implode(',', array_fill(0, count($cons), '?')) . '))';
        array_push($args, ...$cons);
    }
    $inList('d.construction_stage', csvParam($q['stage'] ?? null));
    $inList('d.housing_program', csvParam($q['prog'] ?? null));
    if (($q['avail'] ?? '') === '1') $where[] = '(d.units_available IS NULL OR d.units_available > 0)';
    if (($q['featured'] ?? '') === '1') $where[] = 'd.featured = 1';
    $inList('d.neighborhood', csvParam($q['bairro'] ?? null));
    $inList('d.city', csvParam($q['cidade'] ?? null));
    $tipos = csvParam($q['tipo'] ?? null);
    if ($tipos) {
        $where[] = 'EXISTS (SELECT 1 FROM typologies t WHERE t.development_id = d.id AND t.name IN (' . implode(',', array_fill(0, count($tipos), '?')) . '))';
        array_push($args, ...$tipos);
    }
    $min = $q['min'] ?? $q['minPrice'] ?? '';
    $max = $q['max'] ?? $q['maxPrice'] ?? '';
    if ($min !== '' && $min !== null) { $where[] = 'd.min_price >= ?'; $args[] = (float)$min; }
    if ($max !== '' && $max !== null) { $where[] = 'd.min_price <= ?'; $args[] = (float)$max; }
    // Metragem: o intervalo do empreendimento precisa cruzar o pedido.
    if (($q['amin'] ?? '') !== '') { $where[] = 'COALESCE(d.area_max, d.area_min) >= ?'; $args[] = (float)$q['amin']; }
    if (($q['amax'] ?? '') !== '') { $where[] = 'd.area_min <= ?'; $args[] = (float)$q['amax']; }
    $dorms = array_map('intval', csvParam($q['dorms'] ?? null));
    if ($dorms) {
        $parts = [];
        foreach ($dorms as $n) {
            if ($n >= 3) $parts[] = 'd.dorms_max >= 3';
            else { $parts[] = '(d.dorms_min <= ? AND d.dorms_max >= ?)'; array_push($args, $n, $n); }
        }
        $where[] = '(' . implode(' OR ', $parts) . ')';
    }
    if (($q['parking'] ?? '') === 'com') $where[] = 'd.parking_max > 0';
    if (($q['parking'] ?? '') === 'sem') $where[] = 'd.parking_min = 0';
    $bands = csvParam($q['band'] ?? null);
    if ($bands) {
        $where[] = 'EXISTS (SELECT 1 FROM income_bands b WHERE b.development_id = d.id AND b.code IN (' . implode(',', array_fill(0, count($bands), '?')) . '))';
        array_push($args, ...$bands);
    }
    if (($q['promo'] ?? '') === '1') $where[] = "COALESCE(d.promotion, '') <> ''";
    $until = $q['until'] ?? $q['deliveryUntil'] ?? '';
    if ($until !== '' && $until !== null) { $where[] = 'd.delivery_date <= ?'; $args[] = (string)$until; }
    return [$where, $args];
}

/** Colunas devolvidas pela lista e pelo mapa. */
const DEV_LIST_COLUMNS = "d.id, d.slug, d.name, COALESCE(d.developer, (SELECT dv.name FROM developers dv WHERE dv.id = d.developer_id)) AS developer,
  d.developer_id, (SELECT dv.slug FROM developers dv WHERE dv.id = d.developer_id) AS developer_slug, d.construction_stage, d.housing_program, d.featured, d.state, d.status, d.region, d.address, d.neighborhood, d.city, d.lat, d.lng,
  d.min_price, d.area_label, d.area_min, d.area_max, d.dorms_label, d.parking_label, d.parking_max, d.outdoor_area, d.delivery_label,
  d.delivery_date, d.units_available, d.book_url, d.promotion, d.published, d.source, d.source_updated_at, d.updated_at,
  COALESCE(d.cover_url, (SELECT url FROM media m WHERE m.development_id = d.id AND m.kind IN ('foto','perspectiva') ORDER BY sort, id LIMIT 1)) AS cover_url,
  (SELECT GROUP_CONCAT(code ORDER BY code SEPARATOR ',') FROM income_bands b WHERE b.development_id = d.id) AS bands,
  (SELECT GROUP_CONCAT(DISTINCT t.name ORDER BY t.name SEPARATOR '|') FROM typologies t WHERE t.development_id = d.id) AS typologies,
  COALESCE(d.price_max, NULLIF(GREATEST(COALESCE((SELECT MAX(t.price_from) FROM typologies t WHERE t.development_id = d.id), 0),
                  COALESCE((SELECT MAX(u.price) FROM units u WHERE u.development_id = d.id AND u.status = 'disponivel'), 0)), 0)) AS max_price";

function devListRow(array $r): array
{
    $r['bands'] = $r['bands'] ? explode(',', $r['bands']) : [];
    $r['typologies'] = $r['typologies'] ? explode('|', $r['typologies']) : [];
    return $r;
}

function listDevelopments(array $q, bool $includeUnpublished = false): array
{
    [$where, $args] = devFilters($q, $includeUnpublished);
    $order = SORTS[$q['sort'] ?? ''] ?? SORTS['relevancia'];
    $rows = all('SELECT ' . DEV_LIST_COLUMNS . ' FROM developments d ' . ($where ? 'WHERE ' . implode(' AND ', $where) : '') . " ORDER BY $order", $args);
    return array_map('devListRow', $rows);
}

const MAP_LIMIT = 500;
const MAP_LIMIT_MAX = 2000;

/**
 * GET /api/map — busca pela área visível do mapa. Mesmo contrato de web/src/lib/mapSearch.js:
 * { total, inView, shown, limit, noCoords, extent: {s,w,n,e}|null, items: [...] }
 * bbox = "oeste,sul,leste,norte" (lng,lat,lng,lat). Sem bbox: considera todos os resultados.
 */
function mapSearch(array $q): array
{
    [$where, $args] = devFilters($q);
    $limit = max(1, min(MAP_LIMIT_MAX, (int)($q['limit'] ?? MAP_LIMIT) ?: MAP_LIMIT));
    $bbox = null;
    if (!empty($q['bbox'])) {
        $p = array_map('floatval', explode(',', (string)$q['bbox']));
        if (count($p) === 4) $bbox = ['w' => min($p[0], $p[2]), 's' => min($p[1], $p[3]), 'e' => max($p[0], $p[2]), 'n' => max($p[1], $p[3])];
    }
    $base = $where ? implode(' AND ', $where) : '1=1';
    $inBox = $bbox ? 'd.lat BETWEEN ? AND ? AND d.lng BETWEEN ? AND ?' : '1=1';
    $boxArgs = $bbox ? [$bbox['s'], $bbox['n'], $bbox['w'], $bbox['e']] : [];

    // Uma consulta para os totais e o enquadramento de todos os resultados.
    $agg = one(
        "SELECT COUNT(d.lat) AS total, SUM(d.lat IS NULL OR d.lng IS NULL) AS no_coords,
                SUM(d.lat IS NOT NULL AND d.lng IS NOT NULL AND $inBox) AS in_view,
                MIN(d.lat) s, MAX(d.lat) n, MIN(d.lng) w, MAX(d.lng) e
           FROM developments d WHERE $base",
        array_merge($boxArgs, $args)
    );
    $order = SORTS[$q['sort'] ?? ''] ?? SORTS['relevancia'];
    $rows = all(
        'SELECT ' . DEV_LIST_COLUMNS . " FROM developments d
          WHERE $base AND d.lat IS NOT NULL AND d.lng IS NOT NULL AND $inBox
          ORDER BY $order LIMIT $limit",
        array_merge($args, $boxArgs)
    );
    $keep = ['id', 'slug', 'name', 'developer', 'developer_slug', 'construction_stage', 'status', 'region', 'neighborhood', 'city', 'lat', 'lng', 'min_price', 'max_price',
        'dorms_label', 'area_label', 'parking_label', 'delivery_label', 'delivery_date', 'units_available', 'promotion', 'typologies', 'bands', 'cover_url'];
    $items = array_map(fn($r) => array_intersect_key(devListRow($r), array_flip($keep)), $rows);
    $total = (int)$agg['total'];
    return [
        'total' => $total,
        'inView' => (int)$agg['in_view'],
        'shown' => count($items),
        'limit' => $limit,
        'noCoords' => (int)$agg['no_coords'],
        'extent' => $total ? ['s' => (float)$agg['s'], 'w' => (float)$agg['w'], 'n' => (float)$agg['n'], 'e' => (float)$agg['e']] : null,
        'items' => $items,
    ];
}

/** Painel: administradores de construtora só veem o próprio catálogo (inclusive rascunhos). */
function adminCatalogScope(): array
{
    $ids = adminDeveloperIds();
    if ($ids === null) return ['1=1', []];
    if (!$ids) return ['1=0', []];
    return ['d.developer_id IN (' . implode(',', array_fill(0, count($ids), '?')) . ')', $ids];
}

function getDevelopmentFull(string $where, $val): ?array
{
    $d = one("SELECT * FROM developments WHERE $where = ?", [$val]);
    if (!$d) return null;
    $dv = $d['developer_id'] ? one('SELECT id, slug, name, logo_url, color_primary, website FROM developers WHERE id = ?', [$d['developer_id']]) : null;
    $d['developer_info'] = $dv;
    if (!$d['developer'] && $dv) $d['developer'] = $dv['name'];
    $d['income_bands'] = all('SELECT code, income_limit FROM income_bands WHERE development_id = ? ORDER BY code', [$d['id']]);
    $d['typologies'] = all('SELECT * FROM typologies WHERE development_id = ? ORDER BY sort, area', [$d['id']]);
    $d['units'] = all('SELECT * FROM units WHERE development_id = ? ORDER BY tower, CAST(number AS SIGNED), number', [$d['id']]);
    $d['media'] = all('SELECT * FROM media WHERE development_id = ? ORDER BY kind, sort, id', [$d['id']]);
    return $d;
}

function uniqueSlug(string $base, ?int $exceptId = null): string
{
    $base = $base ?: 'empreendimento';
    $s = $base; $i = 2;
    while (one('SELECT id FROM developments WHERE slug = ? AND NOT (id <=> ?)', [$s, $exceptId])) $s = $base . '-' . $i++;
    return $s;
}

/** Completa campos derivados a partir dos rótulos, quando editados manualmente. */
function deriveFields(array $d): array
{
    $out = $d;
    foreach (['area', 'dorms', 'parking'] as $k) {
        if (array_key_exists("{$k}_label", $d) && (!array_key_exists("{$k}_min", $d) || $d["{$k}_min"] === null)) {
            [$out["{$k}_min"], $out["{$k}_max"]] = parseRange($d["{$k}_label"]);
        }
    }
    if (!empty($d['delivery_label']) && empty($d['delivery_date'])) $out['delivery_date'] = parseDelivery($d['delivery_label']);
    return $out;
}

function setBands(int $devId, ?array $bands): void
{
    q('DELETE FROM income_bands WHERE development_id = ?', [$devId]);
    foreach ($bands ?? [] as $b) {
        if (!empty($b['code'])) q('INSERT IGNORE INTO income_bands (development_id, code, income_limit) VALUES (?, ?, ?)', [$devId, strtoupper((string)$b['code']), $b['income_limit'] ?? null]);
    }
}
function getBands(int $devId): array { return all('SELECT code, income_limit FROM income_bands WHERE development_id = ? ORDER BY code', [$devId]); }

function createDevelopment(array $data, ?array $user, string $source = 'manual'): int
{
    $d = deriveFields($data);
    if (empty($d['developer_id'])) $d['developer_id'] = defaultDeveloperId();
    $cols = array_values(array_filter(DEV_FIELDS, fn($f) => array_key_exists($f, $d)));
    $slug = uniqueSlug(slugify($d['slug'] ?? $d['name']));
    $id = insert(
        'INSERT INTO developments (slug, source, source_key' . ($cols ? ', ' . implode(', ', $cols) : '') . ') VALUES (?, ?, ?' . str_repeat(', ?', count($cols)) . ')',
        array_merge([$slug, $d['source'] ?? $source, $d['source_key'] ?? null], array_map(fn($c) => $d[$c] ?? null, $cols))
    );
    if (isset($d['income_bands'])) setBands($id, $d['income_bands']);
    audit($user, 'create', 'development', $id, "Criou {$d['name']}", null, $d['developer_id'] ? (int)$d['developer_id'] : null);
    if ($d['developer_id'] && ($d['published'] ?? 1)) notifyDeveloper((int)$d['developer_id'], 'new_development', "Novo empreendimento: {$d['name']}", trim(($d['neighborhood'] ?? '') . ' ' . ($d['city'] ?? '')) ?: null, '/empreendimentos/' . $slug);
    return $id;
}

function updateDevelopment(int $id, array $data, ?array $user, array $fields = DEV_FIELDS, string $action = 'update'): ?array
{
    $before = one('SELECT * FROM developments WHERE id = ?', [$id]);
    if (!$before) return null;
    $d = deriveFields($data);
    $cols = array_values(array_filter($fields, fn($f) => array_key_exists($f, $d)));
    $diff = diffObjects($before, $d, $cols);
    if (isset($d['income_bands']) && is_array($d['income_bands'])) {
        $prev = json_encode(array_map(fn($b) => [$b['code'], $b['income_limit']], getBands($id)));
        $nb = $d['income_bands'];
        usort($nb, fn($a, $b) => strcmp((string)$a['code'], (string)$b['code']));
        $next = json_encode(array_map(fn($b) => [$b['code'], $b['income_limit'] ?? null], $nb));
        if ($prev !== $next) $diff['income_bands'] = [$prev, $next];
        setBands($id, $d['income_bands']);
    }
    if ($diff) {
        $changed = array_values(array_filter($cols, fn($c) => isset($diff[$c])));
        if ($changed) {
            q('UPDATE developments SET ' . implode(', ', array_map(fn($c) => "$c = ?", $changed)) . ", updated_at = UTC_TIMESTAMP() WHERE id = ?",
                array_merge(array_map(fn($c) => $d[$c] ?? null, $changed), [$id]));
        } else {
            q("UPDATE developments SET updated_at = UTC_TIMESTAMP() WHERE id = ?", [$id]);
        }
        audit($user, $action, 'development', $id, ($action === 'sync' ? 'Sincronizou ' : 'Editou ') . $before['name'], $diff, $before['developer_id'] ? (int)$before['developer_id'] : null);
        // Atualização centralizada: todos os usuários autorizados da construtora são avisados.
        if ($before['developer_id'] && $before['published']) {
            $link = '/empreendimentos/' . $before['slug'];
            if (isset($diff['min_price']) || isset($diff['price_max'])) notifyDeveloper((int)$before['developer_id'], 'price_update', "Preço atualizado: {$before['name']}", 'Confira os novos valores.', $link);
            elseif (isset($diff['units_available'])) notifyDeveloper((int)$before['developer_id'], 'availability_update', "Disponibilidade atualizada: {$before['name']}", ($d['units_available'] ?? null) !== null ? "{$d['units_available']} unidades disponíveis" : null, $link);
        }
    }
    return $diff;
}

/** Upsert de registros normalizados (sync ou planilha). Ausentes na fonte só são ocultados na sync completa. */
function upsertFromSource(array $records, ?array $user, string $source = 'tabelao', bool $fullSync = false): array
{
    $stats = ['created' => 0, 'updated' => 0, 'unchanged' => 0, 'unpublished' => 0, 'errors' => []];
    tx(function () use ($records, $user, $source, $fullSync, &$stats) {
        $seen = [];
        foreach ($records as $rec) {
            try {
                if (empty($rec['name'])) throw new RuntimeException('registro sem nome');
                $key = $rec['source_key'] ?? null ?: slugify($rec['name'] . '-' . ($rec['address'] ?? ''));
                $seen[$key] = true;
                $existing = one('SELECT id FROM developments WHERE source_key = ?', [$key]);
                if (!$existing) {
                    createDevelopment(array_merge($rec, ['source_key' => $key, 'source' => $source]), $user, $source);
                    $stats['created']++;
                } else {
                    $diff = updateDevelopment((int)$existing['id'], array_merge($rec, ['published' => 1]), $user, array_merge(SYNC_FIELDS, ['published']), $source === 'tabelao' ? 'sync' : 'import');
                    $diff ? $stats['updated']++ : $stats['unchanged']++;
                }
            } catch (Throwable $e) {
                $stats['errors'][] = ($rec['name'] ?? '?') . ': ' . $e->getMessage();
            }
        }
        if ($fullSync) {
            foreach (all('SELECT id, source_key, name FROM developments WHERE source = ? AND published = 1', [$source]) as $r) {
                if (!isset($seen[$r['source_key']])) {
                    q("UPDATE developments SET published = 0, updated_at = UTC_TIMESTAMP() WHERE id = ?", [$r['id']]);
                    audit($user, 'sync', 'development', $r['id'], "Ocultou {$r['name']} (não consta mais na fonte)", ['published' => [1, 0]]);
                    $stats['unpublished']++;
                }
            }
        }
    });
    setSetting('last_commercial_update', nowIso());
    return $stats;
}


// ---------- Visitante sem login aprovado ----------
// Vê fotos e dados gerais; valores, espelho, plantas e materiais de vendas ficam para corretores aprovados.
const LOCKED_MEDIA = ['planta', 'tabela', 'documento', 'video', 'link'];

/** Remove filtros e ordenações por valor (evita deduzir preços pela ordem ou pelo filtro). */
function publicQuery(array $q): array
{
    unset($q['min'], $q['max'], $q['minPrice'], $q['maxPrice']);
    if (in_array($q['sort'] ?? '', ['preco_asc', 'preco_desc'], true)) unset($q['sort']);
    return $q;
}

function stripCommercialItem(array $d): array
{
    foreach (['min_price', 'max_price', 'book_url', 'promotion'] as $k) if (array_key_exists($k, $d)) $d[$k] = null;
    $d['locked'] = true;
    return $d;
}

function stripCommercialFull(array $d): array
{
    foreach (['min_price', 'book_url', 'promotion', 'commercial_conditions'] as $k) $d[$k] = null;
    $d['units_locked'] = count($d['units']);
    $d['units'] = [];
    foreach ($d['typologies'] as &$t) { $t['price_from'] = null; $t['floorplan_url'] = null; }
    unset($t);
    $locked = array_filter($d['media'], fn($m) => in_array($m['kind'], LOCKED_MEDIA, true));
    $d['locked_media'] = count($locked);
    $d['media'] = array_values(array_filter($d['media'], fn($m) => !in_array($m['kind'], LOCKED_MEDIA, true)));
    $d['locked'] = true;
    return $d;
}
