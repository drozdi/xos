<?php

namespace App\Tests\IncCom;

use IncCom\Math\Decimal;
use PHPUnit\Framework\TestCase;

class DecimalTest extends TestCase
{
    public function testMatchesNativeBcmath(): void
    {
        if (!\function_exists('bcadd') || !\extension_loaded('bcmath')) {
            self::markTestSkipped('ext-bcmath is required for comparison');
        }

        $pairs = [
            ['0.00', '0.00', 2],
            ['10.50', '0.25', 2],
            ['-3.40', '1.15', 2],
            ['2.000', '45.00', 2],
            ['9000', '2.000', 2],
            ['1', '3', 2],
            ['1', '0.001', 0],
            ['1.9', '1.1', 0],
            ['0.1', '0.2', 3],
            ['-0.01', '0.00', 2],
        ];

        foreach ($pairs as [$left, $right, $scale]) {
            self::assertSame(bcadd($left, $right, $scale), Decimal::add($left, $right, $scale), "add $left $right");
            self::assertSame(bcsub($left, $right, $scale), Decimal::sub($left, $right, $scale), "sub $left $right");
            self::assertSame(bcmul($left, $right, $scale), Decimal::mul($left, $right, $scale), "mul $left $right");
            self::assertSame(bccomp($left, $right, $scale), Decimal::compare($left, $right, $scale), "cmp $left $right");
            if ($right !== '0' && $right !== '0.00' && $right !== '0.000') {
                self::assertSame(bcdiv($left, $right, $scale), Decimal::div($left, $right, $scale), "div $left $right");
            }
        }
    }
}
