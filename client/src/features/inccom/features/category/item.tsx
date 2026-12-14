import {
	useTransactionCategoryDelete,
	useTransactionCategoryUpdate,
} from '@inccom/entities/transaction-category';
import { useStoreUserProfile } from '@inccom/entities/user';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import {
	buildTransactionCategoriesQueryParams,
	useTransactionCategoriesQuery,
} from '@inccom/entities/transaction-category';
import { ActionIcon, Badge, Button, Group, Select, TagsInput, Text, TextInput, Tooltip } from '@mantine/core';
import axios from 'axios';
import { useState } from 'react';
import { TbFileDots, TbFileLike, TbLock, TbX } from 'react-icons/tb';

function splitKeywords(value: string | null | undefined): string[] {
	return (value ?? '')
		.split(/[,;\n]+/)
		.map((part) => part.trim())
		.filter(Boolean);
}

export function CategotyItem({ category }: { category: ICategory }) {
	const updateMutation = useTransactionCategoryUpdate();
	const deleteMutation = useTransactionCategoryDelete();
	const { userData } = useStoreUserProfile();
	const [isEdit, setEdit] = useState(false);
	const [replaceMode, setReplaceMode] = useState(false);
	const [replaceWith, setReplaceWith] = useState<string | null>(null);
	const others = useTransactionCategoriesQuery(
		buildTransactionCategoriesQueryParams(category.account_id),
		{ enabled: replaceMode && Boolean(category.account_id) },
	);
	const isAction = category.owner_id === userData?.id;
	const [label, setLabel] = useState(category.label);
	const [alias, setAlias] = useState(category.alias ?? '');
	const [keywords, setKeywords] = useState<string[]>(splitKeywords(category.keywords));
	const isSaving = updateMutation.isPending || deleteMutation.isPending;

	async function handlerSave() {
		try {
			await updateMutation.mutateAsync({
				id: category.id,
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
				nextReplace ? { id: categoryToRemove.id, replaceWith: nextReplace } : categoryToRemove.id,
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
				<TbLock size={16} />
				<Text>{category.label}</Text>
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

	if (isEdit && isAction) {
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

	return (
		<div style={{ flex: 1, minWidth: 0 }}>
			<Group wrap="nowrap" gap="sm">
				<Text style={{ flex: 1 }}>{category.label}</Text>
				<Text size="sm" c="dimmed" style={{ flex: 1 }}>
					{category.alias || '—'}
				</Text>
				{isAction ? (
					<Group gap={4} wrap="nowrap">
						<Tooltip label="Изменить">
							<ActionIcon
								loading={isSaving}
								color="yellow"
								onClick={() => {
									setLabel(category.label);
									setAlias(category.alias ?? '');
									setKeywords(splitKeywords(category.keywords));
									setEdit(true);
								}}
							>
								<TbFileDots />
							</ActionIcon>
						</Tooltip>
						<Tooltip label="Удалить">
							<ActionIcon
								loading={isSaving}
								color="red"
								onClick={() => void handlerRemove(category)}
							>
								<TbX />
							</ActionIcon>
						</Tooltip>
					</Group>
				) : null}
			</Group>
			{splitKeywords(category.keywords).length > 0 ? (
				<Group gap={6} mt={4}>
					{splitKeywords(category.keywords).map((keyword) => (
						<Badge key={keyword} variant="light" size="sm">
							{keyword}
						</Badge>
					))}
				</Group>
			) : null}
		</div>
	);
}
