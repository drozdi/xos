<?php

declare(strict_types=1);

namespace IncCom\Math;

/**
 * Decimal-string arithmetic used when ext-bcmath is unavailable.
 */
final class Decimal
{
    public static function compare(string $left, string $right, int $scale): int
    {
        $scale = max(0, $scale);
        $a = self::scaled($left, $scale);
        $b = self::scaled($right, $scale);

        return $a <=> $b;
    }

    public static function add(string $left, string $right, int $scale): string
    {
        return self::addSigned($left, $right, $scale, false);
    }

    public static function sub(string $left, string $right, int $scale): string
    {
        return self::addSigned($left, $right, $scale, true);
    }

    public static function mul(string $left, string $right, int $scale): string
    {
        $scale = max(0, $scale);
        [$leftSign, $leftDigits, $leftScale] = self::parts($left);
        [$rightSign, $rightDigits, $rightScale] = self::parts($right);
        $product = self::mulDigits($leftDigits, $rightDigits);
        $productScale = $leftScale + $rightScale;
        $sign = $leftSign * $rightSign;
        if ($product === '0') {
            $sign = 1;
        }

        return self::formatScaled($sign, $product, $productScale, $scale);
    }

    public static function div(string $left, string $right, int $scale): ?string
    {
        $scale = max(0, $scale);
        [$rightSign, $rightDigits] = self::parts($right);
        if ($rightDigits === '0') {
            return null;
        }

        [$leftSign, $leftDigits, $leftScale] = self::parts($left);
        [, , $rightScale] = self::parts($right);
        $sign = $leftSign * $rightSign;

        $numerator = $leftDigits.str_repeat('0', $scale + $rightScale);
        $denominator = $rightDigits.str_repeat('0', $leftScale);
        $quotient = self::divDigits($numerator, $denominator);
        if ($quotient === '0') {
            $sign = 1;
        }

        return self::formatScaled($sign, $quotient, $scale, $scale);
    }

    private static function addSigned(string $left, string $right, int $scale, bool $subtract): string
    {
        $scale = max(0, $scale);
        [$leftSign, $leftDigits, $leftScale] = self::parts($left);
        [$rightSign, $rightDigits, $rightScale] = self::parts($right);
        if ($subtract) {
            $rightSign *= -1;
        }

        $workScale = max($leftScale, $rightScale);
        $leftDigits .= str_repeat('0', $workScale - $leftScale);
        $rightDigits .= str_repeat('0', $workScale - $rightScale);

        if ($leftSign === $rightSign) {
            $digits = self::addDigits($leftDigits, $rightDigits);
            $sign = $leftSign;
        } else {
            $cmp = self::cmpDigits($leftDigits, $rightDigits);
            if ($cmp === 0) {
                return self::formatScaled(1, '0', $workScale, $scale);
            }
            if ($cmp > 0) {
                $digits = self::subDigits($leftDigits, $rightDigits);
                $sign = $leftSign;
            } else {
                $digits = self::subDigits($rightDigits, $leftDigits);
                $sign = $rightSign;
            }
        }

        return self::formatScaled($sign, $digits, $workScale, $scale);
    }

    private static function addDigits(string $left, string $right): string
    {
        $left = str_pad($left, max(strlen($left), strlen($right)), '0', STR_PAD_LEFT);
        $right = str_pad($right, strlen($left), '0', STR_PAD_LEFT);
        $result = '';
        $carry = 0;
        for ($i = strlen($left) - 1; $i >= 0; --$i) {
            $sum = ((int) $left[$i]) + ((int) $right[$i]) + $carry;
            $result = (string) ($sum % 10).$result;
            $carry = intdiv($sum, 10);
        }
        if ($carry > 0) {
            $result = (string) $carry.$result;
        }
        $result = ltrim($result, '0');

        return $result === '' ? '0' : $result;
    }

    private static function scaled(string $number, int $scale): int
    {
        [$sign, $digits, $valueScale] = self::parts($number);
        if ($valueScale > $scale) {
            $keep = strlen($digits) - ($valueScale - $scale);
            $digits = $keep > 0 ? substr($digits, 0, $keep) : '0';
            $valueScale = $scale;
        }
        if ($valueScale < $scale) {
            $digits .= str_repeat('0', $scale - $valueScale);
        }
        $digits = ltrim($digits, '0');
        if ($digits === '') {
            return 0;
        }

        return $sign * (int) $digits;
    }

    /**
     * @return array{0: int, 1: string, 2: int}
     */
    private static function parts(string $number): array
    {
        $number = trim($number);
        if ($number === '' || $number === '-' || $number === '+') {
            return [1, '0', 0];
        }

        $sign = 1;
        if ($number[0] === '-' || $number[0] === '+') {
            $sign = $number[0] === '-' ? -1 : 1;
            $number = substr($number, 1);
        }

        if (!preg_match('/^\d*(?:\.\d*)?$/', $number) || $number === '' || $number === '.') {
            throw new \ValueError('bcmath(): Argument is not well-formed');
        }

        [$integer, $fraction] = array_pad(explode('.', $number, 2), 2, '');
        $integer = ltrim($integer, '0');
        $digits = ($integer === '' ? '0' : $integer).$fraction;
        $digits = ltrim($digits, '0');
        if ($digits === '') {
            return [1, '0', strlen($fraction)];
        }

        return [$sign, $digits, strlen($fraction)];
    }

    private static function formatScaled(int $sign, string $digits, int $valueScale, int $scale): string
    {
        $digits = ltrim($digits, '0');
        if ($digits === '') {
            $digits = '0';
            $sign = 1;
        }

        if ($valueScale > $scale) {
            $digits = substr($digits, 0, max(0, strlen($digits) - ($valueScale - $scale)));
            if ($digits === '') {
                $digits = '0';
                $sign = 1;
            }
            $valueScale = $scale;
        }

        if ($valueScale < $scale) {
            $digits .= str_repeat('0', $scale - $valueScale);
            $valueScale = $scale;
        }

        if ($scale === 0) {
            return ($sign < 0 ? '-' : '').$digits;
        }

        $digits = str_pad($digits, $scale + 1, '0', STR_PAD_LEFT);
        $integer = substr($digits, 0, -$scale);
        $fraction = substr($digits, -$scale);
        $integer = ltrim($integer, '0');
        if ($integer === '') {
            $integer = '0';
        }

        return ($sign < 0 && !($integer === '0' && trim($fraction, '0') === '') ? '-' : '').$integer.'.'.$fraction;
    }

    private static function mulDigits(string $left, string $right): string
    {
        if ($left === '0' || $right === '0') {
            return '0';
        }

        $result = array_fill(0, strlen($left) + strlen($right), 0);
        for ($i = strlen($left) - 1; $i >= 0; --$i) {
            for ($j = strlen($right) - 1; $j >= 0; --$j) {
                $product = ((int) $left[$i]) * ((int) $right[$j]) + $result[$i + $j + 1];
                $result[$i + $j + 1] = $product % 10;
                $result[$i + $j] += intdiv($product, 10);
            }
        }

        $digits = ltrim(implode('', $result), '0');

        return $digits === '' ? '0' : $digits;
    }

    private static function divDigits(string $numerator, string $denominator): string
    {
        $numerator = ltrim($numerator, '0');
        $denominator = ltrim($denominator, '0');
        if ($numerator === '') {
            return '0';
        }
        if ($denominator === '') {
            return '0';
        }

        $quotient = '';
        $remainder = '0';
        $length = strlen($numerator);
        for ($i = 0; $i < $length; ++$i) {
            $remainder = ltrim($remainder.$numerator[$i], '0');
            if ($remainder === '') {
                $remainder = '0';
            }
            $digit = 0;
            while (self::cmpDigits($remainder, $denominator) >= 0) {
                $remainder = self::subDigits($remainder, $denominator);
                ++$digit;
            }
            $quotient .= (string) $digit;
        }

        $quotient = ltrim($quotient, '0');

        return $quotient === '' ? '0' : $quotient;
    }

    private static function cmpDigits(string $left, string $right): int
    {
        $left = ltrim($left, '0');
        $right = ltrim($right, '0');
        if ($left === '') {
            $left = '0';
        }
        if ($right === '') {
            $right = '0';
        }
        if (strlen($left) !== strlen($right)) {
            return strlen($left) <=> strlen($right);
        }

        return $left <=> $right;
    }

    private static function subDigits(string $left, string $right): string
    {
        $left = str_pad($left, strlen($right), '0', STR_PAD_LEFT);
        $right = str_pad($right, strlen($left), '0', STR_PAD_LEFT);
        $result = '';
        $borrow = 0;
        for ($i = strlen($left) - 1; $i >= 0; --$i) {
            $digit = ((int) $left[$i]) - ((int) $right[$i]) - $borrow;
            if ($digit < 0) {
                $digit += 10;
                $borrow = 1;
            } else {
                $borrow = 0;
            }
            $result = (string) $digit.$result;
        }
        $result = ltrim($result, '0');

        return $result === '' ? '0' : $result;
    }
}
