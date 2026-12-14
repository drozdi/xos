import { useAccountDelete, useAccountQuery } from '@inccom/entities/account';
import { useStoreUserProfile } from '@inccom/entities/user';
import { AccountForm } from '@inccom/features/account/form';
import { AccountParticipantsPanel } from '@inccom/features/account-participants';
import { CategoriesPage } from '@inccom/pages/categories/categories-page';
import { confirmAction } from '@/core/confirm/confirmAction';
import { Template } from '@inccom/layouts';
import { Button, Loader, Stack, Tabs } from '@mantine/core';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';

export function AccountDetailPage() {
	const { id } = useParams();
	const accountId = Number(id);
	const navigate = useNavigate();
	const { data: account, isLoading } = useAccountQuery(accountId);
	const { userData } = useStoreUserProfile();
	const deleteAccount = useAccountDelete();
	const [tab, setTab] = useState<string | null>('main');

	if (isLoading) {
		return <Loader />;
	}

	return (
		<>
			<Template.Title>
				{account?.label ? `Счёт: ${account.label}` : 'Счёт'}
			</Template.Title>
			<Tabs value={tab} onChange={setTab}>
				<Tabs.List style={{ flexWrap: 'nowrap', overflowX: 'auto' }}>
					<Tabs.Tab value="main">Основное</Tabs.Tab>
					<Tabs.Tab value="users">Участники</Tabs.Tab>
					<Tabs.Tab value="articles">Статьи</Tabs.Tab>
				</Tabs.List>
				<Tabs.Panel value="main" pt="md">
					<Stack>
						<AccountForm id={accountId} />
						{account?.isMaster ? (
							<Button
								color="red"
								variant="light"
								w="fit-content"
								onClick={() =>
									confirmAction({
										title: 'Удалить счёт',
										message: 'Удалить можно только пустой счёт, без операций.',
										confirmLabel: 'Удалить',
										confirmColor: 'red',
										onConfirm: async () => {
											await deleteAccount.mutateAsync(accountId);
											navigate('/accounts');
										},
									})
								}
							>
								Удалить счёт
							</Button>
						) : null}
					</Stack>
				</Tabs.Panel>
				<Tabs.Panel value="users" pt="md">
					<AccountParticipantsPanel
						accountId={accountId}
						participants={account?.participants ?? []}
						canManage={Boolean(account?.isMaster)}
						currentUserId={userData?.id}
					/>
				</Tabs.Panel>
				<Tabs.Panel value="articles" pt="md">
					<CategoriesPage embedded />
				</Tabs.Panel>
			</Tabs>
		</>
	);
}
