<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261122100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'IncCom FNS credentials: phone and refresh token instead of OpenAPI master token';
    }

    public function up(Schema $schema): void
    {
        if (!$this->tableExists('inccom_user_fns_credential')) {
            return;
        }

        if (!$this->columnExists('inccom_user_fns_credential', 'phone')) {
            $this->addSql("ALTER TABLE inccom_user_fns_credential ADD phone VARCHAR(32) DEFAULT '' NOT NULL");
        }
        if (!$this->columnExists('inccom_user_fns_credential', 'refresh_token')) {
            $this->addSql('ALTER TABLE inccom_user_fns_credential ADD refresh_token LONGTEXT NULL');
        }
        if (!$this->columnExists('inccom_user_fns_credential', 'device_id')) {
            $this->addSql("ALTER TABLE inccom_user_fns_credential ADD device_id VARCHAR(64) DEFAULT '' NOT NULL");
        }

        $drops = [];
        foreach (['server', 'username', 'master_token'] as $column) {
            if ($this->columnExists('inccom_user_fns_credential', $column)) {
                $drops[] = 'DROP '.$column;
            }
        }
        if ([] !== $drops) {
            $this->addSql('ALTER TABLE inccom_user_fns_credential '.implode(', ', $drops));
        }
    }

    public function down(Schema $schema): void
    {
        if (!$this->tableExists('inccom_user_fns_credential')) {
            return;
        }

        if (!$this->columnExists('inccom_user_fns_credential', 'server')) {
            $this->addSql("ALTER TABLE inccom_user_fns_credential ADD server VARCHAR(512) DEFAULT '' NOT NULL");
        }
        if (!$this->columnExists('inccom_user_fns_credential', 'username')) {
            $this->addSql("ALTER TABLE inccom_user_fns_credential ADD username VARCHAR(255) DEFAULT '' NOT NULL");
        }
        if (!$this->columnExists('inccom_user_fns_credential', 'master_token')) {
            $this->addSql('ALTER TABLE inccom_user_fns_credential ADD master_token LONGTEXT NULL');
        }

        $drops = [];
        foreach (['phone', 'refresh_token', 'device_id'] as $column) {
            if ($this->columnExists('inccom_user_fns_credential', $column)) {
                $drops[] = 'DROP '.$column;
            }
        }
        if ([] !== $drops) {
            $this->addSql('ALTER TABLE inccom_user_fns_credential '.implode(', ', $drops));
        }
    }

    private function tableExists(string $table): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?',
            [$table],
        ) > 0;
    }

    private function columnExists(string $table, string $column): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?',
            [$table, $column],
        ) > 0;
    }
}
