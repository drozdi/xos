<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Category;
use IncCom\Exception\UserMessageException;
use IncCom\Repository\CategoryRepository;

final class CategoryReorderService
{
    public function __construct(
        private readonly CategoryRepository $categoryRepository,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    /**
     * @param list<array{id: int, parentId: int|null, order: int}> $items
     */
    public function reorder(Account $account, array $items): int
    {
        $updated = 0;
        foreach ($items as $item) {
            $category = $this->categoryRepository->find($item['id']);
            if (!$category instanceof Category || $category->getAccount()?->getId() !== $account->getId()) {
                throw new UserMessageException('CATEGORY_NOT_FOUND', 'Статья не найдена.', status: 404);
            }
            if ($category->isDefault()) {
                continue;
            }
            $parent = null;
            if ($item['parentId'] !== null) {
                $parent = $this->categoryRepository->find($item['parentId']);
                if (!$parent instanceof Category) {
                    throw new UserMessageException('CATEGORY_PARENT_NOT_FOUND', 'Родительская статья не найдена.', status: 422);
                }
            }
            $this->assertParent($category, $parent);
            $category->setParent($parent);
            $category->setSort($item['order']);
            $this->categoryRepository->save($category, false);
            ++$updated;
        }
        $this->entityManager->flush();

        return $updated;
    }

    public function assertParent(Category $category, ?Category $parent): void
    {
        if ($parent === null) {
            return;
        }
        if ($parent->isDefault()) {
            throw new UserMessageException('CATEGORY_DEFAULT_PARENT', 'В «Без категории» нельзя вкладывать статьи.', status: 422);
        }
        if ($category->getId() !== null && $parent->getId() === $category->getId()) {
            throw new UserMessageException('CATEGORY_PARENT_SELF', 'Статья не может быть родителем самой себя.', status: 422);
        }
        if (
            $category->getAccount()?->getId() !== null
            && $parent->getAccount()?->getId() !== $category->getAccount()?->getId()
        ) {
            throw new UserMessageException('CATEGORY_PARENT_ACCOUNT', 'Родительская статья должна быть того же счёта.', status: 422);
        }
        if ($category->getType() !== null && $parent->getType() !== $category->getType()) {
            throw new UserMessageException('CATEGORY_PARENT_TYPE', 'Родительская статья должна быть того же типа.', status: 422);
        }
        $current = $parent;
        $seen = [];
        while ($current instanceof Category) {
            $currentId = $current->getId();
            if ($currentId !== null && $category->getId() !== null && $currentId === $category->getId()) {
                throw new UserMessageException('CATEGORY_PARENT_CYCLE', 'Нельзя переместить статью в собственного потомка.', status: 422);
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
