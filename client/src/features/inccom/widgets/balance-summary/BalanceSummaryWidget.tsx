import { useAccountsQuery } from '@inccom/entities/account';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { Loader, Stack, Text } from '@mantine/core';
import { useMemo } from 'react';

export function BalanceSummaryWidget() {
	const { data, isLoading } = useAccountsQuery();
	const totalBalance = useMemo(
		() => (data?.items ?? []).reduce((sum, account) => sum + (account.balance ?? 0), 0),
		[data?.items],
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
