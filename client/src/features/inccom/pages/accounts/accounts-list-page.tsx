import { api } from '@inccom/shared/api';
import { Template } from '@inccom/layouts';
import { AccountListWidget, BalanceSummaryWidget } from '@inccom/widgets';
import { Anchor, Group, Stack, Text } from '@mantine/core';
import { Link } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';

interface OverviewResponse {
	budget: Array<{
		accountId: number;
		lines: Array<{ label: string; categoryId: number; planned: string; fact: string; over: boolean }>;
	}>;
	operations: Array<{ id: number; amount: string; comment: string | null; sellerName: string | null; type: string }>;
}

export function AccountsListPage() {
	const overview = useQuery({
		queryKey: ['inccom-overview'],
		queryFn: async () => (await api.get<OverviewResponse>('/overview')).data,
	});
	const warnings = (overview.data?.budget ?? []).flatMap((account) =>
		account.lines.filter((line) => line.over),
	);

	return (
		<>
			<Template.Title>Обзор</Template.Title>
			<BalanceSummaryWidget />
			{warnings.length > 0 ? (
				<Stack gap={4} mb="md">
					<Text fw={600} size="sm">Превышение бюджета</Text>
					{warnings.map((line) => (
						<Anchor key={line.categoryId} component={Link} to="/budget" size="sm" c="red">
							{line.label || `Статья ${line.categoryId}`}: Превышение, факт {line.fact}, план {line.planned}
						</Anchor>
					))}
				</Stack>
			) : null}
			<AccountListWidget />
			<Group gap="md" mt="sm">
				<Anchor component={Link} to="/transactions">Журнал</Anchor>
				<Anchor component={Link} to="/budget">Бюджет</Anchor>
			</Group>
			{(overview.data?.operations.length ?? 0) > 0 ? (
				<Stack gap={4} mt="md">
					<Text fw={600} size="sm">Последние операции</Text>
					{overview.data?.operations.map((operation) => (
						<Text key={operation.id} size="sm">
							{operation.type === 'expense' ? '−' : '+'}
							{operation.amount} {operation.comment || operation.sellerName || 'Операция'}
						</Text>
					))}
				</Stack>
			) : null}
		</>
	);
}
