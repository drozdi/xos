<?php

namespace App\Tests\IncCom;

use IncCom\FnsClient\FiscalQrBuilder;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

class FiscalQrBuilderTest extends TestCase
{
    public function testFormatsAmountWithTwoDecimalsAndKeepsScannedTime(): void
    {
        $qr = (new FiscalQrBuilder())->build([
            'fn' => '9287440300634471',
            'fd' => '13571',
            'fp' => '3730902192',
            'amount' => '4850',
            't' => '20200727T1117',
            'n' => '2',
        ]);

        self::assertSame(
            't=20200727T1117&s=4850.00&fn=9287440300634471&i=13571&fp=3730902192&n=2',
            $qr,
        );
    }

    public function testBuildsMoscowTimeWithoutSecondsWhenDateIsUtc(): void
    {
        $qr = (new FiscalQrBuilder())->build([
            'fn' => '1',
            'fd' => '2',
            'fpd' => '3',
            'amount' => 12.5,
            'date' => '2020-07-27T08:17:00+00:00',
        ]);

        self::assertSame('t=20200727T1117&s=12.50&fn=1&i=2&fp=3&n=1', $qr);
    }

    public function testKeepsLocalTimeWhenDateHasNoOffset(): void
    {
        $qr = (new FiscalQrBuilder())->build([
            'fn' => '1',
            'fd' => '2',
            'fp' => '3',
            'amount' => '12.50',
            'date' => '2020-07-27T11:17:00',
        ]);

        self::assertSame('t=20200727T1117&s=12.50&fn=1&i=2&fp=3&n=1', $qr);
    }

    public function testKeepsSecondsFromTheScannedQr(): void
    {
        $qr = (new FiscalQrBuilder())->build([
            'fn' => '1',
            'fd' => '2',
            'fp' => '3',
            'amount' => '10.00',
            't' => '20200727T174700',
            'n' => '1',
        ]);

        self::assertStringStartsWith('t=20200727T174700&s=10.00&', $qr);
    }

    public function testRejectsEmptySum(): void
    {
        $this->expectException(BadRequestHttpException::class);
        (new FiscalQrBuilder())->build([
            'fn' => '1',
            'fd' => '2',
            'fp' => '3',
            'amount' => '0',
            't' => '20200727T1117',
        ]);
    }
}
