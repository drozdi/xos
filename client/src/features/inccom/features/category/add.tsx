import { useTransactionCategoryCreate } from '@inccom/entities/transaction-category';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { ActionIcon, Group, SimpleGrid, TagsInput, TextInput, type TextInputProps } from '@mantine/core';
import { useState } from 'react';
import { TbPlus } from 'react-icons/tb';

export function CategotyAdd({
	account_id,
	type,
	...props
}: TextInputProps & {
	account_id: ICategory['account_id'];
	type: string;
}) {
	const createMutation = useTransactionCategoryCreate();
	const [newLabel, setNewLabel] = useState('');
	const [keywords, setKeywords] = useState<string[]>([]);

	async function handlerSave() {
		const label = newLabel.trim();
		if (!label) {
			notification.error('Ошибка', 'Введите название статьи');
			return;
		}
		try {
			await createMutation.mutateAsync({
				account_id,
				type,
				label,
				keywords: keywords.join(', '),
			});
			setNewLabel('');
			setKeywords([]);
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	return (
		<Group wrap="nowrap" align="center" gap="xs" mt={props.mt}>
			<SimpleGrid cols={{ base: 1, sm: 2 }} spacing="xs" style={{ flex: 1 }}>
				<TextInput
					placeholder="Название статьи"
					value={newLabel}
					onChange={({ target }) => setNewLabel(target.value)}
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
			<ActionIcon onClick={() => void handlerSave()} loading={createMutation.isPending}>
				<TbPlus />
			</ActionIcon>
		</Group>
	);
}
