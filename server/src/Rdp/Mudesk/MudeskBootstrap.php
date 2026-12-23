<?php

namespace Rdp\Mudesk;

/**
 * Подключение MuDesk без web bootstrap (не перехватывает exception_handler Symfony).
 */
final class MudeskBootstrap
{
    private static bool $loaded = false;

    public static function load(string $root): void
    {
        if (self::$loaded) {
            return;
        }
        if (!MudeskPaths::isInstalled($root)) {
            throw new \RuntimeException('MuDeskClient не установлен');
        }
        $src = $root.\DIRECTORY_SEPARATOR.'src';
        spl_autoload_register(static function (string $class) use ($src): void {
            if (strncmp($class, 'MuDesk\\', 7) !== 0) {
                return;
            }
            $file = $src.\DIRECTORY_SEPARATOR.str_replace('\\', '/', substr($class, 7)).'.php';
            if (is_file($file)) {
                require $file;
            }
        });
        if (PHP_VERSION_ID < 80100 || !extension_loaded('openssl')) {
            throw new \RuntimeException('MuDeskClient требует PHP 8.1+ и расширение openssl');
        }
        $configFile = $root.\DIRECTORY_SEPARATOR.'config.php';
        if (!is_file($configFile)) {
            throw new \RuntimeException('Нет server/mudesk/config.php');
        }
        \MuDesk\Config::load($configFile, true);
        self::$loaded = true;
    }
}
