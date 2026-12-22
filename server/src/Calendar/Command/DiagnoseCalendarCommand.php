<?php

namespace Calendar\Command;

use Calendar\Repository\CalendarEventRepository;
use Doctrine\DBAL\Connection;
use Main\Entity\User;
use Main\Repository\UserRepository;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'calendar:diagnose',
    description: 'Проверка схемы calendar_event и запроса findInRange (для прод-отладки)',
)]
final class DiagnoseCalendarCommand extends Command
{
    public function __construct(
        private readonly Connection $connection,
        private readonly CalendarEventRepository $eventRepository,
        private readonly UserRepository $userRepository,
    ) {
        parent::__construct();
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);

        $io->section('calendar_event columns');
        foreach (['rrule', 'recurrence_until', 'exdates'] as $column) {
            $row = $this->connection->fetchAssociative(
                'SELECT column_name, column_type, is_nullable
                 FROM information_schema.columns
                 WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?',
                ['calendar_event', $column],
            );
            if (false === $row) {
                $io->error("Колонка {$column} отсутствует");

                continue;
            }
            $row = array_change_key_case($row, \CASE_LOWER);
            $io->writeln(sprintf(
                '%s: %s nullable=%s',
                $row['column_name'] ?? $column,
                $row['column_type'] ?? '?',
                $row['is_nullable'] ?? '?',
            ));
        }

        $user = $this->userRepository->findOneBy([], ['id' => 'ASC']);
        if (!$user instanceof User) {
            $io->warning('Нет пользователей — findInRange не проверялся');

            return Command::SUCCESS;
        }

        $io->section(sprintf('findInRange (user id=%d)', $user->getId()));
        $start = new \DateTimeImmutable('-1 day');
        $end = new \DateTimeImmutable('+2 days');
        try {
            $events = $this->eventRepository->findInRange($user, $start, $end);
            $io->success(sprintf('OK, событий: %d', \count($events)));
        } catch (\Throwable $e) {
            $io->error($e->getMessage());
            $io->writeln($e->getTraceAsString());

            return Command::FAILURE;
        }

        return Command::SUCCESS;
    }
}
