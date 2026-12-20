<?php

namespace App\Tests\Main;

use Main\Entity\User;
use PHPUnit\Framework\TestCase;

class UserActiveToTest extends TestCase
{
    public function testActiveToFormatWhenEndDateIsEmpty(): void
    {
        $user = new User();
        $user->setActiveFrom(new \DateTime('2026-01-01 00:00:00'));

        self::assertNull($user->getActiveTo('Y-m-d H:i:s'));
    }

    public function testActiveToFormatWhenEndDateIsSet(): void
    {
        $user = new User();
        $user->setActiveFrom(new \DateTime('2026-01-01 00:00:00'));
        $user->setActiveTo(new \DateTime('2026-12-31 23:59:00'));

        self::assertSame('2026-12-31 23:59:00', $user->getActiveTo('Y-m-d H:i:s'));
    }
}
