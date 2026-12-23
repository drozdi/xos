<?php

namespace Rdp\Mudesk;

final class MudeskPaths
{
    public static function resolve(string $projectDir, string $configured = ''): string
    {
        $raw = trim($configured);
        if ('' === $raw) {
            $raw = trim(self::env('MUDESK_ROOT'));
        }
        if ('' === $raw) {
            return rtrim($projectDir, '/\\').\DIRECTORY_SEPARATOR.'mudesk';
        }
        if (preg_match('~^([a-zA-Z]:)?[\\\\/]~', $raw)) {
            return rtrim($raw, '/\\');
        }

        return rtrim($projectDir, '/\\').\DIRECTORY_SEPARATOR.str_replace(['/', '\\'], \DIRECTORY_SEPARATOR, $raw);
    }

    public static function isInstalled(string $root): bool
    {
        return is_file($root.\DIRECTORY_SEPARATOR.'public'.\DIRECTORY_SEPARATOR.'index.php')
            && is_file($root.\DIRECTORY_SEPARATOR.'src'.\DIRECTORY_SEPARATOR.'bootstrap.php');
    }

    public static function isConfigured(string $root): bool
    {
        return is_file($root.\DIRECTORY_SEPARATOR.'config.php');
    }

    /** Вне document root (server/var — закрыт правилом server/*). */
    public static function secureDataDir(string $projectDir): string
    {
        return rtrim($projectDir, '/\\').\DIRECTORY_SEPARATOR.'var'.\DIRECTORY_SEPARATOR.'mudesk-data';
    }

    private static function env(string $key): string
    {
        $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);

        return \is_string($value) ? trim($value) : '';
    }
}
