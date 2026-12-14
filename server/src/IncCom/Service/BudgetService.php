<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Budget;
use IncCom\Entity\BudgetItem;
use IncCom\Entity\Category;
use IncCom\Entity\TransactionItem;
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
     * @return array{budget: Budget|null, items: list<array{categoryId: int, plannedSum: string, label: string}>}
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

    /**
     * @return list<array{categoryId: int, label: string, fact: string}>
     */
    public function facts(Account $account, \DateTimeInterface $from, \DateTimeInterface $to): array
    {
        $rows = $this->entityManager->createQueryBuilder()
            ->select('c.id AS categoryId', 'SUM(i.sum) AS fact')
            ->from(TransactionItem::class, 'i')
            ->join('i.transaction', 't')
            ->join('i.category', 'c')
            ->where('t.account = :account')
            ->andWhere('t.type = :type')
            ->andWhere('t.transfer IS NULL')
            ->andWhere('t.date >= :from AND t.date <= :to')
            ->groupBy('c.id')
            ->setParameter('account', $account)
            ->setParameter('type', 'expense')
            ->setParameter('from', $from)
            ->setParameter('to', $to)
            ->getQuery()
            ->getArrayResult();
        $categories = $this->categories->findBy(['account' => $account, 'type' => 'expense']);
        $byId = [];
        foreach ($categories as $category) {
            $byId[(int) $category->getId()] = $category;
        }
        $sums = [];
        foreach ($rows as $row) {
            $id = (int) $row['categoryId'];
            $guard = 0;
            while (isset($byId[$id]) && $byId[$id]->getParent() instanceof Category && $guard < 30) {
                $parent = $byId[$id]->getParent();
                $id = (int) $parent->getId();
                ++$guard;
            }
            if (!isset($byId[$id]) || $byId[$id]->getParent() instanceof Category) {
                continue;
            }
            $sums[$id] = ($sums[$id] ?? 0) + (float) $row['fact'];
        }
        $result = [];
        foreach ($sums as $id => $fact) {
            $result[] = [
                'categoryId' => $id,
                'label' => $byId[$id]->getLabel(),
                'fact' => number_format($fact, 2, '.', ''),
            ];
        }

        return $result;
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
     * @return list<array{categoryId: int, plannedSum: string, label: string}>
     */
    private function serializeItems(Budget $budget): array
    {
        $items = [];
        foreach ($budget->getItems() as $item) {
            $items[] = [
                'categoryId' => (int) $item->getCategory()->getId(),
                'label' => $item->getCategory()->getLabel(),
                'plannedSum' => $item->getPlannedSum(),
            ];
        }

        return $items;
    }
}
