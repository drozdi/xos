<?php

namespace IncCom\Controller;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Transaction;
use IncCom\Repository\AccountRepository;
use IncCom\Security\Voter\AccountVoter;
use IncCom\Service\BudgetService;
use Main\Entity\User;
use Symfony\Bundle\FrameworkBundle\Controller\AbstractController;
use Symfony\Component\HttpFoundation\JsonResponse;
use Symfony\Component\HttpFoundation\Request;
use Symfony\Component\HttpFoundation\Response;
use Symfony\Component\Routing\Attribute\Route;
use Symfony\Component\Security\Http\Attribute\CurrentUser;

#[Route('/api/IncCom/overview', name: 'api_inccom_overview_')]
class OverviewController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly AccountRepository $accounts,
        private readonly BudgetService $budgets,
    ) {
    }

    #[Route('', name: 'show', methods: ['GET'])]
    public function show(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user instanceof User) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }

        $month = new \DateTime((string) $request->query->get('month', 'first day of this month'));
        $from = (clone $month)->modify('first day of this month')->setTime(0, 0);
        $to = (clone $from)->modify('last day of this month')->setTime(23, 59, 59);
        $ids = $this->accounts->findAccessibleIds($user->getId());
        $accountEntities = $ids === [] ? [] : $this->accounts->findBy(['id' => $ids]);

        $balances = [];
        $accountRows = [];
        foreach ($accountEntities as $account) {
            if (!$account instanceof Account || !$this->isGranted(AccountVoter::VIEW, $account)) {
                continue;
            }
            $currency = $account->getCurrency() ?: 'RUB';
            $balances[$currency] = ($balances[$currency] ?? 0) + (float) $account->getBalance();
            $accountRows[] = [
                'id' => $account->getId(),
                'label' => $account->getLabel(),
                'currency' => $currency,
                'balance' => $account->getBalance(),
                'color' => $account->getColor(),
            ];
        }

        $budget = [];
        foreach ($accountEntities as $account) {
            if (!$account instanceof Account) {
                continue;
            }
            $plan = $this->budgets->read($account, $from, false, $user);
            $facts = $this->budgets->facts($account, $from, $to);
            $factByCategory = [];
            foreach ($facts as $row) {
                $factByCategory[(int) $row['categoryId']] = $row;
            }
            $lines = [];
            $seen = [];
            foreach ($plan['items'] as $item) {
                $categoryId = (int) $item['categoryId'];
                $seen[$categoryId] = true;
                $fact = (float) ($factByCategory[$categoryId]['fact'] ?? 0);
                $planned = (float) $item['plannedSum'];
                $lines[] = [
                    'categoryId' => $categoryId,
                    'label' => $item['label'] ?? ($factByCategory[$categoryId]['label'] ?? ''),
                    'planned' => number_format($planned, 2, '.', ''),
                    'fact' => number_format($fact, 2, '.', ''),
                    'over' => $planned > 0 && $fact > $planned,
                ];
            }
            foreach ($facts as $row) {
                if (isset($seen[(int) $row['categoryId']])) {
                    continue;
                }
                $fact = (float) $row['fact'];
                $lines[] = [
                    'categoryId' => (int) $row['categoryId'],
                    'label' => $row['label'],
                    'planned' => '0.00',
                    'fact' => number_format($fact, 2, '.', ''),
                    'over' => false,
                ];
            }
            $budget[] = ['accountId' => $account->getId(), 'lines' => $lines];
        }

        $latest = $ids === [] ? [] : $this->entityManager->createQueryBuilder()
            ->select('operation')
            ->from(Transaction::class, 'operation')
            ->where('IDENTITY(operation.account) IN (:accounts)')
            ->orderBy('operation.date', 'DESC')
            ->addOrderBy('operation.id', 'DESC')
            ->setMaxResults(7)
            ->setParameter('accounts', $ids)
            ->getQuery()
            ->getResult();

        $operations = [];
        foreach ($latest as $operation) {
            if (!$operation instanceof Transaction) {
                continue;
            }
            $operations[] = [
                'id' => $operation->getId(),
                'accountId' => $operation->getAccount()->getId(),
                'type' => $operation->getType()->value,
                'amount' => $operation->getAmount(),
                'date' => $operation->getDate()?->format(\DateTimeInterface::ATOM),
                'comment' => $operation->getComment(),
                'sellerName' => $operation->getSellerName(),
                'transferId' => $operation->getTransfer()?->getId(),
            ];
        }

        $balanceList = [];
        foreach ($balances as $currency => $total) {
            $balanceList[] = ['currency' => $currency, 'total' => number_format($total, 2, '.', '')];
        }

        return $this->json([
            'balances' => $balanceList,
            'accounts' => $accountRows,
            'budget' => $budget,
            'operations' => $operations,
        ]);
    }
}
