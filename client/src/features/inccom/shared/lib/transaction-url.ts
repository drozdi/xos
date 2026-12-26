import type { TransactionType } from '@inccom/entities/transaction';

export type OperationKind = TransactionType | 'transfer';

export interface OperationDraft {
	accountId: string | null;
	amount: number | string;
	date: Date | null;
	comment: string;
}

export function transactionNewUrl(
	type: TransactionType,
	accountId?: number,
): string {
	const params = new URLSearchParams({ type });
	if (accountId && accountId > 0) {
		params.set('account', String(accountId));
	}
	return `/operation/new?${params.toString()}`;
}

export function transferNewUrl(fromAccountId?: number): string {
	const params = new URLSearchParams({ type: 'transfer' });
	if (fromAccountId && fromAccountId > 0) {
		params.set('account', String(fromAccountId));
	}
	return `/operation/new?${params.toString()}`;
}

export function parseTransactionType(value: string | null): TransactionType {
	return value === 'income' ? 'income' : 'expense';
}

export function parseOperationKind(value: string | null): OperationKind {
	if (value === 'income' || value === 'transfer') {
		return value;
	}
	return 'expense';
}

export function parseAccountIdParam(value: string | null): number | undefined {
	if (!value) {
		return undefined;
	}
	const id = Number(value);
	return id > 0 ? id : undefined;
}
