<?php

namespace Ops\Controller;

use Ops\Service\VncGatewayTicketService;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\Routing\Attribute\Route;

final class VncGatewayPublicController extends AbstractController
{
    public function __construct(private readonly VncGatewayTicketService $tickets)
    {
    }

    #[Route('/api/ops/vnc/gateway/redeem', name: 'api_ops_vnc_gateway_redeem', methods: ['POST'])]
    public function redeem(Request $request): JsonResponse
    {
        $data = $request->toArray();
        $ticket = $data['ticket'] ?? '';
        $secret = (string) $request->headers->get('X-Gateway-Secret', '');
        if (!is_string($ticket) || '' === $ticket) {
            return $this->json(['message' => 'Билет не указан'], Response::HTTP_BAD_REQUEST);
        }
        try {
            return $this->json($this->tickets->redeem($ticket, $secret));
        } catch (HttpExceptionInterface $error) {
            return $this->json(['message' => $error->getMessage()], $error->getStatusCode());
        }
    }
}
