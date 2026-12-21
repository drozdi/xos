<?php

namespace Ops\Service;

use Main\Entity\User;
use Ops\Entity\OpsLink;
use Ops\Repository\OpsLinkRepository;
use Psr\Cache\CacheItemPoolInterface;
use Ssh\Service\SshSecretCipher;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;

final class VncGatewayTicketService
{
    private readonly string $gatewaySecret;
    private readonly string $publicUrl;
    private readonly string $guacdHost;

    public function __construct(
        #[Autowire(service: 'cache.app')]
        private readonly CacheItemPoolInterface $cache,
        private readonly OpsLinkManager $links,
        private readonly OpsLinkRepository $repository,
        private readonly SshSecretCipher $cipher,
        #[Autowire('%env(default::RDP_GATEWAY_SECRET)%')]
        ?string $gatewaySecret = null,
        #[Autowire('%env(default::RDP_GATEWAY_PUBLIC_URL)%')]
        ?string $publicUrl = null,
        #[Autowire('%env(default::RDP_GUACD_HOST)%')]
        ?string $guacdHost = null,
    ) {
        $this->gatewaySecret = $gatewaySecret ?? '';
        $this->publicUrl = $publicUrl ?? '';
        $this->guacdHost = null !== $guacdHost && '' !== $guacdHost ? $guacdHost : '127.0.0.1';
    }

    /**
     * @return array{ticket: string, gateway_url: string|null}
     */
    public function issue(User $user, int $linkId): array
    {
        $link = $this->links->require($user, 'vnc', $linkId);
        $host = PublicHost::assert($link->getHost());
        $resolved = gethostbyname($host);
        $ticket = bin2hex(random_bytes(16));
        $item = $this->cache->getItem('vnc.ticket.'.$ticket);
        $item->set([
            'protocol' => 'vnc',
            'host' => $host,
            'port' => $link->getPort(),
            'password' => '' === $link->getSecret() ? '' : $this->cipher->decrypt($link->getSecret()),
            'resolved_ip' => $resolved,
            'user_id' => $user->getId(),
            'connection_id' => $link->getId(),
            'node' => ['host' => $this->guacdHost, 'port' => 4822],
        ]);
        $item->expiresAfter(60);
        $this->cache->save($item);
        $url = trim($this->publicUrl);

        return ['ticket' => $ticket, 'gateway_url' => '' !== $url ? $url : null];
    }

    /**
     * @return array<string, mixed>
     */
    public function redeem(string $ticket, string $secret): array
    {
        if ('' === $this->gatewaySecret || !hash_equals($this->gatewaySecret, $secret)) {
            throw new AccessDeniedHttpException('Шлюз не авторизован');
        }
        $item = $this->cache->getItem('vnc.ticket.'.$ticket);
        if (!$item->isHit()) {
            throw new NotFoundHttpException('Билет не найден');
        }
        /** @var array<string, mixed> $stored */
        $stored = $item->get();
        $this->cache->deleteItem('vnc.ticket.'.$ticket);
        $link = $this->repository->find($stored['connection_id'] ?? 0);
        if (!$link instanceof OpsLink || 'vnc' !== $link->getKind()) {
            throw new NotFoundHttpException('Подключение не найдено');
        }

        return $stored;
    }
}
