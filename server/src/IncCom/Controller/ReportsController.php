<?php

namespace IncCom\Controller;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\TransactionItem;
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

#[Route('/api/IncCom/reports', name: 'api_inccom_reports_')]
class ReportsController extends AbstractController
{
    public function __construct(
        private readonly EntityManagerInterface $entityManager,
        private readonly AccountRepository $accounts,
        private readonly BudgetService $budgets,
    ) {
    }

    #[Route('/summary', name: 'summary', methods: ['GET'])]
    public function summary(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user instanceof User) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }
        $accountId = (int) $request->query->get('accountId', 0);
        $accountIds = [];
        if ($accountId > 0) {
            $account = $this->accounts->find($accountId);
            if (!$account instanceof Account) {
                return $this->json(['error' => 'Account not found'], Response::HTTP_NOT_FOUND);
            }
            $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);
            $accountIds = [$account->getId()];
        } else {
            $accountIds = $this->accounts->findAccessibleIds($user->getId());
        }
        if ($accountIds === []) {
            return $this->json(['categories' => [], 'months' => [], 'plan' => []]);
        }
        $from = new \DateTime((string) $request->query->get('from', 'first day of this month'));
        $to = new \DateTime((string) $request->query->get('to', 'today'));
        $type = (string) $request->query->get('type', 'expense');
        $groupBy = (string) $request->query->get('groupBy', 'month');

        $rows = $this->entityManager->createQueryBuilder()
            ->select('c.id AS categoryId', 'c.label AS label', 'p.id AS parentId', 'SUM(i.sum) AS total')
            ->from(TransactionItem::class, 'i')
            ->join('i.transaction', 't')
            ->join('i.category', 'c')
            ->leftJoin('c.parent', 'p')
            ->where('IDENTITY(t.account) IN (:accounts)')
            ->andWhere('t.type = :type')
            ->andWhere('t.transfer IS NULL')
            ->andWhere('t.date >= :from')
            ->andWhere('t.date <= :to')
            ->groupBy('c.id', 'c.label', 'p.id')
            ->setParameter('accounts', $accountIds)
            ->setParameter('type', $type)
            ->setParameter('from', $from)
            ->setParameter('to', $to->setTime(23, 59, 59))
            ->getQuery()
            ->getArrayResult();

        $rawMonths = $this->entityManager->createQueryBuilder()
            ->select('t.date AS date', 'i.sum AS total')
            ->from(TransactionItem::class, 'i')
            ->join('i.transaction', 't')
            ->where('IDENTITY(t.account) IN (:accounts)')
            ->andWhere('t.type = :type')
            ->andWhere('t.transfer IS NULL')
            ->andWhere('t.date >= :from')
            ->andWhere('t.date <= :to')
            ->setParameter('accounts', $accountIds)
            ->setParameter('type', $type)
            ->setParameter('from', $from)
            ->setParameter('to', $to)
            ->getQuery()
            ->getArrayResult();
        $bucket = [];
        foreach ($rawMonths as $row) {
            $format = 'day' === $groupBy ? 'Y-m-d' : 'Y-m';
            $date = $row['date'] instanceof \DateTimeInterface ? $row['date']->format($format) : substr((string) $row['date'], 0, strlen($format));
            $bucket[$date] = ($bucket[$date] ?? 0) + (float) $row['total'];
        }
        $months = [];
        foreach ($bucket as $month => $total) {
            $months[] = ['month' => $month, 'total' => number_format($total, 2, '.', '')];
        }

        $plan = isset($account) && $account instanceof Account
            ? $this->budgets->read($account, $from, false, $user)
            : ['items' => []];

        return $this->json([
            'categories' => $rows,
            'months' => $months,
            'plan' => $plan['items'],
        ]);
    }
}
