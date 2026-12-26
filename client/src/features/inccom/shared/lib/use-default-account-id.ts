import { queryClient } from '@inccom/shared/api';
import { useQuery } from '@tanstack/react-query';
import {
	DEFAULT_ACCOUNT_CODE,
	readDefaultAccountId,
} from './default-account';

export const DEFAULT_ACCOUNT_QUERY_KEY = ['user-data', DEFAULT_ACCOUNT_CODE] as const;

export function useDefaultAccountId() {
	return useQuery({
		queryKey: DEFAULT_ACCOUNT_QUERY_KEY,
		queryFn: readDefaultAccountId,
	});
}

export async function invalidateDefaultAccountId() {
	await queryClient.invalidateQueries({ queryKey: DEFAULT_ACCOUNT_QUERY_KEY });
}
