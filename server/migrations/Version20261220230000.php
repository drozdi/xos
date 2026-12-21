<?php

declare(strict_types=1);

namespace DoctrineMigrations;

use Doctrine\DBAL\Schema\Schema;
use Doctrine\Migrations\AbstractMigration;

final class Version20261220230000 extends AbstractMigration
{
    public function getDescription(): string
    {
        return 'Store calendar recurrence as rrule, until and exdates';
    }

    public function up(Schema $schema): void
    {
        $this->addSql('ALTER TABLE calendar_event ADD rrule VARCHAR(255) DEFAULT NULL, ADD recurrence_until DATETIME DEFAULT NULL, ADD exdates JSON DEFAULT NULL');
        $this->addSql('CREATE INDEX IDX_CALENDAR_EVENT_UNTIL ON calendar_event (recurrence_until)');
    }

    public function down(Schema $schema): void
    {
        $this->addSql('DROP INDEX IDX_CALENDAR_EVENT_UNTIL ON calendar_event');
        $this->addSql('ALTER TABLE calendar_event DROP rrule, DROP recurrence_until, DROP exdates');
    }
}
