<?php

namespace IncCom\Controller;

use IncCom\Service\FnsReceiptService;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/IncCom/fns/auth', name: 'api_inccom_fns_auth_')]
class FnsAuthController extends AbstractController
{
    public function __construct(
        private readonly FnsReceiptService $fnsReceiptService,
    ) {
    }

    #[Route('/request', name: 'request', methods: ['POST'])]
    public function requestCode(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        try {
            $payload = $request->toArray();
            $this->fnsReceiptService->requestPhoneCode($user, (string) ($payload['phone'] ?? ''));
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            return $this->json(['error' => 'Ошибка ФНС: '.$e->getMessage()], Response::HTTP_BAD_GATEWAY);
        }

        return $this->json(['ok' => true]);
    }

    #[Route('/verify', name: 'verify', methods: ['POST'])]
    public function verify(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        try {
            $payload = $request->toArray();
            $this->fnsReceiptService->verifyPhoneCode(
                $user,
                (string) ($payload['phone'] ?? ''),
                (string) ($payload['code'] ?? ''),
            );
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            return $this->json(['error' => 'Ошибка ФНС: '.$e->getMessage()], Response::HTTP_BAD_GATEWAY);
        }

        return $this->json($this->fnsReceiptService->serializeCredentialPublic($user));
    }
}
