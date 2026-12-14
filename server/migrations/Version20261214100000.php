<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261214100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Drop IncCom product category tables';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('DROP TABLE IF EXISTS inccom_product_tag');
        $this->addSql('DROP TABLE IF EXISTS inccom_item_item_category');
        $this->addSql('DROP TABLE IF EXISTS inccom_tag');
    }

    public function down(Schema $schema): void
    {
        $this->throwIrreversibleMigrationException();
    }
}
