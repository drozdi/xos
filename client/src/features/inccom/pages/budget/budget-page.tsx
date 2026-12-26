import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { useTransactionCategoriesQuery } from '@inccom/entities/transaction-category';
import { api } from '@inccom/shared/api';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { Template } from '@inccom/layouts';
import { Alert, Button, Group, NumberInput, Stack, Switch, Table, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';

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
	const [searchParams, setSearchParams] = useSearchParams();
	const accountId = searchParams.get('account');
	const month = searchParams.get('month') ?? new Date().toISOString().slice(0, 7);
	const isPrivate = searchParams.get('scope') === 'private';
	function writeBudgetParams(patch: { account?: string | null; month?: string; scope?: string }) {
		const next = new URLSearchParams(searchParams);
		const account = patch.account === undefined ? accountId : patch.account;
		const nextMonth = patch.month ?? month;
		const scope = patch.scope ?? (isPrivate ? 'private' : 'shared');
		if (account) {next.set('account', account);}
		else {next.delete('account');}
		next.set('month', nextMonth);
		next.set('scope', scope);
		setSearchParams(next, { replace: true });
	}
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
			.get<{
				effectiveFrom: string | null;
				items: PlanLine[];
				facts: Array<{ categoryId: number; fact: string }>;
			}>('/budgets', {
				params: { accountId, month: `${month}-01`, private: isPrivate },
			})
			.then((response) => {
				setEffectiveFrom(response.data.effectiveFrom);
				const next: Record<number, string> = {};
				for (const item of response.data.items) {
					next[item.categoryId] = item.plannedSum;
				}
				setAmounts(next);
				const nextFacts: Record<number, string> = {};
				for (const fact of response.data.facts ?? []) {
					nextFacts[fact.categoryId] = fact.fact;
				}
				setFacts(nextFacts);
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
				<AccountSelect
					aria-label="Счёт"
					placeholder="Счёт"
					data={options}
					value={accountId}
					onChange={(value) => writeBudgetParams({ account: value })}
					allowDeselect={false}
					w={{ base: '100%', sm: 280 }}
				/>
				<Group justify="space-between">
					<Group>
						<input
							type="month"
							value={month}
							onChange={(event) => writeBudgetParams({ month: event.currentTarget.value })}
						/>
						<Switch
							label="Личный бюджет"
							checked={isPrivate}
							onChange={(event) =>
								writeBudgetParams({ scope: event.currentTarget.checked ? 'private' : 'shared' })
							}
						/>
					</Group>
					<Text size="sm" c="dimmed">
						Действует с {effectiveFrom ?? 'не задан'}
					</Text>
				</Group>
				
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
									<Text
										component={Link}
										to={`/journal?account=${accountId}&category=${category.id}&from=${month}-01`}
										size="sm"
									>
										{category.label}
									</Text>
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
									{facts[category.id] ?? '0'}
									{Number(facts[category.id] || 0) > Number(amounts[category.id] || 0) &&
									Number(amounts[category.id] || 0) > 0
										? ' ⚠'
										: ''}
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
