import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import {
	deleteFnsCredentials,
	fetchTransactionReceipt,
	applyReceiptItems,
	previewFnsReceipt,
	requestFnsCredentials,
	requestFnsPhoneCode,
	verifyFnsPhoneCode,
	type FnsReceiptPreviewPayload,
} from './fns';

export const fnsCredentialsQueryKey = ['inccom', 'fns', 'credentials'] as const;

export function useFnsCredentialsQuery() {
	return useQuery({
		queryKey: fnsCredentialsQueryKey,
		queryFn: requestFnsCredentials,
	});
}

export function useFnsAuthRequest() {
	return useMutation({
		mutationFn: (phone: string) => requestFnsPhoneCode(phone),
	});
}

export function useFnsAuthVerify() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (data: { phone: string; code: string }) =>
			verifyFnsPhoneCode(data.phone, data.code),
		onSuccess: (data) => {
			queryClient.setQueryData(fnsCredentialsQueryKey, data);
		},
	});
}

export function useFnsCredentialsDelete() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: () => deleteFnsCredentials(),
		onSuccess: () => {
			void queryClient.invalidateQueries({ queryKey: fnsCredentialsQueryKey });
		},
	});
}

export function useFnsReceiptPreview() {
	return useMutation({
		mutationFn: (payload: FnsReceiptPreviewPayload) => previewFnsReceipt(payload),
	});
}

export function useFnsReceiptFetch() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: ({
			transactionId,
			payload,
		}: {
			transactionId: number;
			payload?: FnsReceiptPreviewPayload & { fill_items?: boolean };
		}) => fetchTransactionReceipt(transactionId, payload),
		onSuccess: (_data, vars) => {
			void queryClient.invalidateQueries({
				queryKey: ['transactions', vars.transactionId],
			});
			void queryClient.invalidateQueries({ queryKey: ['transactions'] });
		},
	});
}

export function useFnsReceiptApplyItems() {
	const queryClient = useQueryClient();
	return useMutation({
		mutationFn: (transactionId: number) => applyReceiptItems(transactionId),
		onSuccess: (_data, transactionId) => {
			void queryClient.invalidateQueries({
				queryKey: ['transactions', transactionId],
			});
			void queryClient.invalidateQueries({ queryKey: ['transactions'] });
		},
	});
}
