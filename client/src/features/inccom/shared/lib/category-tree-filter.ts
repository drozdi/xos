export interface FilterableCategoryNode {
	id: string;
	label: string;
	keywords?: string | null;
	parentId?: string | null;
}

export interface CategoryTreeFilterResult {
	isSearching: boolean;
	matchedIds: Set<string>;
	includedIds: Set<string>;
	autoExpandedIds: Set<string>;
}

export function filterCategoryTreeNodes(
	nodes: readonly FilterableCategoryNode[],
	query: string,
): CategoryTreeFilterResult {
	const q = query.trim().toLowerCase();
	if (!q) {
		return {
			isSearching: false,
			matchedIds: new Set(),
			includedIds: new Set(),
			autoExpandedIds: new Set(),
		};
	}

	const byId = new Map(nodes.map((node) => [node.id, node]));
	const matchedIds = new Set<string>();
	for (const node of nodes) {
		if (
			node.label.toLowerCase().includes(q) ||
			(node.keywords ?? '').toLowerCase().includes(q)
		) {
			matchedIds.add(node.id);
		}
	}

	const includedIds = new Set<string>();
	const autoExpandedIds = new Set<string>();
	for (const id of matchedIds) {
		includedIds.add(id);
		let parentId = byId.get(id)?.parentId ?? null;
		const seen = new Set<string>();
		while (parentId) {
			if (seen.has(parentId)) {
				break;
			}
			seen.add(parentId);
			const parent = byId.get(parentId);
			if (!parent) {
				break;
			}
			includedIds.add(parentId);
			autoExpandedIds.add(parentId);
			parentId = parent.parentId ?? null;
		}
	}

	return { isSearching: true, matchedIds, includedIds, autoExpandedIds };
}
