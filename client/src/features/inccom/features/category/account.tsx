import { useAccountsQuery } from '@inccom/entities/account';
import { useStoreUserProfile } from '@inccom/entities/user';
import { formatBalance } from '@inccom/shared/utils/number-format';
import { Template } from '@inccom/layouts';
import { Avatar, Loader, NavLink, Stack, Text, alpha } from '@mantine/core';
import { TbAccessPoint } from 'react-icons/tb';
import { Link } from 'react-router-dom';

function Item({ account }: { account: IAccount }) {
	const { userData } = useStoreUserProfile();
	return (
		<NavLink
			bg={account.color ? alpha(account.color, 0.5) : ''}
			component={Link}
			to={`/dictionaries/categories/${account.id}`}
			leftSection={
				<Avatar color="cyan" radius="xl">
					<TbAccessPoint size={90} />
				</Avatar>
			}
			label={
				<div>
					<Text fz="xs" tt="uppercase" fw={700} c="dimmed">
						{account.owner_id === userData?.id ? 'Мой' : account.owner}
					</Text>
					<Text fz="xl">{account.label}</Text>
					<Text fz="md">{formatBalance(account.balance)}</Text>
				</div>
			}
		 />
	);
}

export function CategoriesAccount() {
	const { data, isLoading } = useAccountsQuery();
	const accounts = data?.items ?? [];

	if (isLoading) {
		return <Loader />;
	}

	return (
		<Stack>
			<Template.Title>Статьи</Template.Title>
			{accounts.map((item) => (
				<Item key={item.id} account={item} />
			))}
		</Stack>
	);
}
