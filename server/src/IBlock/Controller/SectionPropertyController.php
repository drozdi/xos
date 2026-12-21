<?php

namespace IBlock\Controller;

use App\Attribute\Access;
use App\Http\ContentRangeHeaders;
use IBlock\Service\SectionPropertyManager;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Validator\ConstraintViolationListInterface;
use Symfony\Component\Validator\Exception\ValidationFailedException;

#[Route('/api/iblock/section-property', name: 'api_iblock_section_property_')]
#[Access('iblock.section')]
class SectionPropertyController extends AbstractController
{
    public function __construct(
        private readonly SectionPropertyManager $sectionPropertyManager,
    ) {
    }

    #[Route('/list', name: 'list', methods: ['POST'])]
    #[Access('can_read')]
    public function listAction(Request $request): JsonResponse
    {
        $req = array_merge([
            't' => 'list',
            'limit' => -1,
            'offset' => 1,
            'sortBy' => [
                ['key' => 'sort', 'order' => 'ASC'],
                ['key' => 'id', 'order' => 'ASC'],
            ],
            'filters' => [],
        ], $request->toArray());
        $req = \App\Http\PageQuery::applyToList($req);
        $limit = (int) $req['limit'];
        $offset = (int) $req['offset'];
        $filters = is_array($req['filters'] ?? null) ? $req['filters'] : [];
        $sortBy = is_array($req['sortBy'] ?? null) ? $req['sortBy'] : [];

        $totalItems = $this->sectionPropertyManager->count($filters);
        $items = $this->sectionPropertyManager->getList($sortBy, $filters, $limit, $offset);

        if ('select' === ($req['t'] ?? 'list')) {
            $items = array_map(static fn (array $row): array => [
                'value' => $row['id'] ?? null,
                'label' => (string) (($row['property_id'] ?? '').' / '.($row['section_id'] ?? '')),
            ], $items);
        }

        return $this->json($items, Response::HTTP_OK, ContentRangeHeaders::forLegacyPagination(
            $limit,
            $offset,
            $totalItems,
        ));
    }

    #[Route('/{id}', name: 'detail', methods: ['GET', 'HEAD'], requirements: ['id' => '\d+'])]
    #[Access('can_read')]
    public function detailAction(int $id): JsonResponse
    {
        $payload = $this->sectionPropertyManager->getById($id);
        if (null === $payload) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        }

        return $this->json($payload);
    }

    #[Route('', name: 'create', methods: ['POST'])]
    #[Access('can_create')]
    public function createAction(Request $request): JsonResponse
    {
        try {
            $id = $this->sectionPropertyManager->add($request->toArray());
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (ValidationFailedException $e) {
            return $this->violationResponse($e->getViolations());
        }

        return $this->json($id, Response::HTTP_CREATED);
    }

    #[Route('/{id}', name: 'update', methods: ['PUT'], requirements: ['id' => '\d+'])]
    #[Access('can_update')]
    public function updateAction(int $id, Request $request): JsonResponse
    {
        try {
            $this->sectionPropertyManager->update($id, $request->toArray());
        } catch (NotFoundHttpException) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (ValidationFailedException $e) {
            return $this->violationResponse($e->getViolations());
        }

        return $this->json($id, Response::HTTP_OK);
    }

    #[Route('/{id}', name: 'remove', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    #[Access('can_delete')]
    public function removeAction(int $id): JsonResponse
    {
        $payload = $this->sectionPropertyManager->getById($id);
        if (null === $payload) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        }

        try {
            $this->sectionPropertyManager->delete($id);
        } catch (NotFoundHttpException) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        }

        return $this->json([
            'id' => $payload['id'] ?? $id,
            'section_id' => $payload['section_id'] ?? null,
            'property_id' => $payload['property_id'] ?? null,
        ], Response::HTTP_OK);
    }

    private function violationResponse(ConstraintViolationListInterface $violations): JsonResponse
    {
        $messages = [];
        foreach ($violations as $violation) {
            $messages[$violation->getPropertyPath()] = $violation->getMessage();
        }

        return $this->json($messages, Response::HTTP_BAD_REQUEST);
    }
}
