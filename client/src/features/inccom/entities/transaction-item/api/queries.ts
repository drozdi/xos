import { keepPreviousData, useInfiniteQuery } from '@tanstack/react-query';
import {
	requestTransactionItemSearch,
	type ITransactionItemSearchParams,
} from './transaction-item';

export function useTransactionItemSearchInfiniteQuery(
	params: Omit<ITransactionItemSearchParams, 'page' | 'size'>,
	enabled: boolean,
) {
	return useInfiniteQuery({
		queryKey: ['transaction-items', 'search', params],
		initialPageParam: 1,
		enabled,
		placeholderData: keepPreviousData,
		queryFn: ({ pageParam }) =>
			requestTransactionItemSearch({
				...params,
				page: pageParam,
				size: 50,
			}),
		getNextPageParam: (last) => (last.page < last.pages ? last.page + 1 : undefined),
	});
}
