<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\AccountProduct;
use IncCom\Entity\Category;
use IncCom\Entity\Product;
use IncCom\Repository\CategoryRepository;
use IncCom\Repository\ProductRepository;

final class CategoryCatalog
{
    public function __construct(
        private readonly CategoryRepository $categories,
        private readonly ProductRepository $products,
        private readonly EntityManagerInterface $entityManager,
    ) {
    }

    public function ensureDefaults(Account $account): void
    {
        foreach (['expense', 'income'] as $type) {
            if ($this->findDefault($account, $type) instanceof Category) {
                continue;
            }
            $category = new Category();
            $category->setAccount($account);
            $category->setLabel('Без категории');
            $category->setType($type);
            $category->setSort(0);
            $category->setDefault(true);
            $this->entityManager->persist($category);
        }
        $this->entityManager->flush();
    }

    public function defaultFor(Account $account, string $type): Category
    {
        $this->ensureDefaults($account);
        $category = $this->findDefault($account, $type);
        if (!$category instanceof Category) {
            throw new \RuntimeException('Default category is missing.');
        }

        return $category;
    }

    public function suggest(Account $account, string $name): Category
    {
        $product = $this->products->findOneByName($name);
        if ($product instanceof Product) {
            $stored = $this->stored($account, $product);
            if ($stored instanceof Category) {
                return $stored;
            }
        }

        return $this->match($account, 'expense', $name);
    }

    public function assign(Account $account, Product $product, Category $category): void
    {
        if ('expense' !== $category->getType() || $category->getAccount()?->getId() !== $account->getId()) {
            return;
        }
        $link = $this->entityManager->getRepository(AccountProduct::class)->findOneBy([
            'account' => $account,
            'product' => $product,
        ]);
        if (!$link instanceof AccountProduct) {
            $link = new AccountProduct();
            $link->setAccount($account);
            $link->setProduct($product);
            $this->entityManager->persist($link);
        }
        $link->setCategory($category);
        $this->entityManager->flush();
    }

    public function match(Account $account, string $type, string $name): Category
    {
        $needle = $this->normalize($name);
        $best = null;
        $bestLength = 0;
        foreach ($this->categories->findBy(['account' => $account, 'type' => $type]) as $category) {
            if (!$category instanceof Category || $category->isDefault()) {
                continue;
            }
            foreach ($this->keywords($category) as $keyword) {
                if ('' === $keyword || !str_contains($needle, $keyword)) {
                    continue;
                }
                $length = mb_strlen($keyword);
                if ($length > $bestLength) {
                    $best = $category;
                    $bestLength = $length;
                }
            }
        }

        return $best ?? $this->defaultFor($account, $type);
    }

    private function stored(Account $account, Product $product): ?Category
    {
        $link = $this->entityManager->getRepository(AccountProduct::class)->findOneBy([
            'account' => $account,
            'product' => $product,
        ]);

        return $link instanceof AccountProduct ? $link->getCategory() : null;
    }

    private function findDefault(Account $account, string $type): ?Category
    {
        $found = $this->categories->findOneBy([
            'account' => $account,
            'type' => $type,
            'isDefault' => true,
        ]);

        return $found instanceof Category ? $found : null;
    }

    /**
     * @return list<string>
     */
    private function keywords(Category $category): array
    {
        $raw = str_replace(["\r", ';'], ["\n", ','], (string) $category->getKeywords());
        $parts = preg_split('/[\n,]+/u', mb_strtolower($raw)) ?: [];

        return array_values(array_filter(array_map(fn (string $part): string => $this->normalize($part), $parts)));
    }

    private function normalize(string $value): string
    {
        $value = mb_strtolower(trim($value));
        $value = preg_replace('/[^\p{L}\p{N}]+/u', ' ', $value) ?? $value;

        return trim(preg_replace('/\s+/u', ' ', $value) ?? $value);
    }
}
