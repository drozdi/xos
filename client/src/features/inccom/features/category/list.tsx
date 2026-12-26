import {
	buildTransactionCategoriesQueryParams,
	useTransactionCategoriesQuery,
} from '@inccom/entities/transaction-category';
import { useAccountQuery } from '@inccom/entities/account';
import { useStoreUserProfile } from '@inccom/entities/user';
import { filterCategoryTreeNodes } from '@inccom/shared/lib/category-tree-filter';
import { Box, Group, Loader, Stack, Text, type StackProps } from '@mantine/core';
import { memo, useCallback, useEffect, useMemo, useState } from 'react';
import { TbChevronDown, TbChevronRight } from 'react-icons/tb';
import { CategotyItem } from './item';
import { normalizeParentId } from './order';
import classes from './category-list.module.css';

const INDENT = 16;

const CategoryRowView = memo(({
	category,
	depth,
	hasChildren,
	expanded,
	canManage,
	onToggle,
}: {
	category: ICategory;
	depth: number;
	hasChildren: boolean;
	expanded: boolean;
	canManage: boolean;
	onToggle: (categoryId: number) => void;
}) => {
	return (
		<Box className={classes.row}>
			<Group wrap="nowrap" gap={4} style={{ paddingLeft: depth * INDENT }}>
				{hasChildren ? (
					<Box
						component="button"
						type="button"
						className={classes.toggle}
						aria-label={expanded ? 'Свернуть' : 'Развернуть'}
						onClick={(event) => {
							event.stopPropagation();
							onToggle(category.id);
						}}
					>
						{expanded ? <TbChevronDown size={14} /> : <TbChevronRight size={14} />}
					</Box>
				) : (
					<Box className={classes.toggleSpacer} />
				)}
				<Box style={{ flex: 1, minWidth: 0 }}>
					<CategotyItem category={category} canManage={canManage} />
				</Box>
			</Group>
		</Box>
	);
});

export function CategoryList({
	account_id,
	type,
	search,
	...props
}: StackProps & {
	account_id: ICategory['account_id'];
	type: string;
	search?: string;
}) {
	const [expandedIds, setExpandedIds] = useState<Set<number>>(() => new Set());
	const { userData } = useStoreUserProfile();
	const { data: account } = useAccountQuery(account_id);
	const { data, isLoading } = useTransactionCategoriesQuery(
		buildTransactionCategoriesQueryParams(account_id),
		{ enabled: Boolean(account_id) && !Number.isNaN(account_id) },
	);

	const sourceItems = data?.items ?? [];

	function canManageCategory(category: ICategory): boolean {
		if (category.isDefault) {
			return false;
		}
		if (account?.isMaster) {
			return true;
		}
		return category.owner_id === userData?.id;
	}

	const categories = useMemo(() => {
		const items = sourceItems.filter((category) => category.type === type);
		const defaults = items
			.filter((category) => category.isDefault)
			.sort((a, b) => a.label.localeCompare(b.label, 'ru'));
		const custom = items.filter((category) => !category.isDefault);
		const byParent = new Map<number | null, ICategory[]>();
		for (const category of custom) {
			const parentId = normalizeParentId(category, items);
			const list = byParent.get(parentId) ?? [];
			list.push(category);
			byParent.set(parentId, list);
		}
		for (const list of byParent.values()) {
			list.sort((a, b) => a.label.localeCompare(b.label, 'ru'));
		}
		const ordered: Array<{ category: ICategory; depth: number }> = [];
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
	}, [sourceItems, type]);

	const parentIds = useMemo(() => {
		const ids = new Set<number>();
		for (const { category } of categories) {
			const parentId = normalizeParentId(category, sourceItems);
			if (parentId) {
				ids.add(parentId);
			}
		}
		return ids;
	}, [categories, sourceItems]);

	const filterResult = useMemo(
		() =>
			filterCategoryTreeNodes(
				categories.map(({ category }) => ({
					id: String(category.id),
					label: category.label,
					keywords: category.keywords,
					parentId: normalizeParentId(category, sourceItems)
						? String(normalizeParentId(category, sourceItems))
						: null,
				})),
				search ?? '',
			),
		[categories, search, sourceItems],
	);

	useEffect(() => {
		if (!(search ?? '').trim()) {
			setExpandedIds(new Set());
		}
	}, [search]);

	const visible = useMemo(() => {
		const byId = new Map(categories.map((row) => [row.category.id, row.category]));
		return categories.filter(({ category }) => {
			if (filterResult.isSearching && !filterResult.includedIds.has(String(category.id))) {
				return false;
			}
			let parentId = normalizeParentId(category, sourceItems);
			const seen = new Set<number>();
			while (parentId) {
				const parent = byId.get(parentId);
				if (!parent) {
					return true;
				}
				const expanded = filterResult.isSearching
					? filterResult.autoExpandedIds.has(String(parentId))
					: expandedIds.has(parentId);
				if (!expanded) {
					return false;
				}
				if (seen.has(parentId)) {
					return true;
				}
				seen.add(parentId);
				parentId = normalizeParentId(parent, sourceItems);
			}
			return true;
		});
	}, [categories, expandedIds, filterResult, sourceItems]);

	const toggleExpanded = useCallback((categoryId: number) => {
		setExpandedIds((current) => {
			const next = new Set(current);
			if (next.has(categoryId)) {
				next.delete(categoryId);
			} else {
				next.add(categoryId);
			}
			return next;
		});
	}, []);

	function hasVisibleChildren(categoryId: number): boolean {
		if (sourceItems.find((item) => item.id === categoryId)?.isDefault) {
			return false;
		}
		return filterResult.isSearching
			? categories.some(
					(row) =>
						normalizeParentId(row.category, sourceItems) === categoryId &&
						filterResult.includedIds.has(String(row.category.id)),
				)
			: parentIds.has(categoryId);
	}

	function isExpanded(categoryId: number): boolean {
		return filterResult.isSearching
			? filterResult.autoExpandedIds.has(String(categoryId))
			: expandedIds.has(categoryId);
	}

	if (isLoading) {
		return <Loader size="sm" />;
	}

	return (
		<Stack gap={2} {...props}>
			{filterResult.isSearching && visible.length === 0 ? (
				<Text size="sm" c="dimmed">
					Ничего не найдено
				</Text>
			) : null}
			{visible.map(({ category, depth }) => (
				<CategoryRowView
					key={category.id}
					category={category}
					depth={depth}
					hasChildren={hasVisibleChildren(category.id)}
					expanded={isExpanded(category.id)}
					canManage={canManageCategory(category)}
					onToggle={toggleExpanded}
				/>
			))}
		</Stack>
	);
}
