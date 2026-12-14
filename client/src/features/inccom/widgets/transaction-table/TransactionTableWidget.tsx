import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import {
	requestTransactionList,
	useTransactionDelete,
	type ITransaction,
	type ITransactionFilters,
	type ITransactionItem,
} from '@inccom/entities/transaction';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { useTransferDelete } from '@inccom/entities/transfer';
import { useStoreUserProfile } from '@inccom/entities/user';
import { AccountColorDot } from '@inccom/shared/lib/format-account-select-label';
import {
	formatTransferActionLabel,
	formatTransferCounterpartyLine,
} from '@inccom/shared/lib/format-transfer-counterparty';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { formatBalance } from '@inccom/shared/utils/number-format';
import {
	ActionIcon,
	Anchor,
	Badge,
	Box,
	Center,
	Collapse,
	Button,
	Group,
	Loader,
	Paper,
	Stack,
	Text,
	ThemeIcon,
	UnstyledButton,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { useQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { TbTrash } from 'react-icons/tb';
import { Link, useNavigate } from 'react-router-dom';

interface TransactionTableWidgetProps {
	accountId?: number;
	filters?: Omit<ITransactionFilters, 'accountId'>;
	view?: 'goods' | 'categories';
	hasFilters?: boolean;
	onReset?: () => void;
}

interface JournalAccount {
	label: string;
	color?: string;
	currency: string | null;
}

type AmountSign = 'minus' | 'plus' | 'none';

type JournalEntry =
	| { kind: 'transaction'; transaction: ITransaction }
	| { kind: 'transfer-pair'; outgoing: ITransaction; incoming: ITransaction };

interface TransactionDayGroup {
	key: string;
	label: string;
	entries: JournalEntry[];
}

function isExpenseType(type: ITransaction['type']): boolean {
	return type === 'expense';
}

function operationKindLabel(type: ITransaction['type']): string {
	return type === 'income' ? 'Доход' : 'Расход';
}

function getTransactionEditPath(transaction: ITransaction): string {
	if (transaction.transferId) {
		return `/transfers/${transaction.transferId}/edit`;
	}
	return `/transactions/${transaction.id}/edit`;
}

function normalizeCurrency(value: string | null | undefined): string | null {
	const code = value?.trim().toUpperCase() ?? '';
	return code === '' ? null : code;
}

function resolveAccountCurrency(
	accountsById: Map<number, JournalAccount>,
	accountId: number,
): string | null {
	return normalizeCurrency(accountsById.get(accountId)?.currency);
}

function formatTransferAmount(
	formatted: string,
	sign: AmountSign,
	fromCurrency: string | null,
	toCurrency: string | null,
): string {
	const signed =
		sign === 'minus' ? `−${formatted}` : sign === 'plus' ? `+${formatted}` : formatted;
	if (fromCurrency && toCurrency && fromCurrency !== toCurrency) {
		return `${signed} ${fromCurrency} · ${toCurrency}`;
	}
	const single = fromCurrency ?? toCurrency;
	return single ? `${signed} ${single}` : signed;
}

function formatTransactionAmount(
	transaction: ITransaction,
	accountsById: Map<number, JournalAccount>,
): string {
	const formatted = formatBalance(transaction.amount);
	if (transaction.transferId === null) {
		return isExpenseType(transaction.type) ? `−${formatted}` : formatted;
	}
	const own = resolveAccountCurrency(accountsById, transaction.accountId);
	return formatTransferAmount(
		formatted,
		transaction.type === 'expense' ? 'minus' : 'plus',
		transaction.type === 'expense' ? own : null,
		transaction.type === 'income' ? own : null,
	);
}

function accountEndpointLabel(
	accountId: number,
	accountsById: Map<number, JournalAccount>,
	fallbackLabel: string | null | undefined,
): string {
	return (
		accountsById.get(accountId)?.label?.trim() ||
		fallbackLabel?.trim() ||
		`Счёт #${accountId}`
	);
}

function itemLabel(item: ITransactionItem): string {
	return item.itemName?.trim() || `Товар #${item.itemId}`;
}

function formatPositionCount(count: number): string {
	const mod10 = count % 10;
	const mod100 = count % 100;
	if (mod10 === 1 && mod100 !== 11) {
		return `${count} позиция`;
	}
	if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
		return `${count} позиции`;
	}
	return `${count} позиций`;
}

function formatItemsSummary(items: ITransactionItem[]): string {
	const head = items.slice(0, 2).map(itemLabel);
	const hidden = items.length - head.length;
	const names = hidden > 0 ? `${head.join(', ')}…` : head.join(', ');
	return `${formatPositionCount(items.length)}: ${names}`;
}

function formatItemLineSum(item: ITransactionItem): string {
	if (item.sum != null && item.sum !== '') {
		return formatBalance(item.sum);
	}
	const quantity = Number(item.quantity);
	const price = Number(item.price);
	const line =
		(Number.isFinite(quantity) ? quantity : 0) * (Number.isFinite(price) ? price : 0);
	return formatBalance(line);
}

function localCalendarDay(value: string | null | undefined): { key: string; label: string } | null {
	if (!value) {
		return null;
	}
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) {
		return null;
	}
	const key = [
		date.getFullYear(),
		String(date.getMonth() + 1).padStart(2, '0'),
		String(date.getDate()).padStart(2, '0'),
	].join('-');
	const label = date.toLocaleDateString('ru-RU', {
		day: 'numeric',
		month: 'long',
		weekday: 'short',
	});
	return { key, label };
}

function collapseSameDayTransfers(items: ITransaction[]): JournalEntry[] {
	const legsByTransfer = new Map<number, ITransaction[]>();
	for (const item of items) {
		if (item.transferId === null) {
			continue;
		}
		const legs = legsByTransfer.get(item.transferId) ?? [];
		legs.push(item);
		legsByTransfer.set(item.transferId, legs);
	}

	const consumed = new Set<number>();
	const entries: JournalEntry[] = [];
	for (const item of items) {
		if (consumed.has(item.id)) {
			continue;
		}
		if (item.transferId === null) {
			entries.push({ kind: 'transaction', transaction: item });
			continue;
		}
		const legs = legsByTransfer.get(item.transferId) ?? [];
		const outgoing = legs.find((leg) => leg.type === 'expense');
		const incoming = legs.find((leg) => leg.type === 'income');
		if (outgoing && incoming && outgoing.id !== incoming.id) {
			entries.push({ kind: 'transfer-pair', outgoing, incoming });
			consumed.add(outgoing.id);
			consumed.add(incoming.id);
			continue;
		}
		entries.push({ kind: 'transaction', transaction: item });
		consumed.add(item.id);
	}
	return entries;
}

function groupTransactionsByLocalDay(
	transactions: ITransaction[],
	collapseTransfers: boolean,
): TransactionDayGroup[] {
	const groups = new Map<string, { key: string; label: string; items: ITransaction[] }>();
	const undated: ITransaction[] = [];
	for (const transaction of transactions) {
		const day = localCalendarDay(transaction.date);
		if (!day) {
			undated.push(transaction);
			continue;
		}
		const group = groups.get(day.key);
		if (group) {
			group.items.push(transaction);
		} else {
			groups.set(day.key, { key: day.key, label: day.label, items: [transaction] });
		}
	}
	const dated = [...groups.values()].sort((left, right) => right.key.localeCompare(left.key));
	for (const group of dated) {
		group.items.sort(
			(left, right) => new Date(right.date).getTime() - new Date(left.date).getTime(),
		);
	}
	const result = dated.map((group) => ({
		key: group.key,
		label: group.label,
		entries: collapseTransfers
			? collapseSameDayTransfers(group.items)
			: group.items.map((transaction) => ({ kind: 'transaction' as const, transaction })),
	}));
	if (undated.length === 0) {
		return result;
	}
	return [
		...result,
		{
			key: 'undated',
			label: 'Без даты',
			entries: collapseTransfers
				? collapseSameDayTransfers(undated)
				: undated.map((transaction) => ({ kind: 'transaction' as const, transaction })),
		},
	];
}

function dayNetAmount(entries: JournalEntry[]): number {
	return entries.reduce((sum, entry) => {
		if (entry.kind === 'transfer-pair') {
			return sum;
		}
		const value = Number(entry.transaction.amount);
		if (!Number.isFinite(value)) {
			return sum;
		}
		return sum + (isExpenseType(entry.transaction.type) ? -Math.abs(value) : Math.abs(value));
	}, 0);
}

function amountTone(type: ITransaction['type'], isTransfer: boolean): string {
	if (isTransfer) {
		return 'var(--mantine-color-gray-7)';
	}
	return isExpenseType(type) ? 'var(--mantine-color-red-7)' : 'var(--mantine-color-teal-7)';
}

function TransactionAmountCell({
	transaction,
	amountText,
}: {
	transaction: ITransaction;
	amountText: string;
}) {
	const [opened, setOpened] = useState(false);
	const showItems =
		isExpenseType(transaction.type) &&
		transaction.transferId === null &&
		transaction.items.length > 0;

	return (
		<Stack gap={4} align="flex-end">
			<Group gap={6} justify="flex-end" wrap="wrap">
				{transaction.has_receipt ? (
					<Badge size="xs" variant="light" color="green">
						Чек
					</Badge>
				) : null}
				<Anchor
					component={Link}
					to={getTransactionEditPath(transaction)}
					fw={600}
					style={{ color: amountTone(transaction.type, transaction.transferId !== null) }}
				>
					{amountText}
				</Anchor>
			</Group>
			{showItems ? (
				<>
					<UnstyledButton type="button" onClick={() => setOpened((value) => !value)}>
						<Text size="xs" c="blue" ta="right">
							{formatItemsSummary(transaction.items)}
							{opened ? ' · свернуть' : ''}
						</Text>
					</UnstyledButton>
					<Collapse expanded={opened}>
						<Stack gap={2}>
							{transaction.items.map((item, index) => (
								<Text key={item.id ?? `${item.itemId}-${index}`} size="xs">
									{itemLabel(item)} · {item.quantity} · {formatBalance(item.price)} ·{' '}
									{formatItemLineSum(item)}
								</Text>
							))}
						</Stack>
					</Collapse>
				</>
			) : null}
		</Stack>
	);
}

function categoryLabelFor(
	transaction: ITransaction,
	categoryMap: Map<number, string>,
): string | null {
	if (transaction.categoryId == null) {
		return null;
	}
	return categoryMap.get(transaction.categoryId) ?? String(transaction.categoryId);
}

function DeleteOperationButton({ onDelete }: { onDelete: () => void }) {
	return (
		<ActionIcon
			variant="subtle"
			color="gray"
			aria-label="Удалить"
			onClick={(event) => {
				event.stopPropagation();
				onDelete();
			}}
		>
			<TbTrash size={16} />
		</ActionIcon>
	);
}

function TransactionJournalRow({
	transaction,
	categoryLabel,
	accountColor,
	accountLabel,
	accountsById,
	currentUserId,
	findTypeLabel,
	view,
	categoryMap,
	onDelete,
}: {
	transaction: ITransaction;
	view: 'goods' | 'categories';
	categoryMap: Map<number, string>;
	categoryLabel: string | null;
	accountColor?: string;
	accountLabel?: string | null;
	accountsById: Map<number, JournalAccount>;
	currentUserId?: number;
	findTypeLabel: (type: string) => string;
	onDelete: () => void;
}) {
	const isTransfer = transaction.transferId !== null;
	const comment = transaction.comment?.trim() ?? '';
	const kindTitle = isTransfer
		? formatTransferActionLabel(transaction.type)
		: operationKindLabel(transaction.type);
	const grouped = view === 'categories'
		? [...new Set(
			(transaction.items ?? []).map((item) => {
				const article = item.categoryId != null ? categoryMap.get(item.categoryId) : undefined;
				return article || item.name;
			}).filter(Boolean),
		)].join(', ')
		: '';
	const title = [grouped || comment || categoryLabel || kindTitle, transaction.sellerName]
		.filter(Boolean)
		.join(' · ');
	const subtitle = [
		comment && categoryLabel ? categoryLabel : null,
		accountLabel ?? null,
		isTransfer
			? formatTransferCounterpartyLine(
					transaction.transferCounterparty,
					currentUserId,
					findTypeLabel,
				)
			: null,
	]
		.filter((part): part is string => Boolean(part))
		.join(' · ');
	const marker = accountColor ?? transaction.transferCounterparty?.accountColor ?? '#adb5bd';

	return (
		<Group justify="space-between" align="center" wrap="nowrap" gap="sm" py={8}>
			<Group gap="sm" wrap="nowrap" align="center" style={{ flex: 1, minWidth: 0 }}>
				<ThemeIcon size={36} radius="xl" variant="filled" style={{ background: marker }}>
					<AccountColorDot color="#fff" size={8} />
				</ThemeIcon>
				<Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
					<Text size="sm" fw={500} lineClamp={1}>
						{title}
					</Text>
					{subtitle ? (
						<Text size="xs" c="dimmed" lineClamp={1}>
							{subtitle}
						</Text>
					) : null}
				</Stack>
			</Group>
			<Group gap={4} wrap="nowrap" align="center">
				<TransactionAmountCell
					transaction={transaction}
					amountText={formatTransactionAmount(transaction, accountsById)}
				/>
				<DeleteOperationButton onDelete={onDelete} />
			</Group>
		</Group>
	);
}

function TransferPairJournalRow({
	outgoing,
	incoming,
	accountsById,
	outgoingCategory,
	incomingCategory,
	onDelete,
}: {
	outgoing: ITransaction;
	incoming: ITransaction;
	accountsById: Map<number, JournalAccount>;
	outgoingCategory: string | null;
	incomingCategory: string | null;
	onDelete: () => void;
}) {
	const fromAccount = accountsById.get(outgoing.accountId);
	const fromLabel = accountEndpointLabel(
		outgoing.accountId,
		accountsById,
		incoming.transferCounterparty?.accountLabel,
	);
	const toLabel = accountEndpointLabel(
		incoming.accountId,
		accountsById,
		outgoing.transferCounterparty?.accountLabel,
	);
	const categoryLine =
		outgoingCategory && incomingCategory && outgoingCategory !== incomingCategory
			? `${outgoingCategory} · ${incomingCategory}`
			: (outgoingCategory ?? incomingCategory);
	const comment = outgoing.comment?.trim() || incoming.comment?.trim() || '';
	const transferId = outgoing.transferId ?? incoming.transferId;

	return (
		<Group justify="space-between" align="center" wrap="nowrap" gap="sm" py={8}>
			<Group gap="sm" wrap="nowrap" align="center" style={{ flex: 1, minWidth: 0 }}>
				<ThemeIcon
					size={36}
					radius="xl"
					variant="filled"
					style={{ background: fromAccount?.color || '#868e96' }}
				>
					<AccountColorDot color="#fff" size={8} />
				</ThemeIcon>
				<Stack gap={0} style={{ flex: 1, minWidth: 0 }}>
					<Text size="sm" fw={500} lineClamp={1}>
						{fromLabel} → {toLabel}
					</Text>
					<Text size="xs" c="dimmed" lineClamp={1}>
						{[categoryLine, comment].filter(Boolean).join(' · ') || 'Перевод'}
					</Text>
				</Stack>
			</Group>
			<Group gap={6} wrap="nowrap" align="center">
				{outgoing.has_receipt || incoming.has_receipt ? (
					<Badge size="xs" variant="light" color="green">
						Чек
					</Badge>
				) : null}
				<Anchor
					component={Link}
					to={transferId ? `/transfers/${transferId}/edit` : getTransactionEditPath(outgoing)}
					fw={600}
					c="gray.7"
				>
					{formatTransferAmount(
						formatBalance(outgoing.amount),
						'none',
						resolveAccountCurrency(accountsById, outgoing.accountId),
						resolveAccountCurrency(accountsById, incoming.accountId),
					)}
				</Anchor>
				<DeleteOperationButton onDelete={onDelete} />
			</Group>
		</Group>
	);
}

export function TransactionTableWidget({
	accountId,
	filters = {},
	view = 'goods',
	hasFilters = false,
	onReset,
}: TransactionTableWidgetProps) {
	const hasAccount = accountId !== undefined && accountId > 0;
	const [pageSize, setPageSize] = useState(50);
	const { data: accountsData, isLoading: accountsLoading } = useAccountsQuery();
	const listParams = {
		...(hasAccount ? { accountId } : {}),
		limit: pageSize,
		offset: 0,
		...filters,
	};
	const result = useQuery({
		queryKey: ['transactions', listParams],
		queryFn: () => requestTransactionList(listParams),
	});

	const deleteTransaction = useTransactionDelete();
	const deleteTransfer = useTransferDelete();
	const { userData } = useStoreUserProfile();
	const accountTypes = useEnumsTypeAccount();
	const { data: categoriesData } = useTransactionCategoriesQuery(
		{ accountId: hasAccount ? accountId : 0, limit: 2000, offset: 0 },
		{ enabled: hasAccount },
	);

	const categoryMap = useMemo(() => {
		const map = new Map<number, string>();
		for (const category of categoriesData?.items ?? []) {
			map.set(category.id, category.label);
		}
		return map;
	}, [categoriesData?.items]);

	const accountsById = useMemo(() => {
		const map = new Map<number, JournalAccount>();
		for (const account of accountsData?.items ?? []) {
			map.set(account.id, {
				label: account.label,
				color: account.color || undefined,
				currency: normalizeCurrency(account.currency),
			});
		}
		return map;
	}, [accountsData?.items]);

	const transactions = useMemo(
		() => result.data?.items ?? [],
		[result.data?.items],
	);

	const dayGroups = useMemo(
		() => groupTransactionsByLocalDay(transactions, !hasAccount),
		[transactions, hasAccount],
	);

	const isLoading = accountsLoading || result.isLoading;
	const navigate = useNavigate();

	function askDelete(entry: JournalEntry) {
		const transferId =
			entry.kind === 'transfer-pair'
				? (entry.outgoing.transferId ?? entry.incoming.transferId)
				: entry.transaction.transferId;
		modals.openConfirmModal({
			title: transferId ? 'Удалить перевод' : 'Удалить операцию',
			children: (
				<Text size="sm">
					{transferId
						? 'Обе стороны перевода будут удалены.'
						: 'Операция будет удалена из журнала.'}
				</Text>
			),
			labels: { confirm: 'Удалить', cancel: 'Отмена' },
			confirmProps: { color: 'red' },
			onConfirm: () => {
				const request = transferId
					? deleteTransfer.mutateAsync(transferId)
					: deleteTransaction.mutateAsync(
							entry.kind === 'transaction' ? entry.transaction.id : entry.outgoing.id,
						);
				void request.catch((error: unknown) => {
					notification.error('Ошибка', getErrorMessage(error));
				});
			},
		});
	}

	if (isLoading) {
		return (
			<Center p="md">
				<Loader size="sm" />
			</Center>
		);
	}

	if (dayGroups.length === 0) {
		const narrowed = Boolean(filters.q || filters.author || filters.category || filters.kind);
		const period = Boolean(filters.dateFrom || filters.dateTo);
		return (
			<Stack align="flex-start" gap="xs">
				<Text c="dimmed">
					{narrowed ? 'Ничего не найдено' : period ? 'В этом периоде операций нет' : 'Операций пока нет'}
				</Text>
				{hasFilters && onReset ? (
					<Button variant="subtle" onClick={onReset}>
						Сбросить фильтры
					</Button>
				) : (
					<Anchor component={Link} to="/transactions/new?type=expense">
						Добавить расход
					</Anchor>
				)}
			</Stack>
		);
	}

	const totals = result.data?.totals?.byCurrency ?? [];
	const totalCount = result.data?.totalItems ?? transactions.length;

	return (
		<Stack gap="sm">
			{totals.length > 0 ? (
				<Group gap="md">
					{totals.map((row) => (
						<Text key={row.currency} size="sm">
							{row.currency}: доход {row.income}, расход {row.expense}, переводы {row.transferIn}/{row.transferOut}
						</Text>
					))}
				</Group>
			) : null}
		<Paper radius="md" withBorder>
			<Stack gap={0}>
				{dayGroups.map((group) => {
					const net = dayNetAmount(group.entries);
					return (
						<Stack key={group.key} gap={0}>
							<Group
								justify="space-between"
								px="sm"
								py={6}
								wrap="nowrap"
								style={{ background: 'var(--mantine-color-default-hover)' }}
							>
								<Text size="xs" c="dimmed">
									{group.label}
								</Text>
								<Text
									size="xs"
									fw={600}
									style={{
										color: net < 0 ? 'var(--mantine-color-red-7)' : 'var(--mantine-color-teal-7)',
									}}
								>
									{net < 0 ? '−' : '+'}
									{formatBalance(Math.abs(net))}
								</Text>
							</Group>
							{group.entries.map((entry, index) => {
								const transaction =
									entry.kind === 'transaction' ? entry.transaction : entry.outgoing;
								return (
									<Box
										key={
											entry.kind === 'transaction'
												? `tx-${entry.transaction.id}`
												: `transfer-${entry.outgoing.transferId ?? entry.outgoing.id}`
										}
										px="sm"
										style={{
											cursor: 'pointer',
											borderTop:
												index === 0 ? undefined : '1px solid var(--mantine-color-default-border)',
										}}
										onClick={() => {
											const target =
												entry.kind === 'transaction'
													? entry.transaction.transferId
														? `/transfers/${entry.transaction.transferId}/edit`
														: `/transactions/${entry.transaction.id}/edit`
													: `/transfers/${entry.outgoing.transferId ?? entry.outgoing.id}/edit`;
											navigate(target);
										}}
									>
										{entry.kind === 'transaction' ? (
											<TransactionJournalRow
												transaction={entry.transaction}
												categoryLabel={categoryLabelFor(entry.transaction, categoryMap)}
												accountColor={
													hasAccount
														? accountsById.get(transaction.accountId)?.color
														: accountsById.get(entry.transaction.accountId)?.color
												}
												accountLabel={
													hasAccount
														? null
														: (accountsById.get(entry.transaction.accountId)?.label ?? null)
												}
												accountsById={accountsById}
												currentUserId={userData?.id}
												findTypeLabel={accountTypes.findLabelByCode}
												view={view}
												categoryMap={categoryMap}
												onDelete={() => askDelete(entry)}
											/>
										) : (
											<TransferPairJournalRow
												outgoing={entry.outgoing}
												incoming={entry.incoming}
												accountsById={accountsById}
												outgoingCategory={categoryLabelFor(entry.outgoing, categoryMap)}
												incomingCategory={categoryLabelFor(entry.incoming, categoryMap)}
												onDelete={() => askDelete(entry)}
											/>
										)}
									</Box>
								);
							})}
						</Stack>
					);
				})}
			</Stack>
		</Paper>
			{transactions.length < totalCount ? (
				<Button variant="default" onClick={() => setPageSize((size) => size + 50)}>
					Показать ещё
				</Button>
			) : null}
		</Stack>
	);
}
