import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { api } from '@inccom/shared/api';
import {
	buildAccountSelectOptions,
	renderAccountSelectOption,
} from '@inccom/shared/lib/format-account-select-label';
import { Template } from '@inccom/layouts';
import { Alert, Anchor, Button, Group, NumberInput, Select, Stack, Switch, Table, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import { useEffect, useMemo, useState } from 'react';

interface PlanLine {
	categoryId: number;
	plannedSum: string;
}

export function BudgetPage() {
	const accounts = useAccountsQuery();
	const types = useEnumsTypeAccount();
	const options = useMemo(
		() => buildAccountSelectOptions(accounts.data?.items ?? [], types.findLabelByCode),
		[accounts.data?.items, types.findLabelByCode],
	);
	const [accountId, setAccountId] = useState<string | null>(null);
	const [month, setMonth] = useState(() => new Date().toISOString().slice(0, 7));
	const [isPrivate, setPrivate] = useState(false);
	const [effectiveFrom, setEffectiveFrom] = useState<string | null>(null);
	const [amounts, setAmounts] = useState<Record<number, string>>({});
	const [facts, setFacts] = useState<Record<number, string>>({});
	const [message, setMessage] = useState<string | null>(null);
	const categories = useTransactionCategoriesQuery(
		{ accountId: Number(accountId) || 0, limit: 2000, offset: 0 },
		{ enabled: Number(accountId) > 0 },
	);
	const roots = (categories.data?.items ?? []).filter(
		(category) => category.type === 'expense' && !category.parentId,
	);

	useEffect(() => {
		if (!accountId) {
			return;
		}
		void api
			.get<{ effectiveFrom: string | null; items: PlanLine[]; facts?: Array<{ categoryId: number; fact: string }> }>('/budgets', {
				params: { accountId, month: `${month}-01`, private: isPrivate },
			})
			.then((response) => {
				setEffectiveFrom(response.data.effectiveFrom);
				const next: Record<number, string> = {};
				for (const item of response.data.items) {
					next[item.categoryId] = item.plannedSum;
				}
				setAmounts(next);
				const factMap: Record<number, string> = {};
				for (const fact of response.data.facts ?? []) {
					factMap[fact.categoryId] = fact.fact;
				}
				setFacts(factMap);
			});
	}, [accountId, month, isPrivate]);

	const sameMonth = effectiveFrom?.slice(0, 7) === month;

	async function save() {
		const response = await api.put<{ effectiveFrom: string }>('/budgets', {
			accountId: Number(accountId),
			private: isPrivate,
			effectiveFrom: `${month}-01`,
			items: roots.map((category) => ({
				categoryId: category.id,
				plannedSum: amounts[category.id] || '0',
			})),
		});
		setEffectiveFrom(response.data.effectiveFrom);
		setMessage(
			sameMonth
				? 'Бюджет на этот месяц будет обновлён'
				: `Будет создана новая версия с ${month}. Предыдущие месяцы не изменятся`,
		);
	}

	return (
		<>
			<Template.Title>Бюджет</Template.Title>
			<Stack maw={720}>
				<Select
					label="Счёт"
					data={options}
					value={accountId}
					onChange={setAccountId}
					renderOption={renderAccountSelectOption}
					searchable
				/>
				<Group>
					<input
						type="month"
						value={month}
						onChange={(event) => setMonth(event.currentTarget.value)}
					/>
					<Switch
						label="Личный бюджет"
						checked={isPrivate}
						onChange={(event) => setPrivate(event.currentTarget.checked)}
					/>
				</Group>
				<Text size="sm" c="dimmed">
					Действует с {effectiveFrom ?? 'не задан'}
				</Text>
				{message ? <Alert>{message}</Alert> : null}
				<Table>
					<Table.Thead>
						<Table.Tr>
							<Table.Th>Статья</Table.Th>
							<Table.Th>План</Table.Th>
							<Table.Th>Факт</Table.Th>
						</Table.Tr>
					</Table.Thead>
					<Table.Tbody>
						{roots.map((category) => (
							<Table.Tr key={category.id}>
								<Table.Td>
									<Anchor
										component={Link}
										to="/transactions"
										state={{ categoryId: category.id, accountId: Number(accountId) }}
									>
										{category.label}
									</Anchor>
								</Table.Td>
								<Table.Td>
									<NumberInput
										value={Number(amounts[category.id] || 0)}
										onChange={(value) =>
											setAmounts((current) => ({
												...current,
												[category.id]: String(value || 0),
											}))
										}
										decimalScale={2}
										min={0}
									/>
								</Table.Td>
								<Table.Td>
									<Text c={Number(facts[category.id] || 0) > Number(amounts[category.id] || 0) ? 'red' : undefined}>
										{facts[category.id] || '0.00'}
										{Number(facts[category.id] || 0) > Number(amounts[category.id] || 0) && Number(amounts[category.id] || 0) > 0
											? ' · Превышение'
											: ''}
									</Text>
								</Table.Td>
							</Table.Tr>
						))}
					</Table.Tbody>
				</Table>
				<Button onClick={() => void save()} disabled={!accountId}>
					Изменить
				</Button>
			</Stack>
		</>
	);
}
