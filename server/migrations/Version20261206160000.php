<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261206160000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'IncCom: category on transaction lines, global products, versioned budgets';
    }

    public function up(Schema $schema): void
    {
        if (!$this->tableExists('inccom_category')) {
            return;
        }

        if (!$this->columnExists('inccom_category', 'parent_id')) {
            $this->addSql('ALTER TABLE inccom_category ADD parent_id INT DEFAULT NULL');
            $this->addSql('ALTER TABLE inccom_category ADD CONSTRAINT FK_inccom_category_parent FOREIGN KEY (parent_id) REFERENCES inccom_category (id) ON DELETE SET NULL');
        }
        if (!$this->columnExists('inccom_category', 'keywords')) {
            $this->addSql('ALTER TABLE inccom_category ADD keywords LONGTEXT DEFAULT NULL');
        }
        if (!$this->columnExists('inccom_category', 'is_default')) {
            $this->addSql('ALTER TABLE inccom_category ADD is_default TINYINT(1) DEFAULT 0 NOT NULL');
        }
        if (!$this->columnExists('inccom_category', 'default_key')) {
            $this->addSql('ALTER TABLE inccom_category ADD default_key VARCHAR(80) DEFAULT NULL');
            $this->addSql('CREATE UNIQUE INDEX uniq_inccom_category_default ON inccom_category (default_key)');
        }

        $this->addSql(<<<'SQL'
INSERT INTO inccom_category (account_id, label, type, sort, is_default, default_key, created_at, x_timestamp)
SELECT a.id, 'Без категории', 'expense', 0, 1, CONCAT(a.id, ':expense'), NOW(), NOW()
FROM inccom_account a
WHERE NOT EXISTS (
    SELECT 1 FROM inccom_category c
    WHERE c.account_id = a.id AND c.type = 'expense' AND c.is_default = 1
)
SQL);
        $this->addSql(<<<'SQL'
INSERT INTO inccom_category (account_id, label, type, sort, is_default, default_key, created_at, x_timestamp)
SELECT a.id, 'Без категории', 'income', 0, 1, CONCAT(a.id, ':income'), NOW(), NOW()
FROM inccom_account a
WHERE NOT EXISTS (
    SELECT 1 FROM inccom_category c
    WHERE c.account_id = a.id AND c.type = 'income' AND c.is_default = 1
)
SQL);

        if ($this->tableExists('inccom_transaction_item')) {
            if (!$this->columnExists('inccom_transaction_item', 'category_id')) {
                $this->addSql('ALTER TABLE inccom_transaction_item ADD category_id INT DEFAULT NULL');
            }
            if (!$this->columnExists('inccom_transaction_item', 'name')) {
                $this->addSql("ALTER TABLE inccom_transaction_item ADD name VARCHAR(255) DEFAULT '' NOT NULL");
            }
            if (!$this->columnExists('inccom_transaction_item', 'source')) {
                $this->addSql("ALTER TABLE inccom_transaction_item ADD source VARCHAR(16) DEFAULT 'manual' NOT NULL");
            }
            if (!$this->columnExists('inccom_transaction_item', 'note')) {
                $this->addSql('ALTER TABLE inccom_transaction_item ADD note LONGTEXT DEFAULT NULL');
            }
            $this->addSql('ALTER TABLE inccom_transaction_item MODIFY item_id INT DEFAULT NULL');
            $this->addSql('ALTER TABLE inccom_transaction_item MODIFY quantity NUMERIC(12, 3) DEFAULT NULL');
            $this->addSql('ALTER TABLE inccom_transaction_item MODIFY price NUMERIC(16, 2) DEFAULT NULL');

            $this->addSql(<<<'SQL'
UPDATE inccom_transaction_item ti
INNER JOIN inccom_transaction t ON t.id = ti.transaction_id
LEFT JOIN inccom_product p ON p.id = ti.item_id
LEFT JOIN inccom_category fallback ON fallback.account_id = t.account_id AND fallback.type = t.type AND fallback.is_default = 1
SET ti.category_id = COALESCE(ti.category_id, t.category_id, fallback.id),
    ti.name = CASE WHEN ti.name IS NULL OR ti.name = '' THEN COALESCE(p.label, 'Позиция') ELSE ti.name END
SQL);

            $this->addSql(<<<'SQL'
INSERT INTO inccom_transaction_item (transaction_id, item_id, category_id, name, source, quantity, price, sum, created_at)
SELECT t.id, NULL, COALESCE(t.category_id, c.id), COALESCE(cat.label, 'Без категории'), 'manual', NULL, NULL, t.amount, NOW()
FROM inccom_transaction t
INNER JOIN inccom_category c ON c.account_id = t.account_id AND c.type = t.type AND c.is_default = 1
LEFT JOIN inccom_category cat ON cat.id = t.category_id
WHERE t.transfer_id IS NULL
AND NOT EXISTS (SELECT 1 FROM inccom_transaction_item ti WHERE ti.transaction_id = t.id)
SQL);

            if (!$this->indexExists('inccom_transaction_item', 'IDX_inccom_item_category')) {
                $this->addSql('ALTER TABLE inccom_transaction_item ADD CONSTRAINT FK_inccom_item_category FOREIGN KEY (category_id) REFERENCES inccom_category (id)');
                $this->addSql('CREATE INDEX IDX_inccom_item_category ON inccom_transaction_item (category_id)');
            }
        }

        if ($this->tableExists('inccom_transaction')) {
            if (!$this->columnExists('inccom_transaction', 'receipt_qr')) {
                $this->addSql('ALTER TABLE inccom_transaction ADD receipt_qr LONGTEXT DEFAULT NULL');
            }
            if (!$this->columnExists('inccom_transaction', 'seller_name')) {
                $this->addSql('ALTER TABLE inccom_transaction ADD seller_name VARCHAR(255) DEFAULT NULL');
            }
            if (!$this->columnExists('inccom_transaction', 'fns_status')) {
                $this->addSql('ALTER TABLE inccom_transaction ADD fns_status VARCHAR(64) DEFAULT NULL');
            }
            if ($this->columnExists('inccom_transaction', 'category_id')) {
                $this->addSql(<<<'SQL'
SET @fk := (
    SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inccom_transaction'
      AND COLUMN_NAME = 'category_id' AND REFERENCED_TABLE_NAME IS NOT NULL
    LIMIT 1
)
SQL);
                $this->addSql("SET @sql := IF(@fk IS NULL, 'SELECT 1', CONCAT('ALTER TABLE inccom_transaction DROP FOREIGN KEY ', @fk))");
                $this->addSql('PREPARE stmt FROM @sql');
                $this->addSql('EXECUTE stmt');
                $this->addSql('DEALLOCATE PREPARE stmt');
                $this->addSql('ALTER TABLE inccom_transaction DROP COLUMN category_id');
            }
        }

        if ($this->tableExists('inccom_product')) {
            $this->addSql(<<<'SQL'
UPDATE inccom_transaction_item ti
INNER JOIN inccom_product p ON p.id = ti.item_id
INNER JOIN (
    SELECT MIN(id) AS keep_id, label FROM inccom_product GROUP BY label
) keeper ON keeper.label = p.label
SET ti.item_id = keeper.keep_id
WHERE ti.item_id <> keeper.keep_id
SQL);
            $this->addSql(<<<'SQL'
DELETE p FROM inccom_product p
INNER JOIN inccom_product keeper ON keeper.label = p.label AND keeper.id < p.id
SQL);
            if ($this->tableExists('inccom_item_item_category')) {
                $this->addSql('DROP TABLE inccom_item_item_category');
            }
            if ($this->columnExists('inccom_product', 'user_id')) {
                $this->addSql(<<<'SQL'
SET @fk := (
    SELECT CONSTRAINT_NAME FROM information_schema.KEY_COLUMN_USAGE
    WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'inccom_product'
      AND COLUMN_NAME = 'user_id' AND REFERENCED_TABLE_NAME IS NOT NULL
    LIMIT 1
)
SQL);
                $this->addSql("SET @sql := IF(@fk IS NULL, 'SELECT 1', CONCAT('ALTER TABLE inccom_product DROP FOREIGN KEY ', @fk))");
                $this->addSql('PREPARE stmt FROM @sql');
                $this->addSql('EXECUTE stmt');
                $this->addSql('DEALLOCATE PREPARE stmt');
                $this->addSql('ALTER TABLE inccom_product DROP COLUMN user_id');
            }
            $this->addSql('CREATE UNIQUE INDEX uniq_inccom_product_label ON inccom_product (label)');
        }

        if (!$this->tableExists('inccom_budget')) {
            $this->addSql(<<<'SQL'
CREATE TABLE inccom_budget (
    id INT AUTO_INCREMENT NOT NULL,
    account_id INT NOT NULL,
    owner_id INT DEFAULT NULL,
    is_private TINYINT(1) NOT NULL,
    effective_from DATE NOT NULL,
    scope_key VARCHAR(80) NOT NULL,
    created_at DATETIME DEFAULT NULL,
    INDEX IDX_inccom_budget_account (account_id),
    INDEX IDX_inccom_budget_owner (owner_id),
    UNIQUE INDEX uniq_inccom_budget_scope (scope_key),
    PRIMARY KEY(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB
SQL);
            $this->addSql('ALTER TABLE inccom_budget ADD CONSTRAINT FK_inccom_budget_account FOREIGN KEY (account_id) REFERENCES inccom_account (id) ON DELETE CASCADE');
            $this->addSql('ALTER TABLE inccom_budget ADD CONSTRAINT FK_inccom_budget_owner FOREIGN KEY (owner_id) REFERENCES main_user (id) ON DELETE CASCADE');
        }
        if (!$this->tableExists('inccom_budget_item')) {
            $this->addSql(<<<'SQL'
CREATE TABLE inccom_budget_item (
    id INT AUTO_INCREMENT NOT NULL,
    budget_id INT NOT NULL,
    category_id INT NOT NULL,
    planned_sum NUMERIC(16, 2) NOT NULL,
    INDEX IDX_inccom_budget_item_budget (budget_id),
    UNIQUE INDEX uniq_inccom_budget_item_category (budget_id, category_id),
    PRIMARY KEY(id)
) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB
SQL);
            $this->addSql('ALTER TABLE inccom_budget_item ADD CONSTRAINT FK_inccom_budget_item_budget FOREIGN KEY (budget_id) REFERENCES inccom_budget (id) ON DELETE CASCADE');
            $this->addSql('ALTER TABLE inccom_budget_item ADD CONSTRAINT FK_inccom_budget_item_category FOREIGN KEY (category_id) REFERENCES inccom_category (id) ON DELETE CASCADE');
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

    private function indexExists(string $table, string $index): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND INDEX_NAME = ?',
            [$table, $index],
        ) > 0;
    }
}
