<?php

namespace IncCom\Command;

use Doctrine\ORM\EntityManagerInterface;
use IncCom\Entity\Account;
use IncCom\Entity\Category;
use IncCom\Repository\AccountRepository;
use IncCom\Service\CategoryCatalog;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;

#[AsCommand(name: 'inccom:import-cashfly', description: 'Загрузить дерево статей CashFly2 и отчёт замены')]
final class ImportCashflyTreeCommand extends Command
{
    public function __construct(
        private readonly EntityManagerInterface $em,
        private readonly AccountRepository $accounts,
        private readonly CategoryCatalog $catalog,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('source', null, InputOption::VALUE_REQUIRED, 'Файл Наташа.den', 'C:/Users/Drozdi/Desktop/CashFly2/Наташа.den')
            ->addOption('extra', null, InputOption::VALUE_REQUIRED, 'Файл декабрь.den', 'C:/Users/Drozdi/Desktop/CashFly2/декабрь.den')
            ->addOption('account', null, InputOption::VALUE_REQUIRED, 'Счёт')
            ->addOption('apply', null, InputOption::VALUE_NONE, 'Записать дерево, скопировать и сопоставить позиции')
            ->addOption('export', null, InputOption::VALUE_REQUIRED, 'Записать дерево счёта в JSON')
            ->addOption('json', null, InputOption::VALUE_REQUIRED, 'Читать дерево из JSON вместо файлов CashFly');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $accountId = null !== $input->getOption('account') ? (int) $input->getOption('account') : null;
        $export = $input->getOption('export');
        if (is_string($export) && '' !== $export) {
            $account = $this->account($accountId);
            if (!$account instanceof Account) {
                $output->writeln('Счёт не найден');

                return Command::FAILURE;
            }
            $this->exportAccount($account, $export);
            $output->writeln($export);

            return Command::SUCCESS;
        }

        $json = $input->getOption('json');
        if (is_string($json) && '' !== $json) {
            $merged = $this->readJson($json);
            $base = $merged;
        } else {
            $base = $this->articles((string) $input->getOption('source'));
            $extra = $this->articles((string) $input->getOption('extra'));
            $merged = $this->merge($base, $extra);
        }
        $account = $this->account($accountId);
        if (!$account instanceof Account) {
            $output->writeln('Счёт не найден');

            return Command::FAILURE;
        }

        $lines = [
            'Счёт '.$account->getId().' '.$account->getLabel(),
            is_string($json) && '' !== $json
                ? 'Статей в файле: '.count($merged)
                : 'Статей в Наташе: '.count($base).', после декабря: '.count($merged),
        ];
        if ($input->getOption('apply')) {
            $lines = array_merge($lines, $this->apply($account, $merged));
        } else {
            $lines[] = 'Без --apply база не менялась.';
        }
        $path = dirname(__DIR__, 3).'/var/cashfly-report.txt';
        if (!is_dir(dirname($path))) {
            mkdir(dirname($path), 0777, true);
        }
        file_put_contents($path, implode(PHP_EOL, $lines).PHP_EOL);
        $output->writeln($path);

        return Command::SUCCESS;
    }

    /**
     * @param array<int, array{name: string, type: string, parent: ?int}> $items
     *
     * @return list<string>
     */
    private function apply(Account $source, array $items): array
    {
        $connection = $this->em->getConnection();
        $beforeItems = (int) $connection->fetchOne('SELECT COUNT(*) FROM inccom_transaction_item');
        $beforeOperations = (int) $connection->fetchOne('SELECT COUNT(*) FROM inccom_transaction');
        $report = [];
        $this->catalog->ensureDefaults($source);
        $placed = $this->place($source, $items);
        $report[] = 'На счёте '.$source->getId().' статей дерева: '.count($placed);
        foreach ($this->accounts->findAll() as $account) {
            if ($account->getId() === $source->getId()) {
                continue;
            }
            $this->catalog->ensureDefaults($account);
            $this->place($account, $items);
        }
        $this->em->flush();

        $unmatched = [];
        $moved = 0;
        $rows = $connection->fetchAllAssociative(
            'SELECT item.id, item.name AS item_name, category.label AS category_label, category.type AS category_type, operation.account_id
             FROM inccom_transaction_item item
             INNER JOIN inccom_transaction operation ON operation.id = item.transaction_id
             INNER JOIN inccom_category category ON category.id = item.category_id'
        );
        foreach ($rows as $row) {
            $accountId = (int) $row['account_id'];
            $type = (string) $row['category_type'];
            $label = (string) $row['category_label'];
            $targetId = $this->categoryId($accountId, $label, $type);
            if (null === $targetId) {
                $targetId = $this->defaultId($accountId, $type);
                $unmatched[] = '#'.$row['id'].' '.$row['item_name'].' / '.$label.' -> Без категории';
                ++$moved;
            }
            if (null !== $targetId) {
                $connection->executeStatement(
                    'UPDATE inccom_transaction_item SET category_id = ? WHERE id = ?',
                    [$targetId, $row['id']]
                );
            }
        }
        $this->dropReplacedCategories($items);
        $afterItems = (int) $connection->fetchOne('SELECT COUNT(*) FROM inccom_transaction_item');
        $afterOperations = (int) $connection->fetchOne('SELECT COUNT(*) FROM inccom_transaction');
        $report[] = 'Позиций до/после: '.$beforeItems.'/'.$afterItems;
        $report[] = 'Операций до/после: '.$beforeOperations.'/'.$afterOperations;
        $report[] = 'В «Без категории»: '.$moved;
        $report[] = 'Замена статей:';
        array_push($report, ...($unmatched === [] ? ['нет'] : $unmatched));

        return $report;
    }

    /**
     * @param array<int, array{name: string, type: string, parent: ?int}> $items
     *
     * @return array<int, Category>
     */
    private function place(Account $account, array $items): array
    {
        $levels = $items;
        uasort($levels, function (array $a, array $b) use ($items): int {
            return $this->depth($a, $items) <=> $this->depth($b, $items);
        });
        $byCash = [];
        foreach ($levels as $cashId => $item) {
            $category = $this->em->getRepository(Category::class)->findOneBy([
                'account' => $account,
                'type' => $item['type'],
                'label' => $item['name'],
            ]);
            if (!$category instanceof Category) {
                $category = new Category();
                $category->setAccount($account);
                $category->setType($item['type']);
                $category->setLabel($item['name']);
                $category->setKeywords($item['keywords'] ?? $item['name']);
                $category->setAlias($item['alias'] ?? null);
                $category->setSort((int) ($item['sort'] ?? 100));
                $this->em->persist($category);
            } elseif (array_key_exists('keywords', $item)) {
                $category->setKeywords($item['keywords']);
                $category->setAlias($item['alias'] ?? null);
                $category->setSort((int) ($item['sort'] ?? 100));
            }
            $byCash[$cashId] = $category;
        }
        $this->em->flush();
        foreach ($levels as $cashId => $item) {
            $parent = null;
            if (null !== $item['parent'] && isset($byCash[$item['parent']])) {
                $parent = $byCash[$item['parent']];
            }
            $byCash[$cashId]->setParent($parent);
        }
        $this->em->flush();

        return $byCash;
    }

    /**
     * @param array<int, array{name: string, type: string, parent: ?int}> $items
     */
    private function dropReplacedCategories(array $items): void
    {
        $keep = [];
        foreach ($items as $item) {
            $keep[$item['type'].'|'.mb_strtolower($item['name'])] = true;
        }
        $connection = $this->em->getConnection();
        $categories = $connection->fetchAllAssociative('SELECT id, label, type, is_default, account_id FROM inccom_category');
        $remove = [];
        foreach ($categories as $category) {
            if ((int) $category['is_default'] === 1) {
                continue;
            }
            $key = $category['type'].'|'.mb_strtolower((string) $category['label']);
            if (!isset($keep[$key])) {
                $remove[] = (int) $category['id'];
            }
        }
        if ($remove === []) {
            return;
        }
        $ids = implode(',', $remove);
        $connection->executeStatement('UPDATE inccom_account_product link INNER JOIN inccom_category category ON category.id = link.category_id SET link.category_id = (SELECT id FROM inccom_category replacement WHERE replacement.account_id = category.account_id AND replacement.type = category.type AND replacement.is_default = 1 LIMIT 1) WHERE link.category_id IN ('.$ids.')');
        $connection->executeStatement('DELETE FROM inccom_budget_item WHERE category_id IN ('.$ids.')');
        $connection->executeStatement('UPDATE inccom_category SET parent_id = NULL WHERE parent_id IN ('.$ids.') OR id IN ('.$ids.')');
        $connection->executeStatement('DELETE FROM inccom_category WHERE id IN ('.$ids.')');
    }

    private function categoryId(int $accountId, string $label, string $type): ?int
    {
        $id = $this->em->getConnection()->fetchOne(
            'SELECT id FROM inccom_category WHERE account_id = ? AND type = ? AND label = ? AND is_default = 0 ORDER BY id LIMIT 1',
            [$accountId, $type, $label]
        );

        return false === $id ? null : (int) $id;
    }

    private function defaultId(int $accountId, string $type): ?int
    {
        $id = $this->em->getConnection()->fetchOne(
            'SELECT id FROM inccom_category WHERE account_id = ? AND type = ? AND is_default = 1 LIMIT 1',
            [$accountId, $type]
        );

        return false === $id ? null : (int) $id;
    }

    /**
     * @param array{name: string, type: string, parent: ?int}             $item
     * @param array<int, array{name: string, type: string, parent: ?int}> $items
     */
    private function depth(array $item, array $items): int
    {
        $depth = 0;
        $parent = $item['parent'];
        $seen = [];
        while (null !== $parent && isset($items[$parent]) && !isset($seen[$parent]) && $depth < 30) {
            $seen[$parent] = true;
            ++$depth;
            $parent = $items[$parent]['parent'];
        }

        return $depth;
    }

    /**
     * @param array<int, array{name: string, type: string, parent: ?int}> $base
     * @param array<int, array{name: string, type: string, parent: ?int}> $extra
     *
     * @return array<int, array{name: string, type: string, parent: ?int}>
     */
    private function merge(array $base, array $extra): array
    {
        $keyOf = static fn (array $item): string => $item['type'].'|'.mb_strtolower($item['name']);
        $byKey = [];
        foreach ($base as $id => $item) {
            $byKey[$keyOf($item)] = $id;
        }
        $next = max(array_keys($base) ?: [0]) + 1;
        foreach ($extra as $item) {
            if (isset($byKey[$keyOf($item)])) {
                continue;
            }
            $chain = [];
            $current = $item;
            $guard = 0;
            while (null !== $current && !isset($byKey[$keyOf($current)]) && $guard < 30) {
                array_unshift($chain, $current);
                ++$guard;
                $current = null !== $current['parent'] && isset($extra[$current['parent']]) ? $extra[$current['parent']] : null;
            }
            $parentId = null !== $current ? $byKey[$keyOf($current)] : null;
            foreach ($chain as $node) {
                $id = $next++;
                $base[$id] = [
                    'name' => $node['name'],
                    'type' => $node['type'],
                    'parent' => $parentId,
                ];
                $byKey[$keyOf($node)] = $id;
                $parentId = $id;
            }
        }

        return $base;
    }

    /** @return array<int, array{name: string, type: string, parent: ?int}> */
    private function articles(string $path): array
    {
        $zip = new \ZipArchive();
        if (true !== $zip->open($path)) {
            throw new \RuntimeException('Не открыть '.$path);
        }
        $raw = $zip->getFromName('Tb_Items.DB');
        $zip->close();
        if (!is_string($raw)) {
            throw new \RuntimeException('В архиве нет Tb_Items.DB');
        }
        $items = [];
        $blocks = intdiv(strlen($raw), 2048);
        for ($block = 1; $block < $blocks; ++$block) {
            for ($index = 0; $index < 30; ++$index) {
                $record = substr($raw, ($block * 2048) + ($index * 68), 68);
                if (strlen($record) < 68) {
                    break;
                }
                $id = $this->short($record, 6);
                if ($id <= 0) {
                    continue;
                }
                $rawName = substr($record, 8, 30);
                $end = strpos($rawName, "\0");
                if (false !== $end) {
                    $rawName = substr($rawName, 0, $end);
                }
                $name = trim(mb_convert_encoding($rawName, 'UTF-8', 'CP1251'));
                if ('' === $name || 'ПЕРЕВОД' === $name) {
                    continue;
                }
                $parent = "\x00\x00" === substr($record, 38, 2) ? null : $this->short($record, 38);
                $items[$id] = [
                    'name' => $name,
                    'type' => 0x2B === ord($record[42]) ? 'income' : 'expense',
                    'parent' => $parent,
                ];
            }
        }

        return $items;
    }

    private function short(string $record, int $offset): int
    {
        $value = ((ord($record[$offset]) ^ 0x80) << 8) | ord($record[$offset + 1]);

        return $value >= 0x8000 ? $value - 0x10000 : $value;
    }

    private function exportAccount(Account $account, string $path): void
    {
        $items = [];
        foreach ($this->em->getRepository(Category::class)->findBy(['account' => $account]) as $category) {
            if (!$category instanceof Category || $category->isDefault()) {
                continue;
            }
            $parent = $category->getParent();
            $items[(int) $category->getId()] = [
                'name' => $category->getLabel(),
                'type' => $category->getType(),
                'parent' => $parent instanceof Category && !$parent->isDefault() ? $parent->getId() : null,
                'keywords' => $category->getKeywords(),
                'alias' => $category->getAlias(),
                'sort' => $category->getSort() ?? 100,
            ];
        }
        $directory = dirname($path);
        if (!is_dir($directory)) {
            mkdir($directory, 0777, true);
        }
        file_put_contents($path, json_encode(['items' => $items], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
    }

    /**
     * @return array<int, array{name: string, type: string, parent: ?int, keywords?: ?string, alias?: ?string, sort?: int}>
     */
    private function readJson(string $path): array
    {
        $raw = file_get_contents($path);
        $decoded = is_string($raw) ? json_decode($raw, true) : null;
        if (!is_array($decoded) || !isset($decoded['items']) || !is_array($decoded['items'])) {
            throw new \RuntimeException('В JSON нет дерева статей');
        }
        $items = [];
        foreach ($decoded['items'] as $id => $item) {
            if (!is_array($item)) {
                continue;
            }
            $items[(int) $id] = [
                'name' => (string) ($item['name'] ?? ''),
                'type' => (string) ($item['type'] ?? 'expense'),
                'parent' => isset($item['parent']) && null !== $item['parent'] ? (int) $item['parent'] : null,
                'keywords' => $item['keywords'] ?? null,
                'alias' => $item['alias'] ?? null,
                'sort' => (int) ($item['sort'] ?? 100),
            ];
        }

        return $items;
    }

    private function account(?int $id): ?Account
    {
        if (null !== $id && $id > 0) {
            $account = $this->accounts->find($id);

            return $account instanceof Account ? $account : null;
        }
        $value = $this->em->getConnection()->fetchOne(
            "SELECT value FROM user_app_data WHERE code IN ('inccom.defaultAccountId', 'inccom.default-account-id') ORDER BY FIELD(code, 'inccom.defaultAccountId', 'inccom.default-account-id') LIMIT 1"
        );
        $stored = 0;
        if (is_string($value)) {
            $decoded = json_decode($value, true);
            if (is_int($decoded)) {
                $stored = $decoded;
            } elseif (is_array($decoded)) {
                $stored = (int) ($decoded['value'] ?? $decoded['id'] ?? 0);
            } else {
                $stored = (int) $value;
            }
        }
        if ($stored > 0) {
            $account = $this->accounts->find($stored);
            if ($account instanceof Account) {
                return $account;
            }
        }
        $first = $this->accounts->findOneBy([], ['id' => 'ASC']);

        return $first instanceof Account ? $first : null;
    }
}
