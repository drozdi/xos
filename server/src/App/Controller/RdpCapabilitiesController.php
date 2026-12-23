<?php

namespace App\Controller;

use Rdp\Service\RdpCapabilitiesResponder;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\Routing\Attribute\Route;

#[Route('/api/rdp/capabilities', name: 'api_rdp_capabilities', methods: ['GET'])]
final class RdpCapabilitiesController extends AbstractController
{
    public function __invoke(): JsonResponse
    {
        $projectDir = $this->getParameter('kernel.project_dir');
        if (!\is_string($projectDir) || '' === $projectDir) {
            $projectDir = dirname(__DIR__, 2);
        }

        return $this->json(RdpCapabilitiesResponder::snapshot($projectDir));
    }
}
