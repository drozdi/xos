import { CategotyAdd } from '@inccom/features/category/add';
import { CategoryList } from '@inccom/features/category/list';
import { CategoryCopyModal } from '@inccom/features/category-copy';
import { Template } from '@inccom/layouts';
import { Button, SimpleGrid, Stack, Text } from '@mantine/core';
import { useState } from 'react';
import { useParams } from 'react-router-dom';

function ArticleTree({ accountId, type, title }: { accountId: number; type: string; title: string }) {
	return (
		<Stack gap="xs">
			<Text fw={600}>{title}</Text>
			<CategotyAdd account_id={accountId} type={type} />
			<CategoryList account_id={accountId} type={type} />
		</Stack>
	);
}

export function CategoriesPage({ embedded = false }: { embedded?: boolean }) {
	const { id } = useParams();
	const accountId = Number(id);
	const [copyOpen, setCopyOpen] = useState(false);

	return (
		<>
			{embedded ? null : <Template.Title>Статьи</Template.Title>}
			<Stack gap="md">
				<Button variant="default" w="fit-content" onClick={() => setCopyOpen(true)}>
					Копировать на другой счёт
				</Button>
				<SimpleGrid cols={{ base: 1, sm: 2 }}>
					<ArticleTree accountId={accountId} type="expense" title="Расход" />
					<ArticleTree accountId={accountId} type="income" title="Доход" />
				</SimpleGrid>
			</Stack>
			<CategoryCopyModal
				opened={copyOpen}
				onClose={() => setCopyOpen(false)}
				defaultSourceAccountId={accountId}
			/>
		</>
	);
}
