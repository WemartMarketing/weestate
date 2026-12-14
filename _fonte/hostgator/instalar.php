<?php
// Verificação do servidor: PHP, extensões, .env e conexão com o banco MySQL.
// Com ?chave=INSTALL_KEY (do .env) também permite criar/redefinir um administrador.
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');

$checks = [];
$checks[] = ['PHP 8.1 ou mais novo', PHP_VERSION_ID >= 80100, 'Versão atual: ' . PHP_VERSION . '. Ajuste em cPanel › Selecionar versão do PHP.'];
$checks[] = ['Extensão pdo_mysql', extension_loaded('pdo_mysql'), 'Ative em cPanel › Selecionar versão do PHP › Extensões.'];
$checks[] = ['Extensão zip (planilhas .xlsx)', class_exists('ZipArchive'), 'Ative "zip" nas extensões do PHP. Sem ela, só .csv funciona na importação.'];
$checks[] = ['Extensão mbstring', extension_loaded('mbstring'), 'Ative "mbstring" nas extensões do PHP.'];
$checks[] = ['Arquivo .env na raiz do site', is_file(__DIR__ . '/.env'), 'O .env vem no repositório; confira se o git pull trouxe os arquivos ocultos.'];
$fatal = array_filter($checks, fn($c) => !$c[1] && !str_contains($c[0], 'zip'));

$dbError = null; $stats = null; $ok = false; $msg = ''; $authorized = false;
if (!$fatal) {
    require __DIR__ . '/_app/bootstrap.php';
    $checks[] = ['Pasta uploads gravável', is_writable(UPLOAD_DIR), 'Permissão 755 na pasta uploads.'];
    try {
        db();
        $stats = one('SELECT (SELECT COUNT(*) FROM developments) devs, (SELECT COUNT(*) FROM media) media, (SELECT COUNT(*) FROM users) users');
    } catch (Throwable $e) {
        $dbError = $e->getMessage();
    }
    $checks[] = ['Conexão com o banco ' . env('DB_NAME') . ' (usuário ' . env('DB_USER') . ')', $dbError === null, (string)$dbError];
    $authorized = INSTALL_KEY !== '' && hash_equals(INSTALL_KEY, (string)($_GET['chave'] ?? $_POST['chave'] ?? ''));
    $migMsg = '';
    if ($authorized && !$dbError && ($_POST['acao'] ?? '') === 'rollback' && ($_POST['confirmar'] ?? '') === 'DESFAZER') {
        try { $migMsg = 'Desfeita: ' . implode(', ', rollbackMigrations(db(), 1)) . '. Volte o código para a versão anterior (git) para que ela não seja reaplicada.'; }
        catch (Throwable $e) { $migMsg = 'Erro: ' . $e->getMessage(); }
    } elseif ($authorized && !$dbError && ($_POST['acao'] ?? '') === 'backup') {
        try { $migMsg = 'Backup salvo: ' . basename(backupDatabase(db(), 'manual')); } catch (Throwable $e) { $migMsg = 'Erro: ' . $e->getMessage(); }
    } elseif ($authorized && !$dbError && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $name = trim((string)($_POST['name'] ?? '')); $email = trim((string)($_POST['email'] ?? '')); $pw = (string)($_POST['password'] ?? '');
        if (!$name || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pw) < 8) $msg = 'Preencha nome, e-mail válido e senha com 8+ caracteres.';
        else {
            $u = one('SELECT id FROM users WHERE email = ?', [$email]);
            if ($u) q("UPDATE users SET name = ?, password_hash = ?, role = 'admin', platform_role = 'SUPER_ADMIN', active = 1 WHERE id = ?", [$name, hashPassword($pw), $u['id']]);
            else insert("INSERT INTO users (name, email, password_hash, role, platform_role) VALUES (?, ?, ?, 'admin', 'SUPER_ADMIN')", [$name, $email, hashPassword($pw)]);
            audit(null, 'update', 'user', null, "Administrador $email definido pela página de instalação", null);
            $ok = true;
        }
    }
}
$e = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Verificação · Vitrine</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:680px;margin:40px auto;padding:0 20px;color:#111}h1{font-size:22px}li{margin:6px 0}.ok{color:#0a7a3d}.no{color:#b42318}
input{display:block;width:100%;padding:9px 11px;margin:4px 0 12px;border:1px solid #ccc;border-radius:8px;font:inherit}button{padding:10px 16px;border:0;border-radius:8px;background:#111;color:#fff;font:inherit;cursor:pointer}
.box{padding:12px 14px;border-radius:10px;background:#f4f4f5;margin:16px 0}</style></head><body>
<h1>Vitrine · verificação do servidor</h1>
<ul><?php foreach ($checks as [$label, $pass, $hint]): ?><li class="<?= $pass ? 'ok' : 'no' ?>"><?= $pass ? '✓' : '✗' ?> <?= $e($label) ?><?= $pass ? '' : ' — ' . $e($hint) ?></li><?php endforeach; ?></ul>
<?php if ($stats): ?>
<div class="box">Banco: <?= (int)$stats['devs'] ?> empreendimentos, <?= (int)$stats['media'] ?> arquivos de mídia, <?= (int)$stats['users'] ?> usuários.
<?php if (!(int)$stats['devs']): ?><br>Banco vazio: importe <code>_sql/weestate.sql</code> no phpMyAdmin.<?php endif; ?></div>
<?php endif; ?>
<?php if ($authorized && !$dbError): ?>
<?php if ($ok): ?><div class="box ok">Administrador salvo. Entre em <a href="/admin">/admin</a>.</div>
<?php else: ?><?php if ($msg): ?><p class="no"><?= $e($msg) ?></p><?php endif; ?>
<form method="post"><input type="hidden" name="chave" value="<?= $e($_GET['chave'] ?? $_POST['chave'] ?? '') ?>">
<label>Nome<input name="name" required></label><label>E-mail<input name="email" type="email" required></label>
<label>Senha (mín. 8 caracteres)<input name="password" type="password" minlength="8" required></label>
<button>Criar / redefinir administrador</button></form>
<?php endif; endif; ?>
<?php if ($authorized && !$dbError): ?>
<h2 style="font-size:18px;margin-top:32px">Banco de dados (migrations)</h2>
<?php if ($migMsg): ?><div class="box"><?= $e($migMsg) ?></div><?php endif; ?>
<ul><?php foreach (all('SELECT version, applied_at, backup_file FROM schema_migrations ORDER BY version') as $r): ?><li class="ok">✓ <?= $e($r['version']) ?> — <?= $e($r['applied_at']) ?> (backup <?= $e($r['backup_file']) ?>)</li><?php endforeach; ?></ul>
<p>Backups ficam em <code>_backups/</code> (bloqueada para a web; baixe pelo Gerenciador de Arquivos do cPanel e restaure no phpMyAdmin se precisar).</p>
<form method="post" style="display:inline"><input type="hidden" name="chave" value="<?= $e($_GET['chave'] ?? $_POST['chave'] ?? '') ?>"><input type="hidden" name="acao" value="backup"><button>Fazer backup agora</button></form>
<form method="post" style="margin-top:16px"><input type="hidden" name="chave" value="<?= $e($_GET['chave'] ?? $_POST['chave'] ?? '') ?>"><input type="hidden" name="acao" value="rollback">
<label>Desfazer a última migration — digite DESFAZER para confirmar<input name="confirmar" autocomplete="off"></label><button style="background:#b42318">Desfazer última migration</button></form>
<?php endif; ?>
</body></html>
