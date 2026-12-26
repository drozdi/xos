<?php

namespace IncCom\Controller;

use IncCom\DTO\DtoValidator;
use IncCom\DTO\Request\CreateTransactionRequest;
use IncCom\Entity\Account;
use IncCom\Entity\Transaction;
use IncCom\Entity\TransactionItem;
use IncCom\Enum\TransactionType;
use IncCom\Repository\AccountRepository;
use IncCom\Repository\TransactionRepository;
use IncCom\Security\Voter\AccountVoter;
use IncCom\Security\Voter\TransactionVoter;
use IncCom\Service\IncComManager;
use IncCom\Service\PaginationService;
use IncCom\Service\ReceiptJsonParser;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Core\Exception\AccessDeniedException;
use Symfony\Component\Security\Http\Attribute\CurrentUser;
use Symfony\Component\Validator\Exception\ValidationFailedException;

#[Route('/api/IncCom/transactions', name: 'api_inccom_transactions_')]
class TransactionsController extends AbstractController
{
    public function __construct(
        private readonly AccountRepository $accountRepository,

        private readonly TransactionRepository $transactionRepository,

        private readonly PaginationService $paginationService,

        private readonly IncComManager $incComManager,

        private readonly DtoValidator $dtoValidator,
    ) {
    }

    #[Route('', name: 'list', methods: ['GET'])]
    public function list(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $built = $this->journalFilters($request, $user);
        if ($built instanceof JsonResponse) {
            return $built;
        }
        $filters = $built['filters'];
        $page = $built['page'];
        $size = $built['size'];

        $sort = [
            ['key' => 'date', 'order' => 'DESC'],
            ['key' => 'id', 'order' => 'DESC'],
        ];

        $paginated = $this->paginationService->paginate(
            $this->transactionRepository,

            $page,

            $size,

            $filters,

            $sort,
        );

        $items = array_map(
            fn (Transaction $transaction) => $this->mapTransaction($transaction, $user),

            $paginated->items,
        );

        return $this->json([
            'items' => $items,

            'total' => $paginated->total,

            'page' => $paginated->page,

            'size' => $paginated->size,

            'pages' => $paginated->pages,
            'totals' => [
                'byCurrency' => $this->transactionRepository->summarize($filters),
                'count' => $paginated->total,
            ],
        ]);
    }

    #[Route('/expense-month', name: 'expense_month', methods: ['GET'])]
    public function expenseMonth(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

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

        $dateFrom = (string) $request->query->get('dateFrom', '');
        $dateTo = (string) $request->query->get('dateTo', '');
        if ('' === $dateFrom || '' === $dateTo) {
            return $this->json([
                'error' => 'Validation failed',
                'code' => 'INVALID_PERIOD',
                'message' => 'Нужны dateFrom и dateTo',
            ], Response::HTTP_BAD_REQUEST);
        }

        $filters['kind'] = 'expense';
        $filters['dateFrom'] = $dateFrom;
        $filters['dateTo'] = $dateTo.' 23:59:59';

        $transactions = $this->transactionRepository->findFilter($filters, [
            ['key' => 'date', 'order' => 'DESC'],
            ['key' => 'id', 'order' => 'DESC'],
        ], 100000, 1);

        $total = '0.00';
        $uncategorized = '0.00';
        $categories = [];
        foreach ($transactions as $transaction) {
            if (!$transaction instanceof Transaction || null !== $transaction->getTransfer()) {
                continue;
            }
            $amount = number_format(abs((float) $transaction->getAmount()), 2, '.', '');
            $total = bcadd($total, $amount, 2);
            $items = $transaction->getItems();
            if ($items->isEmpty()) {
                $uncategorized = bcadd($uncategorized, $amount, 2);
                continue;
            }
            foreach ($items as $item) {
                if (!$item instanceof TransactionItem) {
                    continue;
                }
                $sum = number_format(abs((float) $item->getSum()), 2, '.', '');
                $category = $item->getCategory();
                if ($category->isDefault()) {
                    $uncategorized = bcadd($uncategorized, $sum, 2);
                    continue;
                }
                $key = (string) $category->getId();
                $categories[$key] = bcadd($categories[$key] ?? '0.00', $sum, 2);
            }
        }

        return $this->json([
            'total' => $total,
            'uncategorized' => $uncategorized,
            'categories' => $categories,
        ]);
    }

    #[Route('/export', name: 'export', methods: ['GET'])]
    public function export(Request $request, #[CurrentUser] ?User $user): Response
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $filters = $this->journalFilters($request, $user);
        if ($filters instanceof JsonResponse) {
            return $filters;
        }

        $total = $this->transactionRepository->cnt($filters);
        if ($total > 10000) {
            return $this->json([
                'error' => 'Export too large',
                'code' => 'EXPORT_TOO_LARGE',
                'message' => 'Слишком много операций для выгрузки. Сузьте фильтр.',
                'details' => ['count' => $total],
            ], Response::HTTP_REQUEST_ENTITY_TOO_LARGE);
        }

        $transactions = $this->transactionRepository->findFilter($filters, [
            ['key' => 'date', 'order' => 'DESC'],
            ['key' => 'id', 'order' => 'DESC'],
        ], 10000, 1);

        $handle = fopen('php://temp', 'r+');
        if (false === $handle) {
            return $this->json(['message' => 'Не удалось подготовить файл'], Response::HTTP_INTERNAL_SERVER_ERROR);
        }
        fwrite($handle, "\xEF\xBB\xBF");
        fputcsv($handle, ['дата', 'тип', 'сумма', 'валюта', 'счёт', 'статья', 'магазин', 'комментарий', 'id'], ';');
        foreach ($transactions as $transaction) {
            if (!$transaction instanceof Transaction) {
                continue;
            }
            $articles = [];
            foreach ($transaction->getItems() as $item) {
                if ($item instanceof TransactionItem) {
                    $articles[] = $item->getCategory()->getLabel();
                }
            }
            fputcsv($handle, [
                $transaction->getDate()?->format('Y-m-d H:i') ?? '',
                $transaction->getTransfer() ? 'transfer' : $transaction->getType()->value,
                $transaction->getAmount(),
                $transaction->getAccount()->getCurrency(),
                $transaction->getAccount()->getLabel() ?? '',
                implode(', ', array_unique($articles)),
                $transaction->getSellerName() ?? '',
                $transaction->getComment() ?? '',
                (string) $transaction->getId(),
            ], ';');
        }
        rewind($handle);
        $csv = stream_get_contents($handle);
        fclose($handle);

        return new Response(false === $csv ? '' : $csv, Response::HTTP_OK, [
            'Content-Type' => 'text/csv; charset=utf-8',
            'Content-Disposition' => 'attachment; filename="journal.csv"',
        ]);
    }

    #[Route('/import', name: 'import', methods: ['POST'])]
    public function import(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $body = $request->toArray();
        $accountId = (int) ($body['accountId'] ?? 0);
        $dryRun = filter_var($body['dryRun'] ?? false, FILTER_VALIDATE_BOOLEAN);
        $rows = is_array($body['rows'] ?? null) ? $body['rows'] : [];
        if ($accountId <= 0) {
            return $this->json([
                'error' => 'Validation failed',
                'code' => 'ACCOUNT_REQUIRED',
                'message' => 'Выберите счёт',
            ], Response::HTTP_BAD_REQUEST);
        }
        $account = $this->findAccountOr404($accountId);
        $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);

        $errors = [];
        $prepared = [];
        foreach ($rows as $index => $row) {
            $line = $index + 1;
            if (!is_array($row)) {
                $errors[] = ['line' => $line, 'message' => 'Строка пустая'];
                continue;
            }
            $date = $row['date'] ?? null;
            $amount = $row['amount'] ?? null;
            if (!is_string($date) || '' === trim($date) || false === strtotime($date)) {
                $errors[] = ['line' => $line, 'message' => 'Некорректная дата'];
                continue;
            }
            if (!is_numeric($amount)) {
                $errors[] = ['line' => $line, 'message' => 'Некорректная сумма'];
                continue;
            }
            $prepared[] = [
                'line' => $line,
                'date' => $date,
                'amount' => number_format((float) $amount, 2, '.', ''),
                'comment' => isset($row['comment']) ? (string) $row['comment'] : '',
                'categoryId' => isset($row['categoryId']) ? (int) $row['categoryId'] : null,
            ];
        }

        $preview = array_slice($prepared, 0, 10);
        if ($dryRun || $errors !== []) {
            return $this->json([
                'dryRun' => true,
                'valid' => count($prepared),
                'errors' => $errors,
                'preview' => $preview,
            ]);
        }

        $created = 0;
        $connection = $this->incComManager->getEntityManager()->getConnection();
        $connection->beginTransaction();
        try {
            foreach ($prepared as $row) {
                $payload = [
                    'account' => $accountId,
                    'type' => ((float) $row['amount']) < 0 ? 'expense' : 'income',
                    'date' => $row['date'],
                    'amount' => number_format(abs((float) $row['amount']), 2, '.', ''),
                    'comment' => $row['comment'],
                    'isManualAmount' => true,
                ];
                if ($row['categoryId']) {
                    $payload['items'] = [[
                        'categoryId' => $row['categoryId'],
                        'source' => 'manual',
                        'sum' => $payload['amount'],
                        'quantity' => '1',
                        'price' => $payload['amount'],
                    ]];
                }
                $this->incComManager->createTransaction($this->mapTransactionRequestToService($payload), $user);
                ++$created;
            }
            $connection->commit();
        } catch (\Throwable $e) {
            if ($connection->isTransactionActive()) {
                $connection->rollBack();
            }

            return $this->json([
                'error' => 'Import failed',
                'code' => 'IMPORT_FAILED',
                'message' => 'Импорт не записан: '.$e->getMessage(),
                'details' => ['createdBeforeError' => $created],
            ], Response::HTTP_BAD_REQUEST);
        }

        return $this->json(['created' => $created, 'errors' => []]);
    }

    #[Route('', name: 'create', methods: ['POST'])]
    public function create(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        try {
            $this->dtoValidator->validate($request->toArray(), CreateTransactionRequest::class);
        } catch (ValidationFailedException $e) {
            return $this->dtoValidator->toJsonResponse($e);
        }

        $data = $this->mapTransactionRequestToService($request->toArray());

        $account = $this->resolveAccountFromData($data);

        if ($account === null) {
            return $this->json([
                'error' => 'Validation failed',

                'violations' => ['accountId' => 'Account is required'],
            ], Response::HTTP_BAD_REQUEST);
        }

        $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);

        try {
            $transaction = $this->incComManager->createTransaction($data, $user);
        } catch (AccessDeniedException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_FORBIDDEN);
        } catch (\InvalidArgumentException $e) {
            return $this->mapInvalidArgumentResponse($e);
        }

        return $this->json($this->mapTransaction($transaction, $user), Response::HTTP_CREATED);
    }

    #[Route('/{id}', name: 'read', methods: ['GET'], requirements: ['id' => '\d+'])]
    public function detail(int $id, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $transaction = $this->findTransactionOr404($id);

        $this->denyAccessUnlessGranted(TransactionVoter::VIEW, $transaction);

        return $this->json($this->mapTransaction($transaction, $user));
    }

    #[Route('/{id}', name: 'update', methods: ['PUT', 'PATCH'], requirements: ['id' => '\d+'])]
    public function update(int $id, Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $transaction = $this->findTransactionOr404($id);

        $this->denyAccessUnlessGranted(TransactionVoter::EDIT, $transaction);

        $data = $this->mapTransactionRequestToService($request->toArray());

        if (isset($data['account'])) {
            $account = $this->accountRepository->find($data['account']);

            if ($account !== null) {
                $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);
            }
        }

        try {
            $transaction = $this->incComManager->updateTransaction($transaction, $data, $user);
        } catch (AccessDeniedException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_FORBIDDEN);
        } catch (\InvalidArgumentException $e) {
            return $this->mapInvalidArgumentResponse($e);
        }

        return $this->json($this->mapTransaction($transaction, $user));
    }

    #[Route('/{id}', name: 'delete', methods: ['DELETE'], requirements: ['id' => '\d+'])]
    public function remove(int $id, #[CurrentUser] ?User $user): Response
    {
        if ($user === null) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $transaction = $this->findTransactionOr404($id);

        $this->denyAccessUnlessGranted(TransactionVoter::DELETE, $transaction);

        try {
            $this->incComManager->deleteTransaction($transaction, $user);
        } catch (AccessDeniedException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_FORBIDDEN);
        }

        return new Response('', Response::HTTP_NO_CONTENT);
    }

    private function findAccountOr404(int $id): Account
    {
        $account = $this->accountRepository->find($id);

        if ($account === null) {
            throw $this->createNotFoundException('Account not found');
        }

        return $account;
    }

    private function findTransactionOr404(int $id): Transaction
    {
        $transaction = $this->transactionRepository->find($id);

        if ($transaction === null) {
            throw $this->createNotFoundException('Transaction not found');
        }

        return $transaction;
    }

    /**
     * @param array<string, mixed> $data
     *
     * @return array<string, mixed>
     */
    private function mapTransactionRequestToService(array $data): array
    {
        $mapped = $data;

        if (array_key_exists('accountId', $data)) {
            $mapped['account'] = (int) $data['accountId'];

            unset($mapped['accountId']);
        }

        if (array_key_exists('categoryId', $data)) {
            $mapped['category'] = $data['categoryId'] !== null ? (int) $data['categoryId'] : null;

            unset($mapped['categoryId']);
        }

        if (array_key_exists('items', $data) && is_array($data['items'])) {
            $mapped['items'] = array_map(static function (mixed $item): array {
                if (!is_array($item)) {
                    return [];
                }

                $mappedItem = $item;

                if (array_key_exists('itemId', $item) && (int) $item['itemId'] > 0) {
                    $mappedItem['item'] = (int) $item['itemId'];

                    unset($mappedItem['itemId']);
                }

                return $mappedItem;
            }, $data['items']);
        }

        return $mapped;
    }

    /**
     * @param array<string, mixed> $data
     */
    private function resolveAccountFromData(array $data): ?Account
    {
        if (!isset($data['account'])) {
            return null;
        }

        $accountId = (int) $data['account'];

        if ($accountId <= 0) {
            return null;
        }

        return $this->accountRepository->find($accountId);
    }

    private function mapInvalidArgumentResponse(\InvalidArgumentException $e): JsonResponse
    {
        $message = $e->getMessage();

        $status = str_contains(strtolower($message), 'not found')

            ? Response::HTTP_NOT_FOUND

            : Response::HTTP_BAD_REQUEST;

        return $this->json(['error' => $message], $status);
    }

    /**
     * @return array<string, mixed>
     */
    /**
     * @return array{filters: array<string, mixed>, page: int, size: int}|JsonResponse
     */
    private function journalFilters(Request $request, User $user): array|JsonResponse
    {
        $page = max(1, (int) $request->query->get('page', 1));
        $size = $this->paginationService->normalizeSize((int) $request->query->get('size', PaginationService::DEFAULT_SIZE));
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

        foreach (['kind', 'type', 'dateFrom', 'dateTo', 'mcc', 'q'] as $key) {
            if ($request->query->has($key)) {
                $filters[$key] = (string) $request->query->get($key);
            }
        }
        if ($request->query->has('category')) {
            $filters['category'] = (int) $request->query->get('category');
        }
        if ($request->query->has('author')) {
            $author = (string) $request->query->get('author');
            if ('others' === $author) {
                $filters['authorNot'] = $user->getId();
            } elseif ((int) $author > 0) {
                $filters['author'] = (int) $author;
            }
        }
        if ($request->query->has('deviceId')) {
            $filters['deviceId'] = (int) $request->query->get('deviceId');
        }

        return ['filters' => $filters, 'page' => $page, 'size' => $size];
    }

    private function mapTransaction(Transaction $transaction, ?User $viewer = null): array
    {
        $items = [];

        foreach ($transaction->getItems() as $item) {
            if ($item instanceof TransactionItem) {
                $items[] = [
                    'id' => $item->getId(),

                    'itemId' => $item->getItem()?->getId(),

                    'itemName' => $item->getItem()?->getName() ?? $item->getName(),

                    'name' => $item->getName(),

                    'categoryId' => $item->getCategory()->getId(),

                    'categoryName' => $item->getCategory()->getLabel(),

                    'source' => $item->getSource(),

                    'note' => $item->getNote(),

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

            'date' => $this->formatDateTime($transaction->getDate()),

            'comment' => $transaction->getComment(),

            'deviceId' => $transaction->getDeviceId(),

            'accountId' => $transaction->getAccount()->getId(),

            'authorId' => $transaction->getAuthor()?->getId(),

            'authorName' => $this->authorName($transaction),

            'canEdit' => $viewer instanceof User && $transaction->getAuthor()?->getId() === $viewer->getId(),

            'canDelete' => $viewer instanceof User && $transaction->getAuthor()?->getId() === $viewer->getId(),

            'receiptState' => null !== $transaction->getReceiptJson() ? 'loaded' : ($transaction->getFn() ? 'qr' : 'none'),

            'hasReceipt' => null !== $transaction->getReceiptJson(),

            'receiptJson' => $transaction->getReceiptJson(),

            'receiptItems' => $this->receiptItems($transaction),

            'receiptCheckedAt' => $this->formatDateTime($transaction->getReceiptCheckedAt()),

            'categoryId' => null,

            'receiptQr' => $transaction->getReceiptQr(),

            'sellerName' => $transaction->getSellerName(),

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

            'receipt_checked_at' => $this->formatDateTime($transaction->getReceiptCheckedAt()),

            'transferId' => $transaction->getTransfer()?->getId(),

            'transferCounterparty' => $this->mapTransferCounterparty($transaction),

            'items' => $items,
        ];
    }

    private function authorName(Transaction $transaction): ?string
    {
        $author = $transaction->getAuthor();
        if (!$author instanceof User) {
            return null;
        }

        $name = trim((string) $author->getFirstName());
        if ('' !== $name) {
            return $name;
        }

        return $author->getAlias() ?: $author->getEmail() ?: $author->getLogin();
    }

    /**
     * @return array<string, mixed>|null
     */
    private function mapTransferCounterparty(Transaction $transaction): ?array
    {
        $transfer = $transaction->getTransfer();

        if ($transfer === null) {
            return null;
        }

        $isOutgoing = $transaction->getType() === TransactionType::Expense;

        $counterpartyAccount = $isOutgoing

            ? $transfer->getToAccount()

            : $transfer->getFromAccount();

        $master = $counterpartyAccount->getMaster();

        return [
            'accountId' => $counterpartyAccount->getId(),

            'accountLabel' => $counterpartyAccount->getLabel(),

            'accountType' => $counterpartyAccount->getType(),

            'accountColor' => $counterpartyAccount->getColor(),

            'direction' => $isOutgoing ? 'to' : 'from',

            'ownerId' => $master?->getId(),

            'ownerName' => $this->formatUserDisplayName($master),
        ];
    }

    private function formatUserDisplayName(?User $user): ?string
    {
        if ($user === null) {
            return null;
        }

        $alias = $user->getAlias();

        if ($alias !== null && trim($alias) !== '') {
            return trim($alias);
        }

        return $user->getLogin();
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
