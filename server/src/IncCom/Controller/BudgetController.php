<?php

namespace IncCom\Controller;

use IncCom\Entity\Account;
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

#[Route('/api/IncCom/budgets', name: 'api_inccom_budgets_')]
class BudgetController extends AbstractController
{
    public function __construct(
        private readonly BudgetService $budgets,
        private readonly AccountRepository $accounts,
    ) {
    }

    #[Route('', name: 'read', methods: ['GET'])]
    public function read(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user instanceof User) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }
        $account = $this->account((int) $request->query->get('accountId'));
        $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);
        $private = filter_var($request->query->get('private', false), FILTER_VALIDATE_BOOLEAN);
        $month = new \DateTime((string) $request->query->get('month', 'today'));
        $result = $this->budgets->read($account, $month, $private, $user);
        $from = $this->budgets->monthStart($month);
        $to = (clone $from)->modify('last day of this month')->setTime(23, 59, 59);

        return $this->json([
            'effectiveFrom' => $result['budget']?->getEffectiveFrom()->format('Y-m-d'),
            'items' => $result['items'],
            'facts' => $this->budgets->facts($account, $from, $to),
        ]);
    }

    #[Route('', name: 'save', methods: ['PUT'])]
    public function save(Request $request, #[CurrentUser] ?User $user): JsonResponse
    {
        if (!$user instanceof User) {
            return $this->json(['error' => 'Unauthorized'], Response::HTTP_UNAUTHORIZED);
        }
        $body = $request->toArray();
        $account = $this->account((int) ($body['accountId'] ?? 0));
        $this->denyAccessUnlessGranted(AccountVoter::VIEW, $account);
        $private = (bool) ($body['private'] ?? false);
        $month = new \DateTime((string) ($body['effectiveFrom'] ?? 'today'));
        try {
            $budget = $this->budgets->save(
                $account,
                $month,
                $private,
                $user,
                is_array($body['items'] ?? null) ? $body['items'] : [],
            );
        } catch (\InvalidArgumentException $e) {
            return $this->json(['error' => $e->getMessage()], Response::HTTP_BAD_REQUEST);
        }

        return $this->json([
            'effectiveFrom' => $budget->getEffectiveFrom()->format('Y-m-d'),
            'created' => $budget->getEffectiveFrom()->format('Y-m-d') === $this->budgets->monthStart($month)->format('Y-m-d'),
        ]);
    }

    private function account(int $id): Account
    {
        $account = $this->accounts->find($id);
        if (!$account instanceof Account) {
            throw $this->createNotFoundException('Account not found');
        }

        return $account;
    }
}
