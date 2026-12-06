<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206180000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'IncCom article alias and per-account product category';
    }

    public function up(Schema $schema): void
    {
        if ($this->tableExists('inccom_category') && !$this->columnExists('inccom_category', 'alias')) {
            $this->addSql('ALTER TABLE inccom_category ADD alias VARCHAR(255) DEFAULT NULL');
        }

        if (!$this->tableExists('inccom_account_product')) {
            $this->addSql(<<<'SQL'
CREATE TABLE inccom_account_product (
    id INT AUTO_INCREMENT NOT NULL,
    account_id INT NOT NULL,
    product_id INT NOT NULL,
    category_id INT NOT NULL,
    INDEX IDX_inccom_account_product_account (account_id),
    INDEX IDX_inccom_account_product_product (product_id),
    UNIQUE INDEX uniq_inccom_account_product (account_id, product_id),
    PRIMARY KEY(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB
SQL);
            $this->addSql('ALTER TABLE inccom_account_product ADD CONSTRAINT FK_inccom_account_product_account FOREIGN KEY (account_id) REFERENCES inccom_account (id) ON DELETE CASCADE');
            $this->addSql('ALTER TABLE inccom_account_product ADD CONSTRAINT FK_inccom_account_product_product FOREIGN KEY (product_id) REFERENCES inccom_product (id) ON DELETE CASCADE');
            $this->addSql('ALTER TABLE inccom_account_product ADD CONSTRAINT FK_inccom_account_product_category FOREIGN KEY (category_id) REFERENCES inccom_category (id) ON DELETE CASCADE');
        }
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException();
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
