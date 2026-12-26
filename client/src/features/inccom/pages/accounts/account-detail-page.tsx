import { useAccountQuery } from '@inccom/entities/account';
import { AccountForm } from '@inccom/features/account/form';
import { AccountParticipantsPanel } from '@inccom/features/account-participants';
import { Template } from '@inccom/layouts';
import { Loader, Tabs } from '@mantine/core';
import { useParams, useSearchParams } from 'react-router-dom';

export function AccountDetailPage() {
	const { id } = useParams();
	const [searchParams, setSearchParams] = useSearchParams();
	const accountId = Number(id);
	const { data: account, isLoading } = useAccountQuery(accountId);
	const requestedTab = searchParams.get('tab') ?? 'main';
	const tab = requestedTab === 'participants' ? 'participants' : 'main';

	if (isLoading) {
		return <Loader />;
	}

	return (
		<>
			<Template.Title>
				{account?.label ? `Счёт: ${account.label}` : 'Счёт'}
			</Template.Title>
			<Tabs
				value={tab}
				onChange={(value) => setSearchParams({ tab: value ?? 'main' }, { replace: true })}
			>
				<Tabs.List>
					<Tabs.Tab value="main">Основное</Tabs.Tab>
					<Tabs.Tab value="participants">Участники</Tabs.Tab>
				</Tabs.List>
				<Tabs.Panel value="main" pt="md">
					<AccountForm id={accountId} />
				</Tabs.Panel>
				<Tabs.Panel value="participants" pt="md">
					<AccountParticipantsPanel
						accountId={accountId}
						participants={account?.participants ?? account?.users ?? []}
						isMaster={account?.isMaster === true}
					/>
				</Tabs.Panel>
			</Tabs>
		</>
	);
}
