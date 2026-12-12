import { useTransactionCategoryCreate } from '@inccom/entities/transaction-category';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import { ActionIcon, Group, Stack, TagsInput, TextInput, type TextInputProps } from '@mantine/core';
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
	const [alias, setAlias] = useState('');

	async function handlerSave() {
		const label = newLabel.trim();
		if (!label) {
			notification.error('Ошибка', 'Введите название!');
			return;
		}
		try {
			await createMutation.mutateAsync({
				account_id,
				type,
				label,
				keywords: keywords.join(', '),
				alias,
			});
			setNewLabel('');
			setKeywords([]);
			setAlias('');
		} catch (error) {
			notification.error('Ошибка', getErrorMessage(error));
		}
	}

	function handlerKeyPress({ key }: React.KeyboardEvent) {
		if (key === 'Enter') {
			void handlerSave();
		}
	}

	return (
		<Stack gap="xs" mt={props.mt}>
			<Group wrap="nowrap" align="center" gap="xs">
				<TextInput
					{...props}
					mt={0}
					style={{ flex: 1 }}
					placeholder="Название статьи"
					value={newLabel}
					onChange={({ target }) => setNewLabel(target.value)}
					onKeyDown={handlerKeyPress}
				/>
				<TextInput
					style={{ flex: 1 }}
					placeholder="От банка"
					value={alias}
					onChange={({ target }) => setAlias(target.value)}
				/>
				<ActionIcon onClick={() => void handlerSave()} loading={createMutation.isPending}>
					<TbPlus />
				</ActionIcon>
			</Group>
			<TagsInput
				w="100%"
				placeholder="Ключевые слова"
				value={keywords}
				onChange={setKeywords}
				clearable
			/>
		</Stack>
	);
}
