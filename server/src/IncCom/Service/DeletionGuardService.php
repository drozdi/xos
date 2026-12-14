<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Category;
use IncCom\Entity\Product;
use IncCom\Entity\Transaction;
use IncCom\Entity\TransactionItem;
use IncCom\Exception\UserMessageException;

/**
 * Pre-deletion dependency checks for accounts, categories, products and tags.
 */
class DeletionGuardService
{
    public function __construct(
        private readonly EntityManagerInterface $em,
    ) {
    }

    public function assertAccountDeletable(Account $account): void
    {
        $count = (int) $this->em->createQueryBuilder()
            ->select('COUNT(t.id)')
            ->from(Transaction::class, 't')
            ->where('t.account = :account')
            ->setParameter('account', $account)
            ->getQuery()
            ->getSingleScalarResult();

        if ($count > 0) {
            throw new UserMessageException('ACCOUNT_HAS_TRANSACTIONS', 'Нельзя удалить счёт: на нём есть операции.', ['count' => $count]);
        }
    }

    public function countCategoryUsage(Category $category): int
    {
        $items = (int) $this->em->createQueryBuilder()
            ->select('COUNT(ti.id)')
            ->from(TransactionItem::class, 'ti')
            ->where('ti.category = :category')
            ->setParameter('category', $category)
            ->getQuery()
            ->getSingleScalarResult();

        $links = (int) $this->em->createQueryBuilder()
            ->select('COUNT(link.id)')
            ->from(\IncCom\Entity\AccountProduct::class, 'link')
            ->where('link.category = :category')
            ->setParameter('category', $category)
            ->getQuery()
            ->getSingleScalarResult();

        return $items + $links;
    }

    public function assertCategoryDeletable(Category $category): void
    {
        $count = $this->countCategoryUsage($category);
        if ($count > 0) {
            throw new UserMessageException('CATEGORY_IN_USE', sprintf('Статья используется в %d операциях.', $count), ['count' => $count]);
        }
    }

    public function assertItemDeletable(Product $item): void
    {
        $count = (int) $this->em->createQueryBuilder()
            ->select('COUNT(ti.id)')
            ->from(TransactionItem::class, 'ti')
            ->where('ti.item = :item')
            ->setParameter('item', $item)
            ->getQuery()
            ->getSingleScalarResult();

        if ($count > 0) {
            throw new \LogicException('Нельзя удалить товар: он есть в операциях.');
        }
    }
}
