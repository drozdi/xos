export type TransactionType = 'income' | 'expense';

export type TransferCounterpartyDirection = 'to' | 'from';

export interface ITransferCounterparty {
	accountId: number;
	accountLabel: string;
	accountType: string | null;
	accountColor: string | null;
	direction: TransferCounterpartyDirection;
	ownerId: number | null;
	ownerName: string | null;
}

export interface ITransactionItem {
	id?: number;
	itemId: number;
	itemName?: string;
	quantity: string;
	price: string;
	sum?: string;
}

export interface ITransaction {
	id: number;
	type: TransactionType;
	amount: string;
	date: string;
	comment: string | null;
	deviceId?: number | null;
	accountId: number;
	authorId: number | null;
	categoryId: number | null;
	mcc: string | null;
	isManualAmount: boolean;
	fn: string | null;
	fpd: string | null;
	fp: string | null;
	fd: string | null;
	has_receipt?: boolean;
	receipt_json?: Record<string, unknown> | null;
	receipt_items?: Array<{ name: string; quantity: string; price: string }>;
	receipt_checked_at?: string | null;
	transferId: number | null;
	transferCounterparty: ITransferCounterparty | null;
	items: ITransactionItem[];
}

export interface ITransactionFilters {
	accountId: number;
	type?: TransactionType;
	category?: number;
	dateFrom?: string;
	dateTo?: string;
	mcc?: string;
	author?: number;
	deviceId?: number;
}

export interface ITransactionCreateItem {
	itemId: number;
	name?: string;
	quantity: string;
	price: string;
}

export interface ITransactionPayload {
	type: TransactionType;
	accountId: number;
	date: string;
	categoryId?: number | null;
	comment?: string | null;
	deviceId?: number | null;
	amount?: string;
	isManualAmount?: boolean;
	fn?: string | null;
	fpd?: string | null;
	fp?: string | null;
	fd?: string | null;
	mcc?: string | null;
	items?: ITransactionCreateItem[];
}
