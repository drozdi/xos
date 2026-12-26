import { api } from '@inccom/shared/api';

import type { PaginatedResponse } from '@inccom/shared/types';

import type { ApiTransaction } from '@inccom/shared/types/api';

import type {

	ITransaction,

	ITransactionFilters,

	ITransactionPayload,

} from '../model/types';



function toLegacyListResponse<T>(

	paginated: PaginatedResponse<T>,

): IResponseList<T> {

	return {

		items: paginated.items ?? [],

		countItems: (paginated.items ?? []).length,

		totalItems: paginated.total,

		limit: paginated.size,

		offset: paginated.page - 1,

		next: paginated.page < paginated.pages ? paginated.page + 1 : 0,

		prev: paginated.page > 1 ? paginated.page - 1 : 0,

		total: paginated.total,

	};

}



function getPageSize(params: Partial<IRequestList>): {

	page: number;

	size: number;

} {

	const size = params.limit ?? 100;

	const page = (params.offset ?? 0) + 1;

	return { page, size };

}



export interface IRequestTransactionList

	extends Partial<IRequestList>,

		ITransactionFilters {}



function mapTransactionPayload(

	data: Partial<ITransactionPayload>,

): Record<string, unknown> {

	const payload: Record<string, unknown> = {};



	for (const key of [

		'type',

		'accountId',

		'date',

		'categoryId',

		'comment',

		'amount',

		'isManualAmount',

		'fn',

		'fpd',

		'fp',

		'fd',

		'mcc',

		'receiptJson',

		'receiptQr',

	] as const) {

		if (data[key] !== undefined) {

			payload[key] = data[key];

		}

	}



	if (data.items !== undefined) {

		payload.items = data.items.map((item) => ({

			itemId: item.itemId > 0 ? item.itemId : undefined,

			name: item.name ?? item.itemName,

			source: item.source ?? 'manual',

			categoryId: item.categoryId ?? undefined,

			quantity: item.quantity,

			price: item.price,

			sum: item.sum,

		}));

	}



	return payload;

}



export async function requestTransactionList(

	params: IRequestTransactionList,

): Promise<
	IResponseList<ITransaction> & {
		totals?: {
			byCurrency?: Array<{ currency: string; income: string; expense: string; net: string }>;
		};
	}
> {

	const { page, size } = getPageSize(params);

	const queryParams: Record<string, string | number> = {

		page,

		size,

	};

	if (params.accountId !== undefined && params.accountId > 0) {

		queryParams.account = params.accountId;

	}



	if (params.type === 'transfer' || params.type === 'income' || params.type === 'expense') {
		queryParams.kind = params.type;
	}

	if (params.category) {queryParams.category = params.category;}

	if (params.dateFrom) {queryParams.dateFrom = params.dateFrom;}

	if (params.dateTo) {queryParams.dateTo = params.dateTo;}

	if (params.mcc) {queryParams.mcc = params.mcc;}

	if (params.q) {queryParams.q = params.q;}

	if (params.author) {queryParams.author = params.author;}



	const res = await api.get<
		PaginatedResponse<ApiTransaction> & {
			totals?: { byCurrency?: Array<{ currency: string; income: string; expense: string; net: string }> };
		}
	>('/transactions', {

		params: queryParams,

	});

	return {
		...toLegacyListResponse(res.data),
		totals: res.data.totals,
	};

}



export async function requestTransactionCreate(

	data: ITransactionPayload,

): Promise<IResponse<ITransaction>> {

	const res = await api.post<ApiTransaction>(

		'/transactions',

		mapTransactionPayload(data),

	);

	return res.data;

}



export async function requestTransactionRead(

	id: ITransaction['id'],

): Promise<IResponse<ITransaction>> {

	const res = await api.get<ApiTransaction>(`/transactions/${id}`);

	return res.data;

}



export async function requestTransactionUpdate(

	id: ITransaction['id'],

	data: Partial<ITransactionPayload>,

): Promise<IResponse<ITransaction>> {

	const res = await api.patch<ApiTransaction>(

		`/transactions/${id}`,

		mapTransactionPayload(data),

	);

	return res.data;

}



export async function requestTransactionDelete(

	id: ITransaction['id'],

): Promise<IResponse<ITransaction>> {

	const existing = await requestTransactionRead(id);

	await api.delete(`/transactions/${id}`);

	return existing;

}

export async function requestTransactionExport(
	params: IRequestTransactionList,
): Promise<void> {
	const queryParams: Record<string, string | number> = {};
	if (params.accountId !== undefined && params.accountId > 0) {
		queryParams.account = params.accountId;
	}
	if (params.type === 'transfer' || params.type === 'income' || params.type === 'expense') {
		queryParams.kind = params.type;
	}
	if (params.category) {queryParams.category = params.category;}
	if (params.dateFrom) {queryParams.dateFrom = params.dateFrom;}
	if (params.dateTo) {queryParams.dateTo = params.dateTo;}
	if (params.q) {queryParams.q = params.q;}
	if (params.author) {queryParams.author = params.author;}
	const res = await api.get<Blob>('/transactions/export', {
		params: queryParams,
		responseType: 'blob',
	});
	const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
	const url = URL.createObjectURL(blob);
	const link = document.createElement('a');
	link.href = url;
	link.download = 'journal.csv';
	link.click();
	URL.revokeObjectURL(url);
}

export type ExpenseMonthFact = {
	total: string | number;
	uncategorized: string | number;
	categories: Record<string, string | number>;
};

export async function requestExpenseMonth(params: {
	accountId?: number;
	dateFrom: string;
	dateTo: string;
}): Promise<ExpenseMonthFact> {
	const queryParams: Record<string, string | number> = {
		dateFrom: params.dateFrom,
		dateTo: params.dateTo,
	};
	if (params.accountId !== undefined && params.accountId > 0) {
		queryParams.account = params.accountId;
	}

	const res = await api.get<ExpenseMonthFact>('/transactions/expense-month', {
		params: queryParams,
	});

	return res.data;
}

