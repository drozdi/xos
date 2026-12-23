<?php

namespace Rdp\EventSubscriber;

use Psr\Log\LoggerInterface;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\KernelEvents;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;

/**
 * Вместо безликого 500 по /api/rdp/* отдаёт текст ошибки (503), пока на проде не обновлён контроллер.
 */
final class RdpApiExceptionSubscriber implements EventSubscriberInterface
{
    public function __construct(
        private readonly LoggerInterface $logger,
    ) {
    }

    public static function getSubscribedEvents(): array
    {
        return [
            KernelEvents::EXCEPTION => ['onException', 64],
        ];
    }

    public function onException(ExceptionEvent $event): void
    {
        if (!str_starts_with($event->getRequest()->getPathInfo(), '/api/rdp/')) {
            return;
        }

        $throwable = $event->getThrowable();
        if ($throwable instanceof HttpExceptionInterface || $throwable instanceof AccessDeniedException) {
            return;
        }

        $this->logger->error('RDP API error: {message}', [
            'message' => $throwable->getMessage(),
            'exception' => $throwable,
            'path' => $event->getRequest()->getPathInfo(),
        ]);

        $message = $throwable->getMessage();
        if ('' === $message) {
            $message = 'Сервис RDP недоступен';
        }

        $event->setResponse(new JsonResponse(
            ['message' => $message],
            JsonResponse::HTTP_SERVICE_UNAVAILABLE,
        ));
        $event->stopPropagation();
    }
}
