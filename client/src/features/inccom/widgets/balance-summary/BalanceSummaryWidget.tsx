import { useAccountsQuery } from '@inccom/entities/account';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { Loader, Stack, Text } from '@mantine/core';
import { useMemo } from 'react';

export function BalanceSummaryWidget() {
	const { data, isLoading } = useAccountsQuery();
	const totals = useMemo(() => {
		const byCurrency = new Map<string, number>();
		for (const account of data?.items ?? []) {
			const currency = account.currency || 'RUB';
			byCurrency.set(currency, (byCurrency.get(currency) ?? 0) + (account.balance ?? 0));
		}
		return [...byCurrency.entries()];
	}, [data?.items]);

	if (isLoading) {
		return <Loader />;
	}

	return (
		<Stack gap={2} mb="md" maw={640}>
			{totals.map(([currency, total]) => (
				<Stack key={currency} gap={2}>
					<Text size="xs" c="dimmed">
						{currency}
					</Text>
					<Text fz={32} fw={700} lh={1.1}>
						{formatBalance(total)} {currency}
					</Text>
				</Stack>
			))}
		</Stack>
	);
}
