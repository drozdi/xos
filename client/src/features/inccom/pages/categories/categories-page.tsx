import { CategotyAdd } from '@inccom/features/category/add';
import { CategoryList } from '@inccom/features/category/list';
import { CategoryCopyModal } from '@inccom/features/category-copy';
import { Template } from '@inccom/layouts';
import {
	Button,
	CloseButton,
	Group,
	SegmentedControl,
	Stack,
	TextInput,
} from '@mantine/core';
import { useState, type ReactNode } from 'react';
import { TbSearch } from 'react-icons/tb';
import { useParams } from 'react-router-dom';

export function CategoriesPage({
	embedded = false,
	accountId: propAccountId,
	toolbarStart,
}: {
	embedded?: boolean;
	accountId?: number;
	toolbarStart?: ReactNode;
}) {
	const { id } = useParams();
	const accountId = propAccountId ?? Number(id);
	const [copyOpen, setCopyOpen] = useState(false);
	const [search, setSearch] = useState('');
	const [type, setType] = useState<'expense' | 'income'>('expense');

	if (!accountId || Number.isNaN(accountId)) {
		return null;
	}

	return (
		<>
			{embedded ? null : <Template.Title>Статьи</Template.Title>}
			<Stack gap="md">
				<Group align="center" wrap="wrap" gap="sm">
					{toolbarStart}
					<SegmentedControl
						size="sm"
						value={type}
						onChange={(value) => setType(value === 'income' ? 'income' : 'expense')}
						data={[
							{ value: 'expense', label: 'Расход' },
							{ value: 'income', label: 'Доход' },
						]}
					/>
					<Button variant="default" onClick={() => setCopyOpen(true)}>
						Копировать на другой счёт
					</Button>
				</Group>
				<TextInput
					placeholder="Поиск статьи по названию или ключевым словам"
					value={search}
					onChange={(event) => setSearch(event.currentTarget.value)}
					leftSection={<TbSearch size={16} />}
					rightSection={
						search ? (
							<CloseButton
								size="sm"
								aria-label="Очистить поиск"
								onClick={() => setSearch('')}
							/>
						) : null
					}
					w="100%"
				/>
				<Stack gap="sm">
					<CategotyAdd account_id={accountId} type={type} />
					<CategoryList account_id={accountId} type={type} search={search} />
				</Stack>
			</Stack>
			<CategoryCopyModal
				opened={copyOpen}
				onClose={() => setCopyOpen(false)}
				defaultSourceAccountId={accountId}
				defaultType={type}
			/>
		</>
	);
}
