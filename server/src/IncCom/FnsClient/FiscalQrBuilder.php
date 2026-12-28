<?php

namespace IncCom\FnsClient;

use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

/**
 * Строка фискального QR для irkkt-mobile. Сумма всегда с двумя знаками.
 */
final class FiscalQrBuilder
{
    /**
     * @param array{
     *     fn?: string|null,
     *     fd?: string|null,
     *     fp?: string|null,
     *     fpd?: string|null,
     *     amount?: string|float|int|null,
     *     date?: string|null,
     *     t?: string|null,
     *     n?: string|int|null
     * } $fields
     */
    public function build(array $fields): string
    {
        $fn = preg_replace('/\D+/', '', (string) ($fields['fn'] ?? '')) ?? '';
        $fd = preg_replace('/\D+/', '', (string) ($fields['fd'] ?? '')) ?? '';
        $fiscalSignRaw = (string) (($fields['fpd'] ?? '') ?: ($fields['fp'] ?? ''));
        $fp = preg_replace('/\D+/', '', $fiscalSignRaw) ?? '';

        if ('' === $fn || '' === $fd || '' === $fp) {
            throw new BadRequestHttpException('Укажите fn, fd и fpd (или fp)');
        }

        $amountRaw = $fields['amount'] ?? null;
        if (null === $amountRaw || '' === $amountRaw) {
            throw new BadRequestHttpException('Укажите сумму чека');
        }
        $normalized = str_replace(',', '.', trim((string) $amountRaw));
        if (!is_numeric($normalized)) {
            throw new BadRequestHttpException('Некорректная сумма чека');
        }
        $sum = number_format((float) $normalized, 2, '.', '');
        if (1 !== bccomp($sum, '0', 2)) {
            throw new BadRequestHttpException('Сумма чека должна быть больше 0');
        }

        $t = $this->fiscalTime($fields);
        $n = $this->operationType($fields['n'] ?? null);

        return sprintf('t=%s&s=%s&fn=%s&i=%s&fp=%s&n=%s', $t, $sum, $fn, $fd, $fp, $n);
    }

    /**
     * @param array{date?: string|null, t?: string|null} $fields
     */
    private function fiscalTime(array $fields): string
    {
        $raw = trim((string) ($fields['t'] ?? ''));
        if (1 === preg_match('/^\d{8}T\d{4}(\d{2})?$/', $raw)) {
            return $raw;
        }

        $dateRaw = trim((string) ($fields['date'] ?? ''));
        if ('' === $dateRaw) {
            throw new BadRequestHttpException('Укажите дату чека');
        }
        try {
            $time = new \DateTimeImmutable($dateRaw);
        } catch (\Exception) {
            throw new BadRequestHttpException('Некорректная дата чека');
        }

        if (1 === preg_match('/(?:Z|[+-]\d{2}:?\d{2})$/', $dateRaw)) {
            $time = $time->setTimezone(new \DateTimeZone('Europe/Moscow'));
        }

        return $time->format('Ymd\\THi');
    }

    private function operationType(mixed $value): string
    {
        $n = trim((string) ($value ?? ''));
        if (in_array($n, ['1', '2', '3', '4'], true)) {
            return $n;
        }

        return '1';
    }
}
