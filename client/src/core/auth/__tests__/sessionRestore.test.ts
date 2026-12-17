// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest';

import * as refreshModule from '@/core/auth/refreshAccessToken';
import * as tokenStorage from '@/core/auth/tokenStorage';

import { isAccessTokenExpired, restoreAccessToken } from '../sessionRestore';

function makeJwt(expSeconds: number): string {
	const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
	const payload = btoa(JSON.stringify({ exp: expSeconds }));
	return `${header}.${payload}.signature`;
}

describe('sessionRestore', () => {
	beforeEach(() => {
		vi.restoreAllMocks();
		tokenStorage.clearTokens();
	});

	it('returns true when access token is still valid', async () => {
		const token = makeJwt(Math.floor(Date.now() / 1000) + 3600);
		tokenStorage.setAccessToken(token);

		const refreshSpy = vi.spyOn(refreshModule, 'refreshAccessToken');

		await expect(restoreAccessToken()).resolves.toBe(true);
		expect(refreshSpy).not.toHaveBeenCalled();
	});

	it('refreshes access token when expired', async () => {
		const expired = makeJwt(Math.floor(Date.now() / 1000) - 60);
		tokenStorage.setAccessToken(expired);

		vi.spyOn(refreshModule, 'refreshAccessToken').mockImplementation(async () => {
			tokenStorage.setAccessToken('new-access');
			return 'new-access';
		});

		await expect(restoreAccessToken()).resolves.toBe(true);
		expect(tokenStorage.getAccessToken()).toBe('new-access');
	});

	it('asks the cookie refresh endpoint when memory has no access token', async () => {
		vi.spyOn(refreshModule, 'refreshAccessToken').mockImplementation(async () => {
			tokenStorage.setAccessToken('restored-access');
			return 'restored-access';
		});

		await expect(restoreAccessToken()).resolves.toBe(true);
		expect(tokenStorage.getAccessToken()).toBe('restored-access');
	});

	it('detects expired tokens', () => {
		const expired = makeJwt(Math.floor(Date.now() / 1000) - 10);
		const valid = makeJwt(Math.floor(Date.now() / 1000) + 3600);

		expect(isAccessTokenExpired(expired)).toBe(true);
		expect(isAccessTokenExpired(valid)).toBe(false);
	});
});
