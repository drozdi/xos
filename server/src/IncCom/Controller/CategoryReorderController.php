<?php

namespace IncCom\Controller;

use IncCom\Entity\Account;
use IncCom\Entity\Category;
use IncCom\Repository\AccountRepository;
use IncCom\Repository\CategoryRepository;
use IncCom\Security\Voter\AccountVoter;
use IncCom\Security\Voter\TransactionCategoryVoter;
use IncCom\Service\CategoryReorderService;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/IncCom/accounts/{accountId}/categories', name: 'api_inccom_category_reorder_', requirements: ['accountId' => '\d+'])]
class CategoryReorderController extends AbstractController
{
    public function __construct(
        private readonly AccountRepository $accountRepository,
        private readonly CategoryRepository $categoryRepository,
        private readonly CategoryReorderService $categoryReorderService,
    ) {
    }

    #[Route('/sort', name: 'save', methods: ['PUT', 'PATCH', 'POST'])]
    #[Route('/reorder', name: 'save_legacy', methods: ['PUT', 'PATCH', 'POST'])]
    public function reorder(int $accountId, Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $account = $this->findAccountOr404($accountId);
        $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);

        $body = $request->toArray();
        $rawItems = $body['items'] ?? null;
        if (!is_array($rawItems)) {
            return $this->json([
                'error' => 'Validation failed',
                'violations' => ['items' => 'Items are required'],
            ], Response::HTTP_UNPROCESSABLE_ENTITY);
        }

        $items = [];
        foreach ($rawItems as $index => $rawItem) {
            if (!is_array($rawItem) || !isset($rawItem['id'])) {
                return $this->json([
                    'error' => 'Validation failed',
                    'violations' => ['items' => sprintf('Invalid item at %s', (string) $index)],
                ], Response::HTTP_UNPROCESSABLE_ENTITY);
            }
            $id = (int) $rawItem['id'];
            $category = $this->findCategoryInAccountOr404($accountId, $id);
            $this->denyAccessUnlessGranted(TransactionCategoryVoter::EDIT, $category);
            $parentId = array_key_exists('parentId', $rawItem) && $rawItem['parentId'] !== null && $rawItem['parentId'] !== ''
                ? (int) $rawItem['parentId']
                : null;
            $order = isset($rawItem['order']) ? (int) $rawItem['order'] : (($index + 1) * 10);
            $items[] = [
                'id' => $id,
                'parentId' => $parentId,
                'order' => $order,
            ];
        }

        $updated = $this->categoryReorderService->reorder($account, $items);

        return $this->json(['updated' => $updated]);
    }

    private function findAccountOr404(int $accountId): Account
    {
        $account = $this->accountRepository->find($accountId);
        if ($account === null) {
            throw $this->createNotFoundException('Account not found');
        }

        return $account;
    }

    private function findCategoryInAccountOr404(int $accountId, int $id): Category
    {
        $category = $this->categoryRepository->find($id);
        if ($category === null || $category->getAccount()?->getId() !== $accountId) {
            throw $this->createNotFoundException('Category not found');
        }

        return $category;
    }
}
