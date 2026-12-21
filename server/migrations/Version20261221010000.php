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

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE iblock_type_property DROP FOREIGN KEY FK_3DA5178B549213EC');
        $this->addSql('ALTER TABLE iblock_type_property DROP FOREIGN KEY FK_3DA5178BC54C8C93');
        $this->addSql('DROP TABLE iblock_type_property');
        $this->addSql('ALTER TABLE iblock_type DROP FOREIGN KEY FK_E9247475549213EC');
        $this->addSql('DROP INDEX UNIQ_E9247475549213EC ON iblock_type');
        $this->addSql('ALTER TABLE iblock_type DROP property_id');
        $this->addSql('ALTER TABLE iblock_property CHANGE block_id block_id INT NOT NULL');
        $this->addSql('DROP INDEX IDX_board_card_title ON board_card');
        $this->addSql('CREATE INDEX IDX_board_card_title ON board_card (title)');
        $this->addSql('ALTER TABLE board_card_label RENAME INDEX IDX_board_card_label_label TO IDX_9A9D759233B92F39');
        $this->addSql('ALTER TABLE board_card_assignee RENAME INDEX IDX_bca_user TO IDX_B04184BA76ED395');
        $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_IBLOCK_EP_ENUM_EP TO IDX_A9ED4DBDFE344B41');
        $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_IBLOCK_EP_ENUM_ENUM TO IDX_A9ED4DBD17628E55');
        $this->addSql('DROP INDEX uniq_item_user_name ON inccom_product');
        $this->addSql('ALTER TABLE inccom_transaction_item CHANGE category_id category_id INT NOT NULL');
        $this->addSql('ALTER TABLE inccom_transaction_item DROP FOREIGN KEY FK_5EB99678126F525E');
        $this->addSql('ALTER TABLE inccom_transaction_item ADD CONSTRAINT FK_5EB99678126F525E FOREIGN KEY (item_id) REFERENCES inccom_product (id) ON DELETE SET NULL');
        $this->addSql('DROP INDEX IDX_github_user_credential_user ON github_user_credential');
        $this->addSql('DROP INDEX IDX_inccom_user_fns_credential_user ON inccom_user_fns_credential');
        $this->addSql('DROP INDEX IDX_ts_user_credential_user ON ts_user_credential');
        $this->addSql('ALTER TABLE pkb_link CHANGE link_type link_type VARCHAR(16) NOT NULL');
        $this->addSql('ALTER TABLE pkb_vault_member CHANGE role role VARCHAR(16) NOT NULL');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('ALTER TABLE pkb_vault_member CHANGE role role ENUM(\'reader\', \'editor\') NOT NULL');
        $this->addSql('ALTER TABLE pkb_link CHANGE link_type link_type ENUM(\'wikilink\', \'embed\', \'tag\') NOT NULL');
        $this->addSql('CREATE INDEX IDX_ts_user_credential_user ON ts_user_credential (user_id)');
        $this->addSql('CREATE INDEX IDX_inccom_user_fns_credential_user ON inccom_user_fns_credential (user_id)');
        $this->addSql('CREATE INDEX IDX_github_user_credential_user ON github_user_credential (user_id)');
        $this->addSql('ALTER TABLE inccom_transaction_item DROP FOREIGN KEY FK_5EB99678126F525E');
        $this->addSql('ALTER TABLE inccom_transaction_item ADD CONSTRAINT FK_5EB99678126F525E FOREIGN KEY (item_id) REFERENCES inccom_product (id)');
        $this->addSql('ALTER TABLE inccom_transaction_item CHANGE category_id category_id INT DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX uniq_item_user_name ON inccom_product (label)');
        $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_A9ED4DBD17628E55 TO IDX_IBLOCK_EP_ENUM_ENUM');
        $this->addSql('ALTER TABLE iblock_element_property_enum RENAME INDEX IDX_A9ED4DBDFE344B41 TO IDX_IBLOCK_EP_ENUM_EP');
        $this->addSql('ALTER TABLE board_card_assignee RENAME INDEX IDX_B04184BA76ED395 TO IDX_bca_user');
        $this->addSql('ALTER TABLE board_card_label RENAME INDEX IDX_9A9D759233B92F39 TO IDX_board_card_label_label');
        $this->addSql('DROP INDEX IDX_board_card_title ON board_card');
        $this->addSql('CREATE INDEX IDX_board_card_title ON board_card (title(191))');
        $this->addSql('ALTER TABLE iblock_property CHANGE block_id block_id INT DEFAULT NULL');
        $this->addSql('ALTER TABLE iblock_type ADD property_id INT DEFAULT NULL');
        $this->addSql('CREATE UNIQUE INDEX UNIQ_E9247475549213EC ON iblock_type (property_id)');
        $this->addSql('ALTER TABLE iblock_type ADD CONSTRAINT FK_E9247475549213EC FOREIGN KEY (property_id) REFERENCES iblock_property (id)');
        $this->addSql('CREATE TABLE iblock_type_property (type_id INT NOT NULL, property_id INT NOT NULL, INDEX IDX_3DA5178B549213EC (property_id), PRIMARY KEY(type_id, property_id)) DEFAULT CHARACTER SET utf8mb4 COLLATE `utf8mb4_unicode_ci` ENGINE = InnoDB');
        $this->addSql('ALTER TABLE iblock_type_property ADD CONSTRAINT FK_3DA5178B549213EC FOREIGN KEY (property_id) REFERENCES iblock_property (id) ON DELETE CASCADE');
        $this->addSql('ALTER TABLE iblock_type_property ADD CONSTRAINT FK_3DA5178BC54C8C93 FOREIGN KEY (type_id) REFERENCES iblock_type (id) ON DELETE CASCADE');
    }
}
