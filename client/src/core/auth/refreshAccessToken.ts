import axios from 'axios';

import { apiBaseURL } from '@/core/api/client';
import { refreshResponseSchema } from '@/core/api/endpoints/auth';
import { isAuthBypassPath } from '@/core/api/offlineOutbox';
import * as tokenStorage from '@/core/auth/tokenStorage';

function resolveRealmForApiUrl(url: string | undefined): tokenStorage.AuthRealm {
	const path = url ?? '';
	if (
		path.includes('/api/IncCom/') ||
		path.includes('/api/schooltask/') ||
		path.includes('/api/calendar/')
	) {
		if (tokenStorage.hasAccessToken('app')) {
			return 'app';
		}
		if (tokenStorage.hasAccessToken('desktop')) {
			return 'desktop';
		}
		return tokenStorage.resolveAuthRealm();
	}
	return tokenStorage.resolveAuthRealm();
}

async function performTokenRefresh(requestUrl?: string): Promise<string> {
	const realm = resolveRealmForApiUrl(requestUrl);
	const path =
		realm === 'app' && requestUrl?.includes('/api/calendar')
			? '/api/calendar/token/refresh'
			: realm === 'app' && requestUrl?.includes('/api/schooltask')
				? '/api/schooltask/token/refresh'
				: realm === 'app' && requestUrl?.includes('/api/IncCom')
					? '/api/IncCom/token/refresh'
					: '/api/token/refresh';
	const { data } = await axios.post<unknown>(
		`${apiBaseURL}${path}`,
		{},
		{ headers: { 'Content-Type': 'application/json' }, withCredentials: true },
	);
	const parsed = refreshResponseSchema.parse(data);
	tokenStorage.setAccessToken(parsed.token, realm);
	return parsed.token;
}

let refreshPromise: Promise<string> | null = null;

/** One in-flight refresh for interceptors + sessionRestore (single_use refresh cookie). */
export async function refreshAccessToken(requestUrl?: string): Promise<string> {
	if (refreshPromise) {
		return refreshPromise;
	}

	refreshPromise = performTokenRefresh(requestUrl).finally(() => {
		refreshPromise = null;
	});

	return refreshPromise;
}

export function shouldAttachAccessToken(url: string | undefined): boolean {
	return !isAuthBypassPath(url);
}