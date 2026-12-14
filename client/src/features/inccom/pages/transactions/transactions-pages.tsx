import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { TransactionForm } from '@inccom/features/transaction-form';
import { TransferForm } from '@inccom/features/transfer-form';
import { api } from '@inccom/shared/api';
import { uniqueByValue } from '@inccom/shared/lib/unique-by-value';
import { Template } from '@inccom/layouts';
import {
	AccountColorDot,
	buildAccountSelectOptions,
	getAccountOptionColor,
	renderAccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import {
	parseAccountIdParam,
	parseTransactionType,
	transactionNewUrl,
	transferNewUrl,
} from '@inccom/shared/lib/transaction-url';
import { useStoreUserProfile } from '@inccom/entities/user';
import { TransactionTableWidget } from '@inccom/widgets';
import { Button, Group, SegmentedControl, Select, Stack, TextInput } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useMemo, useState } from 'react';
import { Navigate, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';

export function TransactionsListPage() {
	const { id } = useParams();
	const [searchParams] = useSearchParams();
	const location = useLocation();
	const routeAccountId = parseAccountIdParam(id ?? null);
	const showAccountSelect = routeAccountId === undefined;
	const openedState = location.state as { categoryId?: number; accountId?: number } | null;

	const { data: accountsData, isLoading: isAccountsLoading } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const accountOptions = useMemo(
		() =>
			buildAccountSelectOptions(
				accountsData?.items ?? [],
				accountTypes.findLabelByCode,
			),
		[accountsData?.items, accountTypes.findLabelByCode],
	);

	const queryAccountId = parseAccountIdParam(searchParams.get('accountId'));
	const [accountFilter, setAccountFilter] = useState<string | null>(
		queryAccountId !== undefined
			? String(queryAccountId)
			: openedState?.accountId
				? String(openedState.accountId)
				: null,
	);
	const selectedAccountId = showAccountSelect ? accountFilter : null;
	const accountId = routeAccountId ?? (accountFilter ? Number(accountFilter) : undefined);

	const [typeFilter, setTypeFilter] = useState<string | null>(null);
	const [view, setView] = useState<'goods' | 'categories'>('goods');
	const [dateFrom, setDateFrom] = useState<Date | string | null>(null);
	const [dateTo, setDateTo] = useState<Date | string | null>(null);
	const [search, setSearch] = useState('');
	const [authorFilter, setAuthorFilter] = useState<string | null>(null);
	const [categoryId, setCategoryId] = useState<string | null>(
		openedState?.categoryId ? String(openedState.categoryId) : null,
	);

	const { userData } = useStoreUserProfile();
	const filters = useMemo(() => {
		const result: {
			kind?: 'income' | 'expense' | 'transfer';
			dateFrom?: string;
			dateTo?: string;
			q?: string;
			author?: number | 'others';
			category?: number;
		} = {};
		if (categoryId && Number(categoryId) > 0) {
			result.category = Number(categoryId);
		}
		if (typeFilter === 'income' || typeFilter === 'expense' || typeFilter === 'transfer') {
			result.kind = typeFilter;
		}
		if (search.trim()) {
			result.q = search.trim();
		}
		if (authorFilter === 'others') {
			result.author = 'others';
		} else if (authorFilter === 'me' && userData?.id) {
			result.author = userData.id;
		}
		if (dateFrom) {
			const from = dateFrom instanceof Date ? dateFrom : new Date(dateFrom);
			if (!Number.isNaN(from.getTime())) {
				result.dateFrom = from.toISOString();
			}
		}
		if (dateTo) {
			const to = dateTo instanceof Date ? dateTo : new Date(dateTo);
			if (!Number.isNaN(to.getTime())) {
				result.dateTo = to.toISOString();
			}
		}
		return result;
	}, [typeFilter, dateFrom, dateTo, search, authorFilter, userData?.id, categoryId]);

	const selectedAccount = (accountsData?.items ?? []).find((account) => account.id === accountId);
	const sharedAccount = (selectedAccount?.participants?.length ?? 0) > 0;
	const categories = useTransactionCategoriesQuery(
		{ accountId: accountId ?? 0, limit: 2000, offset: 0 },
		{ enabled: Boolean(accountId) },
	);
	const hasFilters = Boolean(
		typeFilter || search.trim() || authorFilter || dateFrom || dateTo || categoryId || accountFilter,
	);

	function resetFilters() {
		setAccountFilter(null);
		setTypeFilter(null);
		setDateFrom(null);
		setDateTo(null);
		setSearch('');
		setAuthorFilter(null);
		setCategoryId(null);
	}

	async function exportCsv() {
		const params: Record<string, string | number> = {};
		if (accountId) {
			params.account = accountId;
		}
		if (filters.kind) {
			params.kind = filters.kind;
		}
		if (filters.q) {
			params.q = filters.q;
		}
		if (filters.author) {
			params.author = filters.author;
		}
		if (filters.category) {
			params.category = filters.category;
		}
		if (filters.dateFrom) {
			params.dateFrom = filters.dateFrom;
		}
		if (filters.dateTo) {
			params.dateTo = filters.dateTo;
		}
		const response = await api.get<Blob>('/transactions/export', {
			params,
			responseType: 'blob',
		});
		const url = URL.createObjectURL(response.data);
		const link = document.createElement('a');
		link.href = url;
		link.download = 'journal.csv';
		link.click();
		URL.revokeObjectURL(url);
	}

	const accountSelect = showAccountSelect ? (
		<Select
			label="Счёт"
			data={accountOptions}
			value={selectedAccountId}
			onChange={setAccountFilter}
			searchable
			clearable
			disabled={isAccountsLoading || accountOptions.length === 0}
			renderOption={renderAccountSelectOption}
			leftSection={
				<AccountColorDot
					color={getAccountOptionColor(accountOptions, selectedAccountId)}
				/>
			}
			leftSectionPointerEvents="none"
			placeholder={isAccountsLoading ? 'Загрузка…' : 'Все счета'}
			w={{ base: '100%', sm: 320 }}
		/>
	) : null;

	return (
		<>
			<Template.Title>Журнал</Template.Title>
			<Stack gap="md" maw={960}>
				<Group wrap="wrap" align="flex-end">
					{accountSelect}
					<Select
						label="Тип"
						placeholder="Все"
						clearable
						data={[
							{ value: 'expense', label: 'Расход' },
							{ value: 'income', label: 'Доход' },
							{ value: 'transfer', label: 'Переводы' },
						]}
						value={typeFilter}
						onChange={setTypeFilter}
						w={{ base: '100%', sm: 160 }}
					/>
					<DatePickerInput
						label="С"
						clearable
						value={dateFrom}
						onChange={setDateFrom}
						w={{ base: '100%', sm: 160 }}
					/>
					<DatePickerInput
						label="По"
						clearable
						value={dateTo}
						onChange={setDateTo}
						w={{ base: '100%', sm: 160 }}
					/>
					<TextInput
						label="Поиск"
						placeholder="Комментарий, товар, магазин"
						value={search}
						onChange={(event) => setSearch(event.currentTarget.value)}
						w={{ base: '100%', sm: 220 }}
					/>
					{accountId ? (
						<Select
							label="Статья"
							placeholder="Все"
							clearable
							searchable
							data={uniqueByValue(
								(categories.data?.items ?? []).map((category) => ({
									value: String(category.id),
									label: category.label,
								})),
							)}
							value={categoryId}
							onChange={setCategoryId}
							w={{ base: '100%', sm: 220 }}
						/>
					) : null}
					{sharedAccount ? (
						<Select
							label="Автор"
							placeholder="Все"
							clearable
							data={[
								{ value: 'me', label: 'Я' },
								{ value: 'others', label: 'Другие' },
							]}
							value={authorFilter}
							onChange={setAuthorFilter}
							w={{ base: '100%', sm: 140 }}
						/>
					) : null}
					<Button variant="default" onClick={() => void exportCsv()}>
						Экспорт CSV
					</Button>
				</Group>
				<SegmentedControl
					value={view}
					onChange={(value) => setView(value as 'goods' | 'categories')}
					data={[
						{ value: 'goods', label: 'Товары' },
						{ value: 'categories', label: 'Статьи' },
					]}
				/>
				<TransactionTableWidget
					accountId={accountId}
					filters={filters}
					view={view}
					hasFilters={hasFilters}
					onReset={resetFilters}
				/>
			</Stack>
		</>
	);
}

export function TransactionCreatePage() {
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const type = parseTransactionType(searchParams.get('type'));
	const defaultAccountId = parseAccountIdParam(searchParams.get('accountId'));
	return (
		<>
			<Template.Title>Новая операция</Template.Title>
			<TransactionForm
				type={type}
				defaultAccountId={defaultAccountId}
				onSuccess={(transaction) => {
					if ((window.history.state?.idx ?? 0) > 0) {
						navigate(-1);
						return;
					}
					navigate(`/accounts/${transaction.accountId}/transactions`);
				}}
			/>
		</>
	);
}

export function LegacyTransactionCreateRedirect() {
	const { id } = useParams();
	const [searchParams] = useSearchParams();
	const type = parseTransactionType(searchParams.get('type'));
	const accountId = parseAccountIdParam(id ?? null);

	return <Navigate to={transactionNewUrl(type, accountId)} replace />;
}

export function TransactionEditPage() {
	const { id } = useParams();
	const navigate = useNavigate();
	const transactionId = Number(id);

	return (
		<>
			<Template.Title>Редактирование транзакции</Template.Title>
			<TransactionForm
				id={transactionId}
				onSuccess={(transaction) =>
					navigate(`/accounts/${transaction.accountId}/transactions`)
				}
			/>
		</>
	);
}

export function TransferCreatePage() {
	const { id: routeAccountId } = useParams();
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const defaultFromAccountId =
		parseAccountIdParam(searchParams.get('fromAccountId')) ??
		parseAccountIdParam(routeAccountId ?? null);

	return (
		<>
			<Template.Title>Новый перевод</Template.Title>
			<TransferForm
				defaultFromAccountId={defaultFromAccountId}
				onSuccess={(transfer) =>
					navigate(`/accounts/${transfer.fromAccountId}/transactions`)
				}
			/>
		</>
	);
}

export function LegacyTransferCreateRedirect() {
	const { id } = useParams();
	const accountId = parseAccountIdParam(id ?? null);

	return <Navigate to={transferNewUrl(accountId)} replace />;
}

export function TransferEditPage() {
	const { id } = useParams();
	const navigate = useNavigate();
	const transferId = Number(id);

	return (
		<>
			<Template.Title>Редактирование перевода</Template.Title>
			<TransferForm
				id={transferId}
				onSuccess={(transfer) =>
					navigate(`/accounts/${transfer.fromAccountId}/transactions`)
				}
			/>
		</>
	);
}
