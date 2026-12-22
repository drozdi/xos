<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261221010000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Align leftover schema drift with Doctrine mapping';
    }

    public function isTransactional(): bool
    {
        return false;
    }

    public function up(Schema $schema): void
    {
        if ($this->tableExists('iblock_type_property')) {
            if ($this->foreignKeyExists('iblock_type_property', 'FK_3DA5178B549213EC')) {
                $this->addSql('ALTER TABLE iblock_type_property DROP FOREIGN KEY FK_3DA5178B549213EC');
            }
            if ($this->foreignKeyExists('iblock_type_property', 'FK_3DA5178BC54C8C93')) {
                $this->addSql('ALTER TABLE iblock_type_property DROP FOREIGN KEY FK_3DA5178BC54C8C93');
            }
            $this->addSql('DROP TABLE iblock_type_property');
        }

        if ($this->tableExists('iblock_type') && $this->columnExists('iblock_type', 'property_id')) {
            if ($this->foreignKeyExists('iblock_type', 'FK_E9247475549213EC')) {
                $this->addSql('ALTER TABLE iblock_type DROP FOREIGN KEY FK_E9247475549213EC');
            }
            if ($this->indexExists('iblock_type', 'UNIQ_E9247475549213EC')) {
                $this->addSql('DROP INDEX UNIQ_E9247475549213EC ON iblock_type');
            }
            $this->addSql('ALTER TABLE iblock_type DROP property_id');
        }

        if ($this->tableExists('iblock_property')
            && $this->columnExists('iblock_property', 'block_id')
            && $this->columnIsNullable('iblock_property', 'block_id')) {
            foreach (['FK_IBLOCK_PROPERTY_BLOCK', 'FK_E3A9C89DE9ED820C'] as $fk) {
                if ($this->foreignKeyExists('iblock_property', $fk)) {
                    $this->addSql("ALTER TABLE iblock_property DROP FOREIGN KEY {$fk}");
                }
            }
            $this->addSql('ALTER TABLE iblock_property CHANGE block_id block_id INT NOT NULL');
            if ($this->tableExists('iblock_block') && !$this->foreignKeyExists('iblock_property', 'FK_E3A9C89DE9ED820C')) {
                $this->addSql('ALTER TABLE iblock_property ADD CONSTRAINT FK_E3A9C89DE9ED820C FOREIGN KEY (block_id) REFERENCES iblock_block (id) ON DELETE CASCADE');
            }
        }

        if ($this->tableExists('board_card') && $this->indexExists('board_card', 'IDX_board_card_title')) {
            $this->addSql('DROP INDEX IDX_board_card_title ON board_card');
            $this->addSql('CREATE INDEX IDX_board_card_title ON board_card (title)');
        }

        if ($this->tableExists('board_card_label')
            && $this->indexExists('board_card_label', 'IDX_board_card_label_label')
            && !$this->indexExists('board_card_label', 'IDX_9A9D759233B92F39')) {
            $this->addSql('ALTER TABLE board_card_label RENAME INDEX IDX_board_card_label_label TO IDX_9A9D759233B92F39');
        }

        if ($this->tableExists('board_card_assignee')
            && $this->indexExists('board_card_assignee', 'IDX_bca_user')
            && !$this->indexExists('board_card_assignee', 'IDX_B04184BA76ED395')) {
            $this->addSql('ALTER TABLE board_card_assignee RENAME INDEX IDX_bca_user TO IDX_B04184BA76ED395');
        }

        if ($this->tableExists('iblock_element_property_enum')
            && $this->indexExists('iblock_element_property_enum', 'IDX_IBLOCK_EP_ENUM_EP')
            && !$this->indexExists('iblock_element_property_enum', 'IDX_A9ED4DBDFE344B41')) {
            $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_IBLOCK_EP_ENUM_EP TO IDX_A9ED4DBDFE344B41');
        }

        if ($this->tableExists('iblock_element_property_enum')
            && $this->indexExists('iblock_element_property_enum', 'IDX_IBLOCK_EP_ENUM_ENUM')
            && !$this->indexExists('iblock_element_property_enum', 'IDX_A9ED4DBD17628E55')) {
            $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_IBLOCK_EP_ENUM_ENUM TO IDX_A9ED4DBD17628E55');
        }

        if ($this->tableExists('inccom_product') && $this->indexExists('inccom_product', 'uniq_item_user_name')) {
            $this->addSql('DROP INDEX uniq_item_user_name ON inccom_product');
        }

        if ($this->tableExists('inccom_transaction_item')
            && $this->columnExists('inccom_transaction_item', 'category_id')
            && $this->columnIsNullable('inccom_transaction_item', 'category_id')) {
            if ($this->foreignKeyExists('inccom_transaction_item', 'FK_inccom_item_category')) {
                $this->addSql('ALTER TABLE inccom_transaction_item DROP FOREIGN KEY FK_inccom_item_category');
            }
            $this->addSql('ALTER TABLE inccom_transaction_item CHANGE category_id category_id INT NOT NULL');
            if ($this->tableExists('inccom_category') && !$this->foreignKeyExists('inccom_transaction_item', 'FK_inccom_item_category')) {
                $this->addSql('ALTER TABLE inccom_transaction_item ADD CONSTRAINT FK_inccom_item_category FOREIGN KEY (category_id) REFERENCES inccom_category (id)');
            }
        }

        if ($this->tableExists('inccom_transaction_item') && $this->foreignKeyExists('inccom_transaction_item', 'FK_5EB99678126F525E')) {
            $this->addSql('ALTER TABLE inccom_transaction_item DROP FOREIGN KEY FK_5EB99678126F525E');
            $this->addSql('ALTER TABLE inccom_transaction_item ADD CONSTRAINT FK_5EB99678126F525E FOREIGN KEY (item_id) REFERENCES inccom_product (id) ON DELETE SET NULL');
        }

        if ($this->tableExists('github_user_credential') && $this->indexExists('github_user_credential', 'IDX_github_user_credential_user')) {
            $this->addSql('DROP INDEX IDX_github_user_credential_user ON github_user_credential');
        }

        if ($this->tableExists('inccom_user_fns_credential') && $this->indexExists('inccom_user_fns_credential', 'IDX_inccom_user_fns_credential_user')) {
            $this->addSql('DROP INDEX IDX_inccom_user_fns_credential_user ON inccom_user_fns_credential');
        }

        if ($this->tableExists('ts_user_credential') && $this->indexExists('ts_user_credential', 'IDX_ts_user_credential_user')) {
            $this->addSql('DROP INDEX IDX_ts_user_credential_user ON ts_user_credential');
        }

        if ($this->tableExists('pkb_link') && $this->columnExists('pkb_link', 'link_type')) {
            $this->addSql('ALTER TABLE pkb_link CHANGE link_type link_type VARCHAR(16) NOT NULL');
        }

        if ($this->tableExists('pkb_vault_member') && $this->columnExists('pkb_vault_member', 'role')) {
            $this->addSql('ALTER TABLE pkb_vault_member CHANGE role role VARCHAR(16) NOT NULL');
        }
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException('Use backup restore for rollback');
    }

    private function tableExists(string $table): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE() AND table_name = ?',
            [$table],
        ) > 0;
    }

    private function columnExists(string $table, string $column): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
            [$table, $column],
        ) > 0;
    }

    private function indexExists(string $table, string $indexName): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.statistics
             WHERE table_schema = DATABASE() AND table_name = ? AND index_name = ?',
            [$table, $indexName],
        ) > 0;
    }

    private function foreignKeyExists(string $table, string $constraintName): bool
    {
        return (int) $this->connection->fetchOne(
            'SELECT COUNT(*) FROM information_schema.table_constraints
             WHERE table_schema = DATABASE() AND table_name = ? AND constraint_name = ? AND constraint_type = ?',
            [$table, $constraintName, 'FOREIGN KEY'],
        ) > 0;
    }

    private function columnIsNullable(string $table, string $column): bool
    {
        return 'YES' === $this->connection->fetchOne(
            'SELECT IS_NULLABLE FROM information_schema.columns
             WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
            [$table, $column],
        );
    }
}