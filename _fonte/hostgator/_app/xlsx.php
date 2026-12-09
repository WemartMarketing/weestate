<?php
// Leitura e escrita mínimas de .xlsx com ZipArchive + SimpleXML (sem bibliotecas externas).
declare(strict_types=1);

function xlsxColIndex(string $ref): int
{
    preg_match('/^[A-Z]+/', $ref, $m);
    $n = 0;
    foreach (str_split($m[0] ?? 'A') as $ch) $n = $n * 26 + (ord($ch) - 64);
    return $n - 1;
}
function xlsxColName(int $i): string
{
    $s = '';
    for ($i++; $i > 0; $i = intdiv($i - 1, 26)) $s = chr(65 + ($i - 1) % 26) . $s;
    return $s;
}

/** @return array<string, array<int, array<int, mixed>>> nome da aba => linhas (valores brutos) */
function xlsxRead(string $file): array
{
    if (!class_exists('ZipArchive')) throw new RuntimeException('Extensão zip do PHP indisponível: use .csv');
    $zip = new ZipArchive();
    if ($zip->open($file) !== true) throw new RuntimeException('Arquivo .xlsx inválido');
    $R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    $load = function (string $name) use ($zip) {
        $x = $zip->getFromName($name);
        return $x === false ? null : simplexml_load_string($x, 'SimpleXMLElement', LIBXML_NONET);
    };
    $strings = [];
    if ($ss = $load('xl/sharedStrings.xml')) {
        foreach ($ss->si as $si) {
            $t = '';
            if (isset($si->t)) $t .= (string)$si->t;
            foreach ($si->r as $r) $t .= (string)$r->t;
            $strings[] = $t;
        }
    }
    $rels = [];
    if ($rx = $load('xl/_rels/workbook.xml.rels')) {
        foreach ($rx->Relationship as $r) $rels[(string)$r['Id']] = ltrim(preg_replace('#^/?xl/#', '', (string)$r['Target']), '/');
    }
    $wb = $load('xl/workbook.xml');
    if (!$wb) throw new RuntimeException('Arquivo .xlsx inválido');
    $out = [];
    foreach ($wb->sheets->sheet as $sh) {
        $rid = (string)$sh->attributes($R)['id'];
        $ws = $load('xl/' . ($rels[$rid] ?? ''));
        if (!$ws) continue;
        $rows = [];
        foreach ($ws->sheetData->row as $row) {
            $vals = [];
            foreach ($row->c as $c) {
                $t = (string)$c['t'];
                $idx = xlsxColIndex((string)$c['r']);
                if ($t === 's') $v = $strings[(int)$c->v] ?? null;
                elseif ($t === 'inlineStr') { $v = (string)$c->is->t; foreach ($c->is->r as $r) $v .= (string)$r->t; }
                elseif ($t === 'str') $v = (string)$c->v;
                elseif ($t === 'b') $v = (string)$c->v === '1';
                elseif ($t === 'e') $v = null;
                else { $raw = (string)$c->v; $v = $raw === '' ? null : num0($raw); }
                $vals[$idx] = $v;
            }
            if ($vals) {
                $max = max(array_keys($vals));
                $line = [];
                for ($i = 0; $i <= $max; $i++) $line[] = $vals[$i] ?? null;
                $rows[] = $line;
            }
        }
        $out[(string)$sh['name']] = $rows;
    }
    $zip->close();
    return $out;
}

function xlsxEsc($s): string
{
    $s = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F]/', '', (string)$s);
    return htmlspecialchars($s, ENT_XML1 | ENT_QUOTES, 'UTF-8');
}

/** @param array<string, array<int, array<int, mixed>>> $sheets primeira linha de cada aba em negrito */
function xlsxWrite(array $sheets, array $widths = []): string
{
    $tmp = tempnam(sys_get_temp_dir(), 'xlsx');
    $zip = new ZipArchive();
    $zip->open($tmp, ZipArchive::OVERWRITE);
    $names = array_keys($sheets);
    $ct = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">'
        . '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'
        . '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'
        . '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>';
    $wbRels = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">';
    $wb = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>';
    foreach ($names as $i => $name) {
        $n = $i + 1;
        $ct .= "<Override PartName=\"/xl/worksheets/sheet$n.xml\" ContentType=\"application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml\"/>";
        $wbRels .= "<Relationship Id=\"rId$n\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet\" Target=\"worksheets/sheet$n.xml\"/>";
        $wb .= '<sheet name="' . xlsxEsc($name) . "\" sheetId=\"$n\" r:id=\"rId$n\"/>";
        $xml = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">';
        $w = $widths[$name] ?? null;
        if ($w) $xml .= '<cols><col min="1" max="' . max(1, count($sheets[$name][0] ?? [1])) . "\" width=\"$w\" customWidth=\"1\"/></cols>";
        $xml .= '<sheetData>';
        foreach ($sheets[$name] as $r => $row) {
            $xml .= '<row r="' . ($r + 1) . '">';
            foreach (array_values($row) as $c => $v) {
                if ($v === null || $v === '') continue;
                $ref = xlsxColName($c) . ($r + 1);
                $s = $r === 0 ? ' s="1"' : '';
                if (is_int($v) || is_float($v)) $xml .= "<c r=\"$ref\"$s><v>" . jsString($v) . '</v></c>';
                else $xml .= "<c r=\"$ref\" t=\"inlineStr\"$s><is><t xml:space=\"preserve\">" . xlsxEsc($v) . '</t></is></c>';
            }
            $xml .= '</row>';
        }
        $xml .= '</sheetData></worksheet>';
        $zip->addFromString("xl/worksheets/sheet$n.xml", $xml);
    }
    $n = count($names) + 1;
    $wbRels .= "<Relationship Id=\"rId$n\" Type=\"http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles\" Target=\"styles.xml\"/></Relationships>";
    $zip->addFromString('[Content_Types].xml', $ct . '</Types>');
    $zip->addFromString('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>');
    $zip->addFromString('xl/workbook.xml', $wb . '</sheets></workbook>');
    $zip->addFromString('xl/_rels/workbook.xml.rels', $wbRels);
    $zip->addFromString('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
        . '<fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts>'
        . '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'
        . '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>'
        . '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'
        . '<cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>'
        . '</styleSheet>');
    $zip->close();
    $data = file_get_contents($tmp);
    unlink($tmp);
    return $data;
}
