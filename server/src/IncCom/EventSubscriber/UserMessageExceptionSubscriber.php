<?php

namespace IncCom\EventSubscriber;

use IncCom\Exception\UserMessageException;
use Symfony\Component\EventDispatcher\EventSubscriberInterface;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpKernel\Event\ExceptionEvent;
use Symfony\Component\HttpKernel\KernelEvents;

final class UserMessageExceptionSubscriber implements EventSubscriberInterface
{
    public static function getSubscribedEvents(): array
    {
        return [KernelEvents::EXCEPTION => 'onException'];
    }

    public function onException(ExceptionEvent $event): void
    {
        $exception = $event->getThrowable();
        if (!$exception instanceof UserMessageException) {
            return;
        }

        $event->setResponse(new JsonResponse([
            'error' => $exception->getErrorCode(),
            'code' => $exception->getErrorCode(),
            'message' => $exception->getMessage(),
            'details' => $exception->getDetails(),
        ], $exception->getStatus()));
    }
}
