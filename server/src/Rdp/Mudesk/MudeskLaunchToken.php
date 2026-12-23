<?php

namespace Rdp\Mudesk;

final class MudeskLaunchToken
{
    private const VERSION = 1;
    private const TTL = 600;

    /**
     * @return array{token: string, expires_at: int}
     */
    public static function issue(
        int $xosUserId,
        int $connectionId,
        string $mudeskConnId,
        string $mudeskUid,
        string $rdpPassword,
        string $secret,
    ): array {
        $exp = time() + self::TTL;
        $payload = json_encode([
            'v' => self::VERSION,
            'exp' => $exp,
            'uid' => $xosUserId,
            'cid' => $connectionId,
            'mc' => $mudeskConnId,
            'mu' => $mudeskUid,
            'pwd' => self::seal($rdpPassword, $secret),
        ], JSON_THROW_ON_ERROR);
        $body = self::b64($payload);
        $sig = hash_hmac('sha256', $body, $secret, true);

        return [
            'token' => $body.'.'.self::b64($sig),
            'expires_at' => $exp,
        ];
    }

    /**
     * @return array{xos_user_id: int, connection_id: int, mudesk_conn_id: string, mudesk_uid: string, rdp_password: string}|null
     */
    public static function parse(string $token, string $secret): ?array
    {
        $parts = explode('.', trim($token), 2);
        if (2 !== \count($parts)) {
            return null;
        }
        [$body, $sig] = $parts;
        $expected = hash_hmac('sha256', $body, $secret, true);
        $given = self::b64Decode($sig);
        if (!\is_string($given) || !hash_equals($expected, $given)) {
            return null;
        }
        $json = self::b64Decode($body);
        if (!\is_string($json)) {
            return null;
        }
        try {
            /** @var array<string, mixed> $data */
            $data = json_decode($json, true, 512, JSON_THROW_ON_ERROR);
        } catch (\JsonException) {
            return null;
        }
        if (($data['v'] ?? null) !== self::VERSION || !\is_int($data['exp'] ?? null) || $data['exp'] < time()) {
            return null;
        }
        if (!\is_int($data['uid'] ?? null) || !\is_int($data['cid'] ?? null)) {
            return null;
        }
        $mc = $data['mc'] ?? null;
        $mu = $data['mu'] ?? null;
        $pwd = $data['pwd'] ?? null;
        if (!\is_string($mc) || !\is_string($mu) || !\is_string($pwd)) {
            return null;
        }
        $rdpPassword = self::open($pwd, $secret);
        if (null === $rdpPassword) {
            return null;
        }

        return [
            'xos_user_id' => $data['uid'],
            'connection_id' => $data['cid'],
            'mudesk_conn_id' => $mc,
            'mudesk_uid' => $mu,
            'rdp_password' => $rdpPassword,
        ];
    }

    private static function seal(string $plain, string $secret): string
    {
        $key = hash('sha256', $secret."\0seal", true);
        $iv = random_bytes(12);
        $tag = '';
        $cipher = \openssl_encrypt($plain, 'aes-256-gcm', $key, \OPENSSL_RAW_DATA, $iv, $tag, '', 16);
        if (!\is_string($cipher)) {
            throw new \RuntimeException('Не удалось зашифровать данные запуска MuDesk');
        }

        return self::b64($iv.$tag.$cipher);
    }

    private static function open(string $sealed, string $secret): ?string
    {
        $raw = self::b64Decode($sealed);
        if (!\is_string($raw) || strlen($raw) < 28) {
            return null;
        }
        $key = hash('sha256', $secret."\0seal", true);
        $iv = substr($raw, 0, 12);
        $tag = substr($raw, 12, 16);
        $cipher = substr($raw, 28);
        $plain = \openssl_decrypt($cipher, 'aes-256-gcm', $key, \OPENSSL_RAW_DATA, $iv, $tag);

        return \is_string($plain) ? $plain : null;
    }

    private static function b64(string $bin): string
    {
        return rtrim(strtr(base64_encode($bin), '+/', '-_'), '=');
    }

    private static function b64Decode(string $b64): ?string
    {
        $pad = (4 - strlen($b64) % 4) % 4;
        $bin = base64_decode(strtr($b64, '-_', '+/').str_repeat('=', $pad), true);

        return \is_string($bin) ? $bin : null;
    }
}
