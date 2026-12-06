import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import type { TransactionType } from '@inccom/entities/transaction';
import { TransactionForm } from '@inccom/features/transaction-form';
import { TransferForm } from '@inccom/features/transfer-form';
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
import { TransactionTableWidget } from '@inccom/widgets';
import { InccomMonthTools } from './InccomMonthTools';
import { Group, SegmentedControl, Select, Stack } from '@mantine/core';
import { DatePickerInput } from '@mantine/dates';
import { useMemo, useState } from 'react';
import { Navigate, useNavigate, useParams, useSearchParams } from 'react-router-dom';

export function TransactionsListPage() {
	const { id } = useParams();
	const [searchParams, setSearchParams] = useSearchParams();
	const routeAccountId = parseAccountIdParam(id ?? null);
	const showAccountSelect = routeAccountId === undefined;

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
	const selectedAccountId =
		showAccountSelect && queryAccountId !== undefined ? String(queryAccountId) : null;

	const onAccountFilterChange = (value: string | null) => {
		const next = new URLSearchParams(searchParams);
		if (value && Number(value) > 0) {
			next.set('accountId', value);
		} else {
			next.delete('accountId');
		}
		setSearchParams(next, { replace: true });
	};

	const accountId = routeAccountId ?? queryAccountId;

	const [typeFilter, setTypeFilter] = useState<string | null>(null);
	const [view, setView] = useState<'goods' | 'categories'>('goods');
	const [dateFrom, setDateFrom] = useState<Date | string | null>(null);
	const [dateTo, setDateTo] = useState<Date | string | null>(null);

	const filters = useMemo(() => {
		const result: {
			type?: TransactionType;
			dateFrom?: string;
			dateTo?: string;
		} = {};
		if (typeFilter === 'income' || typeFilter === 'expense') {
			result.type = typeFilter;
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
	}, [typeFilter, dateFrom, dateTo]);

	const accountSelect = showAccountSelect ? (
		<Select
			label="Счёт"
			data={accountOptions}
			value={selectedAccountId}
			onChange={onAccountFilterChange}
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
			<Template.Title>Операции</Template.Title>
			<Stack gap="md" maw={720}>
				<InccomMonthTools accountId={accountId ?? 0} />
				<Stack gap="md" hiddenFrom="sm">
					{accountSelect}
					<Select
						label="Тип"
						placeholder="Все"
						clearable
						data={[
							{ value: 'income', label: 'Доход' },
							{ value: 'expense', label: 'Расход' },
						]}
						value={typeFilter}
						onChange={setTypeFilter}
					/>
					<DatePickerInput
						label="С"
						clearable
						value={dateFrom}
						onChange={setDateFrom}
					/>
					<DatePickerInput
						label="По"
						clearable
						value={dateTo}
						onChange={setDateTo}
					/>
				</Stack>
				<Group wrap="wrap" align="flex-end" visibleFrom="sm">
					{accountSelect}
					<Select
						label="Тип"
						placeholder="Все"
						clearable
						data={[
							{ value: 'income', label: 'Доход' },
							{ value: 'expense', label: 'Расход' },
						]}
						value={typeFilter}
						onChange={setTypeFilter}
						w={160}
					/>
					<DatePickerInput
						label="С"
						clearable
						value={dateFrom}
						onChange={setDateFrom}
						w={160}
					/>
					<DatePickerInput
						label="По"
						clearable
						value={dateTo}
						onChange={setDateTo}
						w={160}
					/>
				</Group>
				<SegmentedControl
					value={view}
					onChange={(value) => setView(value as 'goods' | 'categories')}
					data={[
						{ value: 'goods', label: 'По товарам' },
						{ value: 'categories', label: 'По статьям' },
					]}
				/>
				<TransactionTableWidget accountId={accountId} filters={filters} view={view} />
			</Stack>
		</>
	);
}

export function TransactionCreatePage() {
	const [searchParams] = useSearchParams();
	const navigate = useNavigate();
	const type = parseTransactionType(searchParams.get('type'));
	const defaultAccountId = parseAccountIdParam(searchParams.get('accountId'));
	const isIncome = type === 'income';

	return (
		<>
			<Template.Title>{isIncome ? 'Новый доход' : 'Новый расход'}</Template.Title>
			<TransactionForm
				type={type}
				defaultAccountId={defaultAccountId}
				onSuccess={(transaction) =>
					navigate(`/accounts/${transaction.accountId}/transactions`)
				}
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
