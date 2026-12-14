<?php

namespace IncCom\Repository;

use Doctrine\ORM\QueryBuilder;
use Doctrine\Persistence\ManagerRegistry;
use IncCom\Entity\AccountProduct;
use IncCom\Entity\Product;

/**
 * @extends \AbstractRepository<Product>
 *
 * @method Product|null find($id, $lockMode = null, $lockVersion = null)
 * @method Product|null findOneBy(array $criteria, array $orderBy = null)
 * @method Product[]    findAll()
 * @method Product[]    findBy(array $criteria, array $orderBy = null, $limit = null, $offset = null)
 */
class ProductRepository extends \AbstractRepository
{
    public function __construct(ManagerRegistry $registry)
    {
        parent::__construct($registry, Product::class);
    }

    protected function filter($query, array $filters = [], string $n = 'en'): QueryBuilder
    {
        unset($filters['user'], $filters['account'], $filters['category']);

        if (!empty($filters['search']) && is_string($filters['search'])) {
            $search = '%'.addcslashes($filters['search'], '%_').'%';
            $query->andWhere($query->expr()->orX(
                $query->expr()->like($n.'.label', ':productSearch'),
                $query->expr()->like($n.'.description', ':productSearch'),
            ));
            $query->setParameter('productSearch', $search);
            unset($filters['search']);
        }

        return parent::filter($query, $filters, $n);
    }

    /**
     * @param list<int> $productIds
     *
     * @return array<int, array{categoryId: int, categoryLabel: string}>
     */
    public function categoriesForAccount(int $accountId, array $productIds): array
    {
        if ($accountId <= 0 || $productIds === []) {
            return [];
        }
        $rows = $this->getEntityManager()->createQueryBuilder()
            ->select('IDENTITY(link.product) AS productId', 'category.id AS categoryId', 'category.label AS categoryLabel')
            ->from(AccountProduct::class, 'link')
            ->join('link.category', 'category')
            ->where('IDENTITY(link.account) = :accountId')
            ->andWhere('IDENTITY(link.product) IN (:productIds)')
            ->setParameter('accountId', $accountId)
            ->setParameter('productIds', $productIds)
            ->getQuery()
            ->getArrayResult();
        $map = [];
        foreach ($rows as $row) {
            $map[(int) $row['productId']] = [
                'categoryId' => (int) $row['categoryId'],
                'categoryLabel' => (string) $row['categoryLabel'],
            ];
        }

        return $map;
    }

    public function findOneByName(string $name): ?Product
    {
        return $this->findOneBy(['label' => $name]);
    }

    public function save(Product $entity, bool $flush = false): void
    {
        if (!(bool) $entity->getId()) {
            $this->getEntityManager()->persist($entity);
        }

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }

    public function remove(Product $entity, bool $flush = false): void
    {
        $this->getEntityManager()->remove($entity);

        if ($flush) {
            $this->getEntityManager()->flush();
        }
    }
}
