<?php

namespace IncCom\Entity;

use Doctrine\Common\Collections\ArrayCollection;
use Doctrine\Common\Collections\Collection;
use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;
use Main\Entity\User;

#[ORM\Entity]
#[ORM\Table(name: 'inccom_budget')]
#[ORM\UniqueConstraint(name: 'uniq_inccom_budget_scope', columns: ['scope_key'])]
#[ORM\Index(name: 'IDX_inccom_budget_account', columns: ['account_id'])]
#[ORM\Index(name: 'IDX_inccom_budget_owner', columns: ['owner_id'])]
class Budget
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Account::class)]
    #[ORM\JoinColumn(name: 'account_id', nullable: false, onDelete: 'CASCADE')]
    private Account $account;

    #[ORM\ManyToOne(targetEntity: User::class)]
    #[ORM\JoinColumn(name: 'owner_id', nullable: true, onDelete: 'CASCADE')]
    private ?User $owner = null;

    #[ORM\Column(name: 'is_private', type: Types::BOOLEAN)]
    private bool $personal = false;

    #[ORM\Column(name: 'effective_from', type: Types::DATE_MUTABLE)]
    private \DateTimeInterface $effectiveFrom;

    #[ORM\Column(name: 'scope_key', length: 80, unique: true)]
    private string $scopeKey = '';

    #[ORM\Column(name: 'created_at', type: Types::DATETIME_MUTABLE, nullable: true)]
    private ?\DateTimeInterface $createdAt = null;

    /** @var Collection<int, BudgetItem> */
    #[ORM\OneToMany(mappedBy: 'budget', targetEntity: BudgetItem::class, cascade: ['persist', 'remove'], orphanRemoval: true)]
    private Collection $items;

    public function __construct()
    {
        $this->items = new ArrayCollection();
        $this->createdAt = new \DateTime();
    }

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getAccount(): Account
    {
        return $this->account;
    }

    public function setAccount(Account $account): self
    {
        $this->account = $account;
        $this->refreshScopeKey();

        return $this;
    }

    public function getOwner(): ?User
    {
        return $this->owner;
    }

    public function setOwner(?User $owner): self
    {
        $this->owner = $owner;
        $this->refreshScopeKey();

        return $this;
    }

    public function isPrivate(): bool
    {
        return $this->personal;
    }

    public function setPrivate(bool $private): self
    {
        $this->personal = $private;
        $this->refreshScopeKey();

        return $this;
    }

    public function getEffectiveFrom(): \DateTimeInterface
    {
        return $this->effectiveFrom;
    }

    public function setEffectiveFrom(\DateTimeInterface $effectiveFrom): self
    {
        $this->effectiveFrom = $effectiveFrom;
        $this->refreshScopeKey();

        return $this;
    }

    /** @return Collection<int, BudgetItem> */
    public function getItems(): Collection
    {
        return $this->items;
    }

    public function addItem(BudgetItem $item): void
    {
        if (!$this->items->contains($item)) {
            $this->items->add($item);
            $item->setBudget($this);
        }
    }

    private function refreshScopeKey(): void
    {
        if (!isset($this->account, $this->effectiveFrom)) {
            return;
        }
        $date = $this->effectiveFrom->format('Y-m-d');
        $accountId = (string) $this->account->getId();
        $this->scopeKey = $this->personal
            ? 'p:'.$accountId.':'.($this->owner?->getId() ?? '0').':'.$date
            : 's:'.$accountId.':'.$date;
    }
}
