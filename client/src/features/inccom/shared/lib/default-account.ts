import { userDataApi } from '@/core/api/endpoints/userData';

export const DEFAULT_ACCOUNT_CODE = 'inccom.default-account-id';
const LEGACY_DEFAULT_ACCOUNT_CODE = 'inccom.defaultAccountId';

export function parseDefaultAccountId(value: unknown): number | undefined {
	const id = typeof value === 'number' ? value : Number(value);
	return Number.isInteger(id) && id > 0 ? id : undefined;
}

export async function readDefaultAccountId(): Promise<number | undefined> {
	const current = await userDataApi.getOptional(DEFAULT_ACCOUNT_CODE);
	const currentId = parseDefaultAccountId(current?.value);
	if (currentId) {
		return currentId;
	}
	const legacy = await userDataApi.getOptional(LEGACY_DEFAULT_ACCOUNT_CODE);
	return parseDefaultAccountId(legacy?.value);
}

export function resolveCreateAccountId(
	explicitId: number | undefined,
	storedId: number | undefined,
	availableIds: readonly number[],
): number | undefined {
	if (explicitId !== undefined) {
		return explicitId;
	}
	if (storedId === undefined || !availableIds.includes(storedId)) {
		return undefined;
	}
	return storedId;
}
