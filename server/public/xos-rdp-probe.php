<?php

declare(strict_types=1);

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

$root = Rdp\Mudesk\MudeskPaths::resolve($projectDir, trim((string) ($_ENV['MUDESK_ROOT'] ?? '')));
$data = $root.DIRECTORY_SEPARATOR.'data';

$out = [
    'php' => PHP_VERSION,
    'openssl' => extension_loaded('openssl'),
    'capabilities' => Rdp\Service\RdpCapabilitiesResponder::snapshot($projectDir),
    'mudesk' => [
        'root' => $root,
        'installed' => Rdp\Mudesk\MudeskPaths::isInstalled($root),
        'config' => is_file($root.DIRECTORY_SEPARATOR.'config.php'),
        'data_dir' => $data,
        'data_writable' => is_dir($data) && is_writable($data),
        'xos_sso' => is_file($root.DIRECTORY_SEPARATOR.'public'.DIRECTORY_SEPARATOR.'xos-sso.php'),
    ],
    'classes' => [
        'RdpSessionController' => class_exists(Rdp\Controller\RdpSessionController::class),
        'MudeskBridge' => class_exists(Rdp\Service\MudeskBridge::class),
    ],
];

try {
    $kernel = new App\Kernel($_ENV['APP_ENV'] ?? 'prod', (bool) ($_ENV['APP_DEBUG'] ?? false));
    $kernel->boot();
    $out['kernel'] = 'ok';
} catch (\Throwable $e) {
    $out['kernel'] = 'fail';
    $out['kernel_error'] = $e->getMessage();
}

$managerFile = $projectDir.'/src/Rdp/Service/RdpSessionManager.php';
$controllerFile = $projectDir.'/src/Rdp/Controller/RdpSessionController.php';
$out['deploy'] = [
    'manager_mudesk' => is_file($managerFile) && str_contains((string) file_get_contents($managerFile), 'MudeskBridge'),
    'controller_try_catch' => is_file($controllerFile) && str_contains((string) file_get_contents($controllerFile), 'catch (HttpExceptionInterface'),
    'rdp_exception_subscriber' => class_exists(Rdp\EventSubscriber\RdpApiExceptionSubscriber::class),
];

$logDir = $projectDir.'/var/log';
if (is_dir($logDir)) {
    $logFile = $logDir.'/prod.log';
} else {
    $logFile = '';
}
if ($logFile !== '' && is_readable($logFile)) {
    $lines = @file($logFile, FILE_IGNORE_NEW_LINES);
    if (\is_array($lines)) {
        $out['prod_log_tail'] = \array_slice($lines, -8);
    }
}

try {
    Rdp\Mudesk\MudeskBootstrap::load($root);
    $out['mudesk_user_count'] = \count(MuDesk\Users::all());
    $secret = trim((string) ($_ENV['MUDESK_SSO_SECRET'] ?? ''));
    if ('' !== $secret && extension_loaded('openssl')) {
        $out['launch_token_ok'] = \strlen(
            Rdp\Mudesk\MudeskLaunchToken::issue(1, 1, 'm0000000000000001', 'u1', 'test', $secret)['token'],
        ) > 20;
    }
} catch (\Throwable $e) {
    $out['mudesk_runtime_error'] = $e->getMessage();
}

echo json_encode($out, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
