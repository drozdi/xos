import { useMemo } from 'react';

function useQueryLoading(...queries: { isLoading?: boolean }[]): boolean {
	return useMemo(
		() => queries.some((query) => query.isLoading),
		queries.map((query) => query.isLoading),
	);
}

function useQueryPending(...queries: { isPending?: boolean }[]): boolean {
	return useMemo(
		() => queries.some((query) => query.isPending),
		queries.map((query) => query.isPending),
	);
}

function useQuerySuccess(...queries: { isSuccess?: boolean }[]): boolean {
	return useMemo(
		() => queries.some((query) => query.isSuccess),
		queries.map((query) => query.isSuccess),
	);
}
