<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261226100000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Add calendar_event index on calendar_id and start_at';
    }

    public function up(Schema $schema): void
    {
        if (!$schema->hasTable('calendar_event')) {
            return;
        }
        $table = $schema->getTable('calendar_event');
        if ($table->hasIndex('IDX_CALENDAR_EVENT_CAL_START')) {
            return;
        }
        $this->addSql('CREATE INDEX IDX_CALENDAR_EVENT_CAL_START ON calendar_event (calendar_id, start_at)');
    }

    public function down(Schema $schema): void
    {
        if ($schema->hasTable('calendar_event') && $schema->getTable('calendar_event')->hasIndex('IDX_CALENDAR_EVENT_CAL_START')) {
            $this->addSql('DROP INDEX IDX_CALENDAR_EVENT_CAL_START ON calendar_event');
        }
    }
}
