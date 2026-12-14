import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { api } from '@inccom/shared/api';
import {
	buildAccountSelectOptions,
	renderAccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import { Template } from '@inccom/layouts';
import { Alert, Button, Group, Select, Stack, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
	const [accountId, setAccountId] = useState<string | null>(null);
	const [kind, setKind] = useState('expense');
	const [from, setFrom] = useState(() => `${new Date().toISOString().slice(0, 7)}-01`);
	const [to, setTo] = useState(() => new Date().toISOString().slice(0, 10));
	const [groupBy, setGroupBy] = useState('month');
	const [report, setReport] = useState<ReportResponse | null>(null);
	const [error, setError] = useState<string | null>(null);
	const navigate = useNavigate();

	async function load(nextAccount = accountId) {
		setError(null);
		try {
			const response = await api.get<ReportResponse>('/reports/summary', {
				params: {
					...(nextAccount ? { accountId: nextAccount } : {}),
					from,
					to,
					type: kind,
					groupBy,
				},
			});
			setReport(response.data);
		} catch {
			setError('Не удалось загрузить данные');
		}
	}

	useEffect(() => {
		void load();
		// eslint-disable-next-line react-hooks/exhaustive-deps
	}, [accountId, kind, from, to, groupBy]);

	const categories = (report?.categories ?? []).map((row) => ({
		name: row.label,
		value: Number(row.total),
		categoryId: row.categoryId,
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

	return (
		<>
			<Template.Title>Отчёты</Template.Title>
			<Stack>
				<Group>
					<Select
						label="Счёт"
						data={options}
						value={accountId}
						clearable
						placeholder="Все счета"
						onChange={setAccountId}
						renderOption={renderAccountSelectOption}
						searchable
						w={280}
					/>
					<Select
						label="Тип"
						data={[
							{ value: 'expense', label: 'Расход' },
							{ value: 'income', label: 'Доход' },
						]}
						value={kind}
						onChange={(value) => setKind(value ?? 'expense')}
						w={140}
					/>
					<input type="date" value={from} onChange={(event) => setFrom(event.currentTarget.value)} />
					<input type="date" value={to} onChange={(event) => setTo(event.currentTarget.value)} />
					<Select
						label="Группировка"
						data={[
							{ value: 'month', label: 'Месяцы' },
							{ value: 'day', label: 'Дни' },
						]}
						value={groupBy}
						onChange={(value) => setGroupBy(value ?? 'month')}
						w={140}
					/>
					<Button onClick={() => void load()}>Повторить</Button>
				</Group>
				{error ? (
					<Alert color="red" title="Не удалось загрузить данные">
						<Button variant="white" onClick={() => void load()}>Повторить</Button>
					</Alert>
				) : null}
				{!error && categories.length === 0 ? <Text c="dimmed">Нет данных за период</Text> : null}
				<ResponsiveContainer width="100%" height={240}>
					<PieChart>
						<Pie
							data={categories}
							dataKey="value"
							nameKey="name"
							outerRadius={80}
							onClick={(_, index) => {
								const row = categories[index];
								if (!row) {
									return;
								}
								navigate('/transactions', {
									state: {
										categoryId: row.categoryId,
										accountId: accountId ? Number(accountId) : undefined,
									},
								});
							}}
						>
							{categories.map((row, index) => (
								<Cell key={row.name} fill={COLORS[index % COLORS.length]} />
							))}
						</Pie>
						<Tooltip />
						<Legend />
					</PieChart>
				</ResponsiveContainer>
				<ResponsiveContainer width="100%" height={220}>
					<LineChart data={months}>
						<CartesianGrid strokeDasharray="3 3" />
						<XAxis dataKey="month" />
						<YAxis />
						<Tooltip />
						<Line dataKey="fact" stroke="#228be6" />
					</LineChart>
				</ResponsiveContainer>
				<ResponsiveContainer width="100%" height={240}>
					<BarChart data={planFact}>
						<CartesianGrid strokeDasharray="3 3" />
						<XAxis dataKey="name" />
						<YAxis />
						<Tooltip />
						<Legend />
						<Bar dataKey="plan" fill="#868e96" />
						<Bar dataKey="fact" fill="#40c057" />
					</BarChart>
				</ResponsiveContainer>
			</Stack>
		</>
	);
}
