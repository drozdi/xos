<?php

namespace IncCom\Repository;

use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use IncCom\Entity\TransactionItem;

/**
 * @extends \AbstractRepository<TransactionItem>
 *
 * @method TransactionItem|null find($id, $lockMode = null, $lockVersion = null)
 * @method TransactionItem|null findOneBy(array $criteria, array $orderBy = null)
 * @method TransactionItem[]    findAll()
 * @method TransactionItem[]    findBy(array $criteria, array $orderBy = null, $limit = null, $offset = null)
 */
class TransactionItemRepository extends \AbstractRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, TransactionItem::class);
    }

    public function save(TransactionItem $entity, bool $flush = false): void
    {
        if (!(bool) $entity->getId()) {
            $this->getEntityManager()->persist($entity);
        }

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }

    public function remove(TransactionItem $entity, bool $flush = false): void
    {
        $this->getEntityManager()->remove($entity);

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }

    /**
     * @param array<string, mixed> $filters
     */
    public function createSearchQueryBuilder(array $filters): QueryBuilder
    {
        $query = $this->createQueryBuilder('ti')
            ->addSelect('t', 'a', 'c', 'p')
            ->innerJoin('ti.transaction', 't')
            ->innerJoin('t.account', 'a')
            ->innerJoin('ti.category', 'c')
            ->leftJoin('ti.item', 'p')
            ->andWhere('t.transfer IS NULL');

        $this->applySearchFilters($query, $filters);

        return $query
            ->orderBy('t.date', 'DESC')
            ->addOrderBy('t.id', 'DESC')
            ->addOrderBy('ti.id', 'ASC');
    }

    /**
     * @param array<string, mixed> $filters
     *
     * @return list<array{currency: string, expense: string, income: string}>
     */
    public function summarizeSearch(array $filters): array
    {
        $search = mb_strtolower(trim((string) ($filters['q'] ?? '')));
        if ('' === $search) {
            return [];
        }

        $query = $this->createQueryBuilder('ti')
            ->select('a.currency AS currency')
            ->addSelect('t.type AS type')
            ->addSelect('ti.sum AS sum')
            ->innerJoin('ti.transaction', 't')
            ->innerJoin('t.account', 'a')
            ->innerJoin('ti.category', 'c')
            ->leftJoin('ti.item', 'p')
            ->andWhere('t.transfer IS NULL');

        $this->applySearchFilters($query, $filters);

        $buckets = [];
        foreach ($query->getQuery()->getArrayResult() as $row) {
            $currency = (string) ($row['currency'] ?: 'RUB');
            if (!isset($buckets[$currency])) {
                $buckets[$currency] = [
                    'currency' => $currency,
                    'expense' => '0.00',
                    'income' => '0.00',
                ];
            }
            $type = $row['type'];
            $typeValue = $type instanceof \BackedEnum ? $type->value : (string) $type;
            $key = 'income' === $typeValue ? 'income' : 'expense';
            $amount = number_format((float) $row['sum'], 2, '.', '');
            $buckets[$currency][$key] = bcadd($buckets[$currency][$key], $amount, 2);
        }

        ksort($buckets);

        return array_values($buckets);
    }

    /**
     * @param array<string, mixed> $filters
     */
    private function applySearchFilters(QueryBuilder $query, array $filters): void
    {
        $accountId = isset($filters['account']) ? (int) $filters['account'] : 0;
        if ($accountId > 0) {
            $query->andWhere('a.id = :itemSearchAccountId');
            $query->setParameter('itemSearchAccountId', $accountId);
        } else {
            $accountIds = [];
            if (!empty($filters['accounts']) && is_array($filters['accounts'])) {
                $accountIds = array_values(array_filter(
                    array_map(intval(...), $filters['accounts']),
                    static fn (int $id): bool => $id > 0,
                ));
            }
            if ($accountIds === []) {
                $query->andWhere('1 = 0');
            } else {
                $query->andWhere($query->expr()->in('a.id', ':itemSearchAccountIds'));
                $query->setParameter('itemSearchAccountIds', $accountIds);
            }
        }

        $kind = (string) ($filters['kind'] ?? '');
        if ('expense' === $kind || 'income' === $kind) {
            $query->andWhere('t.type = :itemSearchKind');
            $query->setParameter('itemSearchKind', $kind);
        }

        if (!empty($filters['dateFrom'])) {
            $query->andWhere('t.date >= :itemSearchDateFrom');
            $query->setParameter('itemSearchDateFrom', new \DateTime((string) $filters['dateFrom']));
        }

        if (!empty($filters['dateTo'])) {
            $query->andWhere('t.date <= :itemSearchDateTo');
            $query->setParameter('itemSearchDateTo', new \DateTime((string) $filters['dateTo']));
        }

        $search = mb_strtolower(trim((string) ($filters['q'] ?? '')));
        if ('' === $search) {
            $query->andWhere('1 = 0');

            return;
        }

        $query->andWhere($query->expr()->orX(
            'LOWER(COALESCE(ti.name, \'\')) LIKE :itemSearch',
            'LOWER(COALESCE(p.label, \'\')) LIKE :itemSearch',
            'LOWER(COALESCE(c.label, \'\')) LIKE :itemSearch',
            'LOWER(COALESCE(c.keywords, \'\')) LIKE :itemSearch',
        ));
        $query->setParameter('itemSearch', '%'.$search.'%');
    }
}
