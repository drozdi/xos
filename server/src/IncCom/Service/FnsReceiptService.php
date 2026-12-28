<?php

namespace IncCom\Service;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Transaction;
use IncCom\Entity\UserFnsCredential;
use IncCom\FnsClient\FiscalQrBuilder;
use IncCom\FnsClient\MobileFnsClient;
use IncCom\FnsClient\MobileFnsException;
use IncCom\Repository\UserFnsCredentialRepository;
use Main\Entity\User;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;

class FnsReceiptService
{
    public function __construct(
        private readonly UserFnsCredentialRepository $credentialRepository,
        private readonly EntityManagerInterface $entityManager,
        private readonly FnsTokenCipher $tokenCipher,
        private readonly TransactionService $transactionService,
        private readonly MobileFnsClient $mobileFnsClient,
        private readonly FiscalQrBuilder $fiscalQrBuilder,
    ) {
    }

    public function getCredential(User $user): ?UserFnsCredential
    {
        return $this->credentialRepository->findOneByUser($user);
    }

    public function hasCredentials(User $user): bool
    {
        $credential = $this->getCredential($user);
        if (!$credential instanceof UserFnsCredential) {
            return false;
        }

        return '' !== trim($credential->getPhone())
            && null !== $credential->getRefreshToken()
            && '' !== trim($credential->getRefreshToken());
    }

    /**
     * @return array{configured: bool, phone: string|null}
     */
    public function serializeCredentialPublic(User $user): array
    {
        $credential = $this->getCredential($user);
        if (!$this->hasCredentials($user) || !$credential instanceof UserFnsCredential) {
            return [
                'configured' => false,
                'phone' => null,
            ];
        }

        return [
            'configured' => true,
            'phone' => $credential->getPhone(),
        ];
    }

    public function requestPhoneCode(User $user, string $phone): void
    {
        $phone = $this->normalizePhone($phone);
        $credential = $this->ensureCredential($user);
        try {
            $this->mobileFnsClient->requestPhoneCode($phone, $credential->getDeviceId());
        } catch (MobileFnsException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }
    }

    public function verifyPhoneCode(User $user, string $phone, string $code): UserFnsCredential
    {
        $phone = $this->normalizePhone($phone);
        $code = preg_replace('/\D+/', '', $code) ?? '';
        if (strlen($code) < 4 || strlen($code) > 8) {
            throw new BadRequestHttpException('Укажите код из SMS');
        }

        $credential = $this->ensureCredential($user);
        try {
            $session = $this->mobileFnsClient->verifyPhone($phone, $code, $credential->getDeviceId());
        } catch (MobileFnsException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }

        $credential->setPhone($phone);
        $credential->setRefreshToken($this->tokenCipher->encrypt($session['refresh_token']));
        $this->entityManager->flush();

        return $credential;
    }

    public function deleteCredential(User $user): void
    {
        $credential = $this->getCredential($user);
        if ($credential instanceof UserFnsCredential) {
            $this->entityManager->remove($credential);
            $this->entityManager->flush();
        }
    }

    /**
     * @param array{
     *     fn?: string|null,
     *     fd?: string|null,
     *     fp?: string|null,
     *     fpd?: string|null,
     *     amount?: string|float|int|null,
     *     date?: string|null,
     *     t?: string|null,
     *     n?: string|int|null,
     *     type?: string|null
     * } $fields
     *
     * @return array{check: array{code: int|null, message: string|null}, ticket: mixed}
     */
    public function preview(User $user, array $fields): array
    {
        return $this->checkAndGet($user, $fields);
    }

    /**
     * @param array{
     *     fn?: string|null,
     *     fd?: string|null,
     *     fp?: string|null,
     *     fpd?: string|null,
     *     amount?: string|float|int|null,
     *     date?: string|null,
     *     t?: string|null,
     *     n?: string|int|null,
     *     type?: string|null,
     *     fill_items?: mixed
     * } $overrides
     *
     * @return array{check: array{code: int|null, message: string|null}, ticket: mixed, transaction: Transaction}
     */
    public function fetchIntoTransaction(User $user, Transaction $transaction, array $overrides = []): array
    {
        if (null !== $transaction->getReceiptJson()) {
            throw new BadRequestHttpException('Чек уже загружен из ФНС');
        }

        $fields = [
            'fn' => $overrides['fn'] ?? $transaction->getFn(),
            'fd' => $overrides['fd'] ?? $transaction->getFd(),
            'fp' => $overrides['fp'] ?? $transaction->getFp(),
            'fpd' => $overrides['fpd'] ?? $transaction->getFpd(),
            'amount' => $overrides['amount'] ?? $transaction->getAmount(),
            'date' => $overrides['date'] ?? $transaction->getDate()?->format(\DateTimeInterface::ATOM),
            't' => $overrides['t'] ?? $this->fiscalParamFromQr($transaction->getReceiptQr(), 't'),
            'n' => $overrides['n'] ?? $this->fiscalParamFromQr($transaction->getReceiptQr(), 'n'),
            'type' => $overrides['type'] ?? $transaction->getType()->value,
        ];
        $fillItems = filter_var($overrides['fill_items'] ?? false, FILTER_VALIDATE_BOOLEAN);

        $result = $this->checkAndGet($user, $fields);
        $ticket = $result['ticket'];
        if (null === $ticket) {
            throw new BadRequestHttpException($result['error'] ?? $result['check']['message'] ?? 'Не удалось загрузить чек');
        }

        $asArray = json_decode(json_encode($ticket, JSON_THROW_ON_ERROR), true, 512, JSON_THROW_ON_ERROR);
        if (!is_array($asArray)) {
            throw new BadRequestHttpException('Некорректный ответ ФНС');
        }

        $transaction->setReceiptJson($asArray);
        $transaction->setReceiptCheckedAt(new \DateTime());
        $seller = $this->extractSeller($asArray);
        if (null !== $seller) {
            $transaction->setSellerName($seller);
        }
        if (!empty($fields['fn'])) {
            $transaction->setFn((string) $fields['fn']);
        }
        if (!empty($fields['fd'])) {
            $transaction->setFd((string) $fields['fd']);
        }
        if (!empty($fields['fp'])) {
            $transaction->setFp((string) $fields['fp']);
        }
        if (!empty($fields['fpd'])) {
            $transaction->setFpd((string) $fields['fpd']);
        }
        $this->entityManager->flush();

        if ($fillItems) {
            try {
                $transaction = $this->transactionService->applyReceiptItems($transaction, $asArray, $user);
            } catch (\InvalidArgumentException $e) {
                throw new BadRequestHttpException($e->getMessage());
            }
        }

        return [
            ...$result,
            'transaction' => $transaction,
        ];
    }

    public function applyStoredReceiptItems(User $user, Transaction $transaction): Transaction
    {
        $json = $transaction->getReceiptJson();
        if (null === $json || $json === []) {
            throw new BadRequestHttpException('Сначала загрузите чек');
        }

        try {
            return $this->transactionService->applyReceiptItems($transaction, $json, $user);
        } catch (\InvalidArgumentException $e) {
            throw new BadRequestHttpException($e->getMessage());
        }
    }

    /**
     * @return array{check: array{code: int|null, message: string|null}, ticket: mixed}
     */
    /**
     * @param array<string, mixed> $receipt
     */
    private function extractSeller(array $receipt): ?string
    {
        $candidates = [
            $receipt['user'] ?? null,
            $receipt['retailPlace'] ?? null,
            $receipt['seller'] ?? null,
            $receipt['content']['user'] ?? null,
            $receipt['ticket']['document']['receipt']['user'] ?? null,
            $receipt['document']['receipt']['user'] ?? null,
        ];
        foreach ($candidates as $candidate) {
            if (is_string($candidate) && '' !== trim($candidate)) {
                return trim($candidate);
            }
        }

        return null;
    }

    private function checkAndGet(User $user, array $fields): array
    {
        $qr = $this->fiscalQrBuilder->build($fields);
        $ticket = $this->loadTicket($user, $qr);

        $status = isset($ticket['status']) ? (int) $ticket['status'] : null;
        $items = (new ReceiptJsonParser())->extractItems($ticket);
        if (null !== $status && 2 !== $status && [] === $items && !$this->ticketHasReceipt($ticket)) {
            throw new BadRequestHttpException($this->ticketStatusMessage($status));
        }

        $message = $ticket['statusDescription'] ?? null;

        return [
            'check' => [
                'code' => $status ?? 200,
                'message' => is_string($message) ? $message : null,
            ],
            'ticket' => $ticket,
            'items' => $items,
        ];
    }

    /**
     * @param array<string, mixed> $ticket
     */
    private function ticketHasReceipt(array $ticket): bool
    {
        return isset($ticket['ticket']) || isset($ticket['document']) || isset($ticket['items']);
    }

    private function ticketStatusMessage(int $status): string
    {
        return match ($status) {
            0, 1, 3, 5 => 'Чек ещё не готов. Повторите через несколько секунд.',
            8 => 'Чек корректен, но ещё не поступил в хранилище ФНС. Повторите позже.',
            9 => 'ФНС не смогла получить чек. Повторите позже.',
            15 => 'Это не кассовый чек или БСО.',
            default => 'Не удалось получить чек из ФНС.',
        };
    }

    private function fiscalParamFromQr(?string $qr, string $key): ?string
    {
        if (null === $qr || '' === trim($qr)) {
            return null;
        }
        $query = str_contains($qr, '?') ? (string) parse_url($qr, PHP_URL_QUERY) : $qr;
        parse_str($query, $params);
        $value = isset($params[$key]) && is_scalar($params[$key]) ? trim((string) $params[$key]) : '';

        return '' !== $value ? $value : null;
    }

    /**
     * @return array<string, mixed>
     */
    private function loadTicket(User $user, string $qr): array
    {
        $session = $this->openSession($user);

        try {
            return $this->mobileFnsClient->getTicket($session['sessionId'], $qr, $session['deviceId']);
        } catch (MobileFnsException $e) {
            if (498 !== $e->getCode()) {
                throw new BadRequestHttpException($e->getMessage(), $e);
            }
        }

        $session = $this->openSession($user);
        try {
            return $this->mobileFnsClient->getTicket($session['sessionId'], $qr, $session['deviceId']);
        } catch (MobileFnsException $e) {
            throw new BadRequestHttpException($e->getMessage(), $e);
        }
    }

    /**
     * @return array{sessionId: string, deviceId: string}
     */
    private function openSession(User $user): array
    {
        if (!$this->hasCredentials($user)) {
            throw new BadRequestHttpException('Подтвердите телефон в настройках ФНС');
        }
        $credential = $this->getCredential($user);
        \assert($credential instanceof UserFnsCredential);

        $refresh = $this->tokenCipher->decrypt((string) $credential->getRefreshToken());
        if ('' === $refresh) {
            throw new BadRequestHttpException('Подтвердите телефон в настройках ФНС');
        }

        try {
            $session = $this->mobileFnsClient->refresh($refresh, $credential->getDeviceId());
        } catch (MobileFnsException $e) {
            if (498 === $e->getCode()) {
                throw new BadRequestHttpException('Сессия ФНС недействительна. Подтвердите телефон заново в настройках проверки чеков.', $e);
            }
            throw new BadRequestHttpException($e->getMessage(), $e);
        }

        $credential->setRefreshToken($this->tokenCipher->encrypt($session['refresh_token']));
        $this->entityManager->flush();

        return [
            'sessionId' => $session['sessionId'],
            'deviceId' => $credential->getDeviceId(),
        ];
    }

    private function ensureCredential(User $user): UserFnsCredential
    {
        $credential = $this->getCredential($user);
        if (!$credential instanceof UserFnsCredential) {
            $credential = new UserFnsCredential($user);
            $this->entityManager->persist($credential);
        }
        if ('' === $credential->getDeviceId()) {
            $credential->setDeviceId($this->newDeviceId());
            $this->entityManager->flush();
        }

        return $credential;
    }

    private function normalizePhone(string $raw): string
    {
        $digits = preg_replace('/\D+/', '', $raw) ?? '';
        if (1 === preg_match('/^8\d{10}$/', $digits)) {
            $digits = '7'.substr($digits, 1);
        }
        if (1 === preg_match('/^\d{10}$/', $digits)) {
            $digits = '7'.$digits;
        }
        if (1 !== preg_match('/^7\d{10}$/', $digits)) {
            throw new BadRequestHttpException('Укажите телефон в формате +7XXXXXXXXXX');
        }

        return '+'.$digits;
    }

    private function newDeviceId(): string
    {
        $bytes = random_bytes(16);
        $bytes[6] = chr((ord($bytes[6]) & 0x0F) | 0x40);
        $bytes[8] = chr((ord($bytes[8]) & 0x3F) | 0x80);
        $hex = bin2hex($bytes);

        return sprintf(
            '%s-%s-%s-%s-%s',
            substr($hex, 0, 8),
            substr($hex, 8, 4),
            substr($hex, 12, 4),
            substr($hex, 16, 4),
            substr($hex, 20, 12),
        );
    }
}
