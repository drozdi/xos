<?php

namespace App\Tests\IncCom;

use IncCom\FnsClient\MobileFnsClient;
use IncCom\FnsClient\MobileFnsException;
use PHPUnit\Framework\TestCase;
use Symfony\Component\HttpClient\MockHttpClient;
use Symfony\Component\HttpClient\Response\MockResponse;

class MobileFnsClientTest extends TestCase
{
    public function testRequestVerifyRefreshAndTicket(): void
    {
        $calls = [];
        $http = new MockHttpClient(function (string $method, string $url, array $options) use (&$calls): MockResponse {
            $calls[] = [$method, $url, $options['body'] ?? null, $options['normalized_headers'] ?? []];

            return match (count($calls)) {
                1 => new MockResponse('{}'),
                2 => new MockResponse('{"sessionId":"sid","refresh_token":"rtok"}'),
                3 => new MockResponse('{"sessionId":"sid2","refresh_token":"rtok2"}'),
                4 => new MockResponse('{"id":"ticket-1"}'),
                default => new MockResponse('{"id":"ticket-1","status":2,"ticket":{"document":{"receipt":{"items":[]}}}}'),
            };
        });

        $client = new MobileFnsClient($http, 'test-secret');
        $client->requestPhoneCode('+79990000000', 'device-1');
        $verified = $client->verifyPhone('+79990000000', '1234', 'device-1');
        $refreshed = $client->refresh('rtok', 'device-1');
        $ticket = $client->getTicket('sid2', 't=20200727T1117&s=4850.00&fn=1&i=2&fp=3&n=1', 'device-1');

        self::assertSame('sid', $verified['sessionId']);
        self::assertSame('rtok', $verified['refresh_token']);
        self::assertSame('sid2', $refreshed['sessionId']);
        self::assertSame('rtok2', $refreshed['refresh_token']);
        self::assertSame('ticket-1', $ticket['id']);

        self::assertSame('POST', $calls[0][0]);
        self::assertStringEndsWith('/v2/auth/phone/request', $calls[0][1]);
        self::assertSame('+79990000000', json_decode((string) $calls[0][2], true)['phone']);
        self::assertSame('test-secret', json_decode((string) $calls[0][2], true)['client_secret']);

        self::assertStringEndsWith('/v2/auth/phone/verify', $calls[1][1]);
        self::assertSame('1234', json_decode((string) $calls[1][2], true)['code']);

        self::assertStringEndsWith('/v2/mobile/users/refresh', $calls[2][1]);
        self::assertSame('rtok', json_decode((string) $calls[2][2], true)['refresh_token']);

        self::assertStringEndsWith('/v2/ticket', $calls[3][1]);
        self::assertSame('t=20200727T1117&s=4850.00&fn=1&i=2&fp=3&n=1', json_decode((string) $calls[3][2], true)['qr']);
        self::assertArrayHasKey('sessionid', $calls[3][3]);

        self::assertSame('GET', $calls[4][0]);
        self::assertStringEndsWith('/v2/tickets/ticket-1', $calls[4][1]);
        self::assertSame(5, $http->getRequestsCount());
    }

    public function testPhoneRequestAcceptsEmptyNoContent(): void
    {
        $http = new MockHttpClient([
            new MockResponse('', ['http_code' => 204]),
        ]);
        $client = new MobileFnsClient($http, 'test-secret');

        $client->requestPhoneCode('+79990000000', 'device-1');

        self::assertSame(1, $http->getRequestsCount());
    }

    public function testRateLimitHasPlainMessage(): void
    {
        $http = new MockHttpClient([
            new MockResponse('', ['http_code' => 429]),
        ]);
        $client = new MobileFnsClient($http, 'test-secret');

        $this->expectException(MobileFnsException::class);
        $this->expectExceptionMessage('ФНС ограничила частоту запросов');
        $client->requestPhoneCode('+79990000000', 'device-1');
    }

    public function testTicketPollsUntilReady(): void
    {
        $calls = 0;
        $http = new MockHttpClient(function () use (&$calls): MockResponse {
            ++$calls;
            if (1 === $calls) {
                return new MockResponse('{"id":"ticket-1"}');
            }
            if (2 === $calls) {
                return new MockResponse('', ['http_code' => 202]);
            }

            return new MockResponse('{"id":"ticket-1","status":2,"ticket":{"document":{"receipt":{"items":[]}}}}');
        });
        $client = new MobileFnsClient($http, 'test-secret');

        $ticket = $client->getTicket('sid', 't=20200727T1117&s=10.00&fn=1&i=2&fp=3&n=1', 'device-1');

        self::assertSame(2, $ticket['status']);
        self::assertSame(3, $http->getRequestsCount());
    }

    public function testSurfacesFnsErrorMessage(): void
    {
        $http = new MockHttpClient([
            new MockResponse('{"message":"captcha required"}', ['http_code' => 400]),
        ]);
        $client = new MobileFnsClient($http, 'test-secret');

        $this->expectException(MobileFnsException::class);
        $this->expectExceptionMessage('captcha required');
        $client->requestPhoneCode('+79990000000', 'device-1');
    }
}
