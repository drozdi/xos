<?php

namespace Rdp\Service;

use Main\Entity\User;
use Main\Service\AuditLogger;
use Psr\Cache\CacheItemPoolInterface;
use Symfony\Component\DependencyInjection\Attribute\Autowire;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

final class RdpSessionManager
{
    private const MAX_SESSIONS = 3;

    public function __construct(
        private readonly MudeskBridge $mudesk,
        private readonly RdpConnectionManager $connections,
        private readonly RdpHostPolicy $policy,
        private readonly AuditLogger $audit,
        #[Autowire(service: 'cache.app')]
        private readonly CacheItemPoolInterface $cache,
        #[Autowire('%env(default:rdp_transport:RDP_TRANSPORT)%')]
        private readonly string $transport = 'mudesk',
    ) {
    }

    /**
     * @return array<string, mixed>
     */
    public function open(User $user, int $connectionId, int $width, int $height): array
    {
        if ('mudesk' !== strtolower($this->transport)) {
            throw new BadRequestHttpException('Поддерживается только режим MuDesk');
        }
        $userId = $user->getId();
        if (null === $userId) {
            throw new NotFoundHttpException('Пользователь не найден');
        }
        $sessions = $this->sessions($userId);
        $alreadyOpen = false;
        foreach ($sessions as $session) {
            if ((int) $session['connection_id'] === $connectionId) {
                $alreadyOpen = true;
                break;
            }
        }
        if (!$alreadyOpen && \count($sessions) >= self::MAX_SESSIONS) {
            throw new TooManyRequestsHttpException(60, 'Слишком много сессий рабочего стола');
        }

        $connection = $this->connections->require($user, $connectionId);
        $access = $this->policy->assertAllowed($user, $connection->getHost(), 'auto');
        if ($connection->getZoneDetected() !== $access['zone'] || $connection->getNetwork()?->getId() !== $access['network']?->getId()) {
            throw new BadRequestHttpException('Зона хоста изменилась');
        }

        $result = $this->mudesk->launch($user, $connectionId, $width, $height);

        $now = time();
        $replaced = false;
        foreach ($sessions as &$session) {
            if ((int) $session['connection_id'] === $connectionId) {
                $session['started_at'] = $now;
                $session['host'] = $connection->getHost();
                $replaced = true;
                break;
            }
        }
        unset($session);
        if (!$replaced) {
            $sessions[] = ['connection_id' => $connectionId, 'started_at' => $now, 'host' => $connection->getHost()];
        }
        $this->saveSessions($userId, $sessions);

        $this->audit->log('rdp.session.open', 'rdp_connection', $connectionId, $connection->getName(), [
            'host' => $connection->getHost(),
            'resolved_ip' => $access['resolved_ip'],
            'transport' => 'mudesk',
            'width' => $result['width'],
            'height' => $result['height'],
        ], $user);

        return $result;
    }

    public function release(User $user, ?int $connectionId = null): void
    {
        $userId = $user->getId();
        if (null === $userId) {
            return;
        }
        $sessions = $this->sessions($userId);
        $spent = null;
        $kept = [];
        foreach ($sessions as $session) {
            $matches = null === $spent && (null === $connectionId || (int) $session['connection_id'] === $connectionId);
            if ($matches) {
                $spent = $session;

                continue;
            }
            $kept[] = $session;
        }
        if (null === $spent) {
            return;
        }
        $this->saveSessions($userId, $kept);
        $duration = max(0, time() - (int) $spent['started_at']);
        $this->audit->log('rdp.session.close', 'rdp_connection', $connectionId ?? (int) $spent['connection_id'], 'Сессия закрыта', [
            'host' => $spent['host'] ?? null,
            'duration' => $duration,
            'transport' => 'mudesk',
        ], $user);
    }

    /**
     * @return list<array{connection_id: int, started_at: int, host: string}>
     */
    private function sessions(int $userId): array
    {
        $item = $this->cache->getItem('rdp.sessions.'.$userId);
        if (!$item->isHit()) {
            return [];
        }
        $value = $item->get();
        if (!\is_array($value)) {
            return [];
        }

        return array_values(array_filter($value, 'is_array'));
    }

    /**
     * @param list<array{connection_id: int, started_at: int, host: string}> $sessions
     */
    private function saveSessions(int $userId, array $sessions): void
    {
        $item = $this->cache->getItem('rdp.sessions.'.$userId);
        $item->set(array_slice($sessions, -self::MAX_SESSIONS));
        $item->expiresAfter(43200);
        $this->cache->save($item);
    }
}
