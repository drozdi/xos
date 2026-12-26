import { api } from '@inccom/shared/api';

export interface ITransactionItemSearchParams {
	q: string;
	account?: number;
	kind?: 'expense' | 'income';
	dateFrom?: string;
	dateTo?: string;
	page?: number;
	size?: number;
}

export interface ITransactionItemSearchHit {
	id: number;
	name: string;
	itemId: number | null;
	itemName: string | null;
	displayName: string;
	quantity: string | null;
	price: string | null;
	sum: string;
	source: 'manual' | 'receipt' | string;
	categoryId: number;
	categoryName: string;
	categoryKeywords: string | null;
	matchedIn: Array<'name' | 'product' | 'category' | 'keyword'>;
	transactionId: number;
	transactionType: 'expense' | 'income';
	transactionDate: string | null;
	transactionAmount: string;
	sellerName: string | null;
	comment: string | null;
	accountId: number;
	accountName: string | null;
	currency: string;
}

export interface ITransactionItemSearchTotals {
	count: number;
	byCurrency: Array<{
		currency: string;
		expense: string;
		income: string;
	}>;
}

export interface ITransactionItemSearchResponse {
	items: ITransactionItemSearchHit[];
	total: number;
	page: number;
	size: number;
	pages: number;
	totals: ITransactionItemSearchTotals;
}

export async function requestTransactionItemSearch(
	params: ITransactionItemSearchParams,
): Promise<ITransactionItemSearchResponse> {
	const res = await api.get<ITransactionItemSearchResponse>('/transaction-items', {
		params: {
			q: params.q,
			...(params.account ? { account: params.account } : {}),
			...(params.kind ? { kind: params.kind } : {}),
			...(params.dateFrom ? { dateFrom: params.dateFrom } : {}),
			...(params.dateTo ? { dateTo: params.dateTo } : {}),
			page: params.page ?? 1,
			size: params.size ?? 50,
		},
	});
	return res.data;
}
