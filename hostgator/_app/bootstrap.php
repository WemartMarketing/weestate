<?php
declare(strict_types=1);

if (PHP_VERSION_ID < 80100) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'A vitrine precisa de PHP 8.1 ou mais novo. Ajuste em cPanel › Selecionar versão do PHP. Versão atual: ' . PHP_VERSION]);
    exit;
}
if (!is_file(__DIR__ . '/config.php')) {
    http_response_code(500);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode(['error' => 'Arquivo _app/config.php ausente. Gere o pacote com "npm run hostgator".']);
    exit;
}
require __DIR__ . '/config.php';
date_default_timezone_set('America/Sao_Paulo');
foreach (['http', 'db', 'util', 'auth', 'developments', 'xlsx', 'importer', 'agent', 'routes'] as $f) require __DIR__ . "/$f.php";
