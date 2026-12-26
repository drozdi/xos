import { Template } from '@inccom/layouts';
import { api } from '@inccom/shared/api';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { AccountListWidget } from '@inccom/widgets';
import { Badge, Group, Stack, Text } from '@mantine/core';
import { useQuery } from '@tanstack/react-query';
import dayjs from 'dayjs';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import classes from './main-page.module.css';

interface OverviewAccount {
	id: number;
	label: string;
	currency: string;
	balance: string;
	color: string | null;
}

interface OverviewOperation {
	id: number;
	accountId: number;
	type: string;
	amount: string;
	date: string | null;
	comment: string | null;
	sellerName: string | null;
	transferId: number | null;
}

interface OverviewResponse {
	balances: Array<{ currency: string; total: string }>;
	accounts?: OverviewAccount[];
	budget: Array<{
		accountId: number;
		lines: Array<{ label: string; planned: string; fact: string; over: boolean }>;
	}>;
	operations: OverviewOperation[];
}

export function MainPage() {
	const overview = useQuery({
		queryKey: ['overview'],
		queryFn: async () => (await api.get<OverviewResponse>('/overview')).data,
	});
	const data = overview.data;
	const accountById = useMemo(
		() => new Map((data?.accounts ?? []).map((account) => [account.id, account])),
		[data?.accounts],
	);

	return (
		<>
			<Template.Title>Обзор</Template.Title>
			<Stack gap="lg" maw={720}>
				<Group>
					{(data?.balances ?? []).map((row) => (
						<Text key={row.currency} fw={600}>
							{formatBalance(row.total)} {row.currency}
						</Text>
					))}
				</Group>
				{(data?.budget ?? []).some((account) => account.lines.some((line) => line.over)) ? (
					<Stack gap={4}>
						<Text size="sm" fw={600}>
							Превышение бюджета
						</Text>
						{data?.budget.flatMap((account) =>
							account.lines
								.filter((line) => line.over)
								.map((line) => (
									<Text
										key={`${account.accountId}-${line.label}`}
										size="sm"
										component={Link}
										to={`/budget?account=${account.accountId}&month=${new Date().toISOString().slice(0, 7)}`}
									>
										{line.label}: факт {formatBalance(line.fact)} из {formatBalance(line.planned)}
									</Text>
								)),
						)}
					</Stack>
				) : null}
				<AccountListWidget />
				<Stack gap={4}>
					<Group justify="space-between">
						<Text size="sm" fw={600}>
							Последние операции
						</Text>
						<Group gap="md">
							<Text size="sm" component={Link} to="/journal">
								Журнал
							</Text>
							<Text size="sm" component={Link} to="/budget">
								Бюджет
							</Text>
						</Group>
					</Group>
					{!overview.isLoading && (data?.operations ?? []).length === 0 ? (
						<Text size="sm" c="dimmed">
							Операций пока нет
						</Text>
					) : null}
					{(data?.operations ?? []).map((operation) => {
						const editTo = operation.transferId
							? `/transfer/${operation.transferId}/edit`
							: `/operation/${operation.id}/edit`;
						const comment = operation.comment?.trim() || '';
						const seller = operation.sellerName?.trim() || '';
						const title =
							comment || seller || (operation.transferId ? 'Перевод' : 'Операция');
						const subtitle = [
							operation.date ? dayjs(operation.date).format('DD.MM.YYYY') : null,
							accountById.get(operation.accountId)?.label ?? null,
							comment && seller && comment !== seller ? seller : null,
						]
							.filter(Boolean)
							.join(' · ');
						const currency = accountById.get(operation.accountId)?.currency;

						return (
							<Link key={operation.id} to={editTo} className={classes.operationRow}>
								<Stack gap={2} style={{ minWidth: 0, flex: 1 }}>
									<Text size="sm" fw={500} lineClamp={1}>
										{title}
									</Text>
									<Text size="xs" c="dimmed" lineClamp={1}>
										{subtitle}
									</Text>
								</Stack>
								<Badge
									color={operation.type === 'expense' ? 'red' : 'green'}
									variant="light"
									style={{ flexShrink: 0 }}
								>
									{operation.type === 'expense' ? '−' : '+'}
									{formatBalance(operation.amount)}
									{currency ? ` ${currency}` : ''}
								</Badge>
							</Link>
						);
					})}
				</Stack>
			</Stack>
		</>
	);
}
