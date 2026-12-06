<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Budget;
use IncCom\Entity\BudgetItem;
use IncCom\Entity\Category;
use IncCom\Repository\CategoryRepository;
use Main\Entity\User;

final class BudgetService
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly CategoryRepository $categories,
    ) {
    }

    /**
     * @return array{budget: Budget|null, items: list<array{categoryId: int, plannedSum: string}>}
     */
    public function read(Account $account, \DateTimeInterface $month, bool $private, ?User $owner): array
    {
        $budget = $this->applicable($account, $month, $private, $owner);

        return [
            'budget' => $budget,
            'items' => $budget instanceof Budget ? $this->serializeItems($budget) : [],
        ];
    }

    /**
     * @param list<array{categoryId: int, plannedSum: string|int|float}> $lines
     */
    public function save(Account $account, \DateTimeInterface $month, bool $private, ?User $owner, array $lines): Budget
    {
        $start = $this->monthStart($month);
        $today = $this->monthStart(new \DateTime('today'));
        $existing = $this->exact($account, $start, $private, $owner);
        if (!$existing instanceof Budget && $start < $today) {
            throw new \InvalidArgumentException('Новую версию бюджета в прошлом создать нельзя.');
        }

        $budget = $existing ?? new Budget();
        if (!$existing instanceof Budget) {
            $budget->setAccount($account);
            $budget->setPrivate($private);
            $budget->setOwner($private ? $owner : null);
            $budget->setEffectiveFrom($start);
            $previous = $this->applicable($account, (clone $start)->modify('-1 day'), $private, $owner);
            if ($previous instanceof Budget) {
                foreach ($previous->getItems() as $item) {
                    $copy = new BudgetItem();
                    $copy->setCategory($item->getCategory());
                    $copy->setPlannedSum($item->getPlannedSum());
                    $budget->addItem($copy);
                }
            }
            $this->entityManager->persist($budget);
        }

        $byCategory = [];
        foreach ($budget->getItems() as $item) {
            $byCategory[(int) $item->getCategory()->getId()] = $item;
        }
        foreach ($lines as $line) {
            $category = $this->categories->find((int) $line['categoryId']);
            if (!$category instanceof Category || $category->getParent() instanceof Category) {
                continue;
            }
            if ($category->getAccount()?->getId() !== $account->getId()) {
                continue;
            }
            $id = (int) $category->getId();
            $amount = number_format((float) $line['plannedSum'], 2, '.', '');
            if (isset($byCategory[$id])) {
                $byCategory[$id]->setPlannedSum($amount);
                continue;
            }
            $created = new BudgetItem();
            $created->setCategory($category);
            $created->setPlannedSum($amount);
            $budget->addItem($created);
        }
        $this->entityManager->flush();

        return $budget;
    }

    public function monthStart(\DateTimeInterface $date): \DateTime
    {
        return new \DateTime($date->format('Y-m-01'));
    }

    private function exact(Account $account, \DateTimeInterface $start, bool $private, ?User $owner): ?Budget
    {
        $key = $private
            ? 'p:'.$account->getId().':'.($owner?->getId() ?? '0').':'.$start->format('Y-m-d')
            : 's:'.$account->getId().':'.$start->format('Y-m-d');
        $found = $this->entityManager->getRepository(Budget::class)->findOneBy(['scopeKey' => $key]);

        return $found instanceof Budget ? $found : null;
    }

    private function applicable(Account $account, \DateTimeInterface $month, bool $private, ?User $owner): ?Budget
    {
        $start = $this->monthStart($month);
        $qb = $this->entityManager->createQueryBuilder()
            ->select('b')
            ->from(Budget::class, 'b')
            ->where('b.account = :account')
            ->andWhere('b.personal = :private')
            ->andWhere('b.effectiveFrom <= :month')
            ->setParameter('account', $account)
            ->setParameter('private', $private)
            ->setParameter('month', $start)
            ->orderBy('b.effectiveFrom', 'DESC')
            ->setMaxResults(1);
        if ($private) {
            $qb->andWhere('b.owner = :owner')->setParameter('owner', $owner);
        } else {
            $qb->andWhere('b.owner IS NULL');
        }
        $found = $qb->getQuery()->getOneOrNullResult();

        return $found instanceof Budget ? $found : null;
    }

    /**
     * @return list<array{categoryId: int, plannedSum: string}>
     */
    private function serializeItems(Budget $budget): array
    {
        $items = [];
        foreach ($budget->getItems() as $item) {
            $items[] = [
                'categoryId' => (int) $item->getCategory()->getId(),
                'plannedSum' => $item->getPlannedSum(),
            ];
        }

        return $items;
    }
}
