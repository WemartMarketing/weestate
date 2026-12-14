<?php
// Ponto de entrada da API (o .htaccess encaminha /api/* para cá).
declare(strict_types=1);
require __DIR__ . '/_app/bootstrap.php';

header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: strict-origin-when-cross-origin');
header('X-Frame-Options: SAMEORIGIN');
header('Cache-Control: no-store');

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';
$path = preg_replace('#^.*?/api(?=/|$)#', '', $path, 1);
$path = '/' . trim($path, '/');

// Tarefas agendadas automáticas (uma vez por hora, depois de enviar a resposta).
if ($path !== '/cron') register_shutdown_function('autoScheduledTasks');

try {
    // Proteção CSRF: requisições que alteram dados precisam vir do próprio site.
    if (!in_array($method, ['GET', 'HEAD', 'OPTIONS'], true)) {
        $origin = $_SERVER['HTTP_ORIGIN'] ?? '';
        if ($origin !== '' && parse_url($origin, PHP_URL_HOST) . (parse_url($origin, PHP_URL_PORT) ? ':' . parse_url($origin, PHP_URL_PORT) : '') !== ($_SERVER['HTTP_HOST'] ?? '')) {
            fail(403, 'Origem inválida');
        }
        // Cabeçalho próprio: navegadores não o enviam em requisições de outros sites sem permissão (CORS), o que bloqueia CSRF.
        if (!str_starts_with($path, '/agent/') && ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? '') !== 'weestate') fail(403, 'Requisição inválida');
    }
    route($method, $path);
    fail(404, 'Rota não encontrada');
} catch (HttpError $e) {
    send(['error' => $e->getMessage()], $e->status);
} catch (Throwable $e) {
    error_log('[vitrine] ' . $e);
    send(['error' => 'Erro interno: ' . $e->getMessage()], 500);
}
