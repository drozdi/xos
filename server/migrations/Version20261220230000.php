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

    public function isTransactional(): bool
    {
        return false;
    }

    public function up(Schema $schema): void
    {
        if (!$this->tableExists('calendar_event')) {
            return;
        }

        if (!$this->columnExists('calendar_event', 'rrule')) {
            $this->addSql('ALTER TABLE calendar_event ADD rrule VARCHAR(255) DEFAULT NULL');
        }
        if (!$this->columnExists('calendar_event', 'recurrence_until')) {
            $this->addSql('ALTER TABLE calendar_event ADD recurrence_until DATETIME DEFAULT NULL');
        }
        if (!$this->columnExists('calendar_event', 'exdates')) {
            $this->addSql('ALTER TABLE calendar_event ADD exdates JSON DEFAULT NULL');
        }
        if ($this->columnExists('calendar_event', 'recurrence_until')
            && !$this->indexExists('calendar_event', 'IDX_CALENDAR_EVENT_UNTIL')) {
            $this->addSql('CREATE INDEX IDX_CALENDAR_EVENT_UNTIL ON calendar_event (recurrence_until)');
        }
    }

    public function down(Schema $schema): void
    {
        if ($this->tableExists('calendar_event') && $this->indexExists('calendar_event', 'IDX_CALENDAR_EVENT_UNTIL')) {
            $this->addSql('DROP INDEX IDX_CALENDAR_EVENT_UNTIL ON calendar_event');
        }
        if ($this->tableExists('calendar_event')) {
            $drops = [];
            foreach (['rrule', 'recurrence_until', 'exdates'] as $column) {
                if ($this->columnExists('calendar_event', $column)) {
                    $drops[] = 'DROP '.$column;
                }
            }
            if ([] !== $drops) {
                $this->addSql('ALTER TABLE calendar_event '.implode(', ', $drops));
            }
        }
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
}