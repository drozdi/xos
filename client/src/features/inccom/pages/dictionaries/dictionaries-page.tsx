import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { Template } from '@inccom/layouts';
import { CategoriesPage } from '@inccom/pages/categories/categories-page';
import { ItemsListPage } from '@inccom/pages/items/items-list-page';
import { readDefaultAccountId } from '@inccom/shared/lib/default-account';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { Button, Loader, Stack, Tabs, Text } from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';

export function DictionariesPage({ activeTab }: { activeTab: 'categories' | 'items' }) {
	const { id } = useParams();
	const navigate = useNavigate();
	const accountsQuery = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const accounts = accountsQuery.data?.items ?? [];
	const accountOptions = useMemo(
		() => buildAccountSelectOptions(accounts, accountTypes.findLabelByCode),
		[accounts, accountTypes.findLabelByCode],
	);
	const [defaultAccountId, setDefaultAccountId] = useState<number | undefined>();
	const [defaultLoaded, setDefaultLoaded] = useState(false);

	useEffect(() => {
		let cancelled = false;
		void readDefaultAccountId()
			.then((id) => {
				if (!cancelled) {
					setDefaultAccountId(id);
					setDefaultLoaded(true);
				}
			})
			.catch(() => {
				if (!cancelled) {
					setDefaultAccountId(undefined);
					setDefaultLoaded(true);
				}
			});
		return () => {
			cancelled = true;
		};
	}, []);

	const paramId = Number(id);
	const selectedAccountId = (() => {
		if (paramId > 0 && accounts.some((account) => account.id === paramId)) {
			return paramId;
		}
		if (defaultAccountId && accounts.some((account) => account.id === defaultAccountId)) {
			return defaultAccountId;
		}
		return accounts[0]?.id;
	})();

	function handleTabChange(value: string | null) {
		if (value === 'items') {
			navigate('/dictionaries/items');
			return;
		}
		navigate(
			selectedAccountId
				? `/dictionaries/categories/${selectedAccountId}`
				: '/dictionaries/categories',
		);
	}

	return (
		<>
			<Template.Title>Справочники</Template.Title>
			<Tabs value={activeTab} onChange={handleTabChange}>
				<Tabs.List>
					<Tabs.Tab value="categories">Статьи</Tabs.Tab>
					<Tabs.Tab value="items">Товары</Tabs.Tab>
				</Tabs.List>
				<Tabs.Panel value="categories" pt="md">
					{accountsQuery.isLoading || !defaultLoaded ? (
						<Loader size="sm" />
					) : accounts.length === 0 ? (
						<Stack gap="sm">
							<Text size="sm" c="dimmed">
								Чтобы работать со статьями, сначала создайте счёт.
							</Text>
							<Button component={Link} to="/accounts/new" w="fit-content">
								Создать счёт
							</Button>
						</Stack>
					) : (
						<Stack gap="md">
							{selectedAccountId ? (
								<CategoriesPage
									key={selectedAccountId}
									accountId={selectedAccountId}
									embedded
									toolbarStart={
										<AccountSelect
											aria-label="Счёт"
											placeholder="Счёт"
											data={accountOptions}
											value={String(selectedAccountId)}
											onChange={(value) => {
												if (value) {
													navigate(`/dictionaries/categories/${value}`, { replace: true });
												}
											}}
											allowDeselect={false}
											w={{ base: '100%', sm: 280 }}
										/>
									}
								/>
							) : null}
						</Stack>
					)}
				</Tabs.Panel>
				<Tabs.Panel value="items" pt="md">
					<ItemsListPage embedded />
				</Tabs.Panel>
			</Tabs>
		</>
	);
}
