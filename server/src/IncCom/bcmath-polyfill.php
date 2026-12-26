<?php

declare(strict_types=1);

/**
 * Production PHP may run without ext-bcmath. IncCom stores money as decimal strings.
 */
if (!function_exists('bccomp')) {
    function bccomp(string $num1, string $num2, ?int $scale = null): int
    {
        return IncCom\Math\Decimal::compare($num1, $num2, $scale ?? 0);
    }
}

if (!function_exists('bcadd')) {
    function bcadd(string $num1, string $num2, ?int $scale = null): string
    {
        return IncCom\Math\Decimal::add($num1, $num2, $scale ?? 0);
    }
}

if (!function_exists('bcsub')) {
    function bcsub(string $num1, string $num2, ?int $scale = null): string
    {
        return IncCom\Math\Decimal::sub($num1, $num2, $scale ?? 0);
    }
}

if (!function_exists('bcmul')) {
    function bcmul(string $num1, string $num2, ?int $scale = null): string
    {
        return IncCom\Math\Decimal::mul($num1, $num2, $scale ?? 0);
    }
}

if (!function_exists('bcdiv')) {
    function bcdiv(string $num1, string $num2, ?int $scale = null): ?string
    {
        return IncCom\Math\Decimal::div($num1, $num2, $scale ?? 0);
    }
}
