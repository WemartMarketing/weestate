<?php
// Migrations versionadas da plataforma multi-tenant.
// - Cada migration tem "up" e "down" (rollback) e é registrada em schema_migrations.
// - Antes de aplicar migrations pendentes, o banco inteiro é salvo em _backups/ (fora do acesso web).
// - Aplicação automática na primeira requisição após o deploy, com trava (GET_LOCK) contra execução dupla.
// - Rollback manual: php _app/cli.php rollback  (ou instalar.php?chave=INSTALL_KEY&acao=rollback).
// Nenhuma migration apaga dados existentes: só cria tabelas/colunas e vincula o catálogo atual à Plano&Plano.
declare(strict_types=1);

function backupDir(): string { return dirname(__DIR__) . '/_backups'; }

function columnExists(PDO $pdo, string $table, string $col): bool
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?');
    $st->execute([$table, $col]);
    return (bool)$st->fetchColumn();
}
function indexExists(PDO $pdo, string $table, string $idx): bool
{
    $st = $pdo->prepare('SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?');
    $st->execute([$table, $idx]);
    return (bool)$st->fetchColumn();
}
function addColumns(PDO $pdo, string $table, array $cols): void
{
    foreach ($cols as $name => $def) if (!columnExists($pdo, $table, $name)) $pdo->exec("ALTER TABLE `$table` ADD COLUMN `$name` $def");
}
function dropColumns(PDO $pdo, string $table, array $cols): void
{
    foreach ($cols as $name) if (columnExists($pdo, $table, $name)) $pdo->exec("ALTER TABLE `$table` DROP COLUMN `$name`");
}
function fkExists(PDO $pdo, string $table, string $fk): bool
{
    $st = $pdo->prepare("SELECT COUNT(*) FROM information_schema.TABLE_CONSTRAINTS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND CONSTRAINT_NAME = ? AND CONSTRAINT_TYPE = 'FOREIGN KEY'");
    $st->execute([$table, $fk]);
    return (bool)$st->fetchColumn();
}
function dropForeignKey(PDO $pdo, string $table, string $fk): void
{
    if (fkExists($pdo, $table, $fk)) $pdo->exec("ALTER TABLE `$table` DROP FOREIGN KEY `$fk`");
}

const T_OPTS = 'ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci';

/** Lista de migrations: versão => [descrição, up(PDO), down(PDO)]. Nunca altere uma migration já publicada; crie outra. */
function migrationsList(): array
{
    return [
        '2026_12_14_001_multitenant' => [
            'Estrutura multi-tenant: construtoras, organizações, equipes, vínculos, convites, planos, assinaturas',
            function (PDO $pdo) {
                $T = T_OPTS;
                $pdo->exec("CREATE TABLE IF NOT EXISTS developers (
                    id INT AUTO_INCREMENT PRIMARY KEY, slug VARCHAR(80) NOT NULL UNIQUE, name VARCHAR(191) NOT NULL, legal_name VARCHAR(255) NULL,
                    cnpj VARCHAR(20) NULL, logo_url VARCHAR(1000) NULL, color_primary VARCHAR(9) NULL, color_secondary VARCHAR(9) NULL,
                    website VARCHAR(500) NULL, description TEXT NULL, regions TEXT NULL, contact_name VARCHAR(191) NULL, contact_email VARCHAR(191) NULL,
                    contact_phone VARCHAR(40) NULL, status VARCHAR(20) NOT NULL DEFAULT 'active', public_catalog TINYINT NOT NULL DEFAULT 0,
                    signup_message TEXT NULL, materials_source VARCHAR(1000) NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS subscription_plans (
                    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(191) NOT NULL, price_monthly DECIMAL(12,2) NULL, price_yearly DECIMAL(12,2) NULL,
                    max_brokers INT NULL, max_managers INT NULL, max_teams INT NULL, all_developers TINYINT NOT NULL DEFAULT 1, developer_ids TEXT NULL,
                    features TEXT NULL, trial_days INT NOT NULL DEFAULT 0, rules TEXT NULL, status VARCHAR(20) NOT NULL DEFAULT 'active',
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS organizations (
                    id INT AUTO_INCREMENT PRIMARY KEY, name VARCHAR(191) NOT NULL, developer_id INT NULL, responsible_name VARCHAR(191) NULL,
                    document VARCHAR(20) NULL, email VARCHAR(191) NULL, whatsapp VARCHAR(40) NULL, plan_id INT NULL,
                    max_users INT NULL, max_teams INT NULL, contracted_at DATE NULL, expires_at DATE NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'active', notes TEXT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_org_dev (developer_id), INDEX idx_org_status (status),
                    CONSTRAINT fk_org_dev FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE SET NULL,
                    CONSTRAINT fk_org_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE SET NULL
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS organization_developers (
                    organization_id INT NOT NULL, developer_id INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (organization_id, developer_id), INDEX idx_orgdev_dev (developer_id),
                    CONSTRAINT fk_orgdev_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_orgdev_dev FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS subscriptions (
                    id INT AUTO_INCREMENT PRIMARY KEY, organization_id INT NOT NULL, plan_id INT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'pending', billing_cycle VARCHAR(10) NOT NULL DEFAULT 'monthly', amount DECIMAL(12,2) NULL,
                    started_at DATE NULL, current_period_end DATE NULL, trial_ends_at DATE NULL, canceled_at DATETIME NULL,
                    gateway VARCHAR(40) NULL, gateway_ref VARCHAR(191) NULL, notes TEXT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_sub_org (organization_id), INDEX idx_sub_status (status),
                    CONSTRAINT fk_sub_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_sub_plan FOREIGN KEY (plan_id) REFERENCES subscription_plans(id) ON DELETE SET NULL
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS teams (
                    id INT AUTO_INCREMENT PRIMARY KEY, organization_id INT NOT NULL, name VARCHAR(191) NOT NULL, manager_user_id INT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'active', created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_team_org (organization_id),
                    CONSTRAINT fk_team_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_team_mgr FOREIGN KEY (manager_user_id) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                addColumns($pdo, 'users', [
                    'platform_role' => 'VARCHAR(30) NULL',
                    'phone' => 'VARCHAR(40) NULL',
                    'creci' => 'VARCHAR(40) NULL',
                    'terms_accepted_at' => 'DATETIME NULL',
                    'privacy_accepted_at' => 'DATETIME NULL',
                    'last_login_at' => 'DATETIME NULL',
                    'deleted_at' => 'DATETIME NULL',
                ]);
                // Papéis antigos do painel viram papéis da plataforma (a coluna role é mantida para rollback).
                $pdo->exec("UPDATE users SET platform_role = CASE role WHEN 'admin' THEN 'SUPER_ADMIN' WHEN 'editor' THEN 'PLATFORM_OPERATOR' WHEN 'leitor' THEN 'PLATFORM_VIEWER' ELSE NULL END WHERE platform_role IS NULL");
                $pdo->exec("CREATE TABLE IF NOT EXISTS invitations (
                    id INT AUTO_INCREMENT PRIMARY KEY, token_hash CHAR(64) NOT NULL UNIQUE, token_enc TEXT NOT NULL,
                    organization_id INT NOT NULL, team_id INT NULL, developer_id INT NOT NULL, created_by INT NULL,
                    role VARCHAR(30) NOT NULL DEFAULT 'BROKER', label VARCHAR(191) NULL, welcome_message TEXT NULL,
                    auto_approve TINYINT NOT NULL DEFAULT 0, max_uses INT NULL, uses INT NOT NULL DEFAULT 0,
                    expires_at DATETIME NULL, revoked_at DATETIME NULL, expired_notified TINYINT NOT NULL DEFAULT 0,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_inv_org (organization_id),
                    CONSTRAINT fk_inv_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_inv_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
                    CONSTRAINT fk_inv_dev FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE,
                    CONSTRAINT fk_inv_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                // Vínculo usuário ↔ construtora/organização/equipe com papel. Um usuário pode ter vários (sem contas duplicadas).
                $pdo->exec("CREATE TABLE IF NOT EXISTS memberships (
                    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, role VARCHAR(30) NOT NULL,
                    developer_id INT NULL, organization_id INT NULL, team_id INT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'pending', invitation_id INT NULL,
                    approved_by INT NULL, approved_at DATETIME NULL, status_reason VARCHAR(500) NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_membership (user_id, role, developer_id, organization_id, team_id),
                    INDEX idx_mem_org (organization_id, status), INDEX idx_mem_team (team_id), INDEX idx_mem_dev (developer_id),
                    CONSTRAINT fk_mem_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    CONSTRAINT fk_mem_dev FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE,
                    CONSTRAINT fk_mem_org FOREIGN KEY (organization_id) REFERENCES organizations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_mem_team FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE SET NULL,
                    CONSTRAINT fk_mem_inv FOREIGN KEY (invitation_id) REFERENCES invitations(id) ON DELETE SET NULL,
                    CONSTRAINT fk_mem_appr FOREIGN KEY (approved_by) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                // Catálogo: cada empreendimento pertence a uma construtora (catálogo central, sem cópias por gerente).
                addColumns($pdo, 'developments', [
                    'developer_id' => 'INT NULL',
                    'state' => 'VARCHAR(2) NULL',
                    'price_max' => 'DOUBLE NULL',
                    'suites_label' => 'VARCHAR(100) NULL',
                    'bathrooms_label' => 'VARCHAR(100) NULL',
                    'towers' => 'INT NULL',
                    'total_units' => 'INT NULL',
                    'construction_stage' => 'VARCHAR(60) NULL',
                    'housing_program' => 'VARCHAR(100) NULL',
                    'differentials' => 'TEXT NULL',
                    'leisure' => 'TEXT NULL',
                    'video_url' => 'VARCHAR(1000) NULL',
                    'tour_url' => 'VARCHAR(1000) NULL',
                    'featured' => 'TINYINT NOT NULL DEFAULT 0',
                ]);
                if (!indexExists($pdo, 'developments', 'idx_dev_developer')) $pdo->exec('ALTER TABLE developments ADD INDEX idx_dev_developer (developer_id)');
                if (!fkExists($pdo, 'developments', 'fk_dev_developer')) $pdo->exec('ALTER TABLE developments ADD CONSTRAINT fk_dev_developer FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE RESTRICT');
                // Sessões: modo suporte auditado (quem está acessando em nome de outro usuário).
                addColumns($pdo, 'sessions', ['impersonator_id' => 'INT NULL', 'created_at' => 'DATETIME NULL', 'ip' => 'VARCHAR(64) NULL']);
                // Auditoria: contexto do tenant e IP.
                addColumns($pdo, 'audit_log', ['developer_id' => 'INT NULL', 'organization_id' => 'INT NULL', 'ip' => 'VARCHAR(64) NULL', 'impersonator_id' => 'INT NULL']);
                if (!indexExists($pdo, 'audit_log', 'idx_audit_org')) $pdo->exec('ALTER TABLE audit_log ADD INDEX idx_audit_org (organization_id, created_at)');
                // Limite de tentativas genérico (login, cadastro por convite, downloads...).
                $pdo->exec('ALTER TABLE login_attempts MODIFY ip VARCHAR(191) NOT NULL');
            },
            function (PDO $pdo) {
                dropForeignKey($pdo, 'developments', 'fk_dev_developer');
                dropColumns($pdo, 'developments', ['developer_id', 'state', 'price_max', 'suites_label', 'bathrooms_label', 'towers', 'total_units',
                    'construction_stage', 'housing_program', 'differentials', 'leisure', 'video_url', 'tour_url', 'featured']);
                if (indexExists($pdo, 'developments', 'idx_dev_developer')) $pdo->exec('ALTER TABLE developments DROP INDEX idx_dev_developer');
                foreach (['memberships', 'invitations', 'teams', 'subscriptions', 'organization_developers', 'organizations', 'subscription_plans', 'developers'] as $t) $pdo->exec("DROP TABLE IF EXISTS `$t`");
                dropColumns($pdo, 'users', ['platform_role', 'phone', 'creci', 'terms_accepted_at', 'privacy_accepted_at', 'last_login_at', 'deleted_at']);
                dropColumns($pdo, 'sessions', ['impersonator_id', 'created_at', 'ip']);
                if (indexExists($pdo, 'audit_log', 'idx_audit_org')) $pdo->exec('ALTER TABLE audit_log DROP INDEX idx_audit_org');
                dropColumns($pdo, 'audit_log', ['developer_id', 'organization_id', 'ip', 'impersonator_id']);
            },
        ],
        '2026_12_14_002_materials_integrations' => [
            'Central de materiais (versões, extrações), favoritos, notificações, integrações e registros de acesso',
            function (PDO $pdo) {
                $T = T_OPTS;
                $pdo->exec("CREATE TABLE IF NOT EXISTS materials (
                    id INT AUTO_INCREMENT PRIMARY KEY, developer_id INT NOT NULL, development_id INT NULL, category VARCHAR(40) NOT NULL,
                    title VARCHAR(500) NOT NULL, description TEXT NULL, status VARCHAR(20) NOT NULL DEFAULT 'draft',
                    current_version_id INT NULL, source VARCHAR(20) NOT NULL DEFAULT 'manual', integration_id INT NULL,
                    downloads INT NOT NULL DEFAULT 0, created_by INT NULL, published_at DATETIME NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_mat_dev (developer_id, status), INDEX idx_mat_devt (development_id), INDEX idx_mat_cat (category),
                    CONSTRAINT fk_mat_developer FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE,
                    CONSTRAINT fk_mat_development FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE SET NULL,
                    CONSTRAINT fk_mat_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS material_versions (
                    id INT AUTO_INCREMENT PRIMARY KEY, material_id INT NOT NULL, version INT NOT NULL,
                    storage_path VARCHAR(500) NULL, external_url VARCHAR(1000) NULL, original_name VARCHAR(500) NULL,
                    mime VARCHAR(120) NULL, size BIGINT NULL, sha256 CHAR(64) NULL, notes TEXT NULL, created_by INT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE KEY uq_mat_version (material_id, version), INDEX idx_matv_sha (sha256),
                    CONSTRAINT fk_matv_mat FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE CASCADE,
                    CONSTRAINT fk_matv_user FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                // Dados extraídos automaticamente de PDFs/planilhas: sempre aguardam validação humana antes de publicar.
                $pdo->exec("CREATE TABLE IF NOT EXISTS material_extractions (
                    id INT AUTO_INCREMENT PRIMARY KEY, material_version_id INT NOT NULL, extractor VARCHAR(60) NOT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'pending_review', payload MEDIUMTEXT NULL, error TEXT NULL,
                    reviewed_by INT NULL, reviewed_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_ext_status (status),
                    CONSTRAINT fk_ext_ver FOREIGN KEY (material_version_id) REFERENCES material_versions(id) ON DELETE CASCADE,
                    CONSTRAINT fk_ext_user FOREIGN KEY (reviewed_by) REFERENCES users(id) ON DELETE SET NULL
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS favorites (
                    user_id INT NOT NULL, development_id INT NOT NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (user_id, development_id),
                    CONSTRAINT fk_fav_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
                    CONSTRAINT fk_fav_dev FOREIGN KEY (development_id) REFERENCES developments(id) ON DELETE CASCADE
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS notifications (
                    id INT AUTO_INCREMENT PRIMARY KEY, user_id INT NOT NULL, type VARCHAR(40) NOT NULL, title VARCHAR(500) NOT NULL,
                    body TEXT NULL, link VARCHAR(500) NULL, developer_id INT NULL, organization_id INT NULL,
                    read_at DATETIME NULL, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_notif_user (user_id, read_at, id),
                    CONSTRAINT fk_notif_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS integrations (
                    id INT AUTO_INCREMENT PRIMARY KEY, developer_id INT NOT NULL, provider VARCHAR(30) NOT NULL, name VARCHAR(191) NOT NULL,
                    config TEXT NULL, secret_enc TEXT NULL, status VARCHAR(20) NOT NULL DEFAULT 'draft', auto_sync TINYINT NOT NULL DEFAULT 0,
                    last_sync_at DATETIME NULL, last_status VARCHAR(20) NULL, last_error TEXT NULL, created_by INT NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT fk_int_dev FOREIGN KEY (developer_id) REFERENCES developers(id) ON DELETE CASCADE
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS integration_items (
                    id INT AUTO_INCREMENT PRIMARY KEY, integration_id INT NOT NULL, external_id VARCHAR(191) NOT NULL, path VARCHAR(1000) NULL,
                    etag VARCHAR(191) NULL, sha256 CHAR(64) NULL, material_id INT NULL, last_seen_at DATETIME NULL,
                    UNIQUE KEY uq_int_item (integration_id, external_id),
                    CONSTRAINT fk_item_int FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE,
                    CONSTRAINT fk_item_mat FOREIGN KEY (material_id) REFERENCES materials(id) ON DELETE SET NULL
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS integration_sync_logs (
                    id INT AUTO_INCREMENT PRIMARY KEY, integration_id INT NOT NULL, trigger_type VARCHAR(20) NOT NULL DEFAULT 'manual',
                    started_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, finished_at DATETIME NULL, status VARCHAR(20) NOT NULL DEFAULT 'running',
                    stats TEXT NULL, error TEXT NULL, INDEX idx_isl_int (integration_id, id),
                    CONSTRAINT fk_isl_int FOREIGN KEY (integration_id) REFERENCES integrations(id) ON DELETE CASCADE
                    ) $T");
                $pdo->exec("CREATE TABLE IF NOT EXISTS access_logs (
                    id BIGINT AUTO_INCREMENT PRIMARY KEY, user_id INT NULL, organization_id INT NULL, developer_id INT NULL,
                    action VARCHAR(30) NOT NULL, entity VARCHAR(30) NULL, entity_id INT NULL, ip VARCHAR(64) NULL,
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    INDEX idx_acc_user (user_id, created_at), INDEX idx_acc_action (action, created_at), INDEX idx_acc_org (organization_id, created_at),
                    INDEX idx_acc_entity (entity, entity_id)
                    ) $T");
            },
            function (PDO $pdo) {
                foreach (['access_logs', 'integration_sync_logs', 'integration_items', 'integrations', 'notifications', 'favorites', 'material_extractions', 'material_versions', 'materials'] as $t) $pdo->exec("DROP TABLE IF EXISTS `$t`");
            },
        ],
        '2026_12_14_003_seed_tenants' => [
            'Cadastra Plano&Plano (catálogo atual, público) e Vivaz (privado, materiais via SharePoint) e vincula o catálogo existente',
            function (PDO $pdo) {
                $pdo->exec("INSERT IGNORE INTO developers (slug, name, status, public_catalog, regions, description) VALUES
                    ('planoeplano', 'Plano&Plano', 'active', 1, 'Grande São Paulo', 'Catálogo sincronizado com o Tabelão Online.')");
                $pdo->exec("INSERT IGNORE INTO developers (slug, name, status, public_catalog, regions, materials_source) VALUES
                    ('vivaz', 'Vivaz', 'active', 0, 'Grande São Paulo',
                     'https://cyrela.sharepoint.com/sites/MktVivazSP/Documentos%20Partilhados/Forms/AllItems.aspx?id=%2Fsites%2FMktVivazSP%2FDocumentos%20Partilhados%2FVivaz%20%2D%20Materiais%20de%20Vendas')");
                $pp = (int)$pdo->query("SELECT id FROM developers WHERE slug = 'planoeplano'")->fetchColumn();
                // Todo o catálogo existente (Tabelão Online) é da Plano&Plano. Nenhum dado do empreendimento é alterado além do vínculo.
                $pdo->prepare('UPDATE developments SET developer_id = ? WHERE developer_id IS NULL')->execute([$pp]);
                $pdo->prepare("INSERT INTO settings (`key`, `value`) VALUES ('default_developer_id', ?) ON DUPLICATE KEY UPDATE `value` = VALUES(`value`)")->execute([(string)$pp]);
            },
            function (PDO $pdo) {
                $pdo->exec("UPDATE developments SET developer_id = NULL");
                $pdo->exec("DELETE FROM developers WHERE slug IN ('planoeplano', 'vivaz') AND id NOT IN (SELECT developer_id FROM organizations WHERE developer_id IS NOT NULL)");
                $pdo->exec("DELETE FROM settings WHERE `key` = 'default_developer_id'");
            },
        ],
    ];
}

function ensureMigrationsTable(PDO $pdo): void
{
    $pdo->exec('CREATE TABLE IF NOT EXISTS schema_migrations (version VARCHAR(100) PRIMARY KEY, description VARCHAR(500) NULL, backup_file VARCHAR(500) NULL, applied_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP) ' . T_OPTS);
}

function pendingMigrations(PDO $pdo): array
{
    ensureMigrationsTable($pdo);
    $done = array_flip($pdo->query('SELECT version FROM schema_migrations')->fetchAll(PDO::FETCH_COLUMN));
    return array_diff_key(migrationsList(), $done);
}

/** Aplica as migrations pendentes (com backup completo antes). Retorna as versões aplicadas. */
function runMigrations(PDO $pdo): array
{
    $pending = pendingMigrations($pdo);
    if (!$pending) return [];
    if (!$pdo->query("SELECT GET_LOCK('weestate_migrate', 30)")->fetchColumn()) throw new RuntimeException('Outra atualização do banco está em andamento. Tente de novo em instantes.');
    try {
        $pending = pendingMigrations($pdo);
        if (!$pending) return [];
        $backup = backupDatabase($pdo, 'antes-' . array_key_first($pending));
        $applied = [];
        foreach ($pending as $version => [$desc, $up]) {
            $up($pdo);
            $pdo->prepare('INSERT INTO schema_migrations (version, description, backup_file) VALUES (?, ?, ?)')->execute([$version, $desc, basename($backup)]);
            $applied[] = $version;
        }
        return $applied;
    } finally {
        $pdo->query("SELECT RELEASE_LOCK('weestate_migrate')");
    }
}

/** Desfaz a última migration aplicada (ou até $target, exclusivo). Faz backup antes. */
function rollbackMigrations(PDO $pdo, int $steps = 1): array
{
    ensureMigrationsTable($pdo);
    $list = migrationsList();
    $done = $pdo->query('SELECT version FROM schema_migrations ORDER BY version DESC')->fetchAll(PDO::FETCH_COLUMN);
    $todo = array_slice($done, 0, max(1, $steps));
    if (!$todo) return [];
    backupDatabase($pdo, 'antes-rollback-' . $todo[0]);
    foreach (glob(backupDir() . '/.migrated-*') ?: [] as $f) @unlink($f);
    $out = [];
    foreach ($todo as $v) {
        if (!isset($list[$v])) throw new RuntimeException("Migration $v não existe neste código");
        $list[$v][2]($pdo);
        $pdo->prepare('DELETE FROM schema_migrations WHERE version = ?')->execute([$v]);
        $out[] = $v;
    }
    return $out;
}

/** Cópia completa do banco em SQL compactado (gzip) em _backups/ — bloqueado para acesso web. */
function backupDatabase(PDO $pdo, string $label): string
{
    $dir = backupDir();
    if (!is_dir($dir)) mkdir($dir, 0750, true);
    if (!is_file("$dir/.htaccess")) file_put_contents("$dir/.htaccess", "Require all denied\n");
    $file = $dir . '/' . gmdate('Ymd-His') . '-' . preg_replace('/[^a-z0-9_.-]+/i', '-', $label) . '.sql.gz';
    $gz = gzopen($file, 'wb6');
    if (!$gz) throw new RuntimeException('Não foi possível criar o backup em ' . $dir);
    gzwrite($gz, "-- Backup WeEstate " . gmdate('c') . " ($label)\nSET NAMES utf8mb4;\nSET FOREIGN_KEY_CHECKS = 0;\n");
    foreach ($pdo->query('SHOW FULL TABLES WHERE Table_type = "BASE TABLE"')->fetchAll(PDO::FETCH_NUM) as [$table]) {
        $create = $pdo->query("SHOW CREATE TABLE `$table`")->fetch(PDO::FETCH_NUM)[1];
        gzwrite($gz, "\nDROP TABLE IF EXISTS `$table`;\n$create;\n");
        $st = $pdo->query("SELECT * FROM `$table`", PDO::FETCH_NUM);
        $batch = [];
        while ($row = $st->fetch()) {
            $batch[] = '(' . implode(',', array_map(fn($v) => $v === null ? 'NULL' : (is_int($v) || is_float($v) ? (string)$v : $pdo->quote((string)$v)), $row)) . ')';
            if (count($batch) >= 200) { gzwrite($gz, "INSERT INTO `$table` VALUES\n" . implode(",\n", $batch) . ";\n"); $batch = []; }
        }
        if ($batch) gzwrite($gz, "INSERT INTO `$table` VALUES\n" . implode(",\n", $batch) . ";\n");
    }
    gzwrite($gz, "SET FOREIGN_KEY_CHECKS = 1;\n");
    gzclose($gz);
    return $file;
}
