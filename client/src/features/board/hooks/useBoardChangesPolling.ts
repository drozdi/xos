import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';

import { boardApi } from '@/core/api/endpoints/boardApi';
import { queryKeys } from '@/core/api/queryKeys';

const BACKOFF_MS = [5_000, 10_000, 20_000, 30_000];

/** Polls GET /boards/{id}/changes and invalidates board cache when delta detected. */
export function useBoardChangesPolling(boardId: number, enabled = true): void {
	const queryClient = useQueryClient();
	const sinceRef = useRef<string | null>(null);
	const [step, setStep] = useState(0);
	const [isVisible, setIsVisible] = useState(
		() => typeof document === 'undefined' || document.visibilityState !== 'hidden',
	);

	useEffect(() => {
		const onVisibility = () => {
			const visible = document.visibilityState !== 'hidden';
			setIsVisible(visible);
			if (visible) {
				setStep(0);
				void queryClient.invalidateQueries({ queryKey: queryKeys.board.changes(boardId) });
			}
		};
		document.addEventListener('visibilitychange', onVisibility);
		return () => document.removeEventListener('visibilitychange', onVisibility);
	}, [boardId, queryClient]);

	const changesQuery = useQuery({
		queryKey: queryKeys.board.changes(boardId),
		queryFn: () => boardApi.boardChanges(boardId, sinceRef.current),
		enabled: enabled && isVisible,
		refetchInterval: isVisible ? BACKOFF_MS[step] : false,
		refetchIntervalInBackground: false,
		refetchOnWindowFocus: true,
	});

	useEffect(() => {
		sinceRef.current = null;
		setStep(0);
	}, [boardId]);

	useEffect(() => {
		const data = changesQuery.data;
		if (!data) {
			return;
		}

		if (data.has_changes) {
			setStep(0);
			void queryClient.invalidateQueries({ queryKey: queryKeys.board.board(boardId) });
			void queryClient.invalidateQueries({ queryKey: ['board', 'filter', boardId] });
			void queryClient.invalidateQueries({ queryKey: queryKeys.board.members(boardId) });
		} else {
			setStep((current) => Math.min(current + 1, BACKOFF_MS.length - 1));
		}

		if (data.server_time) {
			sinceRef.current = data.server_time;
		}
	}, [boardId, changesQuery.data, changesQuery.dataUpdatedAt, queryClient]);
}
