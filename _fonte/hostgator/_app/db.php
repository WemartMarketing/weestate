<?php
// Banco MySQL (o mesmo criado no cPanel › Bancos de dados MySQL). Credenciais no arquivo .env da raiz do site.
// As tabelas são criadas automaticamente na primeira requisição; os dados iniciais vêm de _sql/weestate.sql (phpMyAdmin).
declare(strict_types=1);

function db(): PDO
{
    static $pdo = null;
    if ($pdo) return $pdo;
    $dsn = 'mysql:host=' . env('DB_HOST', 'localhost') . ';port=' . env('DB_PORT', '3306') . ';dbname=' . env('DB_NAME') . ';charset=utf8mb4';
    try {
        $pdo = new PDO($dsn, env('DB_USER'), env('DB_PASS'), [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_STRINGIFY_FETCHES => false,
        ]);
    } catch (PDOException $e) {
        throw new RuntimeException('Não foi possível conectar ao banco "' . env('DB_NAME') . '" com o usuário "' . env('DB_USER') . '". Confira DB_NAME, DB_USER e DB_PASS no .env e se o usuário foi adicionado ao banco com todos os privilégios no cPanel. (' . $e->getMessage() . ')');
    }
    // Horários gravados em UTC (o site converte para o fuso de São Paulo) e modo tolerante, como na versão original.
    $pdo->exec("SET time_zone = '+00:00', SESSION sql_mode = 'NO_ENGINE_SUBSTITUTION'");
    migrate($pdo);
    ensureConfigAdmin($pdo);
    ensureAppKeys($pdo);
    return $pdo;
}

/**
 * Gera APP_KEY e CRON_KEY aleatórias e grava no .env do servidor na primeira vez (ninguém precisa editar o arquivo).
 * A APP_KEY só é criada se ainda não houver segredo cifrado com a chave provisória, para não invalidar nada.
 */
function ensureAppKeys(PDO $pdo): void
{
    if (env('CRON_KEY') === '') envAppend('CRON_KEY', bin2hex(random_bytes(24)));
    if (env('APP_KEY') !== '') return;
    foreach (['invitations' => 'token_enc', 'integrations' => 'secret_enc'] as $t => $c) {
        try {
            if ($pdo->query("SELECT 1 FROM `$t` WHERE `$c` IS NOT NULL LIMIT 1")->fetchColumn()) return;
        } catch (PDOException) { /* tabela ainda não existe */ }
    }
    envAppend('APP_KEY', bin2hex(random_bytes(32)));
}

/** Executa com parâmetros tipados. */
function q(string $sql, array $args = []): PDOStatement
{
    $st = db()->prepare($sql);
    $i = 1;
    foreach ($args as $v) {
        if ($v === null) $st->bindValue($i++, null, PDO::PARAM_NULL);
        elseif (is_bool($v)) $st->bindValue($i++, $v ? 1 : 0, PDO::PARAM_INT);
        elseif (is_int($v)) $st->bindValue($i++, $v, PDO::PARAM_INT);
        else $st->bindValue($i++, (string)$v, PDO::PARAM_STR);
    }
    $st->execute();
    return $st;
}
function one(string $sql, array $args = []): ?array { $r = q($sql, $args)->fetch(); return $r === false ? null : $r; }
function all(string $sql, array $args = []): array { return q($sql, $args)->fetchAll(); }
function insert(string $sql, array $args = []): int { q($sql, $args); return (int)db()->lastInsertId(); }

function tx(callable $fn)
{
    $pdo = db();
    $pdo->beginTransaction();
    try { $r = $fn(); $pdo->commit(); return $r; }
    catch (Throwable $e) { if ($pdo->inTransaction()) $pdo->rollBack(); throw $e; }
}

function getSetting(string $key): ?string
{
    $r = one('SELECT `value` FROM settings WHERE `key` = ?', [$key]);
    return $r['value'] ?? null;
}
function setSetting(string $key, ?string $value): void
{
    q('INSERT INTO settings (`key`, `value`) VALUES (?, ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)', [$key, $value]);
}
function nowIso(): string { return gmdate('Y-m-d\TH:i:s\Z'); }

/** Estrutura do banco: _sql/schema.sql (o mesmo arquivo usado para gerar o _sql/weestate.sql). */
function schemaSql(): array
{
    $sql = (string)file_get_contents(dirname(__DIR__) . '/_sql/schema.sql');
    $sql = preg_replace('/^--.*$/m', '', $sql);
    return array_values(array_filter(array_map('trim', explode(";\n", $sql))));
}

function migrate(PDO $pdo): void
{
    $have = $pdo->query("SHOW TABLES LIKE 'login_attempts'")->fetchColumn();
    if (!$have) foreach (schemaSql() as $sql) $pdo->exec($sql);
    // Migrations multi-tenant (_app/migrations.php): versionadas, com backup automático e rollback.
    static $checked = false;
    if ($checked) return;
    $checked = true;
    $flag = dirname(__DIR__) . '/_backups/.migrated-' . MIGRATIONS_HASH . '-b1';
    if (is_file($flag)) return;
    // Cadastro de corretores com aprovação (colunas da base, adicionadas depois da instalação original).
    $cols = ['phone' => 'VARCHAR(40) NULL', 'creci' => 'VARCHAR(40) NULL', 'agency' => 'VARCHAR(160) NULL',
        'status' => "VARCHAR(20) NOT NULL DEFAULT 'ativo'", 'reviewed_at' => 'DATETIME NULL', 'reviewed_by' => 'INT NULL'];
    foreach ($cols as $c => $def) if (!$pdo->query("SHOW COLUMNS FROM users LIKE '$c'")->fetchColumn()) $pdo->exec("ALTER TABLE users ADD COLUMN `$c` $def");
    if (!$pdo->query("SHOW INDEX FROM users WHERE Key_name = 'idx_users_status'")->fetchColumn()) $pdo->exec('ALTER TABLE users ADD INDEX idx_users_status (status)');
    runMigrations($pdo);
    if (!pendingMigrations($pdo)) @touch($flag);
}

/** Cria (ou redefine) o administrador do .env. Roda uma vez por combinação e-mail/senha. */
function ensureConfigAdmin(PDO $pdo): void
{
    $email = env('ADMIN_EMAIL'); $pass = env('ADMIN_PASSWORD');
    if (!$email || strlen($pass) < 8) return;
    $mark = hash('sha256', $email . "\0" . $pass);
    $st = $pdo->prepare("SELECT `value` FROM settings WHERE `key` = 'config_admin'");
    $st->execute();
    if ($st->fetchColumn() === $mark) return;
    $hash = password_hash($pass, PASSWORD_DEFAULT);
    $u = $pdo->prepare('SELECT id FROM users WHERE email = ?');
    $u->execute([$email]);
    $id = $u->fetchColumn();
    if ($id) $pdo->prepare("UPDATE users SET password_hash = ?, role = 'admin', platform_role = 'SUPER_ADMIN', active = 1 WHERE id = ?")->execute([$hash, $id]);
    else $pdo->prepare("INSERT INTO users (name, email, password_hash, role, platform_role) VALUES (?, ?, ?, 'admin', 'SUPER_ADMIN')")->execute([env('ADMIN_NAME', 'Administrador'), $email, $hash]);
    $pdo->prepare("INSERT INTO settings (`key`, `value`) VALUES ('config_admin', ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)")->execute([$mark]);
}
