<?php

namespace App\Command;

use Board\Entity\Board;
use Board\Entity\BoardList;
use Board\Entity\Card;
use Board\Entity\Label;
use Board\Entity\Workspace;
use Board\Repository\WorkspaceRepository;
use Board\Service\BoardManager;
use Doctrine\ORM\EntityManagerInterface;
use IBlock\Entity\Block;
use IBlock\Entity\Element;
use IBlock\Entity\Property;
use IBlock\Entity\Property\Enum as PropertyEnum;
use IBlock\Entity\Section;
use IBlock\Entity\Type;
use IBlock\Repository\BlockRepository;
use IBlock\Repository\ElementRepository;
use IBlock\Repository\PropertyEnumRepository;
use IBlock\Repository\PropertyRepository;
use IBlock\Repository\SectionRepository;
use IBlock\Repository\TypeRepository;
use IBlock\Service\BlockManager;
use IBlock\Service\ElementManager;
use IBlock\Service\PropertyEnumManager;
use IBlock\Service\PropertyManager;
use IBlock\Service\SectionManager;
use IBlock\Service\TypeManager;
use IncCom\Entity\Account;
use IncCom\Entity\Category;
use Main\Entity\User;
use Main\Repository\UserRepository;
use Pkb\Entity\Vault;
use Pkb\Repository\VaultRepository;
use Pkb\Service\PkbManager;
use Pkb\Service\VaultFileService;
use Symfony\Component\Console\Attribute\AsCommand;
use Symfony\Component\Console\Command\Command;
use Symfony\Component\Console\Input\InputInterface;
use Symfony\Component\Console\Input\InputOption;
use Symfony\Component\Console\Output\OutputInterface;
use Symfony\Component\Console\Style\SymfonyStyle;

#[AsCommand(
    name: 'xos:seed-project',
    description: 'Создаёт workspace/доску и vault PKB для проекта XOS со связью карточек и заметок',
)]
final class SeedXosProjectCommand extends Command
{
    private const WORKSPACE_NAME = 'XOS';
    private const BOARD_TITLE = 'XOS — roadmap';
    private const VAULT_SLUG = 'xos';
    private const EXPENSE_ACCOUNT_ID = 1;

    private ?User $seedOwner = null;

    public function __construct(
        private readonly UserRepository $users,
        private readonly WorkspaceRepository $workspaces,
        private readonly VaultRepository $vaults,
        private readonly BoardManager $boardManager,
        private readonly PkbManager $pkbManager,
        private readonly VaultFileService $vaultFiles,
        private readonly TypeRepository $iblockTypes,
        private readonly BlockRepository $iblockBlocks,
        private readonly SectionRepository $iblockSections,
        private readonly PropertyRepository $iblockProperties,
        private readonly PropertyEnumRepository $iblockPropertyEnums,
        private readonly ElementRepository $iblockElements,
        private readonly TypeManager $typeManager,
        private readonly BlockManager $blockManager,
        private readonly SectionManager $sectionManager,
        private readonly PropertyManager $propertyManager,
        private readonly PropertyEnumManager $propertyEnumManager,
        private readonly ElementManager $elementManager,
        private readonly EntityManagerInterface $entityManager,
    ) {
        parent::__construct();
    }

    protected function configure(): void
    {
        $this
            ->addOption('login', null, InputOption::VALUE_REQUIRED, 'Логин владельца (по умолчанию — первый пользователь)')
            ->addOption('force', 'f', InputOption::VALUE_NONE, 'Пересоздать, если уже есть');
    }

    protected function execute(InputInterface $input, OutputInterface $output): int
    {
        $io = new SymfonyStyle($input, $output);
        $user = $this->resolveUser($input->getOption('login'));
        $force = (bool) $input->getOption('force');

        $io->title('XOS project seed');
        $io->text(sprintf('Владелец: %s (id=%d)', $user->getLogin() ?? '?', $user->getId() ?? 0));

        $vault = $this->seedVault($io, $user, $force);
        $board = $this->seedBoard($io, $user, $force, $vault);
        $content = $this->seedContentCatalog($io, $user);
        $this->syncAppIdeas($io, $user);
        $articles = $this->seedExpenseArticles($io);

        $io->success([
            $vault ? sprintf('Vault «XOS» slug=%s id=%d', self::VAULT_SLUG, $vault->getId()) : 'Vault пропущен',
            $board ? sprintf('Доска «%s» id=%d', self::BOARD_TITLE, $board->getId()) : 'Доска пропущена',
            $content
                ? sprintf('IBlock content: type=#%d notes=#%d recipes=#%d', $content['type_id'], $content['notes_id'], $content['recipes_id'])
                : 'IBlock content пропущен',
            $articles,
        ]);

        return Command::SUCCESS;
    }

    private function seedExpenseArticles(SymfonyStyle $io): string
    {
        $io->section('IncCom expense articles');
        $account = $this->entityManager->find(Account::class, self::EXPENSE_ACCOUNT_ID);
        if (!$account instanceof Account) {
            $io->warning('Счёт id=1 не найден — статьи расхода пропущены.');

            return 'Статьи расхода пропущены';
        }

        $milk = $this->upsertExpenseArticle($account, 'Молочка', 'кефир, молоко', null);
        $this->upsertExpenseArticle($account, 'Кефир', null, $milk);
        $this->entityManager->flush();
        $io->text('Счёт 1: статьи расхода «Молочка», «Кефир»');

        return 'Счёт 1: статьи расхода «Молочка», «Кефир»';
    }

    private function upsertExpenseArticle(Account $account, string $label, ?string $keywords, ?Category $parent): Category
    {
        $category = $this->entityManager->getRepository(Category::class)->findOneBy([
            'account' => $account,
            'type' => 'expense',
            'label' => $label,
        ]);
        if (!$category instanceof Category) {
            $category = new Category();
            $category->setAccount($account);
            $category->setType('expense');
            $category->setLabel($label);
            $category->setSort(100);
            $this->entityManager->persist($category);
        }
        $category->setKeywords($keywords);
        $category->setParent($parent);
        $category->setDefault(false);

        return $category;
    }

    /**
     * Идемпотентно кладёт App Ideas в существующие vault/доску (без --force).
     */
    private function syncAppIdeas(SymfonyStyle $io, User $user): void
    {
        $io->section('Sync docs → PKB + Board');

        $vault = $this->vaults->findOneByOwnerAndSlug($user, self::VAULT_SLUG);
        if ($vault instanceof Vault) {
            $this->ensureDocumentationFolders($vault, $user);
            $written = 0;
            foreach ($this->vaultNotes() as $path => $content) {
                $this->vaultFiles->putContent($vault, $user, $path, $content);
                ++$written;
            }
            $io->text(sprintf('PKB vault id=%d: %d notes (full catalog)', $vault->getId(), $written));
        } else {
            $io->warning('Vault slug=xos не найден — PKB sync пропущен.');
        }

        $workspace = $this->findWorkspace($user);
        if (!$workspace instanceof Workspace) {
            $io->warning('Workspace «XOS» не найден — Board sync пропущен.');

            return;
        }

        $board = null;
        foreach ($this->boardManager->getBoardRepository()->findByWorkspace($workspace) as $candidate) {
            if ($candidate->getTitle() === self::BOARD_TITLE) {
                $board = $candidate;
                break;
            }
        }
        if (!$board instanceof Board) {
            $io->warning(sprintf('Доска «%s» не найдена — Board sync пропущен.', self::BOARD_TITLE));

            return;
        }

        $lists = [];
        foreach ($this->boardManager->getBoardListRepository()->findByBoardOrdered($board) as $list) {
            $lists[$list->getTitle()] = $list;
        }

        $synced = 0;
        foreach ($this->docCardCatalog() as $item) {
            $listTitle = $item['boardList'];
            if (!isset($lists[$listTitle])) {
                continue;
            }
            $this->upsertLinkedCard(
                $lists[$listTitle],
                $user,
                $vault,
                $item['title'],
                $item['description'],
                $item['notePath'],
            );
            ++$synced;
        }

        if (isset($lists['Roadmap'])) {
            $this->upsertLinkedCard(
                $lists['Roadmap'],
                $user,
                $vault,
                'Идеи приложений',
                <<<'MD'
Открытый бэклог: IMAP/Open Banking; Board email/Trello. Platform W3b+ **DONE**.

[[AppIdeas]] · `docs/APP_IDEAS.md`
MD,
                'Notes/AppIdeas.md',
            );
            ++$synced;
        }

        $io->text(sprintf('Board «%s»: upsert %d linked cards', self::BOARD_TITLE, $synced));
    }

    private function upsertLinkedCard(
        BoardList $list,
        User $user,
        ?Vault $vault,
        string $title,
        string $descriptionMd,
        string $notePath,
    ): void {
        $card = null;
        foreach ($this->boardManager->getCardRepository()->findByListOrdered($list) as $existing) {
            if ($existing->getTitle() === $title) {
                $card = $existing;
                break;
            }
        }
        if (!$card instanceof Card) {
            $card = $this->boardManager->createCard($list, $user, ['title' => $title]);
        }

        $payload = ['description_md' => $descriptionMd];
        if ($vault instanceof Vault) {
            $payload['pkb_vault_id'] = $vault->getId();
            $payload['pkb_note_path'] = $notePath;
        }
        $this->boardManager->updateCard($card, $user, $payload);
    }

    private function appIdeasNoteContent(): string
    {
        $docsPath = dirname(__DIR__, 4).DIRECTORY_SEPARATOR.'docs'.DIRECTORY_SEPARATOR.'APP_IDEAS.md';
        if (is_file($docsPath)) {
            $raw = file_get_contents($docsPath);
            if (false !== $raw && '' !== trim($raw)) {
                return trim($raw)."\n\n← [[Home]] · [[AppsCatalog]] · [[IBlock]] · [[Changelog]]\n";
            }
        }

        $notes = $this->vaultNotes();

        return $notes['Notes/AppIdeas.md'] ?? "# App Ideas\n\nСм. `docs/APP_IDEAS.md`.\n";
    }

    /**
     * Идемпотентный seed type=content + consumer blocks для Notes/Recipes и APP_IDEAS §1.
     *
     * @return array{type_id: int, notes_id: int, recipes_id: int}|null
     */
    private function seedContentCatalog(SymfonyStyle $io, User $owner): ?array
    {
        $this->seedOwner = $owner;
        $type = $this->iblockTypes->findOneBy(['code' => 'content']);
        if (!$type instanceof Type) {
            $typeId = $this->typeManager->add([
                'code' => 'content',
                'name' => 'Контент',
                'description' => 'Notes, Recipes и consumer apps (articles, FAQ, …)',
                'sort' => 50,
                'active' => true,
                'sections' => true,
            ]);
            $type = $this->iblockTypes->find($typeId);
        }
        if (!$type instanceof Type) {
            $io->error('Не удалось создать iblock_type content');

            return null;
        }

        $notesBlock = $this->ensureBlock($type, 'notes', 'Заметки', 10);
        $recipesBlock = $this->ensureBlock($type, 'recipes', 'Рецепты', 20);
        $articlesBlock = $this->ensureBlock($type, 'articles', 'Статьи', 30);
        $faqBlock = $this->ensureBlock($type, 'faq', 'FAQ', 40);
        $galleryBlock = $this->ensureBlock($type, 'gallery', 'Галерея', 50);
        $eventsBlock = $this->ensureBlock($type, 'events', 'События', 60);
        $contactsBlock = $this->ensureBlock($type, 'contacts', 'Контакты', 70);
        $servicesBlock = $this->ensureBlock($type, 'services', 'Услуги', 80);
        $ideasBlock = $this->ensureBlock($type, 'ideas', 'Идеи', 90);
        $leadsBlock = $this->ensureBlock($type, 'leads', 'Лиды', 100);

        $this->ensureProperty($notesBlock, 'COVER', 'Обложка', 'F', true, 10, 'image');
        $this->ensureProperty($notesBlock, 'TAGS', 'Теги', 'S', true, 20);

        $this->ensureProperty($recipesBlock, 'COVER', 'Галерея', 'F', true, 10, 'image');
        $this->ensureProperty($recipesBlock, 'PREP_MIN', 'Подготовка (мин)', 'N', false, 20);
        $this->ensureProperty($recipesBlock, 'COOK_MIN', 'Готовка (мин)', 'N', false, 30);
        $this->ensureProperty($recipesBlock, 'SERVINGS', 'Порции', 'N', false, 40);
        $difficulty = $this->ensureProperty($recipesBlock, 'DIFFICULTY', 'Сложность', 'L', false, 50);
        $this->ensureEnum($difficulty, 'easy', 'Легко', 10, true);
        $this->ensureEnum($difficulty, 'medium', 'Средне', 20, false);
        $this->ensureEnum($difficulty, 'hard', 'Сложно', 30, false);
        $this->ensureIngredientPrototype($recipesBlock);

        $this->ensureProperty($articlesBlock, 'COVER', 'Обложка', 'F', true, 10, 'image');
        $this->ensureProperty($articlesBlock, 'TAGS', 'Теги', 'S', true, 20);

        $this->ensureProperty($faqBlock, 'TAGS', 'Теги', 'S', true, 10);

        $this->ensureProperty($galleryBlock, 'COVER', 'Фото', 'F', true, 10, 'image');
        $this->ensureProperty($galleryBlock, 'CAPTION', 'Подпись', 'S', false, 20);

        $this->ensureProperty($eventsBlock, 'COVER', 'Обложка', 'F', true, 10, 'image');
        $this->ensureProperty($eventsBlock, 'TAGS', 'Теги', 'S', true, 20);
        $this->ensureProperty($eventsBlock, 'EVENT_DATE', 'Дата', 'S', false, 30);
        $this->ensureProperty($eventsBlock, 'PLACE', 'Место', 'S', false, 40);

        $this->ensureProperty($contactsBlock, 'COVER', 'Фото', 'F', false, 10, 'image');
        $this->ensureProperty($contactsBlock, 'POSITION', 'Должность', 'S', false, 20);
        $this->ensureProperty($contactsBlock, 'PHONE', 'Телефон', 'S', false, 30);
        $this->ensureProperty($contactsBlock, 'EMAIL', 'Email', 'S', false, 40);

        $this->ensureProperty($servicesBlock, 'COVER', 'Обложка', 'F', true, 10, 'image');
        $this->ensureProperty($servicesBlock, 'TAGS', 'Теги', 'S', true, 20);
        $this->ensureProperty($servicesBlock, 'PRICE', 'Цена', 'N', false, 30);

        $this->ensureProperty($ideasBlock, 'TAGS', 'Теги', 'S', true, 10);
        $ideaStatus = $this->ensureProperty($ideasBlock, 'STATUS', 'Статус', 'L', false, 20);
        $this->ensureEnum($ideaStatus, 'new', 'Новая', 10, true);
        $this->ensureEnum($ideaStatus, 'doing', 'В работе', 20, false);
        $this->ensureEnum($ideaStatus, 'done', 'Готово', 30, false);
        $this->ensureEnum($ideaStatus, 'dropped', 'Отменена', 40, false);
        $ideaPriority = $this->ensureProperty($ideasBlock, 'PRIORITY', 'Приоритет', 'L', false, 30);
        $this->ensureEnum($ideaPriority, 'low', 'Низкий', 10, false);
        $this->ensureEnum($ideaPriority, 'medium', 'Средний', 20, true);
        $this->ensureEnum($ideaPriority, 'high', 'Высокий', 30, false);

        $this->ensureProperty($leadsBlock, 'TAGS', 'Теги', 'S', true, 10);
        $leadStage = $this->ensureProperty($leadsBlock, 'STAGE', 'Стадия', 'L', false, 20);
        $this->ensureEnum($leadStage, 'new', 'Новый', 10, true);
        $this->ensureEnum($leadStage, 'contacted', 'На связи', 20, false);
        $this->ensureEnum($leadStage, 'qualified', 'Квалифицирован', 30, false);
        $this->ensureEnum($leadStage, 'won', 'Выигран', 40, false);
        $this->ensureEnum($leadStage, 'lost', 'Потерян', 50, false);
        $leadPriority = $this->ensureProperty($leadsBlock, 'PRIORITY', 'Приоритет', 'L', false, 30);
        $this->ensureEnum($leadPriority, 'low', 'Низкий', 10, false);
        $this->ensureEnum($leadPriority, 'medium', 'Средний', 20, true);
        $this->ensureEnum($leadPriority, 'high', 'Высокий', 30, false);
        $this->ensureProperty($leadsBlock, 'CONTACT', 'Контакт', 'S', false, 40);

        $personal = $this->ensureSection($notesBlock, 'personal', 'Личное', 10);
        $work = $this->ensureSection($notesBlock, 'work', 'Работа', 20);
        $soups = $this->ensureSection($recipesBlock, 'soups', 'Супы', 10);
        $mains = $this->ensureSection($recipesBlock, 'mains', 'Основные блюда', 20);
        $desserts = $this->ensureSection($recipesBlock, 'desserts', 'Десерты', 30);
        $news = $this->ensureSection($articlesBlock, 'news', 'Новости', 10);
        $blog = $this->ensureSection($articlesBlock, 'blog', 'Блог', 20);
        $faqGeneral = $this->ensureSection($faqBlock, 'general', 'Общее', 10);
        $faqTech = $this->ensureSection($faqBlock, 'tech', 'Техника', 20);
        $albums = $this->ensureSection($galleryBlock, 'albums', 'Альбомы', 10);
        $upcoming = $this->ensureSection($eventsBlock, 'upcoming', 'Анонсы', 10);
        $staff = $this->ensureSection($contactsBlock, 'staff', 'Сотрудники', 10);
        $svcCatalog = $this->ensureSection($servicesBlock, 'catalog', 'Каталог', 10);
        $inbox = $this->ensureSection($ideasBlock, 'inbox', 'Inbox', 10);
        $pipeline = $this->ensureSection($leadsBlock, 'pipeline', 'Воронка', 10);

        $this->ensureElement($notesBlock, 'welcome-note', 'Добро пожаловать', [
            'preview_text' => 'Первая заметка в каталоге',
            'detail_text' => "# Добро пожаловать\n\nЭто **заметка** на IBlock. Редактируйте как markdown и вставляйте картинки.\n",
            'section_ids' => [$personal->getId()],
            'PROPERTY_VALUES' => ['TAGS' => ['intro', 'xos']],
            'sort' => 10,
        ]);
        $this->ensureElement($notesBlock, 'meeting-notes', 'Заметки со встречи', [
            'preview_text' => 'Черновик протокола',
            'detail_text' => "## Повестка\n\n- Статус IBlock\n- Notes + Recipes apps\n\n## Решения\n\n1. Хранить на IBlock\n2. Markdown + upload картинок\n",
            'section_ids' => [$work->getId()],
            'PROPERTY_VALUES' => ['TAGS' => ['meeting']],
            'sort' => 20,
        ]);

        $this->ensureElement($recipesBlock, 'tomato-soup', 'Томатный суп', [
            'preview_text' => 'Простой суп за 30 минут',
            'detail_text' => "## Приготовление\n\n1. Обжарьте лук и чеснок.\n2. Добавьте томаты и бульон.\n3. Проварите 15 минут, взбейте блендером.\n\nПодавайте с зеленью.\n",
            'section_ids' => [$soups->getId()],
            'PROPERTY_VALUES' => [
                'PREP_MIN' => 10,
                'COOK_MIN' => 20,
                'SERVINGS' => 4,
                'DIFFICULTY' => 'easy',
                'INGREDIENTS' => [
                    ['NAME' => 'лук', 'QTY' => 1, 'UNIT' => 'шт.'],
                    ['NAME' => 'чеснок', 'QTY' => 2, 'UNIT' => 'зубчика'],
                    ['NAME' => 'томаты', 'QTY' => 800, 'UNIT' => 'г'],
                    ['NAME' => 'бульон', 'QTY' => 500, 'UNIT' => 'мл'],
                ],
            ],
            'sort' => 10,
        ]);
        $this->ensureElement($recipesBlock, 'pancakes', 'Блины', [
            'preview_text' => 'Классические блины',
            'detail_text' => "## Приготовление\n\n1. Смешайте муку, яйца и молоко.\n2. Жарьте на смазанной сковороде с двух сторон.\n",
            'section_ids' => [$desserts->getId(), $mains->getId()],
            'PROPERTY_VALUES' => [
                'PREP_MIN' => 15,
                'COOK_MIN' => 25,
                'SERVINGS' => 6,
                'DIFFICULTY' => 'medium',
                'INGREDIENTS' => [
                    ['NAME' => 'мука', 'QTY' => 300, 'UNIT' => 'г'],
                    ['NAME' => 'молоко', 'QTY' => 500, 'UNIT' => 'мл'],
                    ['NAME' => 'яйца', 'QTY' => 2, 'UNIT' => 'шт.'],
                    ['NAME' => 'соль', 'QTY' => null, 'UNIT' => 'щепотка'],
                ],
            ],
            'sort' => 20,
        ]);

        $this->ensureElement($articlesBlock, 'hello-xos', 'Первая статья', [
            'preview_text' => 'Анонс для блога',
            'detail_text' => "# Hello XOS\n\nСтатья на IBlock consumer `articles`.\n",
            'section_ids' => [$blog->getId(), $news->getId()],
            'PROPERTY_VALUES' => ['TAGS' => ['intro']],
            'sort' => 10,
        ]);
        $this->ensureElement($faqBlock, 'what-is-xos', 'Что такое XOS?', [
            'detail_text' => "XOS — desktop-shell с приложениями на общем backend.\n",
            'section_ids' => [$faqGeneral->getId()],
            'PROPERTY_VALUES' => ['TAGS' => ['basics']],
            'sort' => 10,
        ]);
        $this->ensureElement($galleryBlock, 'sample-photo', 'Пример фото', [
            'detail_text' => 'Загрузите изображения в свойство COVER.',
            'section_ids' => [$albums->getId()],
            'PROPERTY_VALUES' => ['CAPTION' => 'Демо альбома'],
            'sort' => 10,
        ]);
        $this->ensureElement($eventsBlock, 'meetup', 'Встреча команды', [
            'preview_text' => 'Еженедельный sync',
            'detail_text' => "## Повестка\n\n- Статус\n- Планы\n",
            'section_ids' => [$upcoming->getId()],
            'PROPERTY_VALUES' => [
                'TAGS' => ['team'],
                'EVENT_DATE' => '2026-10-01 15:00',
                'PLACE' => 'Офис / Zoom',
            ],
            'sort' => 10,
        ]);
        $this->ensureElement($contactsBlock, 'demo-contact', 'Иван Иванов', [
            'detail_text' => 'Контакт для демо.',
            'section_ids' => [$staff->getId()],
            'PROPERTY_VALUES' => [
                'POSITION' => 'Разработчик',
                'PHONE' => '+7 900 000-00-00',
                'EMAIL' => 'ivan@example.com',
            ],
            'sort' => 10,
        ]);
        $this->ensureElement($servicesBlock, 'consulting', 'Консультация', [
            'preview_text' => 'Час с экспертом',
            'detail_text' => "Описание услуги.\n",
            'section_ids' => [$svcCatalog->getId()],
            'PROPERTY_VALUES' => [
                'TAGS' => ['consult'],
                'PRICE' => 5000,
            ],
            'sort' => 10,
        ]);
        $this->ensureElement($ideasBlock, 'wishlist-item', 'Ещё один consumer-app', [
            'preview_text' => 'Идея из бэклога',
            'detail_text' => "Черновик идеи для wishlist.\n",
            'section_ids' => [$inbox->getId()],
            'PROPERTY_VALUES' => [
                'TAGS' => ['backlog'],
                'STATUS' => 'new',
                'PRIORITY' => 'medium',
            ],
            'sort' => 10,
        ]);
        $this->ensureElement($leadsBlock, 'demo-lead', 'Acme Corp', [
            'preview_text' => 'Демо-лид CRM',
            'detail_text' => "Запрос на пилот XOS.\n",
            'section_ids' => [$pipeline->getId()],
            'PROPERTY_VALUES' => [
                'TAGS' => ['inbound'],
                'STAGE' => 'new',
                'PRIORITY' => 'high',
                'CONTACT' => 'alice@acme.example',
            ],
            'sort' => 10,
        ]);

        $io->text(sprintf(
            'IBlock content: type=#%d notes=#%d recipes=#%d + articles/faq/gallery/events/contacts/services/ideas/leads',
            $type->getId(),
            $notesBlock->getId(),
            $recipesBlock->getId(),
        ));

        return [
            'type_id' => (int) $type->getId(),
            'notes_id' => (int) $notesBlock->getId(),
            'recipes_id' => (int) $recipesBlock->getId(),
        ];
    }

    private function ensureBlock(Type $type, string $code, string $name, int $sort): Block
    {
        $block = $this->iblockBlocks->findOneBy(['code' => $code, 'type' => $type]);
        if ($block instanceof Block) {
            return $block;
        }
        $id = $this->blockManager->add([
            'code' => $code,
            'name' => $name,
            'type_id' => $type->getId(),
            'sort' => $sort,
            'active' => true,
            'sections' => true,
            'property' => true,
            'section_mode' => 'bind',
        ]);
        $block = $this->iblockBlocks->find($id);
        if (!$block instanceof Block) {
            throw new \RuntimeException(sprintf('Failed to create block %s', $code));
        }

        return $block;
    }

    private function ensureIngredientPrototype(Block $block): Property
    {
        $property = $this->ensureProperty($block, 'INGREDIENTS', 'Ингредиенты', 'P', true, 60);
        $this->ensurePrototypeField($property, 'NAME', 'Название', 'S', 10);
        $this->ensurePrototypeField($property, 'QTY', 'Количество', 'N', 20);
        $this->ensurePrototypeField($property, 'UNIT', 'Ед. изм.', 'S', 30);
        $this->convertLegacyIngredientValues($block, $property);

        return $property;
    }

    private function ensurePrototypeField(
        Property $parent,
        string $code,
        string $name,
        string $fieldType,
        int $sort,
    ): void {
        foreach ($parent->getChildren() as $child) {
            if ($child->getCode() === $code) {
                return;
            }
        }
        $this->propertyManager->add([
            'code' => $code,
            'name' => $name,
            'block_id' => $parent->getBlock()?->getId(),
            'field_type' => $fieldType,
            'multiple' => false,
            'sort' => $sort,
            'active' => true,
            'parent_id' => $parent->getId(),
            'list_type' => 's',
        ]);
    }

    private function convertLegacyIngredientValues(Block $block, Property $ingredients): void
    {
        $parentId = $ingredients->getId();
        if (null === $parentId) {
            return;
        }
        foreach ($this->iblockElements->findBy(['block' => $block]) as $element) {
            if (!$element instanceof Element) {
                continue;
            }
            $lines = [];
            $hasChildRows = false;
            $rows = $element->getPropertyValues()->toArray();
            usort($rows, static fn ($left, $right): int => ($left->getId() ?? 0) <=> ($right->getId() ?? 0));
            foreach ($rows as $row) {
                $prop = $row->getProperty();
                if (!$prop instanceof Property) {
                    continue;
                }
                if ($prop->getParent()?->getId() === $parentId) {
                    $hasChildRows = true;
                    continue;
                }
                if ($prop->getId() !== $parentId) {
                    continue;
                }
                $text = trim((string) ($row->getValueS() ?? $row->getValue() ?? ''));
                if ('' !== $text) {
                    $lines[] = $text;
                }
            }
            if ([] === $lines || $hasChildRows || null === $element->getId()) {
                continue;
            }
            $this->elementManager->update($element->getId(), [
                'PROPERTY_VALUES' => [
                    'INGREDIENTS' => array_map($this->parseIngredientLine(...), $lines),
                ],
            ]);
        }
    }

    /**
     * @return array{NAME: string, QTY: float|null, UNIT: string}
     */
    private function parseIngredientLine(string $line): array
    {
        $parts = preg_split('/\s+[—–-]\s+/u', $line, 2);
        if (!\is_array($parts) || \count($parts) < 2) {
            return ['NAME' => $line, 'QTY' => null, 'UNIT' => ''];
        }
        $name = trim($parts[0]);
        $rest = trim($parts[1]);
        if (1 === preg_match('/^(\d+(?:[.,]\d+)?)\s*(.*)$/u', $rest, $matches)) {
            return [
                'NAME' => $name,
                'QTY' => (float) str_replace(',', '.', $matches[1]),
                'UNIT' => trim($matches[2]),
            ];
        }

        return ['NAME' => $name, 'QTY' => null, 'UNIT' => $rest];
    }

    private function ensureProperty(
        Block $block,
        string $code,
        string $name,
        string $fieldType,
        bool $multiple,
        int $sort,
        ?string $fileType = null,
    ): Property {
        $property = $this->iblockProperties->findOneBy(['code' => $code, 'block' => $block]);
        if ($property instanceof Property) {
            $payload = [];
            if (strtoupper((string) $property->getFieldType()) !== strtoupper($fieldType)) {
                $payload['field_type'] = $fieldType;
            }
            if ($property->isMultiple() !== $multiple) {
                $payload['multiple'] = $multiple;
            }
            if (null !== $fileType) {
                $current = $property->getFileType();
                $wanted = '' === trim($fileType) ? null : $fileType;
                if ($current !== $wanted) {
                    $payload['file_type'] = $wanted;
                }
            }
            if ($payload !== []) {
                $this->propertyManager->update((int) $property->getId(), $payload);
                $property = $this->iblockProperties->find($property->getId()) ?? $property;
            }

            return $property;
        }
        $id = $this->propertyManager->add([
            'code' => $code,
            'name' => $name,
            'block_id' => $block->getId(),
            'field_type' => $fieldType,
            'multiple' => $multiple,
            'file_type' => $fileType,
            'sort' => $sort,
            'active' => true,
            'list_type' => 'L' === $fieldType ? 'L' : 's',
        ]);
        $property = $this->iblockProperties->find($id);
        if (!$property instanceof Property) {
            throw new \RuntimeException(sprintf('Failed to create property %s', $code));
        }

        return $property;
    }

    private function ensureEnum(Property $property, string $code, string $name, int $sort, bool $default): void
    {
        $existing = $this->iblockPropertyEnums->findOneBy(['code' => $code, 'property' => $property]);
        if ($existing instanceof PropertyEnum) {
            return;
        }
        $this->propertyEnumManager->add([
            'code' => $code,
            'name' => $name,
            'property_id' => $property->getId(),
            'sort' => $sort,
            'default' => $default,
        ]);
    }

    private function ensureSection(Block $block, string $code, string $name, int $sort): Section
    {
        $section = $this->iblockSections->findOneBy(['code' => $code, 'block' => $block]);
        if ($section instanceof Section) {
            return $section;
        }
        $id = $this->sectionManager->add([
            'code' => $code,
            'name' => $name,
            'block_id' => $block->getId(),
            'sort' => $sort,
            'active' => true,
        ]);
        $section = $this->iblockSections->find($id);
        if (!$section instanceof Section) {
            throw new \RuntimeException(sprintf('Failed to create section %s', $code));
        }

        return $section;
    }

    /**
     * @param array<string, mixed> $fields
     */
    private function ensureElement(Block $block, string $code, string $name, array $fields): void
    {
        $existing = $this->iblockElements->findOneBy(['code' => $code, 'block' => $block]);
        if ($existing instanceof Element) {
            if (null === $existing->getCreatedBy() && $this->seedOwner instanceof User) {
                $existing->setCreatedBy($this->seedOwner);
                $this->iblockElements->save($existing, true);
            }

            return;
        }
        $id = $this->elementManager->add(array_merge([
            'code' => $code,
            'name' => $name,
            'block_id' => $block->getId(),
            'active' => true,
        ], $fields));
        $created = $this->iblockElements->find($id);
        if ($created instanceof Element && null === $created->getCreatedBy() && $this->seedOwner instanceof User) {
            $created->setCreatedBy($this->seedOwner);
            $this->iblockElements->save($created, true);
        }
    }

    private function resolveUser(?string $login): User
    {
        if (is_string($login) && '' !== trim($login)) {
            $user = $this->users->findOneBy(['login' => trim($login)]);
            if (!$user instanceof User) {
                throw new \RuntimeException(sprintf('Пользователь «%s» не найден', $login));
            }

            return $user;
        }

        $user = $this->users->findOneBy([], ['id' => 'ASC']);
        if (!$user instanceof User) {
            throw new \RuntimeException('В БД нет пользователей. Укажите --login или создайте пользователя.');
        }

        return $user;
    }

    private function findWorkspace(User $user): ?Workspace
    {
        foreach ($this->workspaces->findAccessibleForUser($user) as $workspace) {
            if ($workspace->getName() === self::WORKSPACE_NAME) {
                return $workspace;
            }
        }

        return null;
    }

    private function seedVault(SymfonyStyle $io, User $user, bool $force): ?Vault
    {
        $existing = $this->vaults->findOneByOwnerAndSlug($user, self::VAULT_SLUG);
        if ($existing instanceof Vault) {
            if (!$force) {
                $io->warning('Vault slug=xos уже есть — не создан (используйте --force).');

                return null;
            }
            $this->pkbManager->deleteVault($existing, $user, true);
            $io->note('Старый vault xos удалён.');
        }

        $vault = $this->pkbManager->createVault($user, [
            'name' => 'XOS',
            'slug' => self::VAULT_SLUG,
        ]);

        $this->ensureDocumentationFolders($vault, $user);

        foreach ($this->vaultNotes() as $path => $content) {
            $this->vaultFiles->putContent($vault, $user, $path, $content);
        }

        $io->text(sprintf('Vault id=%d path=%s (%d notes)', $vault->getId(), $vault->getRootPath(), \count($this->vaultNotes())));

        return $vault;
    }

    private function seedBoard(SymfonyStyle $io, User $user, bool $force, ?Vault $vault): ?Board
    {
        $existing = $this->findWorkspace($user);
        if ($existing instanceof Workspace) {
            if (!$force) {
                $io->warning('Workspace «XOS» уже есть — доска не создана (используйте --force).');

                return null;
            }
            $this->boardManager->deleteWorkspace($existing, $user);
            $io->note('Старый workspace XOS удалён.');
        }

        $workspace = $this->boardManager->createWorkspace($user, [
            'name' => self::WORKSPACE_NAME,
            'description' => 'Монорепозиторий XOS: desktop-shell, приложения и документация.',
        ]);

        $board = $this->boardManager->createBoard($workspace, $user, [
            'title' => self::BOARD_TITLE,
            'description' => 'Структура XOS: обзор, модули (связаны с vault), roadmap.',
            'background_type' => 'color',
            'background_value' => '#1b2838',
            'visibility' => 'workspace',
        ]);

        $labels = $this->createLabels($board, $user);
        $lists = [];
        foreach (['Обзор', 'Модули', 'Roadmap'] as $title) {
            $lists[$title] = $this->boardManager->createList($board, $user, ['title' => $title]);
        }

        $this->addLinkedDocCards($user, $lists, $labels, $vault);
        $this->addRoadmapCards($user, $lists, $labels, $vault);

        $io->text(sprintf('Созданы workspace id=%d, board id=%d', $workspace->getId(), $board->getId()));

        return $board;
    }

    /**
     * @return array<string, Label>
     */
    private function createLabels(Board $board, User $user): array
    {
        $defs = [
            'docs' => '#5c6bc0',
            'module' => '#26a69a',
            'bug' => '#e53935',
            'mvp' => '#43a047',
            'v2' => '#fb8c00',
            'main' => '#546e7a',
            'device' => '#6d4c41',
            'explorer' => '#00897b',
            'schooltask' => '#8e24aa',
            'inccom' => '#2e7d32',
            'calendar' => '#1976d2',
            'todo' => '#ef6c00',
            'board' => '#3949ab',
            'pkb' => '#00838f',
            'system' => '#78909c',
            'iblock' => '#5d4037',
            'content' => '#6a1b9a',
            'github' => '#24292e',
            'inbox' => '#0277bd',
            'ssh' => '#37474f',
        ];
        $result = [];
        foreach ($defs as $name => $color) {
            $result[$name] = $this->boardManager->createLabel($board, $user, [
                'name' => $name,
                'color' => $color,
            ]);
        }

        return $result;
    }

    /**
     * @param array<string, BoardList> $lists
     * @param array<string, Label>     $labels
     */
    private function addLinkedDocCards(User $user, array $lists, array $labels, ?Vault $vault): void
    {
        foreach ($this->docCardCatalog() as $item) {
            $listTitle = $item['boardList'];
            if (!isset($lists[$listTitle])) {
                continue;
            }
            $card = $this->boardManager->createCard($lists[$listTitle], $user, ['title' => $item['title']]);
            $this->boardManager->updateCard($card, $user, [
                'description_md' => $item['description'],
            ]);
            $this->applyLabels($card, $user, $labels, $item['labels']);
            if ($vault instanceof Vault) {
                $this->boardManager->updateCard($card, $user, [
                    'pkb_vault_id' => $vault->getId(),
                    'pkb_note_path' => $item['notePath'],
                ]);
            }
        }
    }

    /**
     * @param array<string, BoardList> $lists
     * @param array<string, Label>     $labels
     */
    private function addRoadmapCards(User $user, array $lists, array $labels, ?Vault $vault): void
    {
        $card = function (
            string $title,
            string $description,
            array $labelKeys = [],
            ?array $checklist = null,
            ?string $pkbNotePath = null,
        ) use ($user, $lists, $labels, $vault): void {
            $created = $this->boardManager->createCard($lists['Roadmap'], $user, ['title' => $title]);
            $this->boardManager->updateCard($created, $user, ['description_md' => $description]);
            $this->applyLabels($created, $user, $labels, $labelKeys);
            if ($checklist !== null) {
                $cl = $this->boardManager->createChecklist($created, $user, ['title' => $checklist['title']]);
                foreach ($checklist['items'] as $item) {
                    $this->boardManager->addChecklistItem($cl, $user, ['text' => $item]);
                }
            }
            if ($vault instanceof Vault && null !== $pkbNotePath && '' !== $pkbNotePath) {
                $this->boardManager->updateCard($created, $user, [
                    'pkb_vault_id' => $vault->getId(),
                    'pkb_note_path' => $pkbNotePath,
                ]);
            }
        };

        $card(
            'Волна 1 IncCom+DX — DONE',
            <<<'MD'
Сдано: позиции из чека ФНС, шифрование `master_token`, DX Board↔PKB.

Детали: [[Changelog]] · [[IncCom]] · `docs/inccom/README.md` · [[Board]]↔[[PKB]].
MD,
            ['inccom', 'docs', 'mvp'],
            [
                'title' => 'Критерии',
                'items' => [
                    'Позиции из receipt_json (fill_items / apply-items)',
                    'Encrypt FNS master_token (INCCOM_FNS_SECRET)',
                    'API_SPEC Board↔PKB + PHPUnit linked',
                ],
            ],
            'Notes/Changelog.md',
        );

        $card(
            'Волна 2 SchoolTask+Explorer — DONE',
            <<<'MD'
Сдано: SchoolTask Critical B1–B3 / F1–F3; Explorer dirty-close.

Детали: [[Changelog]] · [[SchoolTask]] · [[Explorer]].
MD,
            ['schooltask', 'explorer', 'docs', 'mvp'],
            [
                'title' => 'Критерии',
                'items' => [
                    'B1/B2 права тьютор|scopes; B3 JWT download task files',
                    'F1 user_ids, F2 FormData, F3 calendar-editor launch',
                    'Explorer dirty-close + taskbar getWindowApi',
                ],
            ],
            'Notes/Changelog.md',
        );
        $card('Волна 3 Board — partial (polling+search)', <<<'MD'
Сдано: Board changes polling + global card search.

**W3b DONE:** SSE `/events` + optional Mercure (`/realtime`) + conflict UI. Остаток: Trello import; email.

См. [[Board]], [[Changelog]].
MD, ['board', 'docs', 'mvp']);

        $card('W3b PKB: templates/graph, encryption, plugins', <<<'MD'
**DONE:** FULLTEXT; ambiguous UX; encrypt_at_rest; plugins_json; ZIP export; remote_sync_url + POST `/remote-sync`.

Остаток: co-editing; plugin marketplace.

См. [[PKB]], [[AppIdeas]], `docs/APP_IDEAS.md`.
MD, ['pkb', 'mvp']);

        $card('Apps wave — homework, CRM, GitHub, habits, Inbox', <<<'MD'
**DONE:** `schooltask-homeworks` + parent share; IncCom bank UI; `leads`/`lead`; `github`; `habits`; `inbox`/`inbox-message`; tags/favorites.

См. [[AppsCatalog]] · [[Changelog]] · [[SchoolTask]] · [[GitHub]] · [[Inbox]] · [[Habits]] · [[Content]]
MD, ['docs', 'mvp', 'schooltask']);

        $card('Документация приложений', <<<'MD'
Каталог `docs/README.md`, ТЗ по доменам, индекс `docs/README.md`. Связано с [[AppsCatalog]], [[Changelog]] и vault XOS.
MD, ['docs', 'mvp'], [
            'title' => 'Осталось',
            'items' => [
                'Сверять ТЗ с кодом при крупных фичах',
                'Сверять seed Board/PKB с `docs/` после крупных фич',
            ],
        ]);

        $card(
            'Идеи приложений',
            <<<'MD'
Открытый бэклог. **W3b/Platform+ DONE** (Mercure, remote PKB sync, OU v2, outbox). Дальше: IMAP/Open Banking.

[[AppIdeas]] · `docs/APP_IDEAS.md`
MD,
            ['docs', 'v2'],
            [
                'title' => 'Быстрый старт',
                'items' => [
                    'IMAP / Open Banking',
                    'Board email / Trello import',
                    'PKB co-edit',
                ],
            ],
            'Notes/AppIdeas.md',
        );
    }

    /**
     * @param array<string, Label> $labels
     * @param list<string>         $labelKeys
     */
    private function applyLabels(Card $card, User $user, array $labels, array $labelKeys): void
    {
        $ids = [];
        foreach ($labelKeys as $key) {
            if (isset($labels[$key])) {
                $ids[] = (int) $labels[$key]->getId();
            }
        }
        if ($ids !== []) {
            $this->boardManager->setCardLabels($card, $user, $ids);
        }
    }

    /**
     * Карточки Обзор + Модули, привязанные к заметкам.
     *
     * @return list<array{title: string, notePath: string, boardList: string, labels: list<string>, description: string}>
     */
    private function docCardCatalog(): array
    {
        $overview = [
            [
                'title' => 'Home',
                'notePath' => 'Notes/Home.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Точка входа в проектную базу знаний XOS.\n\nОткройте связанную заметку [[Home]].",
            ],
            [
                'title' => 'Architecture',
                'notePath' => 'Notes/Architecture.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Слои monorepo, auth, клиент/сервер.\n\nСм. [[Architecture]] и модули в vault.",
            ],
            [
                'title' => 'Apps Catalog',
                'notePath' => 'Notes/AppsCatalog.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Реестр приложений (System…Inbox) и типов манифестов.\n\nСм. [[AppsCatalog]] и `docs/README.md`.",
            ],
            [
                'title' => 'App Ideas',
                'notePath' => 'Notes/AppIdeas.md',
                'boardList' => 'Обзор',
                'labels' => ['docs', 'v2'],
                'description' => "Открытый бэклог: SchoolTask/IncCom apps, W3b, PWA+.\n\n[[AppIdeas]] · `docs/APP_IDEAS.md`.",
            ],
            [
                'title' => 'Changelog',
                'notePath' => 'Notes/Changelog.md',
                'boardList' => 'Обзор',
                'labels' => ['docs', 'mvp'],
                'description' => "Журнал сдач: волны 1–2, content, bridges, platform.\n\nСм. [[Changelog]].",
            ],
        ];

        $iblockDocs = [
            [
                'title' => 'IBlock Fields',
                'notePath' => 'Notes/Apps/IBlock/Fields.md',
                'boardList' => 'Модули',
                'labels' => ['iblock', 'docs'],
                'description' => "Bitrix fields → XOS mapping.\n\nЗаметка: [[IBlock Fields]] · hub [[IBlock]]",
            ],
            [
                'title' => 'IBlock API',
                'notePath' => 'Notes/Apps/IBlock/API.md',
                'boardList' => 'Модули',
                'labels' => ['iblock', 'docs'],
                'description' => "REST `/api/iblock/*`, managers, filters.\n\nЗаметка: [[IBlock API]]",
            ],
            [
                'title' => 'IBlock Sections',
                'notePath' => 'Notes/Apps/IBlock/Sections.md',
                'boardList' => 'Модули',
                'labels' => ['iblock', 'docs'],
                'description' => "section_element M:N, section_mode, element_filter.\n\nЗаметка: [[IBlock Sections]]",
            ],
            [
                'title' => 'IBlock Properties',
                'notePath' => 'Notes/Apps/IBlock/Properties.md',
                'boardList' => 'Модули',
                'labels' => ['iblock', 'docs'],
                'description' => "Свойства S/N/F/L/E/G + PROPERTY_VALUES.\n\nЗаметка: [[IBlock Properties]]",
            ],
            [
                'title' => 'IBlock Frontend',
                'notePath' => 'Notes/Apps/IBlock/Frontend.md',
                'boardList' => 'Модули',
                'labels' => ['iblock', 'docs'],
                'description' => "Desktop apps iblock-* и фильтры списков.\n\nЗаметка: [[IBlock Frontend]]",
            ],
        ];

        $modules = [];
        foreach ($this->moduleCatalog() as $mod) {
            $modules[] = [
                'title' => $mod['title'],
                'notePath' => $mod['notePath'],
                'boardList' => 'Модули',
                'labels' => array_values(array_unique(array_merge(['module', 'docs'], $mod['labels']))),
                'description' => $mod['cardDescription'],
            ];
        }

        return array_merge($overview, $modules, $iblockDocs, $this->repoDocCards());
    }

    /**
     * Карточки на файлы docs/: продукт и README/TZ/API каждого домена.
     *
     * @return list<array{title: string, notePath: string, boardList: string, labels: list<string>, description: string}>
     */
    private function repoDocCards(): array
    {
        $cards = [
            [
                'title' => 'Документация продукта',
                'notePath' => 'Notes/Docs/README.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Индекс docs/README.md.\n\nЗаметка: Notes/Docs/README.md",
            ],
            [
                'title' => 'ТЗ продукта',
                'notePath' => 'Notes/Docs/TZ.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "ТЗ на продукт целиком.\n\nЗаметка: Notes/Docs/TZ.md",
            ],
            [
                'title' => 'API продукта',
                'notePath' => 'Notes/Docs/API.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Вход, права, настройки, файлы.\n\nЗаметка: Notes/Docs/API.md",
            ],
            [
                'title' => 'Запуск и секреты',
                'notePath' => 'Notes/Docs/DEVELOPER_GUIDE.md',
                'boardList' => 'Обзор',
                'labels' => ['docs'],
                'description' => "Как поднять стенд, cookie, Mercure, SSH-шлюз.\n\nЗаметка: Notes/Docs/DEVELOPER_GUIDE.md",
            ],
            [
                'title' => 'Идеи улучшений',
                'notePath' => 'Notes/Improvements.md',
                'boardList' => 'Обзор',
                'labels' => ['docs', 'v2'],
                'description' => "Открытые улучшения.\n\nЗаметка: Notes/Improvements.md · [[AppIdeas]]",
            ],
        ];

        $kindTitle = ['README.md' => 'обзор', 'TZ.md' => 'ТЗ', 'API.md' => 'API'];
        foreach ($this->documentationDomains() as $domain => $meta) {
            foreach ($kindTitle as $file => $kind) {
                $cards[] = [
                    'title' => $meta['title'].' — '.$kind,
                    'notePath' => 'Notes/Apps/'.$meta['folder'].'/'.$file,
                    'boardList' => 'Модули',
                    'labels' => ['docs', $meta['label']],
                    'description' => "docs/{$domain}/{$file}\n\nЗаметка модуля: [[".$meta['title'].']]',
                ];
            }
        }

        return $cards;
    }

    /**
     * @return array<string, array{folder: string, label: string, title: string}>
     */
    private function documentationDomains(): array
    {
        return [
            'system' => ['folder' => 'System', 'label' => 'system', 'title' => 'System'],
            'main' => ['folder' => 'Main', 'label' => 'main', 'title' => 'Main'],
            'device' => ['folder' => 'Device', 'label' => 'device', 'title' => 'Device'],
            'explorer' => ['folder' => 'Explorer', 'label' => 'explorer', 'title' => 'Explorer'],
            'schooltask' => ['folder' => 'SchoolTask', 'label' => 'schooltask', 'title' => 'SchoolTask'],
            'iblock' => ['folder' => 'IBlock', 'label' => 'iblock', 'title' => 'IBlock'],
            'inccom' => ['folder' => 'IncCom', 'label' => 'inccom', 'title' => 'IncCom'],
            'calendar' => ['folder' => 'Calendar', 'label' => 'calendar', 'title' => 'Calendar'],
            'todo' => ['folder' => 'Todo', 'label' => 'todo', 'title' => 'Todo'],
            'habits' => ['folder' => 'Habits', 'label' => 'habits', 'title' => 'Habits'],
            'board' => ['folder' => 'Board', 'label' => 'board', 'title' => 'Board'],
            'pkb' => ['folder' => 'PKB', 'label' => 'pkb', 'title' => 'PKB'],
            'ts' => ['folder' => 'TeamStorm', 'label' => 'system', 'title' => 'TeamStorm'],
            'inbox' => ['folder' => 'Inbox', 'label' => 'inbox', 'title' => 'Inbox'],
            'ssh' => ['folder' => 'Ssh', 'label' => 'ssh', 'title' => 'SSH'],
            'ops' => ['folder' => 'Ops', 'label' => 'ops', 'title' => 'Ops'],
            'rdp' => ['folder' => 'Rdp', 'label' => 'rdp', 'title' => 'RDP'],
            'samba' => ['folder' => 'Samba', 'label' => 'samba', 'title' => 'Samba'],
            'github' => ['folder' => 'GitHub', 'label' => 'github', 'title' => 'GitHub'],
            'games' => ['folder' => 'Games', 'label' => 'system', 'title' => 'Games'],
        ];
    }

    private function ensureDocumentationFolders(Vault $vault, User $user): void
    {
        $paths = ['Notes/Docs', 'Notes/Apps', 'Notes/Apps/IBlock'];
        foreach ($this->documentationDomains() as $meta) {
            $paths[] = 'Notes/Apps/'.$meta['folder'];
        }
        foreach (array_unique($paths) as $path) {
            try {
                $this->vaultFiles->createFolder($vault, $user, $path);
            } catch (\Throwable) {
            }
        }
    }

    /** @return array<string, string> */
    private function repoDocumentationNotes(): array
    {
        $root = dirname(__DIR__, 4).DIRECTORY_SEPARATOR.'docs';
        $map = [
            'README.md' => 'Notes/Docs/README.md',
            'TZ.md' => 'Notes/Docs/TZ.md',
            'API.md' => 'Notes/Docs/API.md',
            'APP_IDEAS.md' => 'Notes/AppIdeas.md',
            'IMPROVEMENTS.md' => 'Notes/Improvements.md',
            'DEVELOPER_GUIDE.md' => 'Notes/Docs/DEVELOPER_GUIDE.md',
        ];
        foreach ($this->documentationDomains() as $domain => $meta) {
            foreach (['README.md', 'TZ.md', 'API.md'] as $file) {
                $map[$domain.'/'.$file] = 'Notes/Apps/'.$meta['folder'].'/'.$file;
            }
        }

        $notes = [];
        foreach ($map as $relative => $vaultPath) {
            $full = $root.DIRECTORY_SEPARATOR.str_replace('/', DIRECTORY_SEPARATOR, $relative);
            if (!is_file($full)) {
                continue;
            }
            $raw = file_get_contents($full);
            if (false === $raw || '' === trim($raw)) {
                continue;
            }
            $hub = 'Home';
            foreach ($this->documentationDomains() as $meta) {
                if (str_contains($vaultPath, '/'.$meta['folder'].'/')) {
                    $hub = $meta['title'];
                    break;
                }
            }
            $notes[$vaultPath] = trim($raw)."\n\n← [[Home]] · [[".$hub."]] · [[AppsCatalog]]\n";
        }

        return $notes;
    }

    /**
     * @return list<array{title: string, notePath: string, labels: list<string>, cardDescription: string, body: string}>
     */
    private function moduleCatalog(): array
    {
        return [
            [
                'title' => 'Main',
                'notePath' => 'Notes/Apps/Main.md',
                'labels' => ['main'],
                'cardDescription' => "Пользователи, OU, группы, claimants.\n\nЗаметка: [[Main]] · API `/api/main/`",
                'body' => <<<'MD'
# Main

Claimant `main` · роль `ROLE_MAIN` · `server/src/Main/` · `client/src/features/main/` · `client/src/apps/main-*`

## Назначение

Администрирование: пользователи, подразделения (OU), группы, каталог прав (claimants), файлы, настройки аккаунта.

## Приложения (app id)

| ID | Тип |
|----|-----|
| `main-users` / `main-user` | список / карточка |
| `main-groups` / `main-group` | список / карточка |
| `main-ous` / `main-ou` | список / карточка |
| `main-claimants` / `main-claimant` | список / карточка |
| `main-audit` | журнал аудита (`main.audit` can_read) |

## Ключевое

- JWT scopes из `setting.json` + sync в БД: `php bin/console main:claimant:sync`
- UI прав: `access_options` в claimant после sync
- Аудит: `AuditLog` + app `main-audit`
- Multi-OU: `main.active_ou_id` в user-data. Список устройств его не применяет
- Документы: `docs/main/README.md`, `docs/main/TZ.md`

← [[Home]] · [[Architecture]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Device',
                'notePath' => 'Notes/Apps/Device.md',
                'labels' => ['device'],
                'cardDescription' => "Учёт оборудования, ПО, лицензии.\n\nЗаметка: [[Device]] · API `/api/device/`",
                'body' => <<<'MD'
# Device

Claimant `device` · `server/src/Device/` · `client/src/features/device/` · apps `device-*`

## Назначение

Инвентаризация: устройства, комплектующие, типы, свойства, программы, лицензии и ключи.

## Приложения (app id)

`device-devices`, `device-device`, `device-sub-devices`, `device-sub-device`, `device-types`, `device-type`, `device-properties`, `device-property`, `device-components`, `device-component`, `device-softwares`, `device-software`, `device-software-types`, `device-software-type`, `device-licenses`, `device-license`, `device-license-key`

## Ключевое

- Карточка устройства: свойства, ремонты, изображения, файлы
- Список: первый тип, без «Все типы». `POST /api/device/device/list` снимает `ou` и `ou_id`. Списанные скрыты, пока не включён «Списан»
- `select` по-прежнему учитывает активное подразделение
- Документы: `docs/device/README.md`, `docs/device/TZ.md`, `docs/device/API.md`

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Explorer',
                'notePath' => 'Notes/Apps/Explorer.md',
                'labels' => ['explorer'],
                'cardDescription' => "VFS, pickers, viewers (PDF/code/diff/map/media).\n\nЗаметка: [[Explorer]] · API `/api/explorer/`",
                'body' => <<<'MD'
# Explorer

Claimant `explorer` · `ROLE_EXPLORER` · `requiredRole: explorer` + `canReadExplorer` · `server/src/Explorer/` · apps `explorer*`

## Назначение

Файловая система пользователя, Open/Save pickers, редакторы и просмотрщики.

## Приложения (app id)

| ID | Примечание |
|----|------------|
| `explorer` | проводник, multi-instance |
| `explorer-open-picker` / `explorer-save-picker` | диалоги |
| `explorer-notepad` / `explorer-markdown-viewer` | текст / MD |
| `explorer-code-viewer` | код |
| `explorer-pdf-viewer` | PDF |
| `explorer-office-viewer` | DOCX |
| `explorer-diff` | сравнение |
| `explorer-map-viewer` | GPX/KML |
| `explorer-image-viewer` / `explorer-archiver` | изображения / архивы |
| `explorer-audio-player` / `explorer-video-player` | media, single-instance |

## Ключевое

- Persist: `WIN.documentPath`
- Dirty-close notepad/markdown (save / discard / cancel); taskbar → `getWindowApi().close()`
- Документы: `docs/explorer/`

← [[Home]] · [[PKB]] (vault = папка Explorer) · [[Calendar]]
MD,
            ],
            [
                'title' => 'SchoolTask',
                'notePath' => 'Notes/Apps/SchoolTask.md',
                'labels' => ['schooltask'],
                'cardDescription' => "Расписание, классы, уроки.\n\nЗаметка: [[SchoolTask]] · API `/api/schooltask/`",
                'body' => <<<'MD'
# SchoolTask

Claimant `schooltask` · `server/src/SchoolTask/` · `client/src/features/schooltask/` · apps `schooltask-*`

## Назначение

Предметы → классы → расписание → уроки учителя. Overlay «Моё расписание» в [[Calendar]].

## Приложения (app id)

| ID | Назначение |
|----|------------|
| `schooltask-subjects` / `schooltask-subject` | справочник предметов |
| `schooltask-classes` / `schooltask-class` | классы (+ вкладка «Родители» / share) |
| `schooltask-calendars` / `schooltask-calendar` / `schooltask-calendar-editor` | расписание |
| `schooltask-calendar-teacher` | мои уроки |
| `schooltask-homeworks` | агрегатор ДЗ (`EpEvent.ht`, `GET /homework`) |

## Ключевое

- Parent read-only: `st_ep_group_share`
- Документы: `docs/schooltask/README.md`, `TZ.md`

← [[Home]] · [[Calendar]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'IncCom',
                'notePath' => 'Notes/Apps/IncCom.md',
                'labels' => ['inccom'],
                'cardDescription' => "Доходы и расходы. Чек ФНС: телефон и SMS, сканер QR отдельным окном.\n\nЗаметка: [[IncCom]] · [[Changelog]] · API `/api/IncCom/`",
                'body' => <<<'MD'
# IncCom

Claimant `inccom` (`can_read` / `can_write`) · `server/src/IncCom/` · `client/src/features/inccom/` · app `inccom`

## Назначение

Совместный учёт по модели [inc-com](https://github.com/drozdi/inc-com): мастер и участники, остаток на счёте, категории операций, личные товары, переводы одной валюты. Чужую операцию не правит даже мастер. Чек — мобильный API «Проверка чеков»: телефон и SMS, refresh-токен шифруется. Сканер QR — отдельное окно `inccom-qr`. Сумма чека ручная, позиции выбираются из номенклатуры или создаются при сохранении. JSON ФНС показывается кнопкой во всплывающем окне. Счёт по умолчанию — `inccom.defaultAccountId` в user-data.

## Приложения

| ID | Название |
|----|----------|
| `inccom` | Доходы и расходы |
| `inccom-qr` | Сканер QR, без пункта в «Пуске» |

## Чеки ФНС

- Телефон: `POST /api/IncCom/fns/auth/request`, код: `POST /api/IncCom/fns/auth/verify`. Отдельного PUT учётных данных нет
- `GET /api/IncCom/fns/credentials` отдаёт телефон, `DELETE` сбрасывает привязку
- Preview: `POST /api/IncCom/receipts/preview`
- Fetch: `POST …/transactions/{id}/receipt/fetch` сохраняет `receipt_json`
- Позиции из сохранённого чека: `POST …/transactions/{id}/receipt/apply-items`
- QR: рубли с двумя знаками (`s=4850.00`), `n` из чека. Клиент `irkkt-mobile.nalog.ru`
- At rest: `INCCOM_FNS_SECRET` → AES-256-GCM. Секрет клиента: `INCCOM_FNS_CLIENT_SECRET`
- Счёт нового чека: user-data `inccom.defaultAccountId`

## Мосты

- Soft-link устройство: `deviceId` на транзакции → [[Device]]

## Ключевое

- API: `/api/IncCom/`
- Документы: `docs/inccom/README.md`, `TZ.md` · журнал: [[Changelog]]

← [[Home]] · [[AppsCatalog]] · [[Changelog]] · [[Device]]
MD,
            ],
            [
                'title' => 'Calendar',
                'notePath' => 'Notes/Apps/Calendar.md',
                'labels' => ['calendar'],
                'cardDescription' => "Личные календари + overlay.\n\nЗаметка: [[Calendar]] · API `/api/calendar/`",
                'body' => <<<'MD'
# Calendar

Claimant `calendar` · `ROLE_CALENDAR` · `requiredRole: calendar` · `server/src/Calendar/` · app `calendar`

## Назначение

Личные календари, шаринг, overlay сроков из других модулей.

## Overlay

| Источник | Поле |
|----------|------|
| [[Todo]] | `due_at` |
| [[Board]] | `due_date` |
| [[SchoolTask]] | teacher events |

## Приложения

`calendar`

← [[Home]]
MD,
            ],
            [
                'title' => 'Todo',
                'notePath' => 'Notes/Apps/Todo.md',
                'labels' => ['todo'],
                'cardDescription' => "Списки, due → Calendar; soft-link Board; due-notify.\n\nЗаметка: [[Todo]] · API `/api/todo/`",
                'body' => <<<'MD'
# Todo

Claimant `todo` · `server/src/Todo/` · `client/src/features/todo/` · app `todo`

**Доступ:** app — любой `ROLE_USER` (`canUseTodo()`); не `ProtectedAppModules`. ACL — owner/share на списках.

## Назначение

Списки, пункты, markdown-заметки, sharing по email.

## Мосты

| Связь | Поля / поведение |
|-------|------------------|
| [[Calendar]] overlay | `due_at` |
| [[Board]] soft-link | `board_card_id` на пункте |
| Shell notify | due-notify watcher (`DueNotifyWatcher`) |

## Приложения

| ID | Назначение |
|----|------------|
| `todo` | списки и пункты |
| `habits` | трекер привычек (UI на Todo API, v1 без habit_log) |

Документы: `docs/todo/README.md`, `docs/habits/README.md`

← [[Home]] · [[Calendar]] · [[Board]] · [[Changelog]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Board',
                'notePath' => 'Notes/Apps/Board.md',
                'labels' => ['board'],
                'cardDescription' => "Kanban + soft-link PKB.\n\nЗаметка: [[Board]] · [[Changelog]] · API `/api/board/`",
                'body' => <<<'MD'
# Board

Claimant `board` · `ROLE_BOARD` · `requiredRole: board` · `server/src/Board/` · `client/src/features/board/` · app `board`

## Назначение

Workspaces → boards → lists → cards. DnD, чеклисты, комментарии, вложения, фильтры, activity, labels.

## Связь с [[PKB]]

На карточке: `pkb_vault_id` + `pkb_note_path`. UI: привязка / создание `Board/{boardId}/{cardId}.md`, invite readers. Обратно: `GET /api/board/cards/linked?vault_id=&path=`.

Deep-link окна Board: props `boardId`, `cardId`.

DX: PHPUnit `BoardManagerTest::testPkbNoteLinkSerializeAndLinkedLookup`; см. [[Board]]↔[[PKB]].

Эта доска «XOS — roadmap» связана с vault `slug=xos`. Журнал сдач: [[Changelog]].

Realtime: SSE `GET /boards/{id}/events`; optional Mercure (`MERCURE_URL`+`MERCURE_JWT_SECRET`, `GET …/realtime`); polling fallback. Conflict: `expected_updated_at` → 409.

Также: `GET /boards/{id}/changes`, `GET /search`. WIP и шаблоны названий — user-data `board.wipLimits`, `board.cardTemplates`. Ссылка карточки — `board.cardLink.{id}`. Упоминание `@alias` в комментарии попадает в ленту оболочки.

Полные документы: `Notes/Apps/Board/README.md`, `TZ.md`, `API.md`.

Документы: `docs/board/README.md`, `TZ.md` · журнал: [[Changelog]]

## Приложения

`board`

← [[Home]] · [[PKB]] · [[Calendar]] · [[Changelog]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'PKB',
                'notePath' => 'Notes/Apps/PKB.md',
                'labels' => ['pkb'],
                'cardDescription' => "База знаний (vaults) + deep-link.\n\nЗаметка: [[PKB]] · [[Changelog]] · API `/api/pkb/`",
                'body' => <<<'MD'
# PKB

Claimant `pkb` · `ROLE_PKB` · `requiredRole: pkb` · `server/src/Pkb/` · `client/src/features/pkb/` · app `pkb`

## Назначение

Vault = папка [[Explorer]] + индекс в БД. Wikilinks `[[Note]]`, backlinks, graph, search, sharing.

Этот vault **XOS** (`slug=xos`) — проектная документация: [[Home]], [[Architecture]], [[AppsCatalog]], [[Changelog]], модули в `Notes/Apps/`.

Deep-link окна PKB: props `vaultId`, `notePath`. Связанные карточки [[Board]]: `GET /api/board/cards/linked`.

Фичи: FULLTEXT; ambiguous wikilink; `encrypt_at_rest`; plugins; ZIP export; `remote_sync_url` + `POST /vaults/{id}/remote-sync`. Кнопки: заметка дня `Daily/`, шаблон встречи, приглашение читателя.

Полные документы: `Notes/Apps/PKB/README.md`, `TZ.md`, `API.md` и `Notes/Docs/` по продукту.

Документация в vault обновляется через seed: `php bin/console xos:seed-project --force`.

Документы: `docs/pkb/README.md`, `TZ.md`

## Приложения

`pkb`

← [[Home]] · [[Board]] · [[Explorer]] · [[Changelog]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Games',
                'notePath' => 'Notes/Apps/Games.md',
                'labels' => ['system'],
                'cardDescription' => "Настольные, Doom, Quake, Dendy. Серверных таблиц нет.\n\nЗаметка: [[Games]] · docs/games/",
                'body' => <<<'MD'
# Games

Игры без роли. Подробности: `docs/games/README.md`, `TZ.md`, `API.md`.

| ID | Данные |
|----|--------|
| chess, solitaire, minesweeper, game-2048, sudoku, memory, snake, tic-tac-toe | Только окно |
| doom, doom2, quake, quake2 | Свободные WAD/PAK в `client/static/retro/data` |
| dendy | ROM из Проводника, `GET /api/explorer/download` |

← [[System]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'System',
                'notePath' => 'Notes/Apps/System.md',
                'labels' => ['system'],
                'cardDescription' => "Настройки (вкладки), browser, games, widgets, desktop-state session.\n\nЗаметка: [[System]]",
                'body' => <<<'MD'
# System

Системные и развлекательные приложения без отдельного Symfony-claimant (кроме общих ролей).

## Приложения (app id)

| ID | Название |
|----|----------|
| `settings` | Настройки (вкладки: профиль, дата, оболочка, OU, виджеты) |
| `shell-settings` | Alias → settings tab=shell |
| `browser` | Браузер (`/api/browser/proxy`) |
| `chess` | Шахматы |
| `tic-tac-toe` | Крестики-нолики |
| `sudoku` | Судоку |
| `minesweeper` | Сапёр |
| `solitaire` | Косынка |
| `game-2048` | 2048 |
| `memory` | Memory |
| `snake` | Змейка |
| `doom` | Doom (Freedoom) |
| `doom2` | Doom II (Freedoom) |
| `quake` | Quake, shareware |
| `quake2` | Quake II, демо |
| `dendy` | Dendy (NES), ROM из Проводника |
| `sticky-note` | Стикер (multi) |
| `widget-clock` | Часы, пояс |
| `widget-weather` | Погода, °C/°F, кэш |
| `widget-reminders` | Напоминания, повтор по дням |
| `widget-upcoming` | Лента сроков и писем |
| `widget-today` | Задачи на сегодня и серия привычек |
| `widget-school` | Уроки учителя на сегодня |
| `widget-external` | Issues GitHub и задачи TeamStorm |
| `widget-explorer` | Последний путь и закреплённые папки |
| `demo-calculator` | Calculator (демо) |

## Sync (desktop-state)

При `VITE_USE_API_SETTINGS`: USER/APP/WIN на сервере. Сессия: `launchHistory` + WIN (позиция, min/max). Закрытое окно не восстанавливается.

## Виджеты на столе

- `shellRole: widget` — frameless, без taskbar, z-tier ниже окон
- USER `desktop.widgets` — add/remove (ПКМ / вкладка Виджеты)
- Prefs в `user_app_data`: `widget.clock`, `widget.weather`, `widget.reminders`

PWA: vite-plugin-pwa (shell + SW); NetworkFirst GET `/api/*`; offline banner + write outbox — **DONE**.

Документы: `docs/system/README.md`, `docs/games/README.md`, `docs/README.md`

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Content',
                'notePath' => 'Notes/Apps/Content.md',
                'labels' => ['iblock', 'content'],
                'cardDescription' => "IBlock consumers: notes, articles, FAQ, gallery, events…\n\nЗаметка: [[Content]] · factory `features/iblock-content`",
                'body' => <<<'MD'
# Content (IBlock consumers)

Каталоги поверх type `content` (seed `xos:seed-project`). Shared UI: `client/src/features/iblock-content` (`ContentCatalog*`).

Claimant в основном `iblock`; рецепты — `recipe` (`ROLE_RECIPE`).

## Приложения

| ID | Block / примечание |
|----|--------------------|
| `notes` / `note` | notes |
| `notebooks` | sections CRUD |
| `articles` / `article` | articles |
| `faqs` / `faq` | faqs |
| `galleries` / `gallery` | galleries |
| `announcements` / `announcement` | block `events` |
| `contacts` / `contact` | contacts |
| `services` / `service` | services |
| `ideas` / `idea` | ideas |
| `leads` / `lead` | CRM-мини (block `leads`) |
| `recipes` / `recipe` / `recipe-categories` | `ROLE_RECIPE` + `can_category`; share read-only |

## Ключевое

- Hub инфоблоков: [[IBlock]]
- Теги / избранное в ContentCatalog — **DONE**
- Рецепт: `INGREDIENTS` = название, количество, единица
- Документы: `docs/iblock/README.md`, `docs/README.md`

← [[Home]] · [[IBlock]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'TeamStorm',
                'notePath' => 'Notes/Apps/TeamStorm.md',
                'labels' => ['system'],
                'cardDescription' => "TeamStorm proxy (URL + PrivateToken).\n\nЗаметка: [[TeamStorm]] · API `/api/ts/`",
                'body' => <<<'MD'
# TeamStorm

Claimant `ts` · `ROLE_TS` · `server/src/Ts/` · app `teamstorm`

## Назначение

Прокси к TeamStorm: connection URL + PrivateToken (шифрование `TS_TOKEN_SECRET`).

## Приложения

`teamstorm`

Документы: `docs/ts/README.md`

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'GitHub',
                'notePath' => 'Notes/Apps/GitHub.md',
                'labels' => ['github'],
                'cardDescription' => "GitHub Issues proxy (PAT).\n\nЗаметка: [[GitHub]] · API `/api/github/`",
                'body' => <<<'MD'
# GitHub

Claimant `github` · `ROLE_GITHUB` · `server/src/Github/` · app `github`

## Назначение

Personal Access Token → proxy Issues (list / detail / patch).

## Приложения

`github`

## API

- `GET/PUT/DELETE /api/github/credentials`
- `GET /api/github/issues`
- `GET/PATCH /api/github/issues/{number}`

At rest: `GITHUB_TOKEN_SECRET`. Документы: `docs/github/README.md`

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'SSH',
                'notePath' => 'Notes/Apps/Ssh/README.md',
                'labels' => ['ssh'],
                'cardDescription' => "Терминал: подключения и ключи.\n\nЗаметка: [[SSH]] · API `/api/ssh/`",
                'body' => <<<'MD'
# SSH

Claimant `ssh` · `ROLE_SSH` · `server/src/Ssh/` · app `ssh`

## Назначение

Сохранённые подключения и терминал. Секрет шифруется на сервере. Шлюз получает параметры только по билету.

## Приложения

`ssh` · рядом SFTP `sftp`

Документы: `docs/ssh/README.md`, `docs/ssh/TZ.md`, `docs/ssh/API.md` · см. также [[Ops]], [[RDP]]

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Ops',
                'notePath' => 'Notes/Apps/Ops.md',
                'labels' => ['ops'],
                'cardDescription' => "Docker, VNC, SQL, туннель.\n\nЗаметка: [[Ops]] · API `/api/ops/`",
                'body' => <<<'MD'
# Ops

`server/src/Ops/` · apps `docker`, `vnc`, `db`, `tunnel` · UI `features/ops`

## Назначение

Сохранённые ссылки (`OpsLink`) по `kind`: docker / vnc / db / tunnel. SSRF режет `PublicHost`.

Документы: `docs/ops/README.md`, `TZ.md`, `API.md`

← [[Home]] · [[SSH]] · [[RDP]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'RDP',
                'notePath' => 'Notes/Apps/Rdp.md',
                'labels' => ['rdp'],
                'cardDescription' => "Windows desktop через guacd.\n\nЗаметка: [[RDP]] · API `/api/rdp/`",
                'body' => <<<'MD'
# RDP

Claimant `rdp` · `ROLE_RDP` · `server/src/Rdp/` · apps `rdp`, `rdp-networks` · `rdp-gateway` + guacd

## Назначение

Подключения RDP, сети CIDR для LAN, билет шлюза 30 с. Пароль только в `redeem`.

Документы: `docs/rdp/README.md`, `TZ.md`, `API.md`

← [[Home]] · [[SSH]] · [[Ops]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Samba',
                'notePath' => 'Notes/Apps/Samba.md',
                'labels' => ['samba'],
                'cardDescription' => "AD DC, агент, снимок домена, шары, импорт из Main.\n\nЗаметка: [[Samba]] · API `/api/samba/`",
                'body' => <<<'MD'
# Samba

Claimant `samba` · `ROLE_SAMBA` · `server/src/Samba/` · app `samba-servers` · агент `server/agent`

## Назначение

Карточки DC, адрес и токен агента, снимок каталога, шары и импорт отмеченных пользователей, групп и подразделений Main. CA: `SAMBA_AGENT_CA_FILE`. Nginx: `docs/samba/nginx.md`.

Документы: `docs/samba/README.md`, `TZ.md`, `API.md`

← [[Home]] · [[Main]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Inbox',
                'notePath' => 'Notes/Apps/Inbox.md',
                'labels' => ['inbox'],
                'cardDescription' => "Внутренние сообщения User→User.\n\nЗаметка: [[Inbox]] · API `/api/inbox/`",
                'body' => <<<'MD'
# Inbox

Claimant `inbox` · `ROLE_INBOX` · `server/src/Inbox/` · apps `inbox`, `inbox-message`

## Назначение

Мини-почта внутри XOS (не IMAP). Список входящих/исходящих, карточка сообщения.

## Приложения

| ID | Тип |
|----|-----|
| `inbox` | regular |
| `inbox-message` | sub-app |

Документы: `docs/inbox/README.md` · бэклог IMAP: [[AppIdeas]]

← [[Home]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'Habits',
                'notePath' => 'Notes/Apps/Habits.md',
                'labels' => ['todo'],
                'cardDescription' => "Трекер привычек на Todo.\n\nЗаметка: [[Habits]] · см. [[Todo]]",
                'body' => <<<'MD'
# Habits

App `habits` · UI поверх [[Todo]] API (отдельного backend-модуля нет).

## Назначение

Ежедневные/повторяющиеся привычки. v1 без сущности `habit_log`.

## Приложения

`habits`

Документы: `docs/habits/README.md`

← [[Home]] · [[Todo]] · [[AppsCatalog]]
MD,
            ],
            [
                'title' => 'IBlock',
                'notePath' => 'Notes/Apps/IBlock.md',
                'labels' => ['iblock'],
                'cardDescription' => "Инфоблоки Bitrix-like: API, managers, desktop apps.\n\nHub: [[IBlock]] · Fields/API/Sections/Properties/Frontend\n\ndocs/iblock/README.md",
                'body' => <<<'MD'
# IBlock

Claimant `iblock` · `ROLE_IBLOCK` · `server/src/IBlock/` · `client/src/features/iblock/` · apps `iblock-*`

Ориентиры Bitrix: [поля таблиц](https://dev.1c-bitrix.ru/api_help/iblock/fields.php), [D7 API](https://dev.1c-bitrix.ru/api_help/iblock/iblock_d7.php).

## Назначение

Универсальные инфоблоки: Type → Block → Section / Element / Property → PROPERTY_VALUES. Сервер переиспользуемый (managers без UI).

Consumers: [[Content]].

## Карта заметок

- [[IBlock Fields]] — Bitrix → XOS поля и unique
- [[IBlock API]] — REST + list filters
- [[IBlock Sections]] — M:N, `section_mode`, `element_filter`
- [[IBlock Properties]] — S/N/F/L/E/G
- [[IBlock Frontend]] — desktop apps и фильтры списков

## Быстрый старт

```bash
php bin/console doctrine:migrations:migrate
php bin/console main:claimant:sync
# демо PKB+Board:
php bin/console xos:seed-project --force
```

Prefix API: `/api/iblock/`.

## Документы в репо

`docs/iblock/README.md` · `TZ.md` · `docs/README.md`

## Вне scope (как в Bitrix, но не в XOS)

Facet `PROPERTY_INDEX`, LEFT/RIGHT_MARGIN, RSS, workflow, права раздела, полный SECTION_CHOOSER.

← [[Home]] · [[Architecture]] · [[AppsCatalog]] · [[Changelog]] · [[Content]]
MD,
            ],
        ];
    }

    /** @return array<string, string> */
    private function vaultNotes(): array
    {
        $notes = [
            'Notes/Home.md' => <<<'MD'
# XOS

Рабочий стол в браузере: окна, меню «Пуск», API.

## Стек

- Backend: Symfony 7, Doctrine, MySQL — `server/`
- Frontend: React 19, Vite, Mantine, Zustand, TanStack Query — `client/`
- Auth: access в памяти, refresh в HttpOnly-cookie, claimants / scopes (`setting.json`, `ProtectedAppModules`)

## Карта модулей

- [[Main]] — администрирование (+ audit)
- [[Device]] — учёт оборудования
- [[Explorer]] — файлы и viewers
- [[SchoolTask]] — расписание
- [[IncCom]] — финансы
- [[Calendar]] — календарь
- [[Todo]] — списки / due / Board-link
- [[Board]] — канбан
- [[PKB]] — база знаний
- [[System]] — settings, shell, games, widgets, PWA
- [[IBlock]] — инфоблоки (API + apps)
- [[Content]] — IBlock consumers (notes…recipes)
- [[TeamStorm]] — TeamStorm proxy
- [[GitHub]] — Issues
- [[Inbox]] — внутренние сообщения
- [[SSH]] — терминал
- [[Ops]] — Docker, VNC, SQL, туннель
- [[RDP]] — удалённый Windows
- [[Samba]] — контроллер домена и агент
- [[Habits]] — привычки (на Todo)

## Обзорные заметки

- [[Architecture]] — слои monorepo
- [[AppsCatalog]] — реестр всех приложений
- [[AppIdeas]] — открытый бэклог
- [[Changelog]] — журнал сдач

## Документы в репозитории

Полные README, ТЗ и API: `Notes/Docs/` и `Notes/Apps/<модуль>/`. Идеи: [[AppIdeas]] · улучшения: Notes/Improvements.md

Seed: `php bin/console xos:seed-project [--login=] [--force]`
MD,
            'Notes/Changelog.md' => <<<'MD'
# Changelog

Краткий журнал сдач в демо Board↔PKB. Полные ТЗ — в `docs/`.

## Волна 1 — IncCom + DX (DONE)

### IncCom: позиции из чека

- Парсинг FNS JSON → `TransactionItem`; `fill_items` / `apply-items`
- At rest: `INCCOM_FNS_SECRET` → AES-256-GCM (`enc:v1:`)

### Board ↔ PKB DX

- `pkb_vault_id` / `pkb_note_path`; `GET /api/board/cards/linked`; deep-link

См. [[IncCom]], [[Board]], [[PKB]].

## IBlock — developer docs (DONE)

Vault: [[IBlock]] + Fields/API/Sections/Properties/Frontend. Обзор: `docs/iblock/README.md`.

## Волна 2 — SchoolTask Critical + Explorer dirty-close (DONE)

SchoolTask B1–B3/F1–F3; Explorer dirty-close + taskbar `getWindowApi().close()`.

См. [[SchoolTask]], [[Explorer]].

## Волна 3 — Board polling + search (partial)

Polling `…/changes` + `/api/board/search` — **DONE**.

## W3b + Platform+ (DONE)

- [[Board]]: SSE `/boards/{id}/events` + optional Mercure (`MERCURE_URL`+`MERCURE_JWT_SECRET`, `/realtime`) + conflict UI
- [[PKB]]: FULLTEXT; encrypt_at_rest; plugins; ZIP export; `remote_sync_url` + POST `/remote-sync`
- Multi-OU: Main users/groups. Список устройств подразделение не фильтрует
- PWA: NetworkFirst GET `/api/*` + offline banner + write outbox

Остаток: Board email/Trello; PKB co-edit; IMAP/Open Banking — [[AppIdeas]]

## Content + bridges + platform (DONE)

- [[Content]]: articles, FAQ, gallery, events, contacts, services, ideas, notebooks (+ notes/recipes)
- Bridges: [[Todo]]↔[[Board]] (`board_card_id`); due-notify; Device↔[[IncCom]] (`deviceId`)
- Platform: PWA shell; `shell-settings`; `main-audit`; OU list filter
- [[Explorer]] viewers; [[System]] games/widgets

См. [[AppsCatalog]], `docs/README.md`.

## Apps wave (DONE)

[[SchoolTask]] homeworks + parent share · [[Content]] leads · [[GitHub]] · [[Habits]] · [[Inbox]] · IncCom bank UI · tags/favorites.

## Сессия, SSH, рецепты (DONE)

- Refresh в HttpOnly-cookie, access только в памяти. После перезагрузки сессия поднимается сама.
- [[SSH]]: шлюз по билету или поток PHP.
- Рецепты: ингредиент `INGREDIENTS` — название, количество, единица.

## Далее

- IMAP / Open Banking; Board email/Trello — [[AppIdeas]]

## Чеки и счёт по умолчанию

- [[IncCom]]: телефон и SMS (`kkt.nalog`), не OpenAPI и не `proverkacheka`. Окно `inccom-qr`. Сумма ручная, товары из номенклатуры или при сохранении. JSON чека — кнопка и всплывающее окно.
- Счёт по умолчанию: `inccom.defaultAccountId` в user-data. Кнопка «Добавить чек» на окне счетов не блокирует смену счёта.

← [[Home]] · [[AppsCatalog]] · [[AppIdeas]]
MD,
            'Notes/AppIdeas.md' => <<<'MD'
# App Ideas

Открытый бэклог. Не ТЗ. Каталог сделанного: [[AppsCatalog]] · `docs/README.md`.

Полный текст в репо: `docs/APP_IDEAS.md`.

## Бэклог

| Идея | Заметки |
|------|---------|
| IMAP/SMTP inbox | поверх [[Inbox]] |
| Open Banking / CSV | импорт в [[IncCom]] |
| Plugin marketplace | каталог плагинов [[PKB]] |
| Co-editing PKB | совместное редактирование |
| Trello import | импорт в [[Board]] |
| Board email notify | уведомления по карточкам |

## Уже сделано

Homework + parent share · IncCom bank UI · CRM leads · [[GitHub]] · [[Habits]] · [[Inbox]] · tags/favorites · Board SSE/Mercure · PKB encrypt/plugins/ZIP/remote sync · Multi-OU · PWA outbox.

```bash
php bin/console xos:seed-project
```

← [[Home]] · [[AppsCatalog]] · [[Changelog]]
MD,
            'Notes/Architecture.md' => <<<'MD'
# Architecture

Монорепозиторий: Symfony 7 (API) + React 19 (desktop-shell).

## Слои backend (`server/src/`)

| Модуль | Путь | Назначение |
|--------|------|------------|
| App | `App/` | Kernel, JWT, HTTP-утилиты |
| Main | `Main/` | Пользователи, OU, claimants, audit |
| Device | `Device/` | Оборудование |
| IBlock | `IBlock/` | Инфоблоки |
| IncCom | `IncCom/` | Доходы/расходы |
| SchoolTask | `SchoolTask/` | Расписание |
| Explorer | `Explorer/` | Файлы |
| Calendar | `Calendar/` | Календари |
| Todo | `Todo/` | Списки |
| Board | `Board/` | Kanban |
| Pkb | `Pkb/` | Vaults |
| Ts | `Ts/` | TeamStorm proxy |
| Github | `Github/` | Issues proxy |
| Inbox | `Inbox/` | Внутренние сообщения |
| Ssh | `Ssh/` | Терминал |

## Клиент

- `client/src/apps/*` — манифесты окон (120+)
- `client/src/features/*` — доменная логика (`iblock-content`, `github`, `inbox`, …)
- `client/src/core/*` — auth, API, offline outbox, window manager, theme

## Безопасность API

- Вход: `/api/login`. Refresh в cookie, access в JSON. Выход: `GET /api/logout`
- `#[Access]` + scopes; загрузки через `UploadPathResolver`
- Защищённые модули: `ProtectedAppModules`

## Пагинация и ошибки

- Legacy: `limit` / `offset` + `Content-Range`
- 400: `{ message, violations }`

Связано: [[Home]], [[AppsCatalog]], [[Board]], [[PKB]], [[Content]]

См. также `docs/README.md`, `docs/README.md`
MD,
            'Notes/AppsCatalog.md' => <<<'MD'
# Apps Catalog

Реестр приложений XOS (см. `docs/README.md`). Источник правды по app id: `client/src/apps/*/index.ts`.

## Как устроены приложения

| Слой | Путь |
|------|------|
| Манифест | `client/src/apps/<id>/index.ts` |
| UI | `client/src/apps/<id>/*.tsx` |
| Фичи | `client/src/features/<domain>/` |
| API client | `client/src/core/api/endpoints/*Api.ts` |
| Backend | `server/src/<Module>/` |

Типы: **regular** · **sub-app** · **picker** · **utility**.

## Домены

| Домен | Claimant | Apps (id) |
|-------|----------|-----------|
| System | — | settings, shell-settings, browser, sticky-note, demo-calculator |
| Виджеты | — | widget-clock, widget-weather, widget-reminders, widget-upcoming, widget-today, widget-school, widget-external, widget-explorer |
| Игры | — | chess, solitaire, minesweeper, game-2048, sudoku, memory, snake, tic-tac-toe |
| Main | main | main-users, main-user, main-groups, main-group, main-ous, main-ou, main-claimants, main-claimant, main-audit |
| Device | device | device-devices, device-device, device-sub-devices, device-sub-device, device-types, device-type, device-properties, device-property, device-components, device-component, device-softwares, device-software, device-software-types, device-software-type, device-licenses, device-license, device-license-key |
| Explorer | explorer | explorer, explorer-open-picker, explorer-save-picker, explorer-notepad, explorer-markdown-viewer, explorer-code-viewer, explorer-pdf-viewer, explorer-office-viewer, explorer-diff, explorer-map-viewer, explorer-image-viewer, explorer-archiver, explorer-video-player, explorer-audio-player |
| SchoolTask | schooltask | schooltask-subjects, schooltask-subject, schooltask-classes, schooltask-class, schooltask-calendars, schooltask-calendar, schooltask-calendar-editor, schooltask-calendar-teacher, schooltask-homeworks |
| IncCom | inccom | inccom, inccom-qr |
| Calendar | calendar | calendar |
| Todo | todo | todo (окно «Заметки», модуль не в ProtectedAppModules) |
| Habits | — | habits |
| Board | board | board |
| PKB | pkb | pkb |
| TeamStorm | ts | teamstorm |
| GitHub | github | github |
| Inbox | inbox | inbox, inbox-message |
| SSH | ssh | ssh, sftp |
| Ops | ops | docker, vnc, db, tunnel |
| RDP | rdp | rdp, rdp-networks |
| Samba | samba | samba-servers |
| IBlock | iblock | iblock-types, iblock-type, iblock-blocks, iblock-block, iblock-sections, iblock-section, iblock-elements, iblock-element, iblock-properties, iblock-property |
| Content | iblock / recipe | notes, note, notebooks, articles, article, faqs, faq, galleries, gallery, announcements, announcement, contacts, contact, services, service, ideas, idea, leads, lead, recipes, recipe, recipe-categories |

## Модули в vault

[[Main]] · [[Device]] · [[Explorer]] · [[SchoolTask]] · [[IncCom]] · [[Calendar]] · [[Todo]] · [[Habits]] · [[Board]] · [[PKB]] · [[System]] · [[IBlock]] · [[Content]] · [[TeamStorm]] · [[GitHub]] · [[Inbox]] · [[SSH]] · [[Ops]] · [[RDP]] · [[Samba]]

Полный каталог: `docs/README.md` · идеи: [[AppIdeas]]

← [[Home]] · [[Architecture]] · [[Changelog]]
MD,
            'Notes/Apps/IBlock/Fields.md' => <<<'MD'
# IBlock Fields

Соответствие [Bitrix fields](https://dev.1c-bitrix.ru/api_help/iblock/fields.php) → XOS.

## Таблицы

| Bitrix | XOS | Unique / ключ |
|--------|-----|----------------|
| `b_iblock_type` | `iblock_type` | `code` global |
| `b_iblock` | `iblock_block` | `(type_id, code)` |
| `b_iblock_section` | `iblock_section` | `(block_id, code)` |
| `b_iblock_element` | `iblock_element` | `(block_id, code)` |
| `b_iblock_section_element` | `iblock_section_element` | `(section_id, element_id, additional_property_id)` |
| `b_iblock_property` | `iblock_property` | `(block_id, code)` — только Block |
| `b_iblock_property_enum` | `iblock_property_enum` | `(property_id, code)` |
| значения | `iblock_element_property` (+ enum M2M) | typed S/N/F/L/E/G |
| `b_iblock_section_property` | `iblock_section_property` | `(section_id, property_id)` |

## Поля элемента (часто используемые)

| Bitrix | XOS |
|--------|-----|
| `ID` | `id` |
| `IBLOCK_ID` | `block_id` |
| `IBLOCK_SECTION_ID` | `section_id` (primary) |
| `IBLOCK_SECTION` | `section_ids[]` |
| `NAME` / `CODE` / `ACTIVE` / `SORT` | одноименные |
| `PREVIEW_TEXT` / `DETAIL_TEXT` | `preview_text` / `detail_text` |
| `PROPERTY_*` | `PROPERTY_VALUES` + фильтр `PROPERTY_{CODE}` |

## Block extras

- `sections`, `property` — флаги возможностей
- `section_mode` — `bind` \| `tree` \| `filter` \| `bind_filter`

Обзор: `docs/iblock/README.md`

← [[IBlock]] · [[IBlock Sections]] · [[IBlock Properties]]
MD,
            'Notes/Apps/IBlock/API.md' => <<<'MD'
# IBlock API

Prefix `/api/iblock/`. JWT + `#[Access('iblock.*')]`.

Стиль managers как Bitrix D7: `getById` / `getList` / `add` / `update` / `delete`.

## Ресурсы

| Path | Claimant | Особое |
|------|----------|--------|
| `/type` | `iblock.type` | CRUD |
| `/block` | `iblock.block` | `section_mode`, filter `type_id` |
| `/section` | `iblock.section` | `GET /{id}/filter`, `POST /{id}/elements` |
| `/section-property` | `iblock.section` | smart filter |
| `/element` | `iblock.element` | `PROPERTY_VALUES`, `section_ids` |
| `/property` | `iblock.property` | `field_type`, `link_iblock_id` |
| `/property-enum` | `iblock.property` | |

## List

```json
{
  "t": "list",
  "limit": 50,
  "offset": 1,
  "sortBy": [{ "key": "sort", "order": "ASC" }],
  "filters": { "block_id": 1, "PROPERTY_COLOR": "blue" }
}
```

`t: "select"` → `[{value,label}]`. Ответ + `Content-Range`.

## Element write

```json
{
  "code": "item_1",
  "name": "Item",
  "block_id": 1,
  "section_ids": [10, 11],
  "PROPERTY_VALUES": { "COLOR": "RED", "DOC": 42 }
}
```

Алиасы: `properties`; разделы: `sections` / `IBLOCK_SECTION`.

Детали: `docs/iblock/API.md`

← [[IBlock]] · [[IBlock Properties]] · [[IBlock Sections]]
MD,
            'Notes/Apps/IBlock/Sections.md' => <<<'MD'
# IBlock Sections

Аналог Bitrix `b_iblock_section` + `b_iblock_section_element`.

## M:N

Таблица `iblock_section_element`: `section_id`, `element_id`, `additional_property_id` (0 = обычная).

- `Element.section_id` — основной раздел
- `section_ids` — все обычные привязки; sync через `SectionElementManager`

## section_mode (на Block)

| Режим | Список по `section_id` |
|-------|------------------------|
| `bind` | только binds раздела |
| `tree` | binds раздела + потомков |
| `filter` | inherited `element_filter` |
| `bind_filter` | tree ∪ filter |

## element_filter

JSON на Section. Наследование **root → leaf**, при конфликте ключа побеждает дочерний.

В detail API: `element_filter` + `inherited_element_filter`.

`POST /api/iblock/section/{id}/elements` — list с учётом mode.

`GET …/section/{id}/filter` — smart UI (section-property), без смены семантики.

Код: `SectionElementManager`, `ElementManager::applySectionModeConstraint`.

← [[IBlock]] · [[IBlock Fields]] · [[IBlock API]]
MD,
            'Notes/Apps/IBlock/Properties.md' => <<<'MD'
# IBlock Properties

Property принадлежит **Block** (`block_id` required). Связи с Type нет.

## field_type

| Код | Хранение | Заметки |
|-----|----------|---------|
| `S` | `value` / `value_s` | строка |
| `N` | `value_n` | число |
| `F` | `value_file_id` | upload `POST /api/main/file/upload` `module=iblock` |
| `L` | M2M `valueL` | enums `/property-enum` |
| `E` | `value_element_id` | **`link_iblock_id`** |
| `G` | `value_section_id` | **`link_iblock_id`** |
| `P` | дочерние свойства, `group_index` | прототип: поля `S/N/F/L/E/G`. `required` — заполнены все поля каждого кортежа. Рецепт: `INGREDIENTS` → `NAME`, `QTY`, `UNIT` |

`multiple`: L — несколько enum в одной строке; иначе несколько строк значений. У прототипа — несколько кортежей.

## PROPERTY_VALUES

На create/update элемента: map `CODE → value|value[]`.  
Прототип: объект `{ FIELD: value }` или массив объектов, если `multiple`.  
Фильтр списка: `PROPERTY_{CODE}` (eq; `%` → LIKE). Поля внутри прототипа в фильтр не входят.

Section-property (`iblock_section_property`) — настройки smart filter UI, не значения.

← [[IBlock]] · [[IBlock API]] · [[IBlock Frontend]]
MD,
            'Notes/Apps/IBlock/Frontend.md' => <<<'MD'
# IBlock Frontend

Start Menu «Инфоблоки» (`requiredRole: iblock`).

| List | Detail |
|------|--------|
| `iblock-types` | `iblock-type` |
| `iblock-blocks` | `iblock-block` (`section_mode`) |
| `iblock-sections` | `iblock-section` (`element_filter` + smart filter) |
| `iblock-elements` | `iblock-element` (MultiSelect разделов, PROPERTY_VALUES) |
| `iblock-properties` | `iblock-property` (+ enums) |

## Фильтры списков

Хук `useIblockTypeBlockFilter`:

- блоки — Select **тип** → `filters.type_id`
- элементы / разделы / свойства — **тип → инфоблок** → `filters.block_id`
- clearable; launch `blockId` подставляется

Детальные фильтры (раздел, свойства…) — в task-specific apps, не в общих списках.

Клиент: `iblockApi.ts`, `iblockAccess.ts`.

← [[IBlock]] · [[AppsCatalog]]
MD,
        ];

        foreach ($this->moduleCatalog() as $mod) {
            $notes[$mod['notePath']] = $mod['body'];
        }

        foreach ($this->repoDocumentationNotes() as $path => $content) {
            $notes[$path] = $content;
        }

        return $notes;
    }
}
