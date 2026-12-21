<?php

namespace IncCom\Entity;

use Doctrine\DBAL\Types\Types;
use Doctrine\ORM\Mapping as ORM;

#[ORM\Entity]
#[ORM\Table(name: 'inccom_budget_item')]
#[ORM\UniqueConstraint(name: 'uniq_inccom_budget_item_category', columns: ['budget_id', 'category_id'])]
#[ORM\Index(name: 'IDX_inccom_budget_item_budget', columns: ['budget_id'])]
#[ORM\Index(name: 'FK_inccom_budget_item_category', columns: ['category_id'])]
class BudgetItem
{
    #[ORM\Id]
    #[ORM\GeneratedValue]
    #[ORM\Column]
    private ?int $id = null;

    #[ORM\ManyToOne(targetEntity: Budget::class, inversedBy: 'items')]
    #[ORM\JoinColumn(name: 'budget_id', nullable: false, onDelete: 'CASCADE')]
    private Budget $budget;

    #[ORM\ManyToOne(targetEntity: Category::class)]
    #[ORM\JoinColumn(name: 'category_id', nullable: false, onDelete: 'CASCADE')]
    private Category $category;

    #[ORM\Column(name: 'planned_sum', type: Types::DECIMAL, precision: 16, scale: 2)]
    private string $plannedSum = '0.00';

    public function getId(): ?int
    {
        return $this->id;
    }

    public function getBudget(): Budget
    {
        return $this->budget;
    }

    public function setBudget(Budget $budget): self
    {
        $this->budget = $budget;

        return $this;
    }

    public function getCategory(): Category
    {
        return $this->category;
    }

    public function setCategory(Category $category): self
    {
        $this->category = $category;

        return $this;
    }

    public function getPlannedSum(): string
    {
        return $this->plannedSum;
    }

    public function setPlannedSum(string $plannedSum): self
    {
        $this->plannedSum = $plannedSum;

        return $this;
    }
}
