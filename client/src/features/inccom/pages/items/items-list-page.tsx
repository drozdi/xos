import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { useItemDelete, useItemsQuery } from '@inccom/entities/item';
import type { IItem } from '@inccom/entities/item/model/types';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import { Template } from '@inccom/layouts';
import { DataColumn, TableData, TableSearch } from '@inccom/shared/ui/table';
import { Anchor, Button, Group, Stack } from '@mantine/core';
import { useCallback, useMemo, useState } from 'react';
import { TbPencil, TbTrash } from 'react-icons/tb';
import { Link, useNavigate } from 'react-router-dom';

function formatEmptyValue(value: string | null | undefined): string {
	return value?.trim() ? value : '—';
}

export function ItemsListPage({ embedded = false }: { embedded?: boolean }) {
	const navigate = useNavigate();
	const [accountId, setAccountId] = useState<string | null>(null);
	const [search, setSearch] = useState('');
	const accountsQuery = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const accountOptions = useMemo(
		() =>
			buildAccountSelectOptions(
				accountsQuery.data?.items ?? [],
				accountTypes.findLabelByCode,
			),
		[accountsQuery.data?.items, accountTypes.findLabelByCode],
	);
	const queryParams = useMemo(
		() => ({
			limit: 100,
			offset: 0,
			...(accountId ? { account: Number(accountId) } : {}),
			...(search.trim() ? { search: search.trim() } : {}),
		}),
		[accountId, search],
	);
	const { data, isLoading } = useItemsQuery(queryParams);
	const deleteMutation = useItemDelete();
	const items = data?.items ?? [];

	const handleDelete = useCallback(
		async (id: number) => {
			await deleteMutation.mutateAsync(id);
		},
		[deleteMutation],
	);

	const rowActions = useMemo(
		() => [
			{
				id: 'edit',
				label: 'Редактировать',
				icon: <TbPencil size={16} />,
				onClick: (item: IItem) => navigate(`/dictionaries/items/${item.id}`),
			},
			{
				id: 'delete',
				label: 'Удалить',
				icon: <TbTrash size={16} />,
				color: 'red',
				onClick: (item: IItem) => {
					void handleDelete(item.id);
				},
			},
		],
		[handleDelete, navigate],
	);

	const hasFilters = accountId !== null || search.trim().length > 0;
	const emptyText = hasFilters ? 'Товары не найдены' : 'Товаров нет';

	return (
		<>
			{embedded ? null : <Template.Title>Товары</Template.Title>}
			<Stack gap="md">
				<Group justify="space-between" align="center" wrap="wrap">
					<Group align="center" wrap="wrap">
						<TableSearch
							aria-label="Название"
							placeholder="Введите название товара"
							onChange={setSearch}
							maw={320}
							w="100%"
						/>
						<AccountSelect
							aria-label="Счёт"
							data={accountOptions}
							value={accountId}
							onChange={setAccountId}
							clearable
							placeholder="Все счета"
							w={280}
						/>
					</Group>
					<Button component={Link} to="/dictionaries/items/new">
						Создать товар
					</Button>
				</Group>
				<TableData<IItem>
					data={items}
					loading={isLoading}
					rowActions={rowActions}
					rowActionsOnHover={false}
					withPagination={false}
					withTableBorder
					storage="items.list"
					noDataText={emptyText}
					w="100%"
				>
					<DataColumn<IItem>
						field="name"
						header="Название"
						sortable
						resizable
						body={(item) => (
							<Anchor component={Link} to={`/dictionaries/items/${item.id}`}>
								{item.name}
							</Anchor>
						)}
					/>
					{accountId ? (
						<DataColumn<IItem>
							field="categoryLabel"
							header="Статья"
							sortable={false}
							resizable
							body={(item) => item.categoryLabel?.trim() || '—'}
						/>
					) : null}
					<DataColumn<IItem>
						field="unit"
						header="Ед. изм."
						sortable
						resizable
						body={(item) => formatEmptyValue(item.unit)}
					/>
					<DataColumn<IItem>
						field="description"
						header="Описание"
						sortable
						resizable
						ellipsis
						body={(item) => formatEmptyValue(item.description)}
					/>
					<DataColumn<IItem & { _actions?: unknown }>
						field="_actions"
						actions
						actionsAt="end"
						header=""
						width={88}
					/>
				</TableData>
			</Stack>
		</>
	);
}
