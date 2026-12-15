import type { TreeNodeData } from '@mantine/core';

export interface ArticleOption {
	value: string;
	label: string;
	keywords?: string | null;
	isDefault?: boolean;
	parentId?: number | null;
	sort?: number;
}

export function buildCategoryTree(options: ArticleOption[]): TreeNodeData[] {
	const ids = new Set(options.map((option) => option.value));
	const byParent = new Map<string | null, ArticleOption[]>();
	for (const option of options) {
		const parentKey =
			option.parentId && ids.has(String(option.parentId)) ? String(option.parentId) : null;
		const list = byParent.get(parentKey) ?? [];
		list.push(option);
		byParent.set(parentKey, list);
	}
	for (const list of byParent.values()) {
		list.sort((a, b) => {
			if (Boolean(a.isDefault) !== Boolean(b.isDefault)) {
				return a.isDefault ? -1 : 1;
			}
			return (a.sort ?? 0) - (b.sort ?? 0) || a.label.localeCompare(b.label, 'ru');
		});
	}
	const seen = new Set<string>();
	function walk(parentId: string | null): TreeNodeData[] {
		const nodes: TreeNodeData[] = [];
		for (const option of byParent.get(parentId) ?? []) {
			if (seen.has(option.value)) {
				continue;
			}
			seen.add(option.value);
			const children = walk(option.value);
			nodes.push({
				value: option.value,
				label: option.label,
				...(children.length > 0 ? { children } : {}),
			});
		}
		return nodes;
	}
	return walk(null);
}
