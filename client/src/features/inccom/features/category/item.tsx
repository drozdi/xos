import {
	useTransactionCategoryDelete,
	useTransactionCategoryUpdate,
} from '@inccom/entities/transaction-category';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import {
	buildTransactionCategoriesQueryParams,
	useTransactionCategoriesQuery,
} from '@inccom/entities/transaction-category';
import { ActionIcon, Button, Group, Select, TagsInput, Text, TextInput } from '@mantine/core';
import axios from 'axios';
import { useState } from 'react';
import { TbFileLike, TbLock } from 'react-icons/tb';

function splitKeywords(value: string | null | undefined): string[] {
	return (value ?? '')
		.split(/[,;\n]+/)
		.map((part) => part.trim())
		.filter(Boolean);
}

export function CategotyItem({ category }: { category: ICategory }) {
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
	const [alias, setAlias] = useState(category.alias ?? '');
	const [keywords, setKeywords] = useState<string[]>(splitKeywords(category.keywords));
	const isSaving = updateMutation.isPending || deleteMutation.isPending;

	async function handlerSave() {
		try {
			await updateMutation.mutateAsync({
				id: category.id,
				account_id: category.account_id,
				label: label.trim(),
				alias,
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
					<TextInput
						style={{ flex: 1 }}
						placeholder="Название"
						value={label}
						onChange={({ target }) => setLabel(target.value)}
						onKeyDown={(event) => {
							if (event.key === 'Enter') {
								void handlerSave();
							}
						}}
					/>
					<TextInput
						style={{ flex: 1 }}
						placeholder="От банка"
						value={alias}
						onChange={({ target }) => setAlias(target.value)}
					/>
					<ActionIcon
						loading={isSaving}
						color="green"
						onClick={() => void handlerSave()}
					>
						<TbFileLike />
					</ActionIcon>
				</Group>
				<TagsInput
					mt={6}
					w="100%"
					placeholder="Ключевые слова"
					value={keywords}
					onChange={setKeywords}
					clearable
				/>
			</div>
		);
	}

	const words = splitKeywords(category.keywords).join(', ');
	const bank = category.alias?.trim() ?? '';
	const line = `${category.label}${words ? ` (${words})` : ''}${bank ? ` "${bank}"` : ''}`;

	return (
		<div style={{ flex: 1, minWidth: 0 }}>
			<Group wrap="nowrap" gap="sm" justify="space-between">
				<Text size="xs" style={{ flex: 1 }} lineClamp={1}>{line}</Text>
				<Group gap={4} wrap="nowrap">
					<Button
						size="compact-xs"
						variant="subtle"
						loading={isSaving}
						onClick={() => {
							setLabel(category.label);
							setAlias(category.alias ?? '');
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
			</Group>
		</div>
	);
}
