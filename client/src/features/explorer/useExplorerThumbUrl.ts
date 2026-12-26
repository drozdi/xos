import { useEffect, useState } from 'react';

import { apiClient } from '@/core/api/client';

const MAX_THUMBS = 300;
const cache = new Map<string, string>();

function thumbKey(path: string, width: number): string {
	return `${path}#${width}`;
}

function remember(key: string, url: string): void {
	if (cache.has(key)) {
		return;
	}
	cache.set(key, url);
	if (cache.size <= MAX_THUMBS) {
		return;
	}
	const oldest = cache.keys().next().value;
	if (!oldest) {
		return;
	}
	const stale = cache.get(oldest);
	cache.delete(oldest);
	if (stale) {
		URL.revokeObjectURL(stale);
	}
}

export function useExplorerThumbUrl(path: string | null, width: 120 | 240 | 480 = 240) {
	const [url, setUrl] = useState<string | null>(() =>
		path ? (cache.get(thumbKey(path, width)) ?? null) : null,
	);

	useEffect(() => {
		if (!path) {
			setUrl(null);
			return;
		}
		const key = thumbKey(path, width);
		const cached = cache.get(key);
		if (cached) {
			setUrl(cached);
			return;
		}

		let cancelled = false;
		void apiClient
			.get<Blob>('/api/explorer/thumb', { params: { path, w: width }, responseType: 'blob' })
			.then((response) => {
				if (cancelled) {
					return;
				}
				const objectUrl = URL.createObjectURL(response.data);
				remember(key, objectUrl);
				setUrl(objectUrl);
			})
			.catch(() => {
				if (!cancelled) {
					setUrl(null);
				}
			});

		return () => {
			cancelled = true;
		};
	}, [path, width]);

	return url;
}
