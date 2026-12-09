<?php
// Verificação do servidor e criação/redefinição do administrador.
// Acesso: https://SEU-SITE/instalar.php?chave=INSTALL_KEY (a chave está em _app/config.php e no ACESSO-HOSTGATOR.txt).
declare(strict_types=1);
header('Content-Type: text/html; charset=utf-8');
header('X-Robots-Tag: noindex');
header('Cache-Control: no-store');

$checks = [];
$checks[] = ['PHP 8.1 ou mais novo', PHP_VERSION_ID >= 80100, 'Versão atual: ' . PHP_VERSION . '. Ajuste em cPanel › Selecionar versão do PHP.'];
$checks[] = ['Extensão pdo_sqlite', extension_loaded('pdo_sqlite'), 'Ative em cPanel › Selecionar versão do PHP › Extensões.'];
$checks[] = ['Extensão zip (planilhas .xlsx)', class_exists('ZipArchive'), 'Ative "zip" nas extensões do PHP. Sem ela, só .csv funciona na importação.'];
$checks[] = ['Extensão mbstring', extension_loaded('mbstring'), 'Ative "mbstring" nas extensões do PHP.'];
$checks[] = ['Arquivo _app/config.php', is_file(__DIR__ . '/_app/config.php'), 'Envie o pacote completo gerado por "npm run hostgator".'];
$fatal = array_filter($checks, fn($c) => !$c[1] && !str_contains($c[0], 'zip'));

$ok = false; $msg = ''; $authorized = false;
if (!$fatal) {
    require __DIR__ . '/_app/bootstrap.php';
    $checks[] = ['Pasta _dados gravável', is_writable(DATA_DIR), 'Permissão 755 na pasta _dados.'];
    $checks[] = ['Pasta uploads gravável', is_writable(UPLOAD_DIR), 'Permissão 755 na pasta uploads.'];
    $authorized = hash_equals(INSTALL_KEY, (string)($_GET['chave'] ?? $_POST['chave'] ?? ''));
    if ($authorized && ($_SERVER['REQUEST_METHOD'] ?? '') === 'POST') {
        $name = trim((string)($_POST['name'] ?? '')); $email = trim((string)($_POST['email'] ?? '')); $pw = (string)($_POST['password'] ?? '');
        if (!$name || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($pw) < 8) $msg = 'Preencha nome, e-mail válido e senha com 8+ caracteres.';
        else {
            $u = one('SELECT id FROM users WHERE email = ?', [$email]);
            if ($u) q("UPDATE users SET name = ?, password_hash = ?, role = 'admin', active = 1 WHERE id = ?", [$name, hashPassword($pw), $u['id']]);
            else insert("INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, 'admin')", [$name, $email, hashPassword($pw)]);
            q('DELETE FROM sessions');
            audit(null, 'update', 'user', null, "Administrador $email definido pela página de instalação", null);
            $ok = true;
        }
    }
    $stats = one('SELECT (SELECT COUNT(*) FROM developments) devs, (SELECT COUNT(*) FROM media) media, (SELECT COUNT(*) FROM users) users');
}
$e = fn($s) => htmlspecialchars((string)$s, ENT_QUOTES, 'UTF-8');
?><!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Instalação · Vitrine</title>
<style>body{font:15px/1.5 system-ui,sans-serif;max-width:640px;margin:40px auto;padding:0 20px;color:#111}h1{font-size:22px}li{margin:6px 0}.ok{color:#0a7a3d}.no{color:#b42318}
input{display:block;width:100%;padding:9px 11px;margin:4px 0 12px;border:1px solid #ccc;border-radius:8px;font:inherit}button{padding:10px 16px;border:0;border-radius:8px;background:#111;color:#fff;font:inherit;cursor:pointer}
.box{padding:12px 14px;border-radius:10px;background:#f4f4f5;margin:16px 0}</style></head><body>
<h1>Vitrine de Empreendimentos · instalação</h1>
<ul><?php foreach ($checks as [$label, $pass, $hint]): ?><li class="<?= $pass ? 'ok' : 'no' ?>"><?= $pass ? '✓' : '✗' ?> <?= $e($label) ?><?= $pass ? '' : ' — ' . $e($hint) ?></li><?php endforeach; ?></ul>
<?php if (!$fatal): ?>
<div class="box">Banco: <?= (int)$stats['devs'] ?> empreendimentos, <?= (int)$stats['media'] ?> arquivos de mídia, <?= (int)$stats['users'] ?> usuários.</div>
<?php if (!$authorized): ?>
<p>Para criar ou redefinir o administrador, abra esta página com <code>?chave=</code> seguida da chave de instalação (está no arquivo <code>ACESSO-HOSTGATOR.txt</code> gerado no seu computador).</p>
<?php elseif ($ok): ?>
<div class="box ok">Administrador salvo. Entre em <a href="/admin">/admin</a>. Usuários criados no computador precisam de senha nova: redefina em Painel › Usuários.</div>
<?php else: ?>
<?php if ($msg): ?><p class="no"><?= $e($msg) ?></p><?php endif; ?>
<form method="post"><input type="hidden" name="chave" value="<?= $e($_GET['chave'] ?? $_POST['chave'] ?? '') ?>">
<label>Nome<input name="name" required></label><label>E-mail<input name="email" type="email" required></label>
<label>Senha (mín. 8 caracteres)<input name="password" type="password" minlength="8" required></label>
<button>Criar / redefinir administrador</button></form>
<?php endif; endif; ?>
</body></html>
