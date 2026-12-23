<?php

declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$projectDir = dirname(__DIR__);
require $projectDir.'/vendor/autoload.php';

if (class_exists(\Symfony\Component\Dotenv\Dotenv::class) && is_file($projectDir.'/.env')) {
    (new \Symfony\Component\Dotenv\Dotenv())->bootEnv($projectDir.'/.env');
}

echo json_encode(
    Rdp\Service\RdpCapabilitiesResponder::snapshot($projectDir),
    JSON_UNESCAPED_UNICODE,
);
