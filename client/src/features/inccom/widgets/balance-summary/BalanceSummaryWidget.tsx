import { useAccountsQuery } from '@inccom/entities/account';
import { Loader, Stack, Text } from '@mantine/core';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { useMemo } from 'react';

export function BalanceSummaryWidget() {
	const { data, isLoading } = useAccountsQuery();
	const accounts = data?.items ?? [];

	const totalBalance = useMemo(
		() => accounts.reduce((sum, account) => sum + (account.balance ?? 0), 0),
		[accounts],
	);

	if (isLoading) {
		return <Loader />;
	}

	return (
		<Stack gap={2} mb="md" maw={640}>
			<Text size="xs" c="dimmed">
				Все счета
			</Text>
			<Text fz={32} fw={700} lh={1.1}>
				{formatBalance(totalBalance)}
			</Text>
		</Stack>
	);
}
