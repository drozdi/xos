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

$env = $_ENV['APP_ENV'] ?? 'prod';
$debug = (bool) ($_ENV['APP_DEBUG'] ?? false);

try {
    $kernel = new App\Kernel($env, $debug);
    $application = new Symfony\Bundle\FrameworkBundle\Console\Application($kernel);
    $application->setAutoExit(false);
    $buffered = new Symfony\Component\Console\Output\BufferedOutput();
    $exit = $application->run(
        new Symfony\Component\Console\Input\ArrayInput([
            'command' => 'cache:clear',
            '--env' => $env,
            '--no-warmup' => false,
        ]),
        $buffered,
    );
    $output = trim($buffered->fetch());
    echo json_encode([
        'message' => 0 === $exit ? 'cache cleared' : 'cache:clear failed',
        'exit_code' => $exit,
        'env' => $env,
        'output' => $output !== '' ? mb_substr($output, 0, 2000) : null,
    ], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
} catch (\Throwable $e) {
    http_response_code(500);
    echo json_encode([
        'message' => 'cache clear error',
        'detail' => $e->getMessage(),
    ], JSON_UNESCAPED_UNICODE);
}
