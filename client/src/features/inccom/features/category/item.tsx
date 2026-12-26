import {
	buildTransactionCategoriesQueryParams,
	useTransactionCategoriesQuery,
	useTransactionCategoryDelete,
	useTransactionCategoryUpdate,
} from '@inccom/entities/transaction-category';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { ActionIcon, Button, Group, Select, SimpleGrid, TagsInput, Text, TextInput } from '@mantine/core';
import axios from 'axios';
import { memo, useState } from 'react';
import { TbFileLike, TbLock } from 'react-icons/tb';

function splitKeywords(value: string | null | undefined): string[] {
	return (value ?? '')
		.split(/[,;\n]+/)
		.map((part) => part.trim())
		.filter(Boolean);
}

export const CategotyItem = memo(({
	category,
	canManage = false,
}: {
	category: ICategory;
	canManage?: boolean;
}) => {
	const updateMutation = useTransactionCategoryUpdate();
	const deleteMutation = useTransactionCategoryDelete();
	const [isEdit, setEdit] = useState(false);
	const [replaceMode, setReplaceMode] = useState(false);
	const [replaceWith, setReplaceWith] = useState<string | null>(null);
	const others = useTransactionCategoriesQuery(
		buildTransactionCategoriesQueryParams(category.account_id),
		{ enabled: replaceMode && Boolean(category.account_id) },
	);
	const [label, setLabel] = useState(category.label);
	const [keywords, setKeywords] = useState<string[]>(splitKeywords(category.keywords));
	const isSaving = updateMutation.isPending || deleteMutation.isPending;

	async function handlerSave() {
		try {
			await updateMutation.mutateAsync({
				id: category.id,
				account_id: category.account_id,
				label: label.trim(),
				keywords: keywords.join(', '),
			});
			setEdit(false);
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	async function handlerRemove(categoryToRemove: ICategory, nextReplace?: number) {
		try {
			await deleteMutation.mutateAsync(
				nextReplace
					? {
							id: categoryToRemove.id,
							replaceWith: nextReplace,
							account_id: categoryToRemove.account_id,
						}
					: { id: categoryToRemove.id, account_id: categoryToRemove.account_id },
			);
			setReplaceMode(false);
		} catch (error) {
			if (axios.isAxiosError(error) && error.response?.status === 409) {
				setReplaceMode(true);
				notification.error('Статья используется', 'Выберите статью, куда перенести операции.');
				return;
			}
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	if (category.isDefault) {
		return (
			<Group gap="xs">
				<TbLock size={14} />
				<Text size="xs">{category.label}</Text>
			</Group>
		);
	}

	if (replaceMode) {
		return (
			<Group wrap="nowrap" gap="xs">
				<Select
					placeholder="Перенести в…"
					data={(others.data?.items ?? [])
						.filter((item) => item.id !== category.id && item.type === category.type)
						.map((item) => ({ value: String(item.id), label: item.label }))}
					value={replaceWith}
					onChange={setReplaceWith}
					searchable
					style={{ flex: 1 }}
				/>
				<Button
					size="xs"
					disabled={!replaceWith}
					loading={deleteMutation.isPending}
					onClick={() => void handlerRemove(category, Number(replaceWith))}
				>
					Перенести
				</Button>
			</Group>
		);
	}

	if (isEdit) {
		return (
			<div style={{ flex: 1, minWidth: 0 }}>
				<Group wrap="nowrap" gap="xs" align="center">
					<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" style={{ flex: 1 }}>
						<TextInput
							placeholder="Название"
							value={label}
							onChange={({ target }) => setLabel(target.value)}
							onKeyDown={(event) => {
								if (event.key === 'Enter') {
									void handlerSave();
								}
							}}
						/>
						<TagsInput
							placeholder="Ключевые слова"
							value={keywords}
							onChange={setKeywords}
							clearable
						/>
					</SimpleGrid>
					<ActionIcon loading={isSaving} color="green" onClick={() => void handlerSave()}>
						<TbFileLike />
					</ActionIcon>
				</Group>
			</div>
		);
	}

	const words = splitKeywords(category.keywords).join(', ');
	const line = `${category.label}${words ? ` (${words})` : ''}`;

	return (
		<div style={{ flex: 1, minWidth: 0 }}>
			<Group wrap="nowrap" gap="sm" justify="space-between">
				<Text size="xs" style={{ flex: 1 }} lineClamp={1}>
					{line}
				</Text>
				{canManage ? (
				<Group gap={4} wrap="nowrap">
					<Button
						size="compact-xs"
						variant="subtle"
						loading={isSaving}
						onClick={() => {
							setLabel(category.label);
							setKeywords(splitKeywords(category.keywords));
							setEdit(true);
						}}
					>
						Изменить
					</Button>
					<Button
						size="compact-xs"
						variant="subtle"
						color="red"
						loading={isSaving}
						onClick={() => void handlerRemove(category)}
					>
						Удалить
					</Button>
				</Group>
				) : null}
			</Group>
		</div>
	);
});
