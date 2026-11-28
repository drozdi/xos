<?php

namespace IncCom\DTO\Request;

use IncCom\Enum\TransactionType;
use Symfony\Component\Validator\Constraints as Assert;
use Symfony\Component\Validator\Context\ExecutionContextInterface;

/**
 * Request body for POST /api/transactions.
 */
class CreateTransactionRequest
{
    #[Assert\NotBlank(message: 'Type is required')]
    #[Assert\Choice(
        callback: [TransactionType::class, 'values'],
        message: 'Invalid transaction type',
    )]
    public ?string $type = null;

    #[Assert\NotBlank(message: 'Account is required')]
    public mixed $accountId = null;

    #[Assert\NotBlank(message: 'Date is required')]
    public ?string $date = null;

    public mixed $amount = null;

    /** @var array<int, array<string, mixed>>|null */
    public ?array $items = null;

    #[Assert\Callback]
    public function validateAmountOrItems(ExecutionContextInterface $context): void
    {
        $hasAmount = null !== $this->amount && '' !== $this->amount;
        $hasItems = \is_array($this->items) && [] !== $this->items;
        if ($hasAmount || $hasItems) {
            return;
        }

        $context->buildViolation('Amount is required when no items are provided')->addViolation();
    }
}
