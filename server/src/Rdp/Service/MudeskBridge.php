<?php

namespace Rdp\Service;

use Main\Entity\User;
use MuDesk\Connections;
use MuDesk\Users;
use Rdp\Entity\RdpConnection;
use Rdp\Mudesk\MudeskBootstrap;
use Rdp\Mudesk\MudeskLaunchToken;
use Rdp\Mudesk\MudeskPaths;
use Rdp\Mudesk\MudeskUserPassword;
use Ssh\Service\SshSecretCipher;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\ServiceUnavailableHttpException;

final class MudeskBridge
{
    private readonly string $mudeskRootEnv;
    private readonly string $ssoSecret;
    private readonly string $publicPath;

    public function __construct(
        private readonly RdpConnectionManager $connections,
        private readonly RdpHostPolicy $policy,
        private readonly SshSecretCipher $cipher,
        #[Autowire('%kernel.project_dir%')]
        private readonly string $projectDir,
        #[Autowire('%env(default::MUDESK_ROOT)%')]
        ?string $mudeskRootEnv = null,
        #[Autowire('%env(default::MUDESK_SSO_SECRET)%')]
        ?string $ssoSecret = null,
        #[Autowire('%env(default:mudesk_public_path:MUDESK_PUBLIC_PATH)%')]
        ?string $publicPath = null,
    ) {
        $this->mudeskRootEnv = $mudeskRootEnv ?? '';
        $this->ssoSecret = $ssoSecret ?? '';
        $this->publicPath = $publicPath ?? '/mudesk';
    }

    public function isReady(): bool
    {
        $root = $this->root();
        if (!MudeskPaths::isInstalled($root) || !MudeskPaths::isConfigured($root)) {
            return false;
        }
        if ('' === trim($this->ssoSecret)) {
            return false;
        }

        return is_writable($this->dataDir($root));
    }

    /**
     * @return array{transport: 'mudesk', launch_url: string, mudesk_conn_id: string, width: int, height: int, expires_at: int}
     */
    public function launch(User $user, int $connectionId, int $width, int $height): array
    {
        if (!$this->isReady()) {
            throw new ServiceUnavailableHttpException(null, 'MuDeskClient не настроен (config.php, data/, MUDESK_SSO_SECRET)');
        }
        $connection = $this->connections->require($user, $connectionId);
        if ('' === $connection->getSecret()) {
            throw new BadRequestHttpException('Укажите пароль');
        }
        $this->policy->assertAllowed($user, $connection->getHost(), 'auto');

        $width = max(320, min(4096, $width));
        $height = max(240, min(4096, $height));

        try {
            MudeskBootstrap::load($this->root());
        } catch (\RuntimeException $e) {
            throw new ServiceUnavailableHttpException(null, $e->getMessage(), $e);
        }
        if (Users::all() === []) {
            throw new ServiceUnavailableHttpException(null, 'Сначала завершите настройку MuDeskClient по адресу '.$this->publicPath);
        }

        $mudeskUser = $this->ensureUser($user);
        $mudeskConnId = $this->managedConnectionId($connectionId);
        $this->syncManagedConnection($mudeskUser['uid'], $mudeskConnId, $connection);

        $rdpPassword = $this->cipher->decrypt($connection->getSecret());
        $token = MudeskLaunchToken::issue(
            $user->getId() ?? 0,
            $connectionId,
            $mudeskConnId,
            $mudeskUser['uid'],
            $rdpPassword,
            $this->ssoSecret,
        );

        $base = rtrim($this->publicPath, '/');
        $launchUrl = $base.'/xos-sso.php?token='.rawurlencode($token['token']);

        return [
            'transport' => 'mudesk',
            'launch_url' => $launchUrl,
            'mudesk_conn_id' => $mudeskConnId,
            'width' => $width,
            'height' => $height,
            'expires_at' => $token['expires_at'],
        ];
    }

    /**
     * @return array{uid: string, username: string, password: string}
     */
    private function ensureUser(User $user): array
    {
        $userId = $user->getId();
        if (null === $userId) {
            throw new BadRequestHttpException('Пользователь не найден');
        }
        $username = $this->mudeskUsername($user);
        $password = MudeskUserPassword::derive($userId, $this->ssoSecret);
        $existing = $this->findByUsername($username);
        if (null === $existing) {
            $created = Users::create($username, $password, 'user', false);
            if (!\is_array($created)) {
                throw new ServiceUnavailableHttpException(null, 'Не удалось создать пользователя MuDesk');
            }

            return ['uid' => $created['id'], 'username' => $username, 'password' => $password];
        }

        $this->ensureBridgePassword($existing, $password);

        return ['uid' => $existing['id'], 'username' => $username, 'password' => $password];
    }

    /**
     * @param array<string, mixed> $userRow
     */
    private function ensureBridgePassword(array $userRow, string $password): void
    {
        $hash = $userRow['pass'] ?? '';
        if (\is_string($hash) && $hash !== '' && password_verify($password, $hash)) {
            return;
        }
        $id = (string) ($userRow['id'] ?? '');
        if ('' === $id) {
            return;
        }
        Users::setPassword($id, $password, random_bytes(32), false);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findByUsername(string $username): ?array
    {
        foreach (Users::all() as $u) {
            if (is_array($u) && strcasecmp((string) ($u['username'] ?? ''), $username) === 0) {
                return $u;
            }
        }

        return null;
    }

    private function mudeskUsername(User $user): string
    {
        $name = sprintf('xos-%d', $user->getId() ?? 0);
        if (!Users::validName($name)) {
            throw new BadRequestHttpException('Имя пользователя не подходит для MuDesk');
        }

        return $name;
    }

    private function managedConnectionId(int $connectionId): string
    {
        return 'm'.str_pad(dechex($connectionId), 16, '0', STR_PAD_LEFT);
    }

    private function syncManagedConnection(string $mudeskUid, string $mudeskConnId, RdpConnection $connection): void
    {
        $fields = [
            'id' => $mudeskConnId,
            'name' => '' !== $connection->getName() ? $connection->getName() : $connection->getHost(),
            'host' => $connection->getHost(),
            'port' => $connection->getPort(),
            'user' => $connection->getUsername(),
            'domain' => $connection->getDomain(),
            'security' => $this->mapSecurity($connection->getSecurity()),
            'ask' => false,
            'clipboard' => $connection->enablesClipboard(),
            'drive' => $connection->enablesDrive(),
            'audio' => $connection->enablesAudio(),
            'bpp' => max(15, min(32, $connection->getColorDepth())),
        ];
        if ($connection->ignoresCert()) {
            $fields['security'] = 'tls';
        }

        $result = Connections::saveManaged($fields, [$mudeskUid]);
        if (\is_string($result)) {
            throw new ServiceUnavailableHttpException(null, 'MuDesk: не удалось синхронизировать подключение ('.$result.')');
        }
    }

    private function mapSecurity(string $security): string
    {
        return match (strtolower($security)) {
            'tls' => 'tls',
            'rdp', 'standard' => 'auto',
            default => 'nla',
        };
    }

    private function root(): string
    {
        return MudeskPaths::resolve($this->projectDir, $this->mudeskRootEnv);
    }

    private function dataDir(string $root): string
    {
        if (is_file($root.\DIRECTORY_SEPARATOR.'config.php')) {
            try {
                MudeskBootstrap::load($root);

                return rtrim(\MuDesk\Config::dir(''), '/\\');
            } catch (\Throwable) {
            }
        }

        return $root.\DIRECTORY_SEPARATOR.'data';
    }
}
