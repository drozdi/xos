<?php

declare(strict_types=1);

// Временная диагностика 500 на хостинге. Удалите файл после проверки.
header('Content-Type: application/json; charset=utf-8');

$root = dirname(__DIR__);

echo json_encode([
	'php' => PHP_VERSION,
	'extensions' => [
		'pdo_mysql' => extension_loaded('pdo_mysql'),
		'openssl' => extension_loaded('openssl'),
		'sodium' => extension_loaded('sodium'),
		'mbstring' => extension_loaded('mbstring'),
	],
	'paths' => [
		'vendor' => is_file($root.'/vendor/autoload.php'),
		'env' => is_file($root.'/.env'),
		'jwt_private' => is_file($root.'/config/jwt/private.pem'),
		'jwt_public' => is_file($root.'/config/jwt/public.pem'),
		'var_cache_writable' => is_writable($root.'/var/cache'),
		'tmp_cache_writable' => is_writable('/tmp'),
	],
], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE);