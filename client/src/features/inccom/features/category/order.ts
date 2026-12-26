export function isDefaultParent(
	parentId: number | null | undefined,
	categories: ICategory[],
): boolean {
	if (!parentId) {
		return false;
	}
	return categories.some((category) => category.id === parentId && category.isDefault);
}

export function normalizeParentId(
	category: ICategory,
	categories: ICategory[],
): number | null {
	const parentId = category.parentId ?? null;
	if (parentId === null || isDefaultParent(parentId, categories)) {
		return null;
	}
	return parentId;
}
