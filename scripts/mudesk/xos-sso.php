<?php

declare(strict_types=1);

use MuDesk\{Auth, Connections, Crypto, Users};
use Rdp\Mudesk\{MudeskBootstrap, MudeskLaunchToken, MudeskPaths, MudeskUserPassword};

$projectDir = dirname(__DIR__, 2);
require $projectDir.'/vendor/autoload.php';

if (class_exists(\Symfony\Component\Dotenv\Dotenv::class) && is_file($projectDir.'/.env')) {
    (new \Symfony\Component\Dotenv\Dotenv())->bootEnv($projectDir.'/.env');
}

$env = static function (string $key): string {
    $value = $_ENV[$key] ?? $_SERVER[$key] ?? getenv($key);

    return \is_string($value) ? trim($value) : '';
};

$respond = static function (int $code, string $message): void {
    http_response_code($code);
    header('Content-Type: text/html; charset=utf-8');
    header('X-Frame-Options: SAMEORIGIN');
    $safe = htmlspecialchars($message, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    echo '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>MuDesk</title></head><body><p>'.$safe.'</p></body></html>';
    exit;
};

$root = MudeskPaths::resolve($projectDir, $env('MUDESK_ROOT'));
$secret = $env('MUDESK_SSO_SECRET');

$token = $_GET['token'] ?? '';
if (!\is_string($token) || '' === $token || '' === $secret) {
    $respond(400, 'Некорректный запрос');
}

$payload = MudeskLaunchToken::parse($token, $secret);
if (null === $payload) {
    $respond(403, 'Ссылка устарела или недействительна. Закройте окно и снова откройте подключение в xos.');
}

MudeskBootstrap::load($root);
\MuDesk\Config::set('allow_embed_same_origin', true);

Auth::start(true);
$u = Users::get($payload['mudesk_uid']);
if (!\is_array($u)) {
    $respond(503, 'Пользователь MuDesk не найден');
}

$bridgePassword = MudeskUserPassword::derive($payload['xos_user_id'], $secret);
$login = Auth::login($u['username'], $bridgePassword);
if ('ok' !== $login) {
    $respond(503, 'Не удалось войти в MuDesk');
}

$user = Auth::user();
if (!\is_array($user)) {
    $respond(503, 'Сессия MuDesk не создана');
}

$dek = Crypto::unwrapKey($bridgePassword, $user['dek'], $user['id']);
if (null === $dek) {
    $respond(503, 'Ключ данных MuDesk недоступен');
}

$save = Connections::save(
    $user['id'],
    ['id' => $payload['mudesk_conn_id'], 'password' => $payload['rdp_password']],
    $dek,
    false,
);
if (\is_string($save)) {
    $respond(503, 'Не удалось сохранить пароль подключения: '.$save);
}

$base = rtrim(dirname($_SERVER['SCRIPT_NAME'] ?? '/mudesk'), '/\\');
$target = $base.'/#/s/'.rawurlencode($payload['mudesk_conn_id']);

header('Content-Type: text/html; charset=utf-8');
header('X-Frame-Options: SAMEORIGIN');
$jsTarget = json_encode($target, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
echo '<!DOCTYPE html><html lang="ru"><head><meta charset="utf-8"><title>MuDesk</title>'
    .'<script>location.replace('.$jsTarget.');</script></head><body><p>'
    .'Подключение… <a href="'.htmlspecialchars($target, ENT_QUOTES, 'UTF-8').'">Продолжить</a></p></body></html>';
exit;