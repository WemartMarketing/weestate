<?php
// Linha de comando (SSH da HostGator ou cron):
//   php _app/cli.php status       -> migrations aplicadas e pendentes
//   php _app/cli.php migrate      -> aplica as pendentes (com backup antes)
//   php _app/cli.php rollback [n] -> desfaz as n últimas migrations (padrão 1), com backup antes
//   php _app/cli.php backup       -> só faz o backup completo em _backups/
//   php _app/cli.php cron         -> tarefas agendadas (sincronização, avisos de vencimento e convites expirados)
declare(strict_types=1);
if (PHP_SAPI !== 'cli') { http_response_code(404); exit; }
require __DIR__ . '/bootstrap.php';
$cmd = $argv[1] ?? 'status';
$pdo = db();
switch ($cmd) {
    case 'status':
        foreach (all('SELECT version, applied_at, backup_file FROM schema_migrations ORDER BY version') as $r) echo "✓ {$r['version']}  {$r['applied_at']}  backup: {$r['backup_file']}\n";
        foreach (array_keys(pendingMigrations($pdo)) as $v) echo "… $v (pendente)\n";
        break;
    case 'migrate':
        $a = runMigrations($pdo);
        echo $a ? 'Aplicadas: ' . implode(', ', $a) . "\n" : "Nada pendente.\n";
        break;
    case 'rollback':
        $r = rollbackMigrations($pdo, (int)($argv[2] ?? 1));
        echo 'Desfeitas: ' . implode(', ', $r) . "\nATENÇÃO: o site aplica migrations pendentes na próxima visita. Para manter o rollback, volte também o código (git) para a versão anterior.\n";
        break;
    case 'backup':
        echo backupDatabase($pdo, 'manual') . "\n";
        break;
    case 'cron':
        $_GET['key'] = env('CRON_KEY') ?: env('INSTALL_KEY');
        try { route('GET', '/cron'); } catch (HttpError $e) { fwrite(STDERR, $e->getMessage() . "\n"); exit(1); }
        break;
    default:
        echo "Comandos: status | migrate | rollback [n] | backup | cron\n";
}
