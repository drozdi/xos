<?php

namespace IncCom\FnsClient;

use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Contracts\HttpClient\Exception\TransportExceptionInterface;
use Symfony\Contracts\HttpClient\HttpClientInterface;
use Symfony\Contracts\HttpClient\ResponseInterface;

/**
 * Клиент приложения «Проверка чеков»: телефон и SMS, затем refresh_token.
 * Капчу не обходим — текст ошибки ФНС уходит вызывающему коду.
 */
final class MobileFnsClient
{
    public const BASE_URL = 'https://irkkt-mobile.nalog.ru:8888';
    private const CLIENT_VERSION = '2.9.0';
    private const DEVICE_OS = 'iOS';
    private const USER_AGENT = 'billchecker/2.9.0 (iPhone; iOS 13.6; Scale/2.00)';
    private const OS = 'Android';

    public function __construct(
        private readonly HttpClientInterface $httpClient,
        #[Autowire('%env(default::INCCOM_FNS_CLIENT_SECRET)%')]
        private readonly ?string $clientSecret = null,
    ) {
    }

    public function requestPhoneCode(string $phone, string $deviceId): void
    {
        $this->post('/v2/auth/phone/request', [
            'phone' => $phone,
            'client_secret' => $this->secret(),
            'os' => self::OS,
        ], $deviceId, null, true);
    }

    /**
     * @return array{sessionId: string, refresh_token: string}
     */
    public function verifyPhone(string $phone, string $code, string $deviceId): array
    {
        $data = $this->post('/v2/auth/phone/verify', [
            'phone' => $phone,
            'client_secret' => $this->secret(),
            'code' => $code,
            'os' => self::OS,
        ], $deviceId);

        return $this->sessionPair($data);
    }

    /**
     * @return array{sessionId: string, refresh_token: string}
     */
    public function refresh(string $refreshToken, string $deviceId): array
    {
        $data = $this->post('/v2/mobile/users/refresh', [
            'refresh_token' => $refreshToken,
            'client_secret' => $this->secret(),
        ], $deviceId);

        return $this->sessionPair($data);
    }

    /**
     * @return array<string, mixed>
     */
    public function getTicket(string $sessionId, string $qr, string $deviceId): array
    {
        $created = $this->post('/v2/ticket', ['qr' => $qr], $deviceId, $sessionId);
        $id = $created['id'] ?? null;
        if (!is_string($id) || '' === $id) {
            throw new MobileFnsException('ФНС не вернула идентификатор чека');
        }

        $path = '/v2/tickets/'.rawurlencode($id);
        $ticket = [];
        for ($attempt = 0; $attempt < 8; ++$attempt) {
            if ($attempt > 0) {
                usleep(800000);
            }
            $ticket = $this->get($path, $deviceId, $sessionId, true);
            $status = isset($ticket['status']) ? (int) $ticket['status'] : null;
            if ($this->ticketReady($ticket, $status)) {
                return $ticket;
            }
            $failure = $this->ticketFailureMessage($status);
            if (null !== $failure) {
                throw new MobileFnsException($failure);
            }
        }

        throw new MobileFnsException('Чек ещё не готов. Повторите через несколько секунд.');
    }

    /**
     * @param array<string, mixed> $payload
     *
     * @return array<string, mixed>
     */
    private function post(string $path, array $payload, string $deviceId, ?string $sessionId = null, bool $allowEmpty = false): array
    {
        try {
            $response = $this->httpClient->request('POST', self::BASE_URL.$path, [
                'headers' => $this->headers($deviceId, $sessionId),
                'json' => $payload,
            ]);
        } catch (TransportExceptionInterface $e) {
            throw new MobileFnsException('Нет связи с ФНС', 0, $e);
        }

        return $this->decode($response, $path, $allowEmpty);
    }

    /**
     * @return array<string, mixed>
     */
    private function get(string $path, string $deviceId, string $sessionId, bool $allowEmpty = false): array
    {
        try {
            $response = $this->httpClient->request('GET', self::BASE_URL.$path, [
                'headers' => $this->headers($deviceId, $sessionId),
            ]);
        } catch (TransportExceptionInterface $e) {
            throw new MobileFnsException('Нет связи с ФНС', 0, $e);
        }

        return $this->decode($response, $path, $allowEmpty);
    }

    private function secret(): string
    {
        $secret = trim((string) $this->clientSecret);
        if ('' === $secret) {
            throw new MobileFnsException('Не задан INCCOM_FNS_CLIENT_SECRET');
        }

        return $secret;
    }

    /**
     * @return array<string, string>
     */
    private function headers(string $deviceId, ?string $sessionId): array
    {
        $headers = [
            'Accept' => '*/*',
            'Device-OS' => self::DEVICE_OS,
            'Device-Id' => $deviceId,
            'clientVersion' => self::CLIENT_VERSION,
            'Accept-Language' => 'ru-RU;q=1, en-US;q=0.9',
            'User-Agent' => self::USER_AGENT,
        ];
        if (null !== $sessionId && '' !== $sessionId) {
            $headers['sessionId'] = $sessionId;
        }

        return $headers;
    }

    /**
     * @return array<string, mixed>
     */
    private function decode(ResponseInterface $response, string $path, bool $allowEmpty = false): array
    {
        $status = $response->getStatusCode();
        $raw = $response->getContent(false);
        try {
            $data = json_decode($raw, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            $data = null;
        }

        if ($status >= 400) {
            throw new MobileFnsException($this->errorMessage($data, $raw, $status, $path), $status);
        }

        if (!is_array($data)) {
            if ($allowEmpty && in_array($status, [200, 202, 204], true)) {
                return [];
            }

            throw new MobileFnsException('ФНС вернула не JSON');
        }

        return $data;
    }

    private function errorMessage(mixed $data, string $raw, int $status, string $path): string
    {
        if (429 === $status) {
            return 'ФНС ограничила частоту запросов. Подождите несколько минут и повторите, не запрашивая код повторно.';
        }

        if (401 === $status || 498 === $status) {
            return 'Сессия ФНС недействительна. Подтвердите телефон заново в настройках проверки чеков.';
        }

        if (503 === $status) {
            return 'ФНС временно недоступна. Повторите позже.';
        }

        if (422 === $status) {
            if (str_contains($path, '/auth/phone/verify')) {
                return 'Неверный или просроченный код из SMS. Запросите код заново.';
            }
            if (str_contains($path, '/ticket')) {
                return 'ФНС не приняла данные чека. Проверьте QR, сумму, дату и фискальные реквизиты.';
            }

            return 'ФНС отклонила запрос. Проверьте данные и повторите.';
        }

        if (is_array($data)) {
            foreach (['message', 'error', 'description'] as $key) {
                $value = $data[$key] ?? null;
                if (is_string($value) && '' !== trim($value)) {
                    return $this->translateFnsText(trim($value));
                }
            }
        }

        $trimmed = trim($raw);
        if ('' !== $trimmed && !str_starts_with($trimmed, '{') && !str_starts_with($trimmed, '<')) {
            return $this->translateFnsText(mb_substr($trimmed, 0, 300));
        }

        return 'ФНС вернула ошибку '.$status;
    }

    private function translateFnsText(string $text): string
    {
        return match ($text) {
            'Unauthorized' => 'Сессия ФНС недействительна. Подтвердите телефон заново в настройках проверки чеков.',
            'Incorrect phone' => 'Некорректный номер телефона.',
            'Incorrect code' => 'Некорректный код из SMS.',
            'Client request error' => 'ФНС отклонила запрос. Проверьте данные и повторите.',
            default => $text,
        };
    }

    /**
     * @param array<string, mixed> $ticket
     */
    private function ticketReady(array $ticket, ?int $status): bool
    {
        if (2 === $status) {
            return true;
        }
        if (null !== $this->ticketFailureMessage($status) || $this->ticketPending($status)) {
            return false;
        }

        return isset($ticket['ticket']) || isset($ticket['document']) || isset($ticket['items']);
    }

    private function ticketPending(?int $status): bool
    {
        return null === $status || in_array($status, [0, 1, 3, 5], true);
    }

    private function ticketFailureMessage(?int $status): ?string
    {
        return match ($status) {
            8 => 'Чек корректен, но ещё не поступил в хранилище ФНС. Повторите позже.',
            9 => 'ФНС не смогла получить чек. Повторите позже.',
            15 => 'Это не кассовый чек или БСО.',
            default => null,
        };
    }

    /**
     * @param array<string, mixed> $data
     *
     * @return array{sessionId: string, refresh_token: string}
     */
    private function sessionPair(array $data): array
    {
        $sessionId = $data['sessionId'] ?? null;
        $refreshToken = $data['refresh_token'] ?? null;
        if (!is_string($sessionId) || '' === $sessionId || !is_string($refreshToken) || '' === $refreshToken) {
            throw new MobileFnsException('ФНС не вернула сессию');
        }

        return [
            'sessionId' => $sessionId,
            'refresh_token' => $refreshToken,
        ];
    }
}
