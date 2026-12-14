import { CategotyAdd } from '@inccom/features/category/add';
import { CategoryList } from '@inccom/features/category/list';
import { CategoryCopyModal } from '@inccom/features/category-copy';
import { Template } from '@inccom/layouts';
import { Button, SegmentedControl, Stack } from '@mantine/core';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

export function CategoriesPage({ embedded = false }: { embedded?: boolean }) {
	const { id } = useParams();
	const accountId = Number(id);
	const [copyOpen, setCopyOpen] = useState(false);
	const [type, setType] = useState('expense');

	return (
		<>
			{embedded ? null : <Template.Title>Статьи</Template.Title>}
			<Stack gap="md">
				<SegmentedControl
					value={type}
					onChange={setType}
					data={[
						{ value: 'expense', label: 'Расход' },
						{ value: 'income', label: 'Доход' },
					]}
					w="fit-content"
				/>
				<Button variant="default" w="fit-content" onClick={() => setCopyOpen(true)}>
					Копировать на другой счёт
				</Button>
				<CategotyAdd account_id={accountId} type={type} />
				<CategoryList account_id={accountId} type={type} />
			</Stack>
			<CategoryCopyModal
				opened={copyOpen}
				onClose={() => setCopyOpen(false)}
				defaultSourceAccountId={accountId}
			/>
		</>
	);
}
