export type TransactionType = 'income' | 'expense';

export type TransferCounterpartyDirection = 'to' | 'from';

export interface ITransferCounterparty {
	accountId: number;
	accountLabel: string;
	accountType: string | null;
	accountColor: string | null;
	currency: string | null;
	direction: TransferCounterpartyDirection;
	ownerId: number | null;
	ownerName: string | null;
}

export interface ITransactionItem {
	id?: number;
	itemId: number | null;
	itemName?: string;
	name?: string;
	categoryId?: number | null;
	categoryName?: string | null;
	source?: string | null;
	quantity: string | null;
	price: string | null;
	sum?: string;
}

export interface ITransaction {
	id: number;
	type: TransactionType;
	amount: string;
	date: string;
	comment: string | null;
	accountId: number;
	authorId: number | null;
	categoryId: number | null;
	categoryName?: string | null;
	mcc: string | null;
	isManualAmount: boolean;
	fn: string | null;
	fpd: string | null;
	fp: string | null;
	fd: string | null;
	hasReceipt?: boolean;
	receiptJson?: Record<string, unknown> | null;
	receiptQr?: string | null;
	transferId: number | null;
	transferCounterparty: ITransferCounterparty | null;
	sellerName?: string | null;
	receiptItems?: Array<{ name: string; quantity: string; price: string }>;
	authorName?: string | null;
	canEdit?: boolean;
	canDelete?: boolean;
	items: ITransactionItem[];
}

export interface ITransactionFilters {
	accountId?: number;
	type?: TransactionType | 'transfer';
	category?: number;
	dateFrom?: string;
	dateTo?: string;
	mcc?: string;
	q?: string;
	author?: number | 'others';
}

export interface ITransactionCreateItem {
	itemId: number;
	name?: string;
	itemName?: string;
	categoryId?: number | null;
	source?: 'receipt' | 'manual';
	sum?: string;
	quantity: string;
	price: string;
}

export interface ITransactionPayload {
	type: TransactionType;
	accountId: number;
	date: string;
	categoryId?: number | null;
	comment?: string | null;
	amount?: string;
	isManualAmount?: boolean;
	fn?: string | null;
	fpd?: string | null;
	fp?: string | null;
	fd?: string | null;
	mcc?: string | null;
	items?: ITransactionCreateItem[];
	receiptJson?: Record<string, unknown> | null;
	receiptQr?: string | null;
}
