import { useItemsQuery } from '@inccom/entities/item';
import type { ITransactionCreateItem } from '@inccom/entities/transaction';
import { uniqueByValue } from '@inccom/shared/lib/unique-by-value';
import { formatBalance } from '@inccom/shared/utils/number-format';
import {
	ActionIcon,
	Box,
	Button,
	Group,
	NumberInput,
	Select,
	SimpleGrid,
	Stack,
	Text,
	TextInput,
} from '@mantine/core';
import { keepPreviousData } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';

interface CategoryOption {
	value: string;
	label: string;
	keywords?: string | null;
	isDefault?: boolean;
}

interface TransactionItemsEditorProps {
	items: ITransactionCreateItem[];
	onChange: (items: ITransactionCreateItem[]) => void;
	categories?: CategoryOption[];
	accountId?: number;
	disabled?: boolean;
}

interface TransactionItemRowProps {
	item: ITransactionCreateItem;
	search: string;
	categories: CategoryOption[];
	accountId?: number;
	disabled: boolean;
	onSearchChange: (value: string) => void;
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

function keywordsOf(category: CategoryOption | undefined): string[] {
	return (category?.keywords ?? '')
		.split(/[,;\n]+/)
		.map((part) => part.trim().toLowerCase())
		.filter(Boolean);
}

function matchesArticle(name: string, category: CategoryOption | undefined): boolean {
	const keywords = keywordsOf(category);
	if (!keywords.length) {
		return true;
	}
	const haystack = name.toLowerCase();
	return keywords.some((keyword) => haystack.includes(keyword));
}
function draftName(item: ITransactionCreateItem): string {
	return item.itemName?.trim() || item.name?.trim() || '';
}

function pickCategory(
	name: string,
	categories: CategoryOption[],
	currentCategoryId: number | undefined,
): number | undefined {
	if (currentCategoryId) {
		return currentCategoryId;
	}
	const productName = name.replace(/\s*\([^)]*\)\s*$/, '').trim().toLowerCase();
	if (!productName) {
		return undefined;
	}
	let best: CategoryOption | undefined;
	let bestLength = 0;
	for (const category of categories) {
		if (category.isDefault) {
			continue;
		}
		for (const keyword of keywordsOf(category)) {
			if (productName.includes(keyword) && keyword.length > bestLength) {
				best = category;
				bestLength = keyword.length;
			}
		}
	}
	const fallback = categories.find((category) => category.isDefault);
	const value = Number((best ?? fallback)?.value ?? 0);
	return value > 0 ? value : undefined;
}

function TransactionItemRow({
	item,
	search,
	categories,
	accountId,
	disabled,
	onSearchChange,
	onUpdate,
	onRemove,
}: TransactionItemRowProps) {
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
		placeholderData: keepPreviousData,
	});

	const itemOptions = useMemo(() => {
		const category = categories.find((option) => option.value === String(item.categoryId ?? ''));
		const seen = new Set<string>();
		const options = (itemsData?.items ?? [])
			.filter((catalogItem) => !category || matchesArticle(catalogItem.name, category))
			.flatMap((catalogItem) => {
				const value = String(catalogItem.id);
				if (seen.has(value)) {
					return [];
				}
				seen.add(value);
				return [{ value, label: catalogLabel(catalogItem) }];
			});
		const pendingName = draftName(item);
		if (!item.itemId && pendingName) {
			options.unshift({ value: `name:${pendingName}`, label: `${pendingName} (новый)` });
		}
		if (item.itemId && item.itemName && !options.some((option) => option.value === String(item.itemId))) {
			options.push({ value: String(item.itemId), label: item.itemName });
		}
		return uniqueByValue(options);
	}, [categories, itemsData?.items, item]);

	const selectedLabel = item.itemId
		? (itemOptions.find((option) => option.value === String(item.itemId))?.label ??
			item.itemName)
		: undefined;

	function handleSearchChange(value: string) {
		if (selectedLabel && value === selectedLabel) {
			onSearchChange('');
			return;
		}
		onSearchChange(value);
	}

	return (
		<SimpleGrid
			cols={{ base: 2, sm: 4 }}
			spacing="sm"
			verticalSpacing="xs"
			style={{ alignItems: 'end' }}
		>
			<Select
				label="Статья"
				data={uniqueByValue(categories)}
				value={item.categoryId ? String(item.categoryId) : null}
				onChange={(value) => {
					const category = categories.find((option) => option.value === value);
					onUpdate({
						categoryId: value ? Number(value) : undefined,
						...(item.source !== 'receipt' && category && !draftName(item)
							? { name: category.label, itemName: category.label }
							: {}),
					});
				}}
				placeholder="Выберите статью"
				searchable
				clearable
				disabled={disabled}
				style={{ gridColumn: '1 / -1' }}
			/>
			<Box miw={0} style={{ gridColumn: '1 / -1' }}>
				<Select
					label="Товар"
					description="Необязательно. Если выбрать, статья подставится сама"
					data={itemOptions}
					value={
						item.itemId
							? String(item.itemId)
							: draftName(item)
								? `name:${draftName(item)}`
								: null
					}
					onChange={(value, option) => {
						if (!value) {
							onUpdate({ itemId: 0 });
							return;
						}
						if (value.startsWith('name:')) {
							const name = value.slice(5);
							onUpdate({
								itemId: 0,
								name,
								itemName: name,
								categoryId: pickCategory(name, categories, item.categoryId),
							});
							return;
						}
						const name = option?.label ?? item.itemName ?? '';
						onUpdate({
							itemId: Number(value),
							name,
							itemName: name,
							categoryId: pickCategory(name, categories, item.categoryId),
						});
					}}
					onSearchChange={handleSearchChange}
					clearable
					placeholder="Товар не обязателен"
					searchable
					filter={({ options }) => options}
					nothingFoundMessage="Товары не найдены"
					disabled={disabled}
				/>
			</Box>
			<NumberInput
				miw={0}
				label="Кол-во"
				value={Number(item.quantity)}
				onChange={(value) => onUpdate({ quantity: String(value ?? 0) })}
				min={0}
				decimalScale={3}
				disabled={disabled}
			/>
			<NumberInput
				miw={0}
				label="Цена"
				value={Number(item.price)}
				onChange={(value) => onUpdate({ price: String(value ?? 0) })}
				min={0}
				decimalScale={2}
				disabled={disabled}
			/>
			<TextInput
				miw={0}
				label="Сумма"
				value={formatBalance(lineAmount(item.quantity, item.price))}
				readOnly
				tabIndex={-1}
				variant="filled"
			/>
			<ActionIcon
				variant="subtle"
				color="red"
				onClick={onRemove}
				disabled={disabled}
				aria-label="Удалить позицию"
				mb={4}
			>
				<FiTrash2 size={16} />
			</ActionIcon>
		</SimpleGrid>
	);
}

export function TransactionItemsEditor({
	items,
	onChange,
	categories = [],
	accountId,
	disabled = false,
}: TransactionItemsEditorProps) {
	const [searches, setSearches] = useState<string[]>([]);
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

	function changeSearch(index: number, value: string) {
		setSearches((current) => {
			const next = Array.from({ length: items.length }, (_, itemIndex) => current[itemIndex] ?? '');
			if (next[index] === value) {
				return current;
			}
			next[index] = value;
			return next;
		});
	}

	function addItem() {
		onChange([...items, emptyItem()]);
		setSearches((current) => [...current.slice(0, items.length), '']);
	}

	function removeItem(index: number) {
		rowIdsRef.current.splice(index, 1);
		onChange(items.filter((_, itemIndex) => itemIndex !== index));
		setSearches((current) => current.filter((_, itemIndex) => itemIndex !== index));
	}

	return (
		<Stack gap="sm">
			<Group justify="space-between">
				<Text fw={500}>Позиции</Text>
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
					Позиции не обязательны. Без них расход запишется одной суммой по выбранной статье
				</Text>
			) : (
				items.map((item, index) => (
					<TransactionItemRow
						key={rowKey(index)}
						item={item}
						search={searches[index] ?? ''}
						categories={categories}
						accountId={accountId}
						disabled={disabled}
						onSearchChange={(value) => changeSearch(index, value)}
						onUpdate={(patch) => updateItem(index, patch)}
						onRemove={() => removeItem(index)}
					/>
				))
			)}
		</Stack>
	);
}
