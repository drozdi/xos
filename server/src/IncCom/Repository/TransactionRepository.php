<?php

namespace IncCom\Repository;

use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use IncCom\Entity\Transaction;
use IncCom\Entity\TransactionItem;

/**
 * @extends \AbstractRepository<Transaction>
 *
 * @method Transaction|null find($id, $lockMode = null, $lockVersion = null)
 * @method Transaction|null findOneBy(array $criteria, array $orderBy = null)
 * @method Transaction[]    findAll()
 * @method Transaction[]    findBy(array $criteria, array $orderBy = null, $limit = null, $offset = null)
 */
class TransactionRepository extends \AbstractRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Transaction::class);
    }

    protected function filter($query, array $filters = [], string $n = 'en'): QueryBuilder
    {
        $authorFilter = $filters['author'] ?? $filters['owner'] ?? null;
        if (array_key_exists('author', $filters) || array_key_exists('owner', $filters)) {
            if (null === $authorFilter) {
                $query->andWhere($n.'.author IS NULL');
            } elseif (is_int($authorFilter) && $authorFilter > 0) {
                $query->andWhere($this->fieldVal($n.'.author', $authorFilter));
            }
        }
        unset($filters['owner'], $filters['author']);

        if (array_key_exists('account', $filters)) {
            $accountId = (int) $filters['account'];
            unset($filters['account']);
            if ($accountId > 0) {
                $query->andWhere($query->expr()->eq("IDENTITY({$n}.account)", ':txnAccountId'));
                $query->setParameter('txnAccountId', $accountId);
            }
        }

        if (!empty($filters['accounts']) && is_array($filters['accounts'])) {
            $accountIds = array_values(array_filter(array_map(intval(...), $filters['accounts']), static fn (int $id): bool => $id > 0));
            unset($filters['accounts']);
            if ($accountIds === []) {
                $query->andWhere('1 = 0');
            } else {
                $query->andWhere($query->expr()->in("IDENTITY({$n}.account)", ':txnAccountIds'));
                $query->setParameter('txnAccountIds', $accountIds);
            }
        }

        if (!empty($filters['kind'])) {
            $kind = (string) $filters['kind'];
            unset($filters['kind']);
            if ('transfer' === $kind) {
                $query->andWhere($n.'.transfer IS NOT NULL');
            } elseif ('income' === $kind || 'expense' === $kind) {
                $query->andWhere($n.'.type = :txnKindType');
                $query->andWhere($n.'.transfer IS NULL');
                $query->setParameter('txnKindType', $kind);
            } elseif ('regular' === $kind) {
                $query->andWhere($n.'.transfer IS NULL');
            }
        }

        if (array_key_exists('category', $filters)) {
            $categoryId = (int) $filters['category'];
            unset($filters['category']);
            if ($categoryId > 0) {
                $query->andWhere(sprintf(
                    'EXISTS (SELECT 1 FROM %s txnItemFilter WHERE txnItemFilter.transaction = %s AND IDENTITY(txnItemFilter.category) = :txnItemCategoryId)',
                    TransactionItem::class,
                    $n,
                ));
                $query->setParameter('txnItemCategoryId', $categoryId);
            }
        }

        if (!empty($filters['dateFrom'])) {
            $query->andWhere($n.'.date >= :txnDateFrom');
            $query->setParameter('txnDateFrom', new \DateTime((string) $filters['dateFrom']));
            unset($filters['dateFrom']);
        }

        if (!empty($filters['dateTo'])) {
            $query->andWhere($n.'.date <= :txnDateTo');
            $query->setParameter('txnDateTo', new \DateTime((string) $filters['dateTo']));
            unset($filters['dateTo']);
        }

        if (array_key_exists('deviceId', $filters) || array_key_exists('device', $filters)) {
            $rawDevice = array_key_exists('deviceId', $filters) ? $filters['deviceId'] : $filters['device'];
            $deviceId = (int) $rawDevice;
            unset($filters['deviceId'], $filters['device']);
            if ($deviceId > 0) {
                $query->andWhere($n.'.deviceId = :txnDeviceId');
                $query->setParameter('txnDeviceId', $deviceId);
            }
        }

        return parent::filter($query, $filters, $n);
    }

    public function save(Transaction $entity, bool $flush = false): void
    {
        if (!(bool) $entity->getId()) {
            $this->getEntityManager()->persist($entity);
        }

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }

    public function remove(Transaction $entity, bool $flush = false): void
    {
        $this->getEntityManager()->remove($entity);

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }
}
