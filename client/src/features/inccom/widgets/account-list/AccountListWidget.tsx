import {
	useAccountDelete,
	useAccountsQuery,
	useEnumsIcons,
	useEnumsTypeAccount,
	type IAccount,
} from '@inccom/entities/account';
import { userDataApi } from '@/core/api/endpoints/userData';
import {
	DEFAULT_ACCOUNT_CODE,
	parseDefaultAccountId,
	readDefaultAccountId,
} from '@inccom/shared/lib/default-account';
import { invalidateDefaultAccountId } from '@inccom/shared/lib/use-default-account-id';
import { transactionNewUrl, transferNewUrl } from '@inccom/shared/lib/transaction-url';
import classes from '@inccom/shared/ui/light-card.module.css';
import { formatBalance } from '@inccom/shared/utils/number-format';
import {
	ActionIcon,
	Group,
	Loader,
	Menu,
	Stack,
	Text,
	ThemeIcon,
	Tooltip,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { useEffect, useState } from 'react';
import {
	TbCards,
	TbCircle,
	TbDots,
	TbPlus,
	TbSettings,
	TbStar,
	TbStarFilled,
} from 'react-icons/tb';
import { Link, useNavigate } from 'react-router-dom';

const TYPE_ORDER = ['cash', 'debit', 'credit', 'saving', 'deposit', 'other'];

function formatAccountTitle(account: IAccount): string {
	if (account.isMaster === false && account.owner) {
		return `${account.label} · ${account.owner}`;
	}
	return account.label;
}

function resolveAccountIcon(icon: unknown) {
	if (typeof icon === 'function') {
		return icon as typeof TbCircle;
	}
	return TbCards;
}

function AccountCard({
	account,
	typeLabel,
	Icon,
	isDefault,
	onMakeDefault,
	onDelete,
}: {
	account: IAccount;
	typeLabel: string;
	Icon: typeof TbCards;
	isDefault: boolean;
	onMakeDefault: (account: IAccount) => void;
	onDelete: (account: IAccount) => void;
}) {
	const navigate = useNavigate();
	const journalTo = `/journal?account=${account.id}`;

	return (
		<Group
			className={`${classes.card} ${isDefault ? classes.cardDefault : ''}`}
			justify="space-between"
			wrap="wrap"
			gap="xs"
			px="sm"
			py={10}
			role="link"
			tabIndex={0}
			style={{ cursor: 'pointer' }}
			onClick={() => navigate(journalTo)}
			onKeyDown={(event) => {
				if (event.key === 'Enter' || event.key === ' ') {
					event.preventDefault();
					navigate(journalTo);
				}
			}}
		>
			<Group
				gap="sm"
				wrap="nowrap"
				justify="space-between"
				style={{ flex: '1 1 220px', minWidth: 0 }}
			>
				<Group gap="sm" wrap="nowrap" style={{ minWidth: 0 }}>
					<ThemeIcon
						size={36}
						radius="xl"
						variant="filled"
						style={{ background: account.color || '#868e96' }}
					>
						<Icon size={18} color="#fff" />
					</ThemeIcon>
					<Stack gap={2} style={{ minWidth: 0 }}>
						<Text fw={500} size="sm" lineClamp={1}>
							{formatAccountTitle(account)}
						</Text>
						<Text size="xs" c="dimmed" lineClamp={1}>
							{typeLabel}
						</Text>
						{isDefault ? (
							<Text size="xs" c="blue">
								По умолчанию
							</Text>
						) : null}
					</Stack>
				</Group>
				<Text fw={600} size="sm" style={{ flexShrink: 0, whiteSpace: 'nowrap' }}>
					{formatBalance(account.balance)}
					{account.currency ? ` ${account.currency}` : ''}
				</Text>
			</Group>
			<Group
				gap={4}
				wrap="nowrap"
				ml="auto"
				onClick={(event) => event.stopPropagation()}
				onKeyDown={(event) => event.stopPropagation()}
			>
				<Tooltip label="Новый расход">
					<ActionIcon
						component={Link}
						to={transactionNewUrl('expense', account.id)}
						variant="light"
						color="blue"
						size="md"
						aria-label={`Новый расход по счёту «${account.label}»`}
						onClick={(event) => event.stopPropagation()}
					>
						<TbPlus size={16} />
					</ActionIcon>
				</Tooltip>
				<Tooltip label="Настройки и участники">
					<ActionIcon
						component={Link}
						to={`/accounts/${account.id}`}
						variant="subtle"
						color="gray"
						size="md"
						aria-label={`Настройки и участники счёта «${account.label}»`}
						onClick={(event) => event.stopPropagation()}
					>
						<TbSettings size={16} />
					</ActionIcon>
				</Tooltip>
				<ActionIcon
					variant={isDefault ? 'light' : 'subtle'}
					color={isDefault ? 'yellow' : 'gray'}
					aria-label={
						isDefault
							? `Счёт «${account.label}» выбран по умолчанию`
							: `Сделать счёт «${account.label}» счётом по умолчанию`
					}
					onClick={(event) => {
						event.preventDefault();
						event.stopPropagation();
						onMakeDefault(account);
					}}
				>
					{isDefault ? <TbStarFilled /> : <TbStar />}
				</ActionIcon>
				<Menu withinPortal position="bottom-end" shadow="sm">
					<Menu.Target>
						<ActionIcon
							variant="subtle"
							color="gray"
							aria-label={`Действия со счётом «${account.label}»`}
							onClick={(event) => event.stopPropagation()}
						>
							<TbDots />
						</ActionIcon>
					</Menu.Target>
					<Menu.Dropdown>
						<Menu.Item
							component={Link}
							to={transactionNewUrl('income', account.id)}
							onClick={(event) => event.stopPropagation()}
						>
							Доход
						</Menu.Item>
						<Menu.Item
							component={Link}
							to={transferNewUrl(account.id)}
							onClick={(event) => event.stopPropagation()}
						>
							Перевод
						</Menu.Item>
						<Menu.Item
							component={Link}
							to={`/dictionaries/categories/${account.id}`}
							onClick={(event) => event.stopPropagation()}
						>
							Статьи
						</Menu.Item>
						{account.isMaster === true ? (
							<Menu.Item
								c="red"
								onClick={(event) => {
									event.stopPropagation();
									onDelete(account);
								}}
							>
								Удалить
							</Menu.Item>
						) : null}
					</Menu.Dropdown>
				</Menu>
			</Group>
		</Group>
	);
}

export function AccountListWidget() {
	const { data, isLoading } = useAccountsQuery();
	const deleteMutation = useAccountDelete();
	const types = useEnumsTypeAccount();
	const icons = useEnumsIcons();
	const accounts = data?.items ?? [];
	const [defaultId, setDefaultId] = useState<number | undefined>();

	useEffect(() => {
		void readDefaultAccountId().then((id) => {
			setDefaultId(id);
		});
	}, []);

	function makeDefault(account: IAccount) {
		setDefaultId(account.id);
		void userDataApi
			.upsert({
				code: DEFAULT_ACCOUNT_CODE,
				value: account.id,
			})
			.then(() => invalidateDefaultAccountId());
	}

	function handleDelete(account: IAccount) {
		modals.openConfirmModal({
			title: `Удалить счёт «${account.label}»?`,
			children: (
				<Text size="sm">
					Счёт с операциями удалить нельзя. Операции при этом не удаляются сами.
				</Text>
			),
			labels: { confirm: 'Удалить', cancel: 'Отмена' },
			confirmProps: { color: 'red' },
			onConfirm: () => {
				void deleteMutation.mutateAsync(account.id).then(() => {
					if (defaultId === account.id) {
						setDefaultId(undefined);
						void userDataApi
							.upsert({
								code: DEFAULT_ACCOUNT_CODE,
								value: null,
							})
							.then(() => invalidateDefaultAccountId());
					}
				});
			},
		});
	}

	if (isLoading) {
		return <Loader />;
	}

	const groups = new Map<string, IAccount[]>();
	for (const account of accounts) {
		const key = TYPE_ORDER.includes(account.type) ? account.type : 'other';
		const list = groups.get(key) ?? [];
		list.push(account);
		groups.set(key, list);
	}

	return (
		<Stack gap="md" maw={720}>
			{TYPE_ORDER.map((type) => {
				const rows = groups.get(type);
				if (!rows?.length) {
					return null;
				}
				return (
					<Stack key={type} gap={8}>
						<Text size="xs" c="dimmed">
							{types.findLabelByCode(type)}
						</Text>
						{rows.map((account) => (
							<AccountCard
								key={account.id}
								account={account}
								typeLabel={types.findLabelByCode(account.type)}
								Icon={resolveAccountIcon(icons.findByCode(account.icon || ''))}
								isDefault={defaultId === account.id}
								onMakeDefault={makeDefault}
								onDelete={handleDelete}
							/>
						))}
					</Stack>
				);
			})}
			{accounts.length === 0 ? (
				<Text c="dimmed" size="sm" component={Link} to="/accounts/new">
					Создайте первый счёт
				</Text>
			) : null}
			<Link to="/accounts/new" style={{ color: 'inherit', textDecoration: 'none' }}>
				<Group className={classes.card} gap="sm" px="sm" py={10}>
					<ThemeIcon size={36} radius="xl" variant="light" color="gray">
						<TbPlus size={18} />
					</ThemeIcon>
					<Text size="sm" fw={500}>
						Новый счёт
					</Text>
				</Group>
			</Link>
		</Stack>
	);
}
