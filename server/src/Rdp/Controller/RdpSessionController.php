<?php

namespace Rdp\Controller;

use App\Attribute\Access;
use Main\Entity\User;
use Rdp\Service\RdpSessionManager;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/rdp/sessions', name: 'api_rdp_sessions_')]
#[Access('rdp', checkScopes: false)]
final class RdpSessionController extends AbstractController
{
    public function __construct(
        private readonly RdpSessionManager $sessions,
    ) {
    }

    #[Route('', name: 'open', methods: ['POST'])]
    #[Access('rdp', checkScopes: false)]
    public function open(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        try {
            $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');
            if (!$user instanceof User) {
                return $this->json(['message' => 'Требуется авторизация'], Response::HTTP_UNAUTHORIZED);
            }

            try {
                $data = $request->toArray();
            } catch (\Throwable) {
                return $this->json(['message' => 'Некорректное тело запроса'], Response::HTTP_BAD_REQUEST);
            }

            $connectionId = $data['connection_id'] ?? null;
            if (!is_int($connectionId) && !(is_string($connectionId) && ctype_digit($connectionId))) {
                return $this->json(['message' => 'Подключение не указано'], Response::HTTP_BAD_REQUEST);
            }
            $width = (int) ($data['width'] ?? 1280);
            $height = (int) ($data['height'] ?? 720);

            return $this->json($this->sessions->open($user, (int) $connectionId, $width, $height));
        } catch (HttpExceptionInterface $error) {
            return $this->json(['message' => $error->getMessage()], $error->getStatusCode());
        } catch (\RuntimeException $error) {
            return $this->json(['message' => $error->getMessage()], Response::HTTP_SERVICE_UNAVAILABLE);
        } catch (\Throwable $error) {
            return $this->json(
                ['message' => $error->getMessage() !== '' ? $error->getMessage() : 'Сервис RDP недоступен'],
                Response::HTTP_SERVICE_UNAVAILABLE,
            );
        }
    }

    #[Route('', name: 'close', methods: ['DELETE'])]
    #[Access('rdp', checkScopes: false)]
    public function close(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        try {
            $this->denyAccessUnlessGranted('IS_AUTHENTICATED_FULLY');
            if (!$user instanceof User) {
                return $this->json(['message' => 'Требуется авторизация'], Response::HTTP_UNAUTHORIZED);
            }

            $connectionId = null;
            if ($request->getContent() !== '') {
                try {
                    $data = $request->toArray();
                } catch (\Throwable) {
                    return $this->json(['message' => 'Некорректное тело запроса'], Response::HTTP_BAD_REQUEST);
                }
                $raw = $data['connection_id'] ?? null;
                if (null !== $raw) {
                    if (!\is_int($raw) && !(\is_string($raw) && ctype_digit($raw))) {
                        return $this->json(['message' => 'Подключение не указано'], Response::HTTP_BAD_REQUEST);
                    }
                    $connectionId = (int) $raw;
                }
            }

            $this->sessions->release($user, $connectionId);

            return $this->json(['ok' => true]);
        } catch (HttpExceptionInterface $error) {
            return $this->json(['message' => $error->getMessage()], $error->getStatusCode());
        } catch (\Throwable $error) {
            return $this->json(
                ['message' => $error->getMessage() !== '' ? $error->getMessage() : 'Сервис RDP недоступен'],
                Response::HTTP_SERVICE_UNAVAILABLE,
            );
        }
    }
}
