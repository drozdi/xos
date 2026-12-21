<?php

use Doctrine\Bundle\DoctrineBundle\Repository\ServiceEntityRepository;
use Doctrine\ORM\QueryBuilder;

class AbstractRepository extends ServiceEntityRepository
{
    /**
     * Legacy helper kept for old repositories that still build custom joins.
     * Prefer `applyFieldFilter()` in new code.
     */
    protected function fieldVal(string $field, mixed $val): ?string
    {
        $not = false;
        if (str_ends_with($field, '!')) {
            $not = true;
            $field = substr($field, 0, -1);
        }
        if (!preg_match('/^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)+$/', $field)) {
            throw new InvalidArgumentException(sprintf('Invalid filter field: %s', $field));
        }

        if (null === $val) {
            return $field.' IS '.($not ? 'NOT ' : '').'NULL';
        }

        if (is_array($val)) {
            if ([] === $val) {
                return null;
            }

            $items = array_map(fn (mixed $item): string => $this->quoteDqlLiteral($item), array_values($val));

            return sprintf(
                '%s %sIN (%s)',
                $field,
                $not ? 'NOT ' : '',
                implode(', ', $items),
            );
        }

        return sprintf(
            '%s %s %s',
            $field,
            $not ? '<>' : '=',
            $this->quoteDqlLiteral($val),
        );
    }

    protected function quoteDqlLiteral(mixed $value): string
    {
        if (null === $value) {
            return 'NULL';
        }
        if (is_bool($value)) {
            return $value ? 'true' : 'false';
        }
        if (is_int($value) || is_float($value)) {
            return (string) $value;
        }

        return "'".str_replace("'", "''", (string) $value)."'";
    }

    protected function applyFieldFilter(QueryBuilder $query, string $alias, string $field, mixed $value, int &$paramCounter): void
    {
        $not = str_ends_with($field, '!');
        if ($not) {
            $field = substr($field, 0, -1);
        }
        if (!preg_match('/^\w+$/', $field)) {
            throw new InvalidArgumentException(sprintf('Invalid filter field: %s', $field));
        }

        $path = $alias.'.'.$field;
        $param = 'filter_'.$paramCounter++;

        if (null === $value) {
            $query->andWhere($path.' IS '.($not ? 'NOT ' : '').'NULL');

            return;
        }

        if (is_array($value) && count($value) > 0) {
            $query->andWhere($query->expr()->{$not ? 'notIn' : 'in'}($path, ':'.$param));
            $query->setParameter($param, array_values($value));

            return;
        }

        $query->andWhere($path.($not ? ' <>' : '=').' :'.$param);
        $query->setParameter($param, $value);
    }

    protected function filter(QueryBuilder $query, array $filters = [], string $n = 'en'): QueryBuilder
    {
        $paramCounter = 0;
        foreach ($filters as $field => $value) {
            $this->applyFieldFilter($query, $n, (string) $field, $value, $paramCounter);
        }

        return $query;
    }

    protected function order(QueryBuilder $query, array $sort = [], string $n = 'en'): QueryBuilder
    {
        if (count($sort) > 0) {
            foreach ($sort as $sortBy) {
                $key = (string) ($sortBy['key'] ?? '');
                if (!preg_match('/^\w+$/', $key)) {
                    continue;
                }
                $order = strtoupper((string) ($sortBy['order'] ?? 'ASC')) === 'DESC' ? 'DESC' : 'ASC';
                $query->addOrderBy($n.'.'.$key, $order);
            }
        }

        return $query;
    }

    public const MAX_LIMIT = 200;

    public function getQueryBuilder(array $filters = [], array $sort = [], int $limit = 0, int $offset = 1, string $n = 'en'): QueryBuilder
    {
        $query = $this->createQueryBuilder($n);
        $query = $this->filter($query, $filters, $n);
        $query = $this->order($query, $sort, $n);
        if ($limit > 0) {
            $limit = min(self::MAX_LIMIT, $limit);
            $query->setMaxResults($limit);
            $page = max(1, $offset);
            $query->setFirstResult($limit * ($page - 1));
        }

        return $query;
    }

    /** @deprecated Use findPage(). Offset is a 1-based page number. */
    public function findFilter(array $filters = [], array $sort = [], int $limit = 0, int $offset = 1, string $n = 'en'): array
    {
        return $this->getQueryBuilder($filters, $sort, $limit, $offset, $n)->getQuery()->execute();
    }

    /**
     * @param array<string, mixed>                            $filters
     * @param array<int, array{key?: string, order?: string}> $sort
     */
    public function getPageQueryBuilder(array $filters = [], array $sort = [], int $page = 1, int $size = 50, string $n = 'en'): QueryBuilder
    {
        $page = max(1, $page);
        $size = max(1, min(self::MAX_LIMIT, $size));
        $query = $this->createQueryBuilder($n);
        $query = $this->filter($query, $filters, $n);
        $query = $this->order($query, $sort, $n);
        $query->setMaxResults($size);
        $query->setFirstResult(($page - 1) * $size);

        return $query;
    }

    /**
     * @param array<string, mixed>                            $filters
     * @param array<int, array{key?: string, order?: string}> $sort
     *
     * @return list<mixed>
     */
    public function findPage(array $filters = [], array $sort = [], int $page = 1, int $size = 50, string $n = 'en'): array
    {
        return $this->getPageQueryBuilder($filters, $sort, $page, $size, $n)->getQuery()->execute();
    }

    /**
     * Positive limit is a page size and offset is a 1-based page. Limit <= 0 returns every matching row.
     *
     * @param array<string, mixed>                            $filters
     * @param array<int, array{key?: string, order?: string}> $sort
     *
     * @return list<mixed>
     */
    public function fetchList(array $filters = [], array $sort = [], int $limit = 0, int $offset = 1, string $n = 'en'): array
    {
        if ($limit > 0) {
            return $this->findPage($filters, $sort, max(1, $offset), $limit, $n);
        }

        return $this->getQueryBuilder($filters, $sort, $limit, max(1, $offset), $n)->getQuery()->execute();
    }

    public function cnt(array $filters = []): int
    {
        $query = $this->createQueryBuilder('s');
        $query = $this->filter($query, $filters, 's');
        $query->select($query->expr()->countDistinct('s'));

        return (int) $query->getQuery()->execute()[0][1];
    }
}
