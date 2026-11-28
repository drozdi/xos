import { useItemsQuery } from '@inccom/entities/item';
import type { ITransactionCreateItem } from '@inccom/entities/transaction';
import {
	ActionIcon,
	Button,
	Group,
	NumberInput,
	Select,
	Stack,
	Text,
} from '@mantine/core';
import { useMemo } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';

interface TransactionItemsEditorProps {
	items: ITransactionCreateItem[];
	onChange: (items: ITransactionCreateItem[]) => void;
	disabled?: boolean;
}

const emptyItem = (): ITransactionCreateItem => ({
	itemId: 0,
	quantity: '1',
	price: '0',
});

export function TransactionItemsEditor({
	items,
	onChange,
	disabled = false,
}: TransactionItemsEditorProps) {
	const { data: itemsData } = useItemsQuery({ limit: 100, offset: 0 });

	const itemOptions = useMemo(
		() =>
			(itemsData?.items ?? []).map((item) => ({
				value: String(item.id),
				label: item.unit ? `${item.name} (${item.unit})` : item.name,
			})),
		[itemsData?.items],
	);

	function optionsFor(item: ITransactionCreateItem) {
		if (item.itemId > 0 || !item.name?.trim()) {
			return itemOptions;
		}
		return [
			{ value: `name:${item.name}`, label: `${item.name} (новый)` },
			...itemOptions,
		];
	}

	function updateItem(
		index: number,
		patch: Partial<ITransactionCreateItem>,
	) {
		onChange(
			items.map((item, itemIndex) =>
				itemIndex === index ? { ...item, ...patch } : item,
			),
		);
	}

	function addItem() {
		onChange([...items, emptyItem()]);
	}

	function removeItem(index: number) {
		onChange(items.filter((_, itemIndex) => itemIndex !== index));
	}

	return (
		<Stack gap="sm">
			<Group justify="space-between">
				<Text fw={500}>Позиции чека</Text>
				<Button
					size="xs"
					variant="light"
					leftSection={<FiPlus size={14} />}
					onClick={addItem}
					disabled={disabled}
				>
					Добавить
				</Button>
			</Group>
			{items.length === 0 ? (
					<Text size="sm" c="dimmed">
						Добавьте товары
					</Text>
			) : (
				items.map((item, index) => (
					<Group key={index} align="flex-end" wrap="nowrap">
						<Select
							label="Товар"
							data={optionsFor(item)}
							value={
								item.itemId
									? String(item.itemId)
									: item.name
										? `name:${item.name}`
										: null
							}
							onChange={(value) => {
								if (!value || value.startsWith('name:')) {
									updateItem(index, {
										itemId: 0,
										name: value?.startsWith('name:')
											? value.slice(5)
											: item.name,
									});
									return;
								}
								updateItem(index, { itemId: Number(value), name: undefined });
							}}
							placeholder="Выберите товар"
							searchable
							disabled={disabled}
							style={{ flex: 2 }}
						/>
						<NumberInput
							label="Кол-во"
							value={Number(item.quantity)}
							onChange={(value) =>
								updateItem(index, {
									quantity: String(value ?? 0),
								})
							}
							min={0}
							decimalScale={3}
							disabled={disabled}
							style={{ flex: 1 }}
						/>
						<NumberInput
							label="Цена"
							value={Number(item.price)}
							onChange={(value) =>
								updateItem(index, {
									price: String(value ?? 0),
								})
							}
							min={0}
							decimalScale={2}
							disabled={disabled}
							style={{ flex: 1 }}
						/>
						<ActionIcon
							variant="subtle"
							color="red"
							onClick={() => removeItem(index)}
							disabled={disabled}
							aria-label="Удалить позицию"
						>
							<FiTrash2 size={16} />
						</ActionIcon>
					</Group>
				))
			)}
		</Stack>
	);
}
