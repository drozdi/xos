<?php

namespace Rdp\Service;

use Rdp\Mudesk\MudeskPaths;

final class RdpCapabilitiesResponder
{
    /**
     * @return array{transport: string, mudesk_available: bool}
     */
    public static function snapshot(string $projectDir): array
    {
        try {
            $raw = trim(self::env('RDP_TRANSPORT', 'mudesk'));
            $transport = 'mudesk' === strtolower($raw) ? 'mudesk' : 'mudesk';
            $mudeskAvailable = self::mudeskAvailable($projectDir);

            return [
                'transport' => $transport,
                'mudesk_available' => $mudeskAvailable,
            ];
        } catch (\Throwable) {
            return [
                'transport' => 'mudesk',
                'mudesk_available' => false,
            ];
        }
    }

    private static function mudeskAvailable(string $projectDir): bool
    {
        $root = MudeskPaths::resolve($projectDir, self::env('MUDESK_ROOT'));
        if (!MudeskPaths::isInstalled($root) || !MudeskPaths::isConfigured($root)) {
            return false;
        }
        if ('' === trim(self::env('MUDESK_SSO_SECRET'))) {
            return false;
        }
        $data = $root.\DIRECTORY_SEPARATOR.'data';

        return is_dir($data) && is_writable($data);
    }

    private static function env(string $key, string $default = ''): string
    {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);
        if (!\is_string($value) || '' === trim($value)) {
            return $default;
        }

        return trim($value);
    }
}
