<?php
// Importação de planilhas (XLSX/CSV) e JSON normalizado; modelo e exportação (porta de server/importer.js).
declare(strict_types=1);

const DEV_COLUMNS = [
    ['nome', 'name'], ['incorporadora', 'developer'], ['status', 'status'], ['regiao', 'region'],
    ['endereco', 'address'], ['bairro', 'neighborhood'], ['cidade', 'city'], ['valor_minimo', 'min_price'],
    ['area', 'area_label'], ['dormitorios', 'dorms_label'], ['vagas', 'parking_label'], ['area_externa', 'outdoor_area'],
    ['entrega', 'delivery_label'], ['unidades_disponiveis', 'units_available'], ['faixas_renda', 'income_bands'],
    ['link_tabela_book', 'book_url'], ['foto_capa', 'cover_url'], ['descricao', 'description'],
    ['condicoes_comerciais', 'commercial_conditions'], ['promocao', 'promotion'], ['atualizado_em', 'source_updated_at'],
    ['latitude', 'lat'], ['longitude', 'lng'],
];
const UNIT_COLUMNS = [
    ['empreendimento', 'development'], ['torre', 'tower'], ['unidade', 'number'], ['andar', 'floor'], ['area', 'area'],
    ['dormitorios', 'dorms'], ['vagas', 'parking'], ['valor', 'price'], ['status', 'status'], ['faixa_renda', 'income_band'],
    ['observacoes', 'notes'],
];

function normCol($s): string { return str_replace('-', '_', slugify((string)($s ?? ''))); }

function rowsToObjects(array $rows): array
{
    $out = []; $header = null;
    foreach ($rows as $vals) {
        if (!array_filter($vals, fn($v) => $v !== null && $v !== '')) continue;
        if ($header === null) { $header = array_map('normCol', $vals); continue; }
        $o = [];
        foreach ($header as $i => $h) if ($h !== '') $o[$h] = $vals[$i] ?? null;
        if (array_filter($o, fn($v) => $v !== null && $v !== '')) $out[] = $o;
    }
    return $out;
}

function parseCSVText(string $text): array
{
    $first = strtok($text, "\n");
    $sep = substr_count($first, ';') > substr_count($first, ',') ? ';' : ',';
    $out = []; $row = []; $field = ''; $q = false; $len = strlen($text);
    for ($i = 0; $i < $len; $i++) {
        $c = $text[$i];
        if ($q) {
            if ($c === '"' && ($text[$i + 1] ?? '') === '"') { $field .= '"'; $i++; }
            elseif ($c === '"') $q = false;
            else $field .= $c;
        } elseif ($c === '"') $q = true;
        elseif ($c === $sep) { $row[] = $field; $field = ''; }
        elseif ($c === "\n" || $c === "\r") {
            if ($c === "\r" && ($text[$i + 1] ?? '') === "\n") $i++;
            $row[] = $field; $field = '';
            if (array_filter($row, fn($x) => $x !== '')) $out[] = $row;
            $row = [];
        } else $field .= $c;
    }
    if ($field !== '' || $row) { $row[] = $field; $out[] = $row; }
    return rowsToObjects(array_map(fn($r) => array_map(fn($x) => $x === '' ? null : $x, $r), $out));
}

function parseBands($v): array
{
    if (!$v) return [];
    $out = [];
    foreach (preg_split('/[;|]/', (string)$v) as $s) {
        $s = trim($s);
        if ($s === '') continue;
        $p = explode(':', $s, 2);
        $out[] = ['code' => strtoupper(trim($p[0])), 'income_limit' => isset($p[1]) ? parseBRL($p[1]) : null];
    }
    return $out;
}

function excelDate($v): ?string
{
    if (is_int($v) || is_float($v)) return gmdate('Y-m-d', (int)round(((float)$v - 25569) * 86400));
    return $v === null ? null : (string)$v;
}

function toDev(array $row): array
{
    $d = [];
    foreach (DEV_COLUMNS as [$col, $field]) {
        if (!array_key_exists($col, $row)) continue;
        $v = $row[$col];
        if ($field === 'income_bands') $v = parseBands($v);
        elseif ($field === 'min_price') $v = is_int($v) || is_float($v) ? $v : parseBRL($v);
        elseif (in_array($field, ['units_available', 'lat', 'lng'], true)) $v = $v === null || $v === '' ? null : num0(str_replace(',', '.', (string)$v));
        elseif ($field === 'source_updated_at') {
            $v = excelDate($v);
            if ($v && preg_match('#^(\d{2})/(\d{2})/(\d{4})$#', $v, $m)) $v = "$m[3]-$m[2]-$m[1]";
        } elseif ($v !== null) $v = trim(jsString($v));
        $d[$field] = $v;
    }
    if (!empty($d['name'])) $d['source_key'] = slugify($d['name'] . '-' . ($d['address'] ?? ''));
    return $d;
}

function parseUpload(string $file, string $filename): array
{
    $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
    $devRows = []; $unitRows = [];
    if ($ext === 'json') {
        $j = json_decode(file_get_contents($file), true);
        if (!is_array($j)) throw new RuntimeException('JSON inválido');
        $list = array_is_list($j) ? $j : ($j['records'] ?? $j['developments'] ?? []);
        foreach ($list as $x) {
            if (isset($x['card']) || isset($x['det'])) throw new RuntimeException('Este JSON é a coleta bruta do Tabelão. Use o arquivo "normalizado" gerado pelo agente (data/raw/*-normalizado.json).');
        }
        return ['developments' => $list, 'units' => $j['units'] ?? []];
    }
    if ($ext === 'csv') {
        $devRows = parseCSVText(preg_replace('/^\xEF\xBB\xBF/', '', file_get_contents($file)));
    } elseif ($ext === 'xlsx') {
        $sheets = xlsxRead($file);
        $devKey = null; $unitKey = null;
        foreach (array_keys($sheets) as $n) {
            if ($devKey === null && str_starts_with(normCol($n), 'empreend')) $devKey = $n;
            if ($unitKey === null && str_starts_with(normCol($n), 'unidade')) $unitKey = $n;
        }
        $devKey ??= array_key_first($sheets);
        $devRows = rowsToObjects($sheets[$devKey] ?? []);
        if ($unitKey !== null) $unitRows = rowsToObjects($sheets[$unitKey]);
    } else {
        throw new RuntimeException('Formato não suportado. Use .xlsx, .csv ou .json');
    }
    $units = [];
    foreach ($unitRows as $r) {
        $u = [];
        foreach (UNIT_COLUMNS as [$col, $f]) if (array_key_exists($col, $r)) $u[$f] = $r[$col];
        if (isset($u['price']) && !is_int($u['price']) && !is_float($u['price'])) $u['price'] = parseBRL($u['price']);
        if (!empty($u['status'])) $u['status'] = normCol($u['status']);
        $units[] = $u;
    }
    return ['developments' => array_values(array_filter(array_map('toDev', $devRows), fn($d) => !empty($d['name']))), 'units' => $units];
}

function commitImport(array $parsed, ?array $user, string $source = 'planilha'): array
{
    $developments = $parsed['developments'];
    $units = $parsed['units'] ?? [];
    $stats = $developments ? upsertFromSource($developments, $user, $source) : ['created' => 0, 'updated' => 0, 'unchanged' => 0, 'errors' => []];
    $n = 0; $unitErrors = [];
    if ($units) {
        tx(function () use ($units, &$n, &$unitErrors) {
            foreach ($units as $u) {
                $devName = (string)($u['development'] ?? '');
                $dev = one('SELECT id FROM developments WHERE name = ? COLLATE NOCASE OR slug = ?', [$devName, slugify($devName)]);
                if (!$dev || empty($u['number'])) { $unitErrors[] = 'Unidade ' . ($u['number'] ?? '?') . ": empreendimento \"$devName\" não encontrado"; continue; }
                $status = in_array($u['status'] ?? null, ['disponivel', 'reservado', 'vendido', 'bloqueado'], true) ? $u['status'] : 'disponivel';
                q("INSERT INTO units (development_id, tower, number, floor, area, dorms, parking, price, status, income_band, notes)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(development_id, tower, number) DO UPDATE SET floor=excluded.floor, area=excluded.area, dorms=excluded.dorms,
                     parking=excluded.parking, price=excluded.price, status=excluded.status, income_band=excluded.income_band,
                     notes=excluded.notes, updated_at=datetime('now')",
                    [$dev['id'], isset($u['tower']) ? jsString($u['tower']) : '', jsString($u['number']), isset($u['floor']) ? jsString($u['floor']) : null,
                     $u['area'] ?? null, $u['dorms'] ?? null, $u['parking'] ?? null, $u['price'] ?? null, $status, $u['income_band'] ?? null, $u['notes'] ?? null]);
                $n++;
            }
        });
    }
    audit($user, 'import', 'import', null, "Importação: {$stats['created']} novos, {$stats['updated']} atualizados, $n unidades", null);
    return array_merge($stats, ['unitsUpserted' => $n, 'errors' => array_merge($stats['errors'], $unitErrors)]);
}

function buildTemplate(): string
{
    return xlsxWrite([
        'empreendimentos' => [array_column(DEV_COLUMNS, 0)],
        'unidades' => [array_column(UNIT_COLUMNS, 0)],
        'instrucoes' => [
            ['Preencha uma linha por empreendimento na aba "empreendimentos".'],
            ['faixas_renda: códigos separados por ";" com limite opcional. Ex.: HIS2:9726;HMP:16210'],
            ['entrega: mês abreviado/ano. Ex.: dez./27'],
            ['status (aba unidades): disponivel | reservado | vendido | bloqueado'],
            ['A coluna "empreendimento" da aba unidades deve trazer o nome exato do empreendimento.'],
        ],
    ], ['empreendimentos' => 20, 'unidades' => 16]);
}

function exportWorkbook(): string
{
    $devRows = [array_column(DEV_COLUMNS, 0)];
    foreach (all('SELECT * FROM developments ORDER BY name') as $d) {
        $bands = implode(';', array_map(fn($b) => $b['income_limit'] !== null ? $b['code'] . ':' . jsString($b['income_limit']) : $b['code'],
            all('SELECT code, income_limit FROM income_bands WHERE development_id = ?', [$d['id']])));
        $devRows[] = array_map(fn($c) => $c[1] === 'income_bands' ? $bands : ($d[$c[1]] ?? null), DEV_COLUMNS);
    }
    $unitRows = [array_column(UNIT_COLUMNS, 0)];
    foreach (all('SELECT u.*, d.name development FROM units u JOIN developments d ON d.id = u.development_id ORDER BY d.name, tower, number') as $u) {
        $unitRows[] = array_map(fn($c) => $u[$c[1]] ?? null, UNIT_COLUMNS);
    }
    return xlsxWrite(['empreendimentos' => $devRows, 'unidades' => $unitRows]);
}
