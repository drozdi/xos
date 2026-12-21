<?php

namespace App\Tests\Http;

use App\Http\PageQuery;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpFoundation\Request;

final class PageQueryTest extends TestCase
{
    public function testPageSize(): void
    {
        $query = PageQuery::fromRequest(new Request(['page' => '2', 'size' => '10']));

        self::assertSame(2, $query['page']);
        self::assertSame(10, $query['size']);
        self::assertSame(10, $query['offset']);
    }

    public function testLegacyOffset(): void
    {
        $query = PageQuery::fromRequest(new Request(['limit' => '20', 'offset' => '40']));

        self::assertSame(3, $query['page']);
        self::assertSame(40, $query['offset']);
    }

    public function testListPayloadTreatsOffsetAsPageAndClampsSize(): void
    {
        $query = PageQuery::fromListPayload(['limit' => 500, 'offset' => 2]);

        self::assertSame(2, $query['page']);
        self::assertSame(200, $query['limit']);
        self::assertSame(2, $query['offset']);
    }

    public function testListPayloadAcceptsPageAndSize(): void
    {
        $query = PageQuery::fromListPayload(['page' => 3, 'size' => 25]);

        self::assertSame(3, $query['page']);
        self::assertSame(25, $query['size']);
        self::assertSame(3, $query['offset']);
    }
}
