<?php

namespace IncCom\Service;

use IncCom\Entity\Account;
use IncCom\Entity\Category;
use IncCom\Entity\Product;
use IncCom\Entity\Transaction;
use IncCom\Entity\TransactionItem;
use IncCom\Entity\Transfer;
use IncCom\Repository\AccountRepository;
use IncCom\Repository\CategoryRepository;
use IncCom\Repository\ProductRepository;
use Main\Entity\User;
use Main\Repository\UserRepository;
use Symfony\Component\Validator\Exception\ValidationFailedException;
use Symfony\Component\Validator\Validator\ValidatorInterface;

class IncComManager extends \AbstractManager
{
    public function __construct(
        ValidatorInterface $Validator,
        private readonly BalanceService $balanceService,
        private readonly TransactionService $transactionService,
        private readonly TransferService $transferService,
        private readonly CategoryCopyService $categoryCopyService,
        private readonly DeletionGuardService $deletionGuardService,
        private readonly CategoryCatalog $categoryCatalog,
    ) {
        parent::__construct($Validator);
    }

    public static function getSubscribedServices(): array
    {
        return parent::getSubscribedServices();
    }

    public function getBalanceService(): BalanceService
    {
        return $this->balanceService;
    }

    public function getTransactionService(): TransactionService
    {
        return $this->transactionService;
    }

    public function getTransferService(): TransferService
    {
        return $this->transferService;
    }

    public function getCategoryCopyService(): CategoryCopyService
    {
        return $this->categoryCopyService;
    }

    public function getDeletionGuardService(): DeletionGuardService
    {
        return $this->deletionGuardService;
    }

    public function transaction(): TransactionService
    {
        return $this->getTransactionService();
    }

    public function transfer(): TransferService
    {
        return $this->getTransferService();
    }

    public function getUserRepository(): ?UserRepository
    {
        return $this->getEntityManager()->getRepository(User::class);
        // return $this->container->getService(UserRepository::class);
    }

    public function getAccountRepository(): ?AccountRepository
    {
        return $this->getEntityManager()->getRepository(Account::class);
        // return $this->container->getService(UserRepository::class);
    }

    public function getCategoryRepository(): ?CategoryRepository
    {
        return $this->getEntityManager()->getRepository(Category::class);
        // return $this->container->getService(UserRepository::class);
    }

    public function getProductRepository(): ?ProductRepository
    {
        return $this->getEntityManager()->getRepository(Product::class);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function createTransaction(array $data, User $author): Transaction
    {
        return $this->getTransactionService()->create($data, $author);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function updateTransaction(Transaction $transaction, array $data, User $author): Transaction
    {
        return $this->getTransactionService()->update($transaction, $data, $author);
    }

    public function deleteTransaction(Transaction $transaction, User $author): void
    {
        $this->getTransactionService()->delete($transaction, $author);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function createTransfer(array $data, User $author): Transfer
    {
        return $this->getTransferService()->create($data, $author);
    }

    /**
     * @param array<string, mixed> $data
     */
    public function updateTransfer(Transfer $transfer, array $data, User $author): Transfer
    {
        return $this->getTransferService()->update($transfer, $data, $author);
    }

    public function deleteTransfer(Transfer $transfer, User $author): void
    {
        $this->getTransferService()->delete($transfer, $author);
    }

    /**
     * @param int[]|null $categoryIds
     *
     * @return array{copied: Category[], skipped: array<int, array{name: string, reason: string}>}
     */
    public function copyCategories(
        int $fromAccountId,
        int $targetAccountId,
        User $user,
        ?string $type = null,
        ?array $categoryIds = null,
    ): array {
        return $this->getCategoryCopyService()->copy(
            $fromAccountId,
            $targetAccountId,
            $user,
            $type,
            $categoryIds,
        );
    }

    public function reassignAccountAuthor(Account $account, User $from, User $to): void
    {
        $this->getEntityManager()->createQuery(
            'UPDATE '.Transaction::class.' operation SET operation.author = :master WHERE operation.account = :account AND operation.author = :author'
        )->setParameter('master', $to)->setParameter('account', $account)->setParameter('author', $from)->execute();

        $this->getEntityManager()->createQuery(
            'UPDATE '.Transfer::class.' transfer SET transfer.author = :master WHERE transfer.author = :author AND (transfer.fromAccount = :account OR transfer.toAccount = :account)'
        )->setParameter('master', $to)->setParameter('author', $from)->setParameter('account', $account)->execute();
    }

    public function deleteAccountEntity(Account $account): void
    {
        $this->getDeletionGuardService()->assertAccountDeletable($account);
        $this->getAccountRepository()->remove($account, true);
    }

    public function deleteCategoryEntity(Category $category, ?int $replaceWithId = null): void
    {
        if ($category->isDefault()) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_DEFAULT', 'Статью «Без категории» удалить нельзя.', status: 422);
        }
        $children = (int) $this->getEntityManager()->createQueryBuilder()
            ->select('COUNT(child.id)')
            ->from(Category::class, 'child')
            ->where('child.parent = :parent')
            ->setParameter('parent', $category)
            ->getQuery()
            ->getSingleScalarResult();
        if ($children > 0) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_HAS_CHILDREN', 'Сначала удалите вложенные статьи.', status: 422);
        }
        $usage = $this->getDeletionGuardService()->countCategoryUsage($category);
        if ($usage > 0) {
            if (null === $replaceWithId || $replaceWithId <= 0) {
                throw new \IncCom\Exception\UserMessageException('CATEGORY_IN_USE', sprintf('Статья используется в %d операциях.', $usage), ['count' => $usage]);
            }
            $replacement = $this->getCategoryRepository()->find($replaceWithId);
            if (
                !$replacement instanceof Category
                || $replacement->getId() === $category->getId()
                || $replacement->getAccount()?->getId() !== $category->getAccount()?->getId()
                || $replacement->getType() !== $category->getType()
            ) {
                throw new \IncCom\Exception\UserMessageException('REPLACE_INVALID', 'Выберите статью того же счёта и типа.', status: 422);
            }
            $this->getEntityManager()->createQuery(
                'UPDATE '.TransactionItem::class.' item SET item.category = :replacement WHERE item.category = :source'
            )->setParameter('replacement', $replacement)->setParameter('source', $category)->execute();
            $this->getEntityManager()->createQuery(
                'UPDATE '.\IncCom\Entity\AccountProduct::class.' link SET link.category = :replacement WHERE link.category = :source'
            )->setParameter('replacement', $replacement)->setParameter('source', $category)->execute();
        }
        $this->getCategoryRepository()->remove($category, true);
    }

    public function deleteProductEntity(Product $product): void
    {
        $this->getDeletionGuardService()->assertItemDeletable($product);
        $this->getProductRepository()->remove($product, true);
    }

    /**
     * @throws ValidationFailedException
     */
    public function account(mixed $account = null, ?array $arAccount = null): Account
    {
        if (is_int($account) && $account > 0) {
            $account = $this->getAccountRepository()->find($account);
        } elseif (is_array($account)) {
            $account = $this->getAccountRepository()->findOneBy($account);
        }
        if (!$account instanceof Account) {
            $account = new Account();
        }
        if (empty($arAccount)) {
            return $account;
        }
        if (array_key_exists('label', $arAccount)) {
            $account->setLabel($arAccount['label']);
        }
        if (array_key_exists('balance', $arAccount)) {
            $account->setBalance($arAccount['balance']);
        }
        if (array_key_exists('sort', $arAccount)) {
            $account->setSort($arAccount['sort']);
        }
        if (array_key_exists('type', $arAccount)) {
            $account->setType($arAccount['type']);
        }
        if (array_key_exists('color', $arAccount) && '' !== ($arAccount['color'] ?? '')) {
            $account->setColor((string) $arAccount['color']);
        }
        if (array_key_exists('icon', $arAccount) && '' !== ($arAccount['icon'] ?? '')) {
            $account->setIcon((string) $arAccount['icon']);
        }
        if (array_key_exists('description', $arAccount)) {
            $account->setDescription($arAccount['description']);
        }
        if (array_key_exists('currency', $arAccount)) {
            $account->setCurrency($arAccount['currency']);
        }
        if (array_key_exists('number', $arAccount)) {
            $account->setNumber($arAccount['number']);
        }
        if (array_key_exists('owner_id', $arAccount)) {
            $account->setMaster($this->getUserRepository()->find((int) $arAccount['owner_id']));
        } elseif (array_key_exists('owner', $arAccount) && $arAccount['owner'] instanceof User) {
            $account->setMaster($arAccount['owner']);
        } elseif (array_key_exists('master_id', $arAccount)) {
            $account->setMaster($this->getUserRepository()->find((int) $arAccount['master_id']));
        } elseif (array_key_exists('master', $arAccount) && $arAccount['master'] instanceof User) {
            $account->setMaster($arAccount['master']);
        }

        $errors = $this->getValidator()->validate($account);
        if (count($errors) > 0) {
            throw new ValidationFailedException($arAccount, $errors);
        }
        $this->getAccountRepository()->save($account, true);
        $this->categoryCatalog->ensureDefaults($account);

        return $account;
    }

    /**
     * @throws ValidationFailedException
     */
    public function category(mixed $category = null, ?array $arCategory = null): Category
    {
        if (is_int($category) && $category > 0) {
            $category = $this->getCategoryRepository()->find($category);
        } elseif (is_array($category)) {
            $category = $this->getCategoryRepository()->findOneBy($category);
        }
        if (!$category instanceof Category) {
            $category = new Category();
        }
        if (empty($arCategory)) {
            return $category;
        }
        if (array_key_exists('label', $arCategory)) {
            $category->setLabel($arCategory['label']);
        }
        if (array_key_exists('sort', $arCategory)) {
            $category->setSort($arCategory['sort']);
        }
        if (array_key_exists('type', $arCategory) && !$category->isDefault()) {
            $category->setType($arCategory['type']);
        }
        if (array_key_exists('keywords', $arCategory)) {
            $category->setKeywords(is_string($arCategory['keywords']) ? $arCategory['keywords'] : null);
        }
        if (array_key_exists('alias', $arCategory)) {
            $category->setAlias(is_string($arCategory['alias']) ? $arCategory['alias'] : null);
        }
        if (array_key_exists('parent_id', $arCategory)) {
            $parent = $arCategory['parent_id'] ? $this->getCategoryRepository()->find((int) $arCategory['parent_id']) : null;
            $this->assertCategoryParent($category, $parent instanceof Category ? $parent : null);
            $category->setParent($parent instanceof Category ? $parent : null);
        }
        if (array_key_exists('account_id', $arCategory)) {
            $category->setAccount($this->getAccountRepository()->find((int) $arCategory['account_id']));
        } elseif (array_key_exists('account', $arCategory) && $arCategory['account'] instanceof Account) {
            $category->setAccount($arCategory['account']);
        }
        if (array_key_exists('owner_id', $arCategory)) {
            $category->setCreatedBy($this->getUserRepository()->find((int) $arCategory['owner_id']));
        } elseif (array_key_exists('created_by_id', $arCategory)) {
            $category->setCreatedBy($this->getUserRepository()->find((int) $arCategory['created_by_id']));
        } elseif (array_key_exists('owner', $arCategory) && $arCategory['owner'] instanceof User) {
            $category->setCreatedBy($arCategory['owner']);
        } elseif (array_key_exists('created_by', $arCategory) && $arCategory['created_by'] instanceof User) {
            $category->setCreatedBy($arCategory['created_by']);
        } elseif (!$category->getCreatedBy()) {
            $category->setCreatedBy($category->getAccount()->getMaster());
        }

        $errors = $this->getValidator()->validate($category);
        if (count($errors) > 0) {
            throw new ValidationFailedException($arCategory, $errors);
        }
        $this->getCategoryRepository()->save($category, true);

        return $category;
    }

    public function assertCategoryParent(Category $category, ?Category $parent): void
    {
        if ($parent === null) {
            return;
        }
        if ($parent->isDefault()) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_DEFAULT_PARENT', 'В «Без категории» нельзя вкладывать статьи.', status: 422);
        }
        if ($category->getId() !== null && $parent->getId() === $category->getId()) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_PARENT_SELF', 'Статья не может быть родителем самой себя.', status: 422);
        }
        if (
            $category->getAccount()?->getId() !== null
            && $parent->getAccount()?->getId() !== $category->getAccount()?->getId()
        ) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_PARENT_ACCOUNT', 'Родительская статья должна быть того же счёта.', status: 422);
        }
        if ($category->getType() !== null && $parent->getType() !== $category->getType()) {
            throw new \IncCom\Exception\UserMessageException('CATEGORY_PARENT_TYPE', 'Родительская статья должна быть того же типа.', status: 422);
        }
        $current = $parent;
        $seen = [];
        while ($current instanceof Category) {
            $currentId = $current->getId();
            if ($currentId !== null && $category->getId() !== null && $currentId === $category->getId()) {
                throw new \IncCom\Exception\UserMessageException('CATEGORY_PARENT_CYCLE', 'Нельзя переместить статью в собственного потомка.', status: 422);
            }
            if ($currentId !== null && isset($seen[$currentId])) {
                break;
            }
            if ($currentId !== null) {
                $seen[$currentId] = true;
            }
            $current = $current->getParent();
        }
    }
}
