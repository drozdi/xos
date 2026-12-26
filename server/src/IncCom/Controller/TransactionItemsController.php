<?php

namespace IncCom\Controller;

use IncCom\Entity\Account;
use IncCom\Entity\TransactionItem;
use IncCom\Repository\AccountRepository;
use IncCom\Repository\TransactionItemRepository;
use IncCom\Security\Voter\AccountVoter;
use IncCom\Service\PaginationService;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/IncCom/transaction-items', name: 'api_inccom_transaction_items_')]
class TransactionItemsController extends AbstractController
{
    public function __construct(
        private readonly AccountRepository $accountRepository,
        private readonly TransactionItemRepository $transactionItemRepository,
        private readonly PaginationService $paginationService,
    ) {
    }

    #[Route('', name: 'list', methods: ['GET'])]
    public function list(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $page = max(1, (int) $request->query->get('page', 1));
        $size = $this->paginationService->normalizeSize((int) $request->query->get('size', 50));
        $filters = [];

        if ($request->query->has('account')) {
            $accountId = (int) $request->query->get('account');
            if ($accountId <= 0) {
                return $this->json([
                    'error' => 'Validation failed',
                    'code' => 'INVALID_ACCOUNT',
                    'message' => 'Некорректный счёт',
                ], Response::HTTP_BAD_REQUEST);
            }
            $account = $this->findAccountOr404($accountId);
            $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);
            $filters['account'] = $accountId;
        } else {
            $filters['accounts'] = $this->accountRepository->findAccessibleIds($user->getId());
        }

        $q = trim((string) $request->query->get('q', ''));
        $filters['q'] = $q;

        foreach (['kind', 'dateFrom', 'dateTo'] as $key) {
            if ($request->query->has($key)) {
                $filters[$key] = (string) $request->query->get($key);
            }
        }

        if ('' === $q) {
            return $this->json($this->emptyResponse($page, $size));
        }

        $paginated = $this->paginationService->paginate(
            $this->transactionItemRepository->createSearchQueryBuilder($filters),
            $page,
            $size,
        );

        $items = array_map(
            fn (TransactionItem $item) => $this->mapItem($item, $q),
            $paginated->items,
        );

        return $this->json([
            'items' => $items,
            'total' => $paginated->total,
            'page' => $paginated->page,
            'size' => $paginated->size,
            'pages' => $paginated->pages,
            'totals' => [
                'count' => $paginated->total,
                'byCurrency' => $this->transactionItemRepository->summarizeSearch($filters),
            ],
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function emptyResponse(int $page, int $size): array
    {
        return [
            'items' => [],
            'total' => 0,
            'page' => $page,
            'size' => $size,
            'pages' => 0,
            'totals' => [
                'count' => 0,
                'byCurrency' => [],
            ],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function mapItem(TransactionItem $item, string $q): array
    {
        $transaction = $item->getTransaction();
        $account = $transaction->getAccount();
        $category = $item->getCategory();
        $product = $item->getItem();
        $search = mb_strtolower(trim($q));

        $matchedIn = [];
        if (str_contains(mb_strtolower($item->getName()), $search)) {
            $matchedIn[] = 'name';
        }
        if ($product !== null && str_contains(mb_strtolower($product->getLabel()), $search)) {
            $matchedIn[] = 'product';
        }
        if (str_contains(mb_strtolower($category->getLabel()), $search)) {
            $matchedIn[] = 'category';
        }
        $keywords = $category->getKeywords();
        if (null !== $keywords && str_contains(mb_strtolower($keywords), $search)) {
            $matchedIn[] = 'keyword';
        }

        $itemName = $product?->getLabel();
        $currency = $account->getCurrency() ?: 'RUB';

        return [
            'id' => $item->getId(),
            'name' => $item->getName(),
            'itemId' => $product?->getId(),
            'itemName' => $itemName,
            'displayName' => $itemName ?? $item->getName(),
            'quantity' => $item->getQuantity(),
            'price' => $item->getPrice(),
            'sum' => number_format((float) $item->getSum(), 2, '.', ''),
            'source' => $item->getSource(),
            'categoryId' => $category->getId(),
            'categoryName' => $category->getLabel(),
            'categoryKeywords' => $keywords,
            'matchedIn' => $matchedIn,
            'transactionId' => $transaction->getId(),
            'transactionType' => $transaction->getType()->value,
            'transactionDate' => $this->formatDateTime($transaction->getDate()),
            'transactionAmount' => number_format((float) $transaction->getAmount(), 2, '.', ''),
            'sellerName' => $transaction->getSellerName(),
            'comment' => $transaction->getComment(),
            'accountId' => $account->getId(),
            'accountName' => $account->getLabel(),
            'currency' => $currency,
        ];
    }

    private function findAccountOr404(int $id): Account
    {
        $account = $this->accountRepository->find($id);
        if ($account === null) {
            throw $this->createNotFoundException('Account not found');
        }

        return $account;
    }

    private function formatDateTime(\DateTimeInterface|string|null $value): ?string
    {
        if ($value === null) {
            return null;
        }

        if (is_string($value)) {
            return $value;
        }

        return $value->format(\DateTimeInterface::ATOM);
    }
}
