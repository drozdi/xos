import { useItemsQuery } from '@inccom/entities/item';
import type { ITransactionCreateItem } from '@inccom/entities/transaction';
import { formatBalance } from '@inccom/shared/utils/number-format';
import {
	ActionIcon,
	Box,
	Button,
	Combobox,
	Group,
	NumberInput,
	Stack,
	Text,
	TextInput,
	TreeSelect,
	useCombobox,
	type TreeNodeData,
} from '@mantine/core';
import { keepPreviousData } from '@tanstack/react-query';
import { useMemo, useRef } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import { buildCategoryTree, type ArticleOption } from '../lib/category-tree';

interface TransactionItemsEditorProps {
	items: ITransactionCreateItem[];
	onChange: (items: ITransactionCreateItem[]) => void;
	categories?: ArticleOption[];
	accountId?: number;
	disabled?: boolean;
	onApplyTotal?: (total: number) => void;
}

interface TransactionItemRowProps {
	item: ITransactionCreateItem;
	categories: ArticleOption[];
	categoryTree: TreeNodeData[];
	disabled: boolean;
	onUpdate: (patch: Partial<ITransactionCreateItem>) => void;
	onRemove: () => void;
}

const emptyItem = (): ITransactionCreateItem => ({
	itemId: 0,
	quantity: '1',
	price: '0',
});

function roundMoney(value: number): number {
	return Math.round(value * 100) / 100;
}

function lineAmount(quantity: string, price: string): number {
	return roundMoney((Number(quantity) || 0) * (Number(price) || 0));
}

function catalogLabel(item: { name: string; unit: string | null }): string {
	return item.unit ? `${item.name} (${item.unit})` : item.name;
}

function keywordsOf(category: ArticleOption | undefined): string[] {
	return (category?.keywords ?? '')
		.split(/[,;\n]+/)
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
}

function matchesArticle(name: string, category: ArticleOption | undefined): boolean {
	const keywords = keywordsOf(category);
	if (!keywords.length) {
		return true;
	}
	const haystack = name.toLowerCase();
	return keywords.some((keyword) => haystack.includes(keyword));
}
function draftName(item: ITransactionCreateItem): string {
	return item.itemName ?? item.name ?? '';
}

function TransactionItemRow({
	item,
	categories,
	categoryTree,
	disabled,
	onUpdate,
	onRemove,
}: TransactionItemRowProps) {
	const combobox = useCombobox({
		onDropdownClose: () => combobox.resetSelectedOption(),
	});
	const category = categories.find((option) => option.value === String(item.categoryId ?? ''));
	const search = draftName(item);
	const trimmedSearch = search.trim();

	const listParams = useMemo(
		() => ({
			limit: 100,
			offset: 0,
			...(trimmedSearch ? { search: trimmedSearch } : {}),
		}),
		[trimmedSearch],
	);
	const { data: itemsData } = useItemsQuery(listParams, {
		enabled: Boolean(category),
		placeholderData: keepPreviousData,
	});

	const suggestions = useMemo(() => {
		if (!category) {
			return [];
		}
		const query = trimmedSearch.toLowerCase();
		const seen = new Set<number>();
		return (itemsData?.items ?? []).filter((catalogItem) => {
			if (seen.has(catalogItem.id) || !matchesArticle(catalogItem.name, category)) {
				return false;
			}
			if (query && !catalogItem.name.toLowerCase().includes(query)) {
				return false;
			}
			seen.add(catalogItem.id);
			return true;
		});
	}, [category, itemsData?.items, trimmedSearch]);

	function commitName(value: string) {
		onUpdate({ itemId: 0, name: value, itemName: value });
	}

	return (
		<Group wrap="nowrap" gap={4} align="center">
			<TreeSelect
				size="xs"
				data={categoryTree}
				value={item.categoryId ? String(item.categoryId) : null}
				onChange={(value) => {
					onUpdate({ categoryId: value ? Number(value) : undefined });
				}}
				placeholder="Статья"
				searchable
				clearable
				disabled={disabled}
				nothingFoundMessage="Статьи не найдены"
				style={{ flex: 1, minWidth: 0 }}
			/>
			<Box style={{ flex: 1.4, minWidth: 0 }}>
			<Combobox
				store={combobox}
				onOptionSubmit={(value) => {
					const catalogItem = suggestions.find((row) => String(row.id) === value);
					if (!catalogItem) {
						return;
					}
					onUpdate({
						itemId: catalogItem.id,
						name: catalogItem.name,
						itemName: catalogItem.name,
					});
					combobox.closeDropdown();
				}}
			>
				<Combobox.Target>
					<TextInput
						size="xs"
						placeholder="Товар"
						value={search}
						disabled={disabled}
						onChange={(event) => {
							commitName(event.currentTarget.value);
							if (category) {
								combobox.openDropdown();
							}
						}}
						onFocus={() => {
							if (category) {
								combobox.openDropdown();
							}
						}}
					/>
				</Combobox.Target>
				<Combobox.Dropdown>
					<Combobox.Options>
						{suggestions.length === 0 ? (
							<Combobox.Empty>
								{trimmedSearch
									? 'Такого товара нет, он будет создан'
									: 'Нет товаров по этой статье'}
							</Combobox.Empty>
						) : (
							suggestions.map((catalogItem) => (
								<Combobox.Option key={catalogItem.id} value={String(catalogItem.id)}>
									{catalogLabel(catalogItem)}
								</Combobox.Option>
							))
						)}
					</Combobox.Options>
				</Combobox.Dropdown>
			</Combobox>
			</Box>
			<NumberInput
				size="xs"
				w={72}
				placeholder="Кол"
				value={Number(item.quantity)}
				onChange={(value) => onUpdate({ quantity: String(value ?? 0) })}
				min={0}
				decimalScale={3}
				hideControls
				disabled={disabled}
			/>
			<NumberInput
				size="xs"
				w={88}
				placeholder="Цена"
				value={Number(item.price)}
				onChange={(value) => onUpdate({ price: String(value ?? 0) })}
				min={0}
				decimalScale={2}
				hideControls
				disabled={disabled}
			/>
			<ActionIcon
				variant="subtle"
				color="red"
				size="sm"
				onClick={onRemove}
				disabled={disabled}
				aria-label="Удалить позицию"
			>
				<FiTrash2 size={14} />
			</ActionIcon>
		</Group>
	);
}

export function TransactionItemsEditor({
	items,
	onChange,
	categories = [],
	disabled = false,
	onApplyTotal,
}: TransactionItemsEditorProps) {
	const categoryTree = useMemo(() => buildCategoryTree(categories), [categories]);
	const rowIdsRef = useRef<string[]>([]);
	const rowSeqRef = useRef(0);

	if (rowIdsRef.current.length > items.length) {
		rowIdsRef.current.splice(items.length);
	}

	function rowKey(index: number): string {
		const existing = rowIdsRef.current[index];
		if (existing) {
			return existing;
		}
		rowSeqRef.current += 1;
		const id = `item-row-${rowSeqRef.current}`;
		rowIdsRef.current[index] = id;
		return id;
	}

	function updateItem(index: number, patch: Partial<ITransactionCreateItem>) {
		onChange(items.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));
	}

	function addItem() {
		onChange([...items, emptyItem()]);
	}

	function removeItem(index: number) {
		rowIdsRef.current.splice(index, 1);
		onChange(items.filter((_, itemIndex) => itemIndex !== index));
	}

	const total = items.reduce((sum, item) => sum + lineAmount(item.quantity, item.price), 0);

	return (
		<Stack gap={6}>
			{items.length === 0 ? (
				<Text size="xs" c="dimmed">
					Без позиций расход запишется одной суммой по выбранной статье
				</Text>
			) : (
				items.map((item, index) => (
					<TransactionItemRow
						key={rowKey(index)}
						item={item}
						categories={categories}
						categoryTree={categoryTree}
						disabled={disabled}
						onUpdate={(patch) => updateItem(index, patch)}
						onRemove={() => removeItem(index)}
					/>
				))
			)}
			<Group justify="space-between" align="center">
				<Button
					size="compact-xs"
					variant="light"
					leftSection={<FiPlus size={14} />}
					onClick={addItem}
					disabled={disabled}
				>
					Добавить
				</Button>
				<Button
					type="button"
					variant="subtle"
					size="compact-sm"
					px={4}
					disabled={disabled || !onApplyTotal}
					style={{ cursor: disabled || !onApplyTotal ? undefined : 'pointer' }}
					onClick={() => onApplyTotal?.(total)}
				>
					Итого {formatBalance(total)}
				</Button>
			</Group>
		</Stack>
	);
}
