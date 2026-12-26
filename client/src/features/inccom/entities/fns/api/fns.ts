import { api } from '@inccom/shared/api';

export interface FnsCredentialsPublic {
	configured: boolean;
	phone: string | null;
}

export interface FnsReceiptPreviewPayload {
	fn?: string | null;
	fd?: string | null;
	fp?: string | null;
	fpd?: string | null;
	amount?: string | number | null;
	date?: string | null;
	t?: string | null;
	n?: string | null;
	type?: string | null;
	accountId?: number | null;
}

export type FnsReceiptPayload = FnsReceiptPreviewPayload;

export interface FnsReceiptItem {
	itemId?: number;
	itemName?: string;
	name?: string;
	quantity: string;
	price: string;
	categoryId?: number;
	source?: 'receipt' | 'manual';
}

export interface FnsReceiptResult {
	check: { code: number | null; message: string | null };
	ticket: Record<string, unknown>;
	items?: FnsReceiptItem[];
	error?: string;
	transaction?: unknown;
}

export async function requestFnsCredentials(): Promise<FnsCredentialsPublic> {
	const res = await api.get<FnsCredentialsPublic>('/fns/credentials');
	return res.data;
}

export async function requestFnsPhoneCode(phone: string): Promise<void> {
	await api.post('/fns/auth/request', { phone });
}

export async function verifyFnsPhoneCode(
	phone: string,
	code: string,
): Promise<FnsCredentialsPublic> {
	const res = await api.post<FnsCredentialsPublic>('/fns/auth/verify', { phone, code });
	return res.data;
}

export async function deleteFnsCredentials(): Promise<void> {
	await api.delete('/fns/credentials');
}

export async function previewFnsReceipt(
	payload: FnsReceiptPreviewPayload,
): Promise<FnsReceiptResult> {
	const res = await api.post<FnsReceiptResult>('/receipts/preview', payload);
	return res.data;
}

export async function fetchTransactionReceipt(
	transactionId: number,
	payload?: FnsReceiptPreviewPayload & { fill_items?: boolean },
): Promise<FnsReceiptResult> {
	const res = await api.post<FnsReceiptResult>(
		`/transactions/${transactionId}/receipt/fetch`,
		payload ?? {},
	);
	return res.data;
}

export async function applyReceiptItems(transactionId: number): Promise<{ transaction: unknown }> {
	const res = await api.post<{ transaction: unknown }>(
		`/transactions/${transactionId}/receipt/apply-items`,
	);
	return res.data;
}
