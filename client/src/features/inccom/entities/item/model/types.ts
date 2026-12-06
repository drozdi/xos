export interface IItem {

	id: number;

	name: string;

	description: string | null;

	unit: string | null;

	categoryIds: number[];

	categoryId?: number | null;

	categoryLabel?: string | null;

}



export interface IItemFilters {

	search?: string;

	category?: number;

	account?: number;

}

