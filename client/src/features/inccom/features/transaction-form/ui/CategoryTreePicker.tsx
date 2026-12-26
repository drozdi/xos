import { filterCategoryTreeNodes } from '@inccom/shared/lib/category-tree-filter';
import {
	Box,
	CloseButton,
	Group,
	Highlight,
	Input,
	InputBase,
	Popover,
	ScrollArea,
	Text,
	TextInput,
	UnstyledButton,
	type MantineSize,
} from '@mantine/core';
import { useMemo, useState, type ReactNode } from 'react';
import { TbChevronDown, TbChevronRight, TbSearch } from 'react-icons/tb';
import type { ArticleOption } from '../lib/category-tree';

interface CategoryTreePickerProps {
	label?: string;
	data: ArticleOption[];
	value: string | null;
	onChange: (value: string | null) => void;
	placeholder?: string;
	disabled?: boolean;
	required?: boolean;
	clearable?: boolean;
	size?: MantineSize;
	error?: ReactNode;
}

interface OrderedNode {
	option: ArticleOption;
	depth: number;
}

function orderOptions(data: ArticleOption[]): OrderedNode[] {
	const ids = new Set(data.map((option) => option.value));
	const defaults = data.filter((option) => option.isDefault);
	const custom = data.filter((option) => !option.isDefault);
	const byParent = new Map<string | null, ArticleOption[]>();
	for (const option of custom) {
		const parentKey =
			option.parentId && ids.has(String(option.parentId)) ? String(option.parentId) : null;
		const list = byParent.get(parentKey) ?? [];
		list.push(option);
		byParent.set(parentKey, list);
	}
	for (const list of byParent.values()) {
		list.sort((a, b) => a.label.localeCompare(b.label, 'ru'));
	}
	const ordered: OrderedNode[] = [];
	const seen = new Set<string>();
	function walk(parentId: string | null, depth: number) {
		for (const option of byParent.get(parentId) ?? []) {
			if (seen.has(option.value)) {
				continue;
			}
			seen.add(option.value);
			ordered.push({ option, depth });
			walk(option.value, depth + 1);
		}
	}
	walk(null, 0);
	for (const option of custom) {
		if (!seen.has(option.value)) {
			ordered.push({ option, depth: 0 });
		}
	}
	return [...defaults.map((option) => ({ option, depth: 0 })), ...ordered];
}

export function CategoryTreePicker({
	label,
	data,
	value,
	onChange,
	placeholder,
	disabled,
	required,
	clearable,
	size,
	error,
}: CategoryTreePickerProps) {
	const [opened, setOpened] = useState(false);
	const [search, setSearch] = useState('');
	const [expandedIds, setExpandedIds] = useState<Set<string>>(() => new Set());
	const ordered = useMemo(() => orderOptions(data), [data]);
	const selected = data.find((option) => option.value === value);
	const filterResult = useMemo(
		() =>
			filterCategoryTreeNodes(
				ordered.map(({ option }) => ({
					id: option.value,
					label: option.label,
					keywords: option.keywords,
					parentId: option.parentId ? String(option.parentId) : null,
				})),
				search,
			),
		[ordered, search],
	);
	const parentIds = useMemo(() => {
		const ids = new Set<string>();
		for (const { option } of ordered) {
			if (option.parentId) {
				ids.add(String(option.parentId));
			}
		}
		return ids;
	}, [ordered]);
	const visible = useMemo(() => {
		const byId = new Map(ordered.map((row) => [row.option.value, row.option]));
		return ordered.filter(({ option }) => {
			if (filterResult.isSearching && !filterResult.includedIds.has(option.value)) {
				return false;
			}
			let parentId = option.parentId ? String(option.parentId) : null;
			const seen = new Set<string>();
			while (parentId) {
				const parent = byId.get(parentId);
				if (!parent) {
					return true;
				}
				const expanded = filterResult.isSearching
					? filterResult.autoExpandedIds.has(parentId)
					: expandedIds.has(parentId);
				if (!expanded) {
					return false;
				}
				if (seen.has(parentId)) {
					return true;
				}
				seen.add(parentId);
				parentId = parent.parentId ? String(parent.parentId) : null;
			}
			return true;
		});
	}, [expandedIds, filterResult, ordered]);

	function closeAndReset() {
		setOpened(false);
		setSearch('');
	}

	function toggleExpanded(id: string) {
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
		<Popover
			opened={opened}
			onChange={(next) => {
				setOpened(next);
				if (!next) {
					setSearch('');
				}
			}}
			width="target"
			withinPortal
			shadow="md"
		>
			<Popover.Target>
				<InputBase
					component="button"
					type="button"
					pointer
					label={label}
					required={required}
					disabled={disabled}
					size={size}
					error={error}
					onClick={() => {
						if (!disabled) {
							setOpened((current) => !current);
						}
					}}
					rightSection={
						<Group gap={2} wrap="nowrap">
							{clearable && value && !disabled ? (
								<CloseButton
									size="sm"
									aria-label="Очистить статью"
									onMouseDown={(event) => event.preventDefault()}
									onClick={(event) => {
										event.stopPropagation();
										onChange(null);
									}}
								/>
							) : null}
							<TbChevronDown size={16} />
						</Group>
					}
					rightSectionPointerEvents="all"
				>
					{selected ? (
						selected.label
					) : (
						<Input.Placeholder>{placeholder}</Input.Placeholder>
					)}
				</InputBase>
			</Popover.Target>
			<Popover.Dropdown p="xs">
				<TextInput
					size="xs"
					placeholder="Поиск статьи..."
					value={search}
					autoFocus
					leftSection={<TbSearch size={14} />}
					onChange={(event) => setSearch(event.currentTarget.value)}
					rightSection={
						search ? (
							<CloseButton
								size="sm"
								aria-label="Очистить поиск"
								onClick={() => setSearch('')}
							/>
						) : null
					}
				/>
				<ScrollArea.Autosize mah={280} mt="xs">
					{visible.length === 0 ? (
						<Text size="xs" c="dimmed" py="xs" ta="center">
							Ничего не найдено
						</Text>
					) : (
						visible.map(({ option, depth }) => {
							const hasChildren = filterResult.isSearching
								? ordered.some(
										(row) =>
											String(row.option.parentId ?? '') === option.value &&
											filterResult.includedIds.has(row.option.value),
									)
								: parentIds.has(option.value);
							const expanded = filterResult.isSearching
								? filterResult.autoExpandedIds.has(option.value)
								: expandedIds.has(option.value);
							return (
								<Group
									key={option.value}
									gap={4}
									wrap="nowrap"
									style={{ paddingLeft: depth * 14 }}
								>
									{hasChildren ? (
										<UnstyledButton
											aria-label={expanded ? 'Свернуть' : 'Развернуть'}
											onClick={(event) => {
												event.stopPropagation();
												if (!filterResult.isSearching) {
													toggleExpanded(option.value);
												}
											}}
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
									<UnstyledButton
										onClick={() => {
											onChange(option.value);
											closeAndReset();
										}}
										style={{
											flex: 1,
											minWidth: 0,
											padding: '4px 6px',
											borderRadius: 'var(--mantine-radius-sm)',
											background:
												value === option.value
													? 'var(--mantine-color-blue-light)'
													: undefined,
										}}
									>
										<Highlight highlight={search.trim()} size="sm">
											{option.label}
										</Highlight>
									</UnstyledButton>
								</Group>
							);
						})
					)}
				</ScrollArea.Autosize>
			</Popover.Dropdown>
		</Popover>
	);
}
