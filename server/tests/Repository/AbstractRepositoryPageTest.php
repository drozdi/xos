<?php

namespace App\Tests\Repository;

use App\Tests\AuthWebTestCase;
use Main\Repository\UserRepository;

class AbstractRepositoryPageTest extends AuthWebTestCase
{
    public function testFindPageClampsSizeAndLegacyOffsetIsNotNegative(): void
    {
        $client = static::createClient();
        $this->prepareAuthDatabase($client);
        $repository = static::getContainer()->get(UserRepository::class);

        $first = $repository->getPageQueryBuilder([], [['key' => 'id', 'order' => 'ASC']], 1, 5000);
        self::assertSame(200, $first->getMaxResults());
        self::assertSame(0, $first->getFirstResult());

        $second = $repository->getPageQueryBuilder([], [['key' => 'id', 'order' => 'ASC']], 2, 10);
        self::assertSame(10, $second->getMaxResults());
        self::assertSame(10, $second->getFirstResult());

        $legacy = $repository->getQueryBuilder([], [], 20, 0);
        self::assertSame(0, $legacy->getFirstResult());

        $legacyClamped = $repository->getQueryBuilder([], [], 500, 1);
        self::assertSame(200, $legacyClamped->getMaxResults());

        $clamped = $repository->getPageQueryBuilder([], [], 1, 500);
        self::assertSame(200, $clamped->getMaxResults());
    }
}
