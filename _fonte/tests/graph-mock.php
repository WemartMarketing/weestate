<?php
// Servidor falso do Microsoft Graph, só para testes locais da sincronização (php -S 127.0.0.1:8098 tests/graph-mock.php).
// Estado em /tmp/graph-mock-rev: mudar o número simula a alteração de um arquivo no SharePoint.
$path = rawurldecode(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH));
$rev = (int)@file_get_contents('/tmp/graph-mock-rev') ?: 1;
header('Content-Type: application/json');
$auth = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
if (preg_match('#^/login/[^/]+/oauth2/v2.0/token$#', $path)) {
    if (($_POST['client_secret'] ?? '') !== 'segredo-teste') { http_response_code(401); echo json_encode(['error' => 'invalid_client', 'error_description' => 'segredo inválido']); exit; }
    echo json_encode(['access_token' => 'tok', 'expires_in' => 3600]); exit;
}
if ($auth !== 'Bearer tok') { http_response_code(401); echo json_encode(['error' => ['message' => 'sem token']]); exit; }
$folder = 'Vivaz - Materiais de Vendas';
$files = [
    'Empreendimento Exemplo' => [['id' => 'f1', 'name' => 'Tabela de Precos Dezembro.pdf', 'cTag' => "c1-$rev"], ['id' => 'f2', 'name' => 'Book Digital.pdf', 'cTag' => 'c2']],
];
switch (true) {
    case $path === '/v1.0/sites/empresa.sharepoint.com:/sites/MktTeste': echo json_encode(['id' => 'site1', 'displayName' => 'Mkt Teste']); break;
    case $path === '/v1.0/sites/site1/drives': echo json_encode(['value' => [['id' => 'drv', 'name' => 'Documentos Partilhados']]]); break;
    case $path === "/v1.0/drives/drv/root:/$folder:/children":
        echo json_encode(['value' => array_map(fn($f) => ['id' => md5($f), 'name' => $f, 'folder' => ['childCount' => 2]], array_keys($files))]); break;
    case str_starts_with($path, "/v1.0/drives/drv/root:/$folder/") && str_ends_with($path, ':/children'):
        $sub = substr($path, strlen("/v1.0/drives/drv/root:/$folder/"), -strlen(':/children'));
        echo json_encode(['value' => array_map(fn($f) => $f + ['file' => ['mimeType' => 'application/pdf'], 'size' => 20], $files[$sub] ?? [])]); break;
    case preg_match('#^/v1.0/drives/drv/items/(f\d)/content$#', $path, $m):
        header('Content-Type: application/pdf');
        echo "%PDF-1.4 {$m[1]} rev " . ($m[1] === 'f1' ? $rev : 1); break;
    default: http_response_code(404); echo json_encode(['error' => ['message' => "rota $path"]]);
}
