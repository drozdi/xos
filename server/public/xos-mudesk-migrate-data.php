<?php

declare(strict_types=1);

/**
 * Перенос MuDesk data → server/var/mudesk-data и сброс exposure. ?token=MAINT_CACHE_TOKEN
 */
header('Content-Type: application/json; charset=utf-8');

$projectDir = dirname(__DIR__);
require $projectDir.'/vendor/autoload.php';

if (class_exists(\Symfony\Component\Dotenv\Dotenv::class) && is_file($projectDir.'/.env')) {
    (new \Symfony\Component\Dotenv\Dotenv())->bootEnv($projectDir.'/.env');
}

$token = $_GET['token'] ?? '';
$expected = trim((string) ($_ENV['MAINT_CACHE_TOKEN'] ?? $_SERVER['MAINT_CACHE_TOKEN'] ?? getenv('MAINT_CACHE_TOKEN')));
if ('' === $expected || !is_string($token) || !hash_equals($expected, $token)) {
    http_response_code(403);
    echo json_encode(['message' => 'forbidden'], JSON_UNESCAPED_UNICODE);
    exit;
}

$mudeskRoot = Rdp\Mudesk\MudeskPaths::resolve($projectDir, trim((string) ($_ENV['MUDESK_ROOT'] ?? '')));
$legacy = $mudeskRoot.DIRECTORY_SEPARATOR.'data';
$secure = Rdp\Mudesk\MudeskPaths::secureDataDir($projectDir);

$copyTree = static function (string $src, string $dst) use (&$copyTree): void {
    if (!is_dir($src)) {
        return;
    }
    if (!is_dir($dst) && !mkdir($dst, 0750, true) && !is_dir($dst)) {
        throw new \RuntimeException('Не удалось создать '.$dst);
    }
    $items = scandir($src);
    if (!\is_array($items)) {
        return;
    }
    foreach ($items as $name) {
        if ('.' === $name || '..' === $name) {
            continue;
        }
        $from = $src.DIRECTORY_SEPARATOR.$name;
        $to = $dst.DIRECTORY_SEPARATOR.$name;
        if (is_dir($from)) {
            $copyTree($from, $to);
            continue;
        }
        if (!is_file($to)) {
            if (!copy($from, $to)) {
                throw new \RuntimeException('Не удалось скопировать '.$from);
            }
        }
    }
};

$out = ['legacy' => $legacy, 'secure' => $secure, 'steps' => []];

try {
    $needCopy = is_dir($legacy) && (!is_dir($secure) || [] === array_diff(scandir($secure) ?: [], ['.', '..', '.gitignore', '.htaccess', 'web.config', 'index.html']));
    if ($needCopy && is_dir($legacy)) {
        $copyTree($legacy, $secure);
        $out['steps'][] = 'copied';
    } else {
        $out['steps'][] = 'copy_skipped';
    }

    $exposureFile = $secure.DIRECTORY_SEPARATOR.'run'.DIRECTORY_SEPARATOR.'exposure.json';
    if (is_file($exposureFile)) {
        unlink($exposureFile);
        $out['steps'][] = 'exposure_reset';
    }

    $probeUrl = 'https://xos.h1n.ru/server/mudesk/data/web-check.txt';
    $code = 0;
    if (function_exists('curl_init')) {
        $ch = curl_init($probeUrl);
        curl_setopt_array($ch, [CURLOPT_NOBODY => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 10]);
        curl_exec($ch);
        $code = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
        curl_close($ch);
    }
    $out['legacy_web_check_http'] = $code;

    Rdp\Mudesk\MudeskBootstrap::load($mudeskRoot);
    $health = @file_get_contents('https://xos.h1n.ru/mudesk/health.php');
    $out['health'] = $health !== false ? json_decode($health, true) : null;
} catch (\Throwable $e) {
    http_response_code(500);
    $out['error'] = $e->getMessage();
}

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);