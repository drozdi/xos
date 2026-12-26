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
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { AccountColorDot } from '@inccom/shared/lib/format-account-select-label';
import {
	formatTransferActionLabel,
	formatTransferCounterpartyLine,
} from '@inccom/shared/lib/format-transfer-counterparty';
import { formatBalance, formatMoney } from '@inccom/shared/utils/number-format';
import {
	ActionIcon,
	Alert,
	Anchor,
	Badge,
	Box,
	Button,
	Center,
	Collapse,
	Group,
	Loader,
	Paper,
	Stack,
	Text,
	ThemeIcon,
	UnstyledButton,
} from '@mantine/core';
import { modals } from '@mantine/modals';
import { useInfiniteQuery } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { TbTrash } from 'react-icons/tb';
import { Link } from 'react-router-dom';
import { transactionNewUrl } from '@inccom/shared/lib/transaction-url';

interface TransactionTableWidgetProps {
	accountId?: number;
	filters?: Omit<ITransactionFilters, 'accountId'>;
	view?: 'goods' | 'categories';
	hasFilters?: boolean;
	onResetFilters?: () => void;
}

interface JournalAccount {
	label: string;
	color?: string;
	currency: string | null;
}

type AmountSign = 'minus' | 'plus' | 'none';

type JournalEntry =
	| { kind: 'transaction'; transaction: ITransaction }
	| {
			kind: 'transfer-pair';
			outgoing: ITransaction;
			incoming: ITransaction;
	  };

interface TransactionDayGroup {
	key: string;
	label: string;
	entries: JournalEntry[];
}

function isExpenseType(type: ITransaction['type']): boolean {
	switch (type) {
		case 'expense':
			return true;
		case 'income':
			return false;
		default: {
			const unexpected: never = type;
			return unexpected;
		}
	}
}

function operationKindLabel(type: ITransaction['type']): string {
	switch (type) {
		case 'income':
			return 'Доход';
		case 'expense':
			return 'Расход';
		default: {
			const unexpected: never = type;
			return unexpected;
		}
	}
}

function getTransactionEditPath(transaction: ITransaction): string {
	if (transaction.transferId) {
		return `/transfer/${transaction.transferId}/edit`;
	}
	return `/operation/${transaction.id}/edit`;
}

function normalizeCurrency(value: string | null | undefined): string | null {
	const code = value?.trim().toUpperCase() ?? '';
	return code === '' ? null : code;
}

function resolveAccountCurrency(
	accountsById: Map<number, JournalAccount>,
	accountId: number,
	fallback?: string | null,
): string | null {
	return (
		normalizeCurrency(accountsById.get(accountId)?.currency) ??
		normalizeCurrency(fallback)
	);
}

function transferLegSign(type: ITransaction['type']): 'minus' | 'plus' {
	switch (type) {
		case 'expense':
			return 'minus';
		case 'income':
			return 'plus';
		default: {
			const unexpected: never = type;
			return unexpected;
		}
	}
}

function transferEndpointCurrencies(
	transaction: ITransaction,
	accountsById: Map<number, JournalAccount>,
): { from: string | null; to: string | null } {
	const counterparty = transaction.transferCounterparty;
	const own = resolveAccountCurrency(accountsById, transaction.accountId);
	const other = counterparty
		? resolveAccountCurrency(
				accountsById,
				counterparty.accountId,
				counterparty.currency,
			)
		: null;

	switch (transaction.type) {
		case 'expense':
			return { from: own, to: other };
		case 'income':
			return { from: other, to: own };
		default: {
			const unexpected: never = transaction.type;
			return unexpected;
		}
	}
}

function formatTransferAmount(
	formatted: string,
	sign: AmountSign,
	fromCurrency: string | null,
	toCurrency: string | null,
): string {
	let signed: string;
	switch (sign) {
		case 'minus':
			signed = `−${formatted}`;
			break;
		case 'plus':
			signed = `+${formatted}`;
			break;
		case 'none':
			signed = formatted;
			break;
		default: {
			const unexpected: never = sign;
			return unexpected;
		}
	}

	if (fromCurrency && toCurrency && fromCurrency !== toCurrency) {
		return `${signed} ${fromCurrency} · ${toCurrency}`;
	}

	const single = fromCurrency ?? toCurrency;
	if (single) {
		return `${signed} ${single}`;
	}

	return signed;
}

function formatTransactionAmount(
	transaction: ITransaction,
	accountsById: Map<number, JournalAccount>,
): string {
	const formatted = formatBalance(transaction.amount);
	if (transaction.transferId === null) {
		const signed = isExpenseType(transaction.type) ? `−${formatted}` : formatted;
		const currency = resolveAccountCurrency(accountsById, transaction.accountId);
		return currency ? `${signed} ${currency}` : signed;
	}

	const currencies = transferEndpointCurrencies(transaction, accountsById);
	return formatTransferAmount(
		formatted,
		transferLegSign(transaction.type),
		currencies.from,
		currencies.to,
	);
}

function accountEndpointLabel(
	accountId: number,
	accountsById: Map<number, JournalAccount>,
	fallbackLabel: string | null | undefined,
): string {
	const fromList = accountsById.get(accountId)?.label?.trim();
	if (fromList) {
		return fromList;
	}
	const fallback = fallbackLabel?.trim();
	if (fallback) {
		return fallback;
	}
	return `Счёт #${accountId}`;
}

function showsItemBreakdown(transaction: ITransaction): boolean {
	return (
		isExpenseType(transaction.type) &&
		transaction.transferId === null &&
		transaction.items.length > 0
	);
}

function goodsLabel(item: ITransactionItem): string {
	return (
		item.itemName?.trim() ||
		item.name?.trim() ||
		(item.itemId ? `Товар #${item.itemId}` : 'Позиция')
	);
}

function articleLabel(item: ITransactionItem): string {
	return item.categoryName?.trim() || 'Без категории';
}

function itemLabel(item: ITransactionItem, view: 'goods' | 'categories'): string {
	return view === 'categories' ? articleLabel(item) : goodsLabel(item);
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

function formatItemsSummary(
	items: ITransactionItem[],
	view: 'goods' | 'categories',
): string {
	const head = items.slice(0, 2).map((item) => itemLabel(item, view));
	const hidden = items.length - head.length;
	const names = hidden > 0 ? `${head.join(', ')}…` : head.join(', ');
	return `${formatPositionCount(items.length)}: ${names}`;
}

function formatItemLineSum(item: ITransactionItem, currency?: string | null): string {
	if (item.sum != null && item.sum !== '') {
		return formatMoney(item.sum, currency);
	}
	const quantity = Number(item.quantity);
	const price = Number(item.price);
	const line =
		(Number.isFinite(quantity) ? quantity : 0) *
		(Number.isFinite(price) ? price : 0);
	return formatMoney(line, currency);
}

function localCalendarDay(value: string): { key: string; label: string } | null {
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

function compareLaterFirst(left: ITransaction, right: ITransaction): number {
	const leftTime = new Date(left.date).getTime();
	const rightTime = new Date(right.date).getTime();
	if (
		Number.isNaN(leftTime) ||
		Number.isNaN(rightTime) ||
		leftTime === rightTime
	) {
		return 0;
	}
	return rightTime - leftTime;
}

function collapseSameDayTransfers(items: ITransaction[]): JournalEntry[] {
	const legsByTransfer = new Map<number, ITransaction[]>();
	for (const item of items) {
		if (item.transferId === null) {
			continue;
		}
		const legs = legsByTransfer.get(item.transferId);
		if (legs) {
			legs.push(item);
		} else {
			legsByTransfer.set(item.transferId, [item]);
		}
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
		if (
			outgoing &&
			incoming &&
			outgoing.id !== incoming.id &&
			!consumed.has(outgoing.id) &&
			!consumed.has(incoming.id)
		) {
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

function toJournalEntries(
	items: ITransaction[],
	collapseTransfers: boolean,
): JournalEntry[] {
	if (!collapseTransfers) {
		return items.map((transaction) => ({ kind: 'transaction', transaction }));
	}
	return collapseSameDayTransfers(items);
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
			continue;
		}
		groups.set(day.key, {
			key: day.key,
			label: day.label,
			items: [transaction],
		});
	}

	const dated = [...groups.values()]
		.filter((group) => group.items.length > 0)
		.sort((left, right) => right.key.localeCompare(left.key));

	for (const group of dated) {
		group.items.sort(compareLaterFirst);
	}

	const result: TransactionDayGroup[] = dated.map((group) => ({
		key: group.key,
		label: group.label,
		entries: toJournalEntries(group.items, collapseTransfers),
	}));

	if (undated.length === 0) {
		return result;
	}

	return [
		...result,
		{
			key: 'undated',
			label: 'Без даты',
			entries: toJournalEntries(undated, collapseTransfers),
		},
	];
}

function signedJournalAmount(transaction: ITransaction): number {
	const value = Number(transaction.amount);
	if (!Number.isFinite(value)) {
		return 0;
	}
	return isExpenseType(transaction.type) ? -Math.abs(value) : Math.abs(value);
}

function dayNetAmount(entries: JournalEntry[]): number {
	return entries.reduce((sum, entry) => {
		switch (entry.kind) {
			case 'transaction':
				return sum + signedJournalAmount(entry.transaction);
			case 'transfer-pair':
				return sum;
			default: {
				const unexpected: never = entry;
				return unexpected;
			}
		}
	}, 0);
}

function dayNetLabel(
	entries: JournalEntry[],
	accountsById: Map<number, JournalAccount>,
): { net: number; text: string } {
	const byCurrency = new Map<string, number>();
	for (const entry of entries) {
		if (entry.kind !== 'transaction' || entry.transaction.transferId !== null) {
			continue;
		}
		const currency =
			resolveAccountCurrency(accountsById, entry.transaction.accountId) ?? '';
		byCurrency.set(
			currency,
			(byCurrency.get(currency) ?? 0) + signedJournalAmount(entry.transaction),
		);
	}
	const net = dayNetAmount(entries);
	if (byCurrency.size === 0) {
		const currencies = new Set<string>();
		for (const entry of entries) {
			switch (entry.kind) {
				case 'transaction': {
					const currency = resolveAccountCurrency(
						accountsById,
						entry.transaction.accountId,
					);
					if (currency) {
						currencies.add(currency);
					}
					break;
				}
				case 'transfer-pair': {
					const from = resolveAccountCurrency(
						accountsById,
						entry.outgoing.accountId,
					);
					const to = resolveAccountCurrency(
						accountsById,
						entry.incoming.accountId,
					);
					if (from) {currencies.add(from);}
					if (to) {currencies.add(to);}
					break;
				}
				default: {
					const unexpected: never = entry;
					return unexpected;
				}
			}
		}
		const signed = `${net < 0 ? '−' : '+'}${formatBalance(Math.abs(net))}`;
		const only = currencies.size === 1 ? [...currencies][0] : null;
		return { net, text: only ? `${signed} ${only}` : signed };
	}
	const parts = [...byCurrency.entries()].map(([currency, value]) => {
		const signed = `${value < 0 ? '−' : '+'}${formatBalance(Math.abs(value))}`;
		return currency ? `${signed} ${currency}` : signed;
	});
	return { net, text: parts.join(' · ') };
}

function amountTone(type: ITransaction['type'], isTransfer: boolean): string {
	if (isTransfer) {
		return 'var(--mantine-color-gray-7)';
	}
	return isExpenseType(type) ? 'var(--mantine-color-red-7)' : 'var(--mantine-color-green-8)';
}

function TransactionAmountCell({
	transaction,
	amountText,
	view,
	currency,
}: {
	transaction: ITransaction;
	amountText: string;
	view: 'goods' | 'categories';
	currency?: string | null;
}) {
	const [opened, setOpened] = useState(false);
	const showItems = showsItemBreakdown(transaction);

	return (
		<Stack gap={4} align="flex-end">
			<Group gap={6} justify="flex-end" wrap="wrap">
				{transaction.hasReceipt ? (
					<Badge size="xs" variant="light" color="green">
						Чек
					</Badge>
				) : null}
				<Anchor
					component={Link}
					to={getTransactionEditPath(transaction)}
					fw={600}
					style={{
						color: amountTone(transaction.type, transaction.transferId !== null),
					}}
				>
					{amountText}
				</Anchor>
			</Group>
			{showItems ? (
				<>
					<UnstyledButton
						type="button"
						aria-expanded={opened}
						onClick={() => setOpened((value) => !value)}
					>
						<Text size="xs" c="blue" ta="right">
							{formatItemsSummary(transaction.items, view)}
							{opened ? ' · свернуть' : ''}
						</Text>
					</UnstyledButton>
					<Collapse expanded={opened}>
						<Stack gap={2} align="stretch">
							{transaction.items.map((item, index) => (
								<Text
									key={item.id ?? `${item.itemId}-${index}`}
									size="xs"
									ta="left"
								>
									{view === 'categories'
										? `${articleLabel(item)} · ${formatItemLineSum(item, currency)}`
										: `${goodsLabel(item)} · ${item.quantity} · ${formatMoney(item.price, currency)} · ${formatItemLineSum(item, currency)}`}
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
	const fromAccount = categoryMap.get(transaction.categoryId);
	if (fromAccount) {
		return fromAccount;
	}
	const fromTransaction = transaction.categoryName?.trim();
	if (fromTransaction) {
		return fromTransaction;
	}
	return String(transaction.categoryId);
}

function DeleteOperationButton({ onDelete }: { onDelete: () => void }) {
	return (
		<ActionIcon
			variant="subtle"
			color="gray"
			aria-label="Удалить"
			onClick={onDelete}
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
	onDelete,
}: {
	transaction: ITransaction;
	view: 'goods' | 'categories';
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
	const grouped =
		view === 'categories'
			? [
					...new Set(
						(transaction.items ?? []).map((item) => articleLabel(item)),
					),
				].join(', ')
			: '';
	const title = grouped || comment || categoryLabel || kindTitle;
	const subtitleParts = [
		view === 'categories' && comment && comment !== title ? comment : null,
		view === 'goods' && comment && categoryLabel ? categoryLabel : null,
		accountLabel ?? null,
		transaction.sellerName?.trim() || null,
		isTransfer
			? formatTransferCounterpartyLine(
					transaction.transferCounterparty,
					currentUserId,
					findTypeLabel,
				)
			: null,
	].filter((part): part is string => Boolean(part));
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
					{subtitleParts.length > 0 ? (
						<Text size="xs" c="dimmed" lineClamp={1}>
							{subtitleParts.join(' · ')}
						</Text>
					) : null}
				</Stack>
			</Group>
			<Group gap={4} wrap="nowrap" align="center">
				<TransactionAmountCell
					transaction={transaction}
					amountText={formatTransactionAmount(transaction, accountsById)}
					view={view}
					currency={resolveAccountCurrency(accountsById, transaction.accountId)}
				/>
				<DeleteOperationButton onDelete={onDelete} />
			</Group>
		</Group>
	);
}

function journalEntryKey(entry: JournalEntry): string {
	switch (entry.kind) {
		case 'transaction':
			return `tx-${entry.transaction.id}`;
		case 'transfer-pair':
			return `transfer-${entry.outgoing.transferId ?? entry.outgoing.id}`;
		default: {
			const unexpected: never = entry;
			return unexpected;
		}
	}
}

function JournalEntryRow({
	entry,
	categoryMap,
	accountsById,
	accountColor,
	showAccountLabel,
	currentUserId,
	findTypeLabel,
	view,
	onDelete,
}: {
	entry: JournalEntry;
	categoryMap: Map<number, string>;
	accountsById: Map<number, JournalAccount>;
	accountColor?: string;
	showAccountLabel: boolean;
	currentUserId?: number;
	findTypeLabel: (type: string) => string;
	view: 'goods' | 'categories';
	onDelete: () => void;
}) {
	switch (entry.kind) {
		case 'transaction':
			return (
				<TransactionJournalRow
					transaction={entry.transaction}
					categoryLabel={categoryLabelFor(entry.transaction, categoryMap)}
					accountColor={
						showAccountLabel
							? accountsById.get(entry.transaction.accountId)?.color
							: accountColor
					}
					accountLabel={
						showAccountLabel
							? (accountsById.get(entry.transaction.accountId)?.label ??
								null)
							: null
					}
					accountsById={accountsById}
					currentUserId={currentUserId}
					findTypeLabel={findTypeLabel}
					view={view}
					onDelete={onDelete}
				/>
			);
		case 'transfer-pair':
			return (
				<TransferPairJournalRow
					outgoing={entry.outgoing}
					incoming={entry.incoming}
					accountsById={accountsById}
					outgoingCategory={categoryLabelFor(entry.outgoing, categoryMap)}
					incomingCategory={categoryLabelFor(entry.incoming, categoryMap)}
					onDelete={onDelete}
				/>
			);
		default: {
			const unexpected: never = entry;
			return unexpected;
		}
	}
}

function pairCategoryLine(
	outgoingLabel: string | null,
	incomingLabel: string | null,
): string | null {
	if (outgoingLabel && incomingLabel && outgoingLabel !== incomingLabel) {
		return `${outgoingLabel} · ${incomingLabel}`;
	}
	return outgoingLabel ?? incomingLabel;
}

function pairComment(outgoing: ITransaction, incoming: ITransaction): string {
	const left = outgoing.comment?.trim() ?? '';
	const right = incoming.comment?.trim() ?? '';
	if (left && right && left !== right) {
		return `${left} · ${right}`;
	}
	return left || right;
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
	const currencies = {
		from: resolveAccountCurrency(
			accountsById,
			outgoing.accountId,
			incoming.transferCounterparty?.currency,
		),
		to: resolveAccountCurrency(
			accountsById,
			incoming.accountId,
			outgoing.transferCounterparty?.currency,
		),
	};
	const categoryLine = pairCategoryLine(outgoingCategory, incomingCategory);
	const comment = pairComment(outgoing, incoming);
	const transferId = outgoing.transferId ?? incoming.transferId;
	const editPath = transferId
		? `/transfer/${transferId}/edit`
		: getTransactionEditPath(outgoing);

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
			<Group gap={6} justify="flex-end" wrap="wrap">
				{outgoing.hasReceipt || incoming.hasReceipt ? (
					<Badge size="xs" variant="light" color="green">
						Чек
					</Badge>
				) : null}
				<Anchor component={Link} to={editPath} fw={600} c="gray.7">
					{formatTransferAmount(
						formatBalance(outgoing.amount),
						'none',
						currencies.from,
						currencies.to,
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
	onResetFilters,
}: TransactionTableWidgetProps) {
	const hasAccount = accountId !== undefined && accountId > 0;
	const { data: accountsData, isLoading: accountsLoading } = useAccountsQuery();

	const listQuery = useInfiniteQuery({
		queryKey: ['transactions', 'journal', hasAccount ? accountId : 0, filters],
		initialPageParam: 1,
		queryFn: ({ pageParam }) =>
			requestTransactionList({
				...(hasAccount ? { accountId } : {}),
				limit: 50,
				offset: pageParam - 1,
				...filters,
			}),
		getNextPageParam: (last) => (last.next > 0 ? last.next : undefined),
	});

	const deleteTransaction = useTransactionDelete();
	const deleteTransfer = useTransferDelete();
	const { userData } = useStoreUserProfile();
	const accountTypes = useEnumsTypeAccount();
	const { data: categoriesData } = useTransactionCategoriesQuery(
		{
			accountId: hasAccount ? accountId : 0,
			limit: 2000,
			offset: 0,
		},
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

	const scopedAccountColor =
		accountId !== undefined ? accountsById.get(accountId)?.color : undefined;

	const transactions = useMemo(
		() => listQuery.data?.pages.flatMap((page) => page.items ?? []) ?? [],
		[listQuery.data?.pages],
	);
	const currencyTotals = listQuery.data?.pages[0]?.totals?.byCurrency ?? [];

	const dayGroups = useMemo(
		() => groupTransactionsByLocalDay(transactions, !hasAccount),
		[transactions, hasAccount],
	);

	const isLoading = accountsLoading || listQuery.isLoading;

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

	if (listQuery.isError) {
		return (
			<Alert color="red" title="Не удалось загрузить журнал">
				{getErrorMessage(listQuery.error, 'Проверьте связь с сервером')}
				<Button mt="sm" size="xs" variant="light" onClick={() => void listQuery.refetch()}>
					Повторить
				</Button>
			</Alert>
		);
	}

	if (dayGroups.length === 0) {
		const addType = filters.type === 'income' ? 'income' : 'expense';
		const emptyText = filters.q
			? 'Ничего не найдено'
			: hasFilters
				? 'В этом периоде операций нет'
				: 'Пока нет операций';
		return (
			<Stack align="center" gap="sm" p="xl">
				<Text>{emptyText}</Text>
				<Button component={Link} to={transactionNewUrl(addType, accountId)}>
					{addType === 'income' ? 'Добавить доход' : 'Добавить расход'}
				</Button>
				{hasFilters && onResetFilters ? (
					<Button variant="subtle" onClick={onResetFilters}>
						Сбросить фильтры
					</Button>
				) : null}
			</Stack>
		);
	}

	return (
		<Stack gap="sm">
		{currencyTotals.length > 0 ? (
			<Group gap="md">
				{currencyTotals.map((row) => (
					<Text key={row.currency} size="sm">
						Доход +{formatMoney(row.income, row.currency)} · Расход −{formatMoney(row.expense, row.currency)} · Итого{' '}
						{formatMoney(row.net, row.currency)}
					</Text>
				))}
			</Group>
		) : null}
		<Paper radius="md" withBorder>
			<Stack gap={0}>
				{dayGroups.map((group) => {
					const dayTotal = dayNetLabel(group.entries, accountsById);
					return (
					<Stack key={group.key} gap={0}>
						<Group
							justify="space-between"
							px="sm"
							py={6}
							bg="var(--mantine-color-default)"
							wrap="nowrap"
						>
							<Text size="xs" c="dimmed">
								{group.label}
							</Text>
							<Text
								size="xs"
								fw={600}
								c={dayTotal.net < 0 ? 'red' : 'green'}
							>
								{dayTotal.text}
							</Text>
						</Group>
						{group.entries.map((entry, index) => (
							<Box
								key={journalEntryKey(entry)}
								px="sm"
								style={{
									borderTop:
										index === 0
											? undefined
											: '1px solid var(--mantine-color-gray-2)',
								}}
							>
								<JournalEntryRow
									entry={entry}
									categoryMap={categoryMap}
									accountsById={accountsById}
									accountColor={
										hasAccount ? scopedAccountColor : undefined
									}
									showAccountLabel={!hasAccount}
									currentUserId={userData?.id}
									findTypeLabel={accountTypes.findLabelByCode}
									view={view}
									onDelete={() => askDelete(entry)}
								/>
							</Box>
						))}
					</Stack>
					);
				})}
			</Stack>
		</Paper>
		{listQuery.hasNextPage ? (
			<Button
				variant="light"
				loading={listQuery.isFetchingNextPage}
				onClick={() => void listQuery.fetchNextPage()}
			>
				Показать ещё
			</Button>
		) : null}
		</Stack>
	);
}
