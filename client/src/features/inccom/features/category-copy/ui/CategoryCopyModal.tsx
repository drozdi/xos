import { useAccountsQuery, useEnumsTypeAccount } from '@inccom/entities/account';
import { AccountSelect } from '@inccom/shared/lib/account-select';
import { buildAccountSelectOptions } from '@inccom/shared/lib/format-account-select-label';
import {
	useTransactionCategoriesQuery,
	useEnumsTypeCategory,
} from '@inccom/entities/transaction-category';
import type { ICategory } from '@inccom/entities/transaction-category/model/types';
import { notification } from '@inccom/shared/notification';
import { getErrorMessage } from '@inccom/shared/utils/error';
import {
	Box,
	Button,
	Checkbox,
	Group,
	Modal,
	ScrollArea,
	Select,
	Stack,
	Text,
	UnstyledButton,
} from '@mantine/core';
import { useEffect, useMemo, useState } from 'react';
import { TbChevronDown, TbChevronRight } from 'react-icons/tb';
import { requestCategoryCopy, type ICategoryCopySkipped } from '../api/copy';

interface CategoryCopyModalProps {
	opened: boolean;
	onClose: () => void;
	defaultSourceAccountId?: number;
	defaultType?: 'expense' | 'income';
}

interface OrderedCategory {
	category: ICategory;
	depth: number;
}

function orderCategories(items: ICategory[], typeFilter: string): OrderedCategory[] {
	const filtered = items.filter((category) => !typeFilter || category.type === typeFilter);
	const defaults = filtered.filter((category) => category.isDefault);
	const custom = filtered.filter((category) => !category.isDefault);
	const byParent = new Map<number | null, ICategory[]>();
	for (const category of custom) {
		const parentId = category.parentId ?? null;
		const list = byParent.get(parentId) ?? [];
		list.push(category);
		byParent.set(parentId, list);
	}
	for (const list of byParent.values()) {
		list.sort((a, b) => a.label.localeCompare(b.label, 'ru'));
	}
	const ordered: OrderedCategory[] = [];
	const seen = new Set<number>();
	function walk(parentId: number | null, depth: number) {
		for (const category of byParent.get(parentId) ?? []) {
			if (seen.has(category.id)) {
				continue;
			}
			seen.add(category.id);
			ordered.push({ category, depth });
			walk(category.id, depth + 1);
		}
	}
	walk(null, 0);
	for (const category of custom) {
		if (!seen.has(category.id)) {
			ordered.push({ category, depth: 0 });
		}
	}
	return [...defaults.map((category) => ({ category, depth: 0 })), ...ordered];
}

function collectDescendantIds(items: ICategory[], rootId: number): number[] {
	const byParent = new Map<number, ICategory[]>();
	for (const category of items) {
		if (!category.parentId) {
			continue;
		}
		const list = byParent.get(category.parentId) ?? [];
		list.push(category);
		byParent.set(category.parentId, list);
	}
	const ids: number[] = [];
	const stack = [...(byParent.get(rootId) ?? [])];
	const seen = new Set<number>();
	while (stack.length > 0) {
		const current = stack.pop();
		if (!current || seen.has(current.id)) {
			continue;
		}
		seen.add(current.id);
		ids.push(current.id);
		stack.push(...(byParent.get(current.id) ?? []));
	}
	return ids;
}

export function CategoryCopyModal({
	opened,
	onClose,
	defaultSourceAccountId,
	defaultType = 'expense',
}: CategoryCopyModalProps) {
	const [sourceAccountId, setSourceAccountId] = useState<string | null>(
		defaultSourceAccountId ? String(defaultSourceAccountId) : null,
	);
	const [targetAccountId, setTargetAccountId] = useState<string | null>(null);
	const [typeFilter, setTypeFilter] = useState<string>(defaultType);
	const [selectedIds, setSelectedIds] = useState<number[]>([]);
	const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
	const [loading, setLoading] = useState(false);

	const { data: accountsData } = useAccountsQuery();
	const accountTypes = useEnumsTypeAccount();
	const { dataSelect: typeOptions } = useEnumsTypeCategory();
	const sourceId = sourceAccountId ? Number(sourceAccountId) : 0;

	const { data: categoriesData } = useTransactionCategoriesQuery(
		{ accountId: sourceId, limit: 2000, offset: 0 },
		{ enabled: sourceId > 0 },
	);

	useEffect(() => {
		if (!opened) {
			return;
		}
		setSourceAccountId(defaultSourceAccountId ? String(defaultSourceAccountId) : null);
		setTargetAccountId(null);
		setTypeFilter(defaultType);
		setSelectedIds([]);
		setExpandedIds(new Set());
	}, [opened, defaultSourceAccountId, defaultType]);

	const accountOptions = useMemo(
		() =>
			buildAccountSelectOptions(
				accountsData?.items ?? [],
				accountTypes.findLabelByCode,
			),
		[accountsData?.items, accountTypes.findLabelByCode],
	);

	const filteredCategories = useMemo(
		() =>
			(categoriesData?.items ?? []).filter(
				(category) => !typeFilter || category.type === typeFilter,
			),
		[categoriesData?.items, typeFilter],
	);

	const ordered = useMemo(
		() => orderCategories(categoriesData?.items ?? [], typeFilter),
		[categoriesData?.items, typeFilter],
	);

	const parentIds = useMemo(() => {
		const ids = new Set<number>();
		for (const { category } of ordered) {
			if (category.parentId) {
				ids.add(category.parentId);
			}
		}
		return ids;
	}, [ordered]);

	const visible = useMemo(() => {
		const byId = new Map(ordered.map((row) => [row.category.id, row.category]));
		return ordered.filter(({ category }) => {
			let parentId = category.parentId ?? null;
			const seen = new Set<number>();
			while (parentId) {
				const parent = byId.get(parentId);
				if (!parent) {
					return true;
				}
				if (!expandedIds.has(parentId)) {
					return false;
				}
				if (seen.has(parentId)) {
					return true;
				}
				seen.add(parentId);
				parentId = parent.parentId ?? null;
			}
			return true;
		});
	}, [expandedIds, ordered]);

	const typeSelectOptions = typeOptions.filter((option) => option.value);

	async function handleCopy() {
		if (!sourceAccountId || !targetAccountId) {
			notification.error('Ошибка', 'Выберите исходный и целевой счёт');
			return;
		}

		if (sourceAccountId === targetAccountId) {
			notification.error('Ошибка', 'Счета должны отличаться');
			return;
		}

		if (selectedIds.length === 0) {
			notification.error('Ошибка', 'Выберите статьи для копирования');
			return;
		}

		setLoading(true);
		try {
			const result = await requestCategoryCopy(Number(sourceAccountId), {
				targetAccountId: Number(targetAccountId),
				type: typeFilter as 'income' | 'expense' | 'transfer',
				categoryIds: selectedIds,
			});

			const skippedText =
				result.skipped.length > 0
					? result.skipped
							.map((item: ICategoryCopySkipped) => `${item.name}: ${item.reason}`)
							.join('; ')
					: undefined;

			notification.success(`Скопировано: ${result.copied}`, skippedText);
			onClose();
		} catch (e: unknown) {
			const error = getErrorMessage(e, 'Не удалось скопировать статьи');
			notification.error('Ошибка', error);
		} finally {
			setLoading(false);
		}
	}

	function toggleCategory(id: number, checked: boolean) {
		const related = [id, ...collectDescendantIds(filteredCategories, id)];
		setSelectedIds((current) => {
			if (checked) {
				return [...new Set([...current, ...related])];
			}
			const remove = new Set(related);
			return current.filter((itemId) => !remove.has(itemId));
		});
	}

	function toggleExpanded(id: number) {
		setExpandedIds((current) => {
			const next = new Set(current);
			if (next.has(id)) {
				next.delete(id);
			} else {
				next.add(id);
			}
			return next;
		});
	}

	return (
		<Modal opened={opened} onClose={onClose} title="Копирование статей">
			<Stack>
				<AccountSelect
					label="Исходный счёт"
					data={accountOptions}
					value={sourceAccountId}
					onChange={(value) => {
						setSourceAccountId(value);
						setSelectedIds([]);
						setExpandedIds(new Set());
					}}
					placeholder="Выберите счёт"
				/>
				<AccountSelect
					label="Целевой счёт"
					data={accountOptions}
					value={targetAccountId}
					onChange={setTargetAccountId}
					placeholder="Выберите счёт"
				/>
				<Select
					label="Тип статей"
					data={typeSelectOptions}
					value={typeFilter}
					onChange={(value) => {
						setTypeFilter(value ?? 'expense');
						setSelectedIds([]);
						setExpandedIds(new Set());
					}}
				/>
				<Text size="sm" c="dimmed">
					Статьи для копирования
				</Text>
				{visible.length === 0 ? (
					<Text size="sm">Нет статей для выбранного счёта и типа</Text>
				) : (
					<ScrollArea.Autosize mah={320}>
						<Stack gap={4}>
							{visible.map(({ category, depth }) => {
								const hasChildren = parentIds.has(category.id);
								const expanded = expandedIds.has(category.id);
								return (
									<Group
										key={category.id}
										gap={4}
										wrap="nowrap"
										style={{ paddingLeft: depth * 16 }}
									>
										{hasChildren ? (
											<UnstyledButton
												aria-label={expanded ? 'Свернуть' : 'Развернуть'}
												onClick={() => toggleExpanded(category.id)}
											>
												{expanded ? (
													<TbChevronDown size={14} />
												) : (
													<TbChevronRight size={14} />
												)}
											</UnstyledButton>
										) : (
											<Box w={14} />
										)}
										<Checkbox
											label={category.label}
											checked={selectedIds.includes(category.id)}
											onChange={(event) =>
												toggleCategory(category.id, event.currentTarget.checked)
											}
										/>
									</Group>
								);
							})}
						</Stack>
					</ScrollArea.Autosize>
				)}
				<Group justify="flex-end">
					<Button variant="default" onClick={onClose}>
						Отмена
					</Button>
					<Button loading={loading} onClick={handleCopy}>
						Копировать
					</Button>
				</Group>
			</Stack>
		</Modal>
	);
}
