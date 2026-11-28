export const DEFAULT_ACCOUNT_CODE = 'inccom.defaultAccountId';

export function parseDefaultAccountId(value: unknown): number | undefined {
	const id = typeof value === 'number' ? value : Number(value);
	return Number.isInteger(id) && id > 0 ? id : undefined;
}
