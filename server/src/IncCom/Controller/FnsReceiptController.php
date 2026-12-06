<?php

namespace IncCom\Controller;

use IncCom\Entity\Account;
use IncCom\Entity\Transaction;
use IncCom\Entity\TransactionItem;
use IncCom\Repository\AccountRepository;
use IncCom\Repository\TransactionRepository;
use IncCom\Security\Voter\TransactionVoter;
use IncCom\Service\CategoryCatalog;
use IncCom\Service\FnsReceiptService;
use IncCom\Service\ReceiptJsonParser;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\HttpKernel\Exception\BadRequestHttpException;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

class FnsReceiptController extends AbstractController
{
    public function __construct(
        private readonly FnsReceiptService $fnsReceiptService,
        private readonly TransactionRepository $transactionRepository,
        private readonly AccountRepository $accounts,
        private readonly CategoryCatalog $categories,
    ) {
    }

    #[Route('/api/IncCom/receipts/preview', name: 'api_inccom_receipts_preview', methods: ['POST'])]
    public function preview(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $body = $request->toArray();
        try {
            $result = $this->fnsReceiptService->preview($user, $body);
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            return $this->json(['error' => 'Ошибка ФНС: '.$e->getMessage()], Response::HTTP_BAD_GATEWAY);
        }

        if (null === ($result['ticket'] ?? null)) {
            return $this->json([
                'check' => $result['check'] ?? null,
                'ticket' => null,
                'error' => $result['error'] ?? 'Не удалось получить чек',
            ], Response::HTTP_BAD_REQUEST);
        }

        return $this->json([
            'check' => $result['check'],
            'ticket' => $result['ticket'],
            'items' => $this->withCategories($result['items'] ?? [], (int) ($body['accountId'] ?? 0)),
        ]);
    }

    #[Route('/api/IncCom/transactions/{id}/receipt/fetch', name: 'api_inccom_transactions_receipt_fetch', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function fetch(int $id, Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $transaction = $this->transactionRepository->find($id);
        if (!$transaction instanceof Transaction) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        }

        $this->denyAccessUnlessGranted(TransactionVoter::EDIT, $transaction);

        try {
            $body = [];
            try {
                $body = $request->toArray();
            } catch (\Throwable) {
                $body = [];
            }
            $result = $this->fnsReceiptService->fetchIntoTransaction($user, $transaction, $body);
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            return $this->json(['error' => 'Ошибка ФНС: '.$e->getMessage()], Response::HTTP_BAD_GATEWAY);
        }

        return $this->json([
            'check' => $result['check'],
            'ticket' => $result['ticket'],
            'items' => $this->withCategories($result['items'] ?? [], (int) $transaction->getAccount()->getId()),
            'transaction' => $this->mapTransaction($result['transaction']),
        ]);
    }

    #[Route('/api/IncCom/transactions/{id}/receipt/apply-items', name: 'api_inccom_transactions_receipt_apply_items', requirements: ['id' => '\d+'], methods: ['POST'])]
    public function applyItems(int $id, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $transaction = $this->transactionRepository->find($id);
        if (!$transaction instanceof Transaction) {
            return $this->json(['error' => 'Not found'], Response::HTTP_NOT_FOUND);
        }

        $this->denyAccessUnlessGranted(TransactionVoter::EDIT, $transaction);

        try {
            $transaction = $this->fnsReceiptService->applyStoredReceiptItems($user, $transaction);
        } catch (BadRequestHttpException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        } catch (\Throwable $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        }

        return $this->json(['transaction' => $this->mapTransaction($transaction)]);
    }

    /**
     * @param list<array<string, mixed>> $items
     *
     * @return list<array<string, mixed>>
     */
    private function withCategories(array $items, int $accountId): array
    {
        $account = $accountId > 0 ? $this->accounts->find($accountId) : null;
        if (!$account instanceof Account) {
            return $items;
        }
        foreach ($items as $index => $item) {
            $name = is_string($item['name'] ?? null) ? $item['name'] : '';
            $category = $this->categories->suggest($account, $name);
            $items[$index]['categoryId'] = $category->getId();
            $items[$index]['source'] = 'receipt';
        }

        return $items;
    }

    /** @return array<string, mixed> */
    private function mapTransaction(Transaction $transaction): array
    {
        $items = [];
        foreach ($transaction->getItems() as $item) {
            if ($item instanceof TransactionItem) {
                $items[] = [
                    'id' => $item->getId(),
                    'itemId' => $item->getItem()?->getId(),
                    'itemName' => $item->getName(),
                    'categoryId' => $item->getCategory()->getId(),
                    'source' => $item->getSource(),
                    'quantity' => $item->getQuantity(),
                    'price' => $item->getPrice(),
                    'sum' => $item->getSum(),
                ];
            }
        }

        return [
            'id' => $transaction->getId(),
            'type' => $transaction->getType()->value,
            'amount' => $transaction->getAmount(),
            'date' => $transaction->getDate()->format(\DateTimeInterface::ATOM),
            'comment' => $transaction->getComment(),
            'accountId' => $transaction->getAccount()->getId(),
            'authorId' => $transaction->getAuthor()?->getId(),
            'categoryId' => null,
            'fnsStatus' => $transaction->getFnsStatus(),
            'mcc' => $transaction->getMcc(),
            'isManualAmount' => $transaction->isManualAmount(),
            'fn' => $transaction->getFn(),
            'fpd' => $transaction->getFpd(),
            'fp' => $transaction->getFp(),
            'fd' => $transaction->getFd(),
            'has_receipt' => null !== $transaction->getReceiptJson(),
            'receipt_json' => $transaction->getReceiptJson(),
            'receipt_items' => $this->receiptItems($transaction),
            'receipt_checked_at' => $transaction->getReceiptCheckedAt()?->format(\DateTimeInterface::ATOM),
            'transferId' => $transaction->getTransfer()?->getId(),
            'items' => $items,
        ];
    }

    /**
     * @return list<array{name: string, quantity: string, price: string}>
     */
    private function receiptItems(Transaction $transaction): array
    {
        $json = $transaction->getReceiptJson();
        if (!is_array($json) || $json === []) {
            return [];
        }

        return (new ReceiptJsonParser())->extractItems($json);
    }
}
