import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { api } from '@inccom/shared/api';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { formatBalance, formatMoney } from '@inccom/shared/utils/number-format';
import { Template } from '@inccom/layouts';
import { Alert, Button, Group, SegmentedControl, Select, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
	Bar,
	BarChart,
	CartesianGrid,
	Cell,
	Legend,
	Line,
	LineChart,
	Pie,
	PieChart,
	ResponsiveContainer,
	Tooltip,
	XAxis,
	YAxis,
} from 'recharts';

interface ReportRow {
	categoryId: number;
	label: string;
	parentId: number | null;
	total: string;
}

interface ReportResponse {
	categories: ReportRow[];
	months: Array<{ month: string; total: string }>;
	plan: Array<{ categoryId: number; plannedSum: string }>;
}

const COLORS = ['#228be6', '#40c057', '#fab005', '#fa5252', '#7950f2', '#15aabf'];

export function ReportsPage() {
	const accounts = useAccountsQuery();
	const types = useEnumsTypeAccount();
	const options = useMemo(
		() => buildAccountSelectOptions(accounts.data?.items ?? [], types.findLabelByCode),
		[accounts.data?.items, types.findLabelByCode],
	);
	const [searchParams, setSearchParams] = useSearchParams();
	const navigate = useNavigate();
	const accountId = searchParams.get('account') ?? '';
	const kind = searchParams.get('type') ?? 'expense';
	const from = searchParams.get('from') ?? `${new Date().toISOString().slice(0, 7)}-01`;
	const to = searchParams.get('to') ?? new Date().toISOString().slice(0, 10);
	const groupBy = searchParams.get('groupBy') === 'day' ? 'day' : 'month';

	function writeReportParams(patch: Record<string, string | null>) {
		const next = new URLSearchParams(searchParams);
		const current = { account: accountId, type: kind, from, to, groupBy };
		for (const [key, value] of Object.entries({ ...current, ...patch })) {
			if (value) {next.set(key, value);}
			else {next.delete(key);}
		}
		setSearchParams(next, { replace: true });
	}

	const reportQuery = useQuery({
		queryKey: ['reports', accountId, kind, from, to, groupBy],
		queryFn: async () =>
			(
				await api.get<ReportResponse>('/reports/summary', {
					params: {
						...(accountId ? { accountId } : {}),
						from,
						to,
						type: kind,
						groupBy,
					},
				})
			).data,
	});
	const report = reportQuery.data;

	const categories = (report?.categories ?? []).map((row) => ({
		name: row.label,
		value: Number(row.total),
	}));
	const months = (report?.months ?? []).map((row) => ({
		month: row.month,
		fact: Number(row.total),
	}));
	const planFact = (report?.categories ?? []).map((row) => ({
		name: row.label,
		fact: Number(row.total),
		plan: Number(report?.plan.find((item) => item.categoryId === row.categoryId)?.plannedSum ?? 0),
	}));
	const selectedAccount = (accounts.data?.items ?? []).find(
		(account) => String(account.id) === accountId,
	);
	const currencies = [
		...new Set(
			(accounts.data?.items ?? [])
				.map((account) => account.currency?.trim())
				.filter((currency): currency is string => Boolean(currency)),
		),
	];
	const reportCurrency = selectedAccount?.currency ?? (currencies.length === 1 ? currencies[0] : null);
	const formatReportValue = (value: number | string) =>
		reportCurrency ? formatMoney(value, reportCurrency) : formatBalance(value);

	return (
		<>
			<Template.Title>Отчёты</Template.Title>
			<Stack>
				<Group>
					<AccountSelect
						aria-label="Счёт"
						placeholder="Все счета"
						data={[{ value: '', label: 'Все счета' }, ...options]}
						value={accountId}
						onChange={(value) => writeReportParams({ account: value })}
						w={280}
					/>
					<Select
						aria-label="Тип"
						placeholder="Тип"
						data={[
							{ value: 'expense', label: 'Расход' },
							{ value: 'income', label: 'Доход' },
						]}
						value={kind}
						onChange={(value) => writeReportParams({ type: value ?? 'expense' })}
						w={140}
					/>
					<SegmentedControl
						value={groupBy}
						onChange={(value) => writeReportParams({ groupBy: value })}
						data={[
							{ value: 'month', label: 'Месяцы' },
							{ value: 'day', label: 'Дни' },
						]}
					/>
					<input type="date" value={from} onChange={(event) => writeReportParams({ from: event.currentTarget.value })} />
					<input type="date" value={to} onChange={(event) => writeReportParams({ to: event.currentTarget.value })} />
				</Group>
				{reportQuery.isError ? (
					<Alert color="red">
						Не удалось загрузить отчёт
						<Button ml="sm" size="xs" variant="light" onClick={() => void reportQuery.refetch()}>
							Повторить
						</Button>
					</Alert>
				) : null}
				{!reportQuery.isLoading && categories.length === 0 ? (
					<Text c="dimmed">Нет данных за период</Text>
				) : null}
				<ResponsiveContainer width="100%" height={240}>
					<PieChart>
						<Pie
							data={categories}
							dataKey="value"
							nameKey="name"
							outerRadius={80}
							onClick={(_, index) => {
								const row = report?.categories[index];
								if (!row) {return;}
								const params = new URLSearchParams();
								if (accountId) {params.set('account', accountId);}
								params.set('category', String(row.categoryId));
								params.set('from', from);
								params.set('to', to);
								navigate(`/journal?${params.toString()}`);
							}}
						>
							{categories.map((row, index) => (
								<Cell key={row.name} fill={COLORS[index % COLORS.length]} />
							))}
						</Pie>
						<Tooltip formatter={(value) => formatReportValue(Number(value))} />
						<Legend />
					</PieChart>
				</ResponsiveContainer>
				<ResponsiveContainer width="100%" height={220}>
					<LineChart data={months}>
						<CartesianGrid strokeDasharray="3 3" />
						<XAxis dataKey="month" />
						<YAxis tickFormatter={(value) => formatBalance(Number(value))} width={72} />
						<Tooltip formatter={(value) => formatReportValue(Number(value))} />
						<Line dataKey="fact" stroke="#228be6" />
					</LineChart>
				</ResponsiveContainer>
				<ResponsiveContainer width="100%" height={240}>
					<BarChart data={planFact}>
						<CartesianGrid strokeDasharray="3 3" />
						<XAxis dataKey="name" />
						<YAxis tickFormatter={(value) => formatBalance(Number(value))} width={72} />
						<Tooltip formatter={(value) => formatReportValue(Number(value))} />
						<Legend />
						<Bar dataKey="plan" fill="#868e96" />
						<Bar dataKey="fact" fill="#40c057" />
					</BarChart>
				</ResponsiveContainer>
			</Stack>
		</>
	);
}
