<?php
declare(strict_types=1);

if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'O site precisa de PHP 8.1 ou mais novo. Ajuste em cPanel › Selecionar versão do PHP. Versão atual: ' . PHP_VERSION]);
    exit;
}
require __DIR__ . '/env.php';
define('UPLOAD_DIR', dirname(__DIR__) . '/uploads');
define('AGENT_TOKEN', env('AGENT_TOKEN'));
define('INSTALL_KEY', env('INSTALL_KEY'));
date_default_timezone_set('America/Sao_Paulo');
foreach (['http', 'db', 'migrations', 'util', 'auth', 'tenancy', 'developments', 'xlsx', 'importer', 'agent', 'materials', 'sharepoint', 'routes', 'routes_saas'] as $f) require __DIR__ . "/$f.php";
define('MIGRATIONS_HASH', substr(sha1(implode(',', array_keys(migrationsList()))), 0, 12));
