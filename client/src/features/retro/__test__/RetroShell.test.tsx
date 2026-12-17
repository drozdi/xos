// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '#dev/vitest/render';

const files: { name: string; data: Uint8Array }[] = [];

vi.mock('@/core/hooks/useWindowTitle', () => ({
	useWindowTitle: () => undefined,
}));

vi.mock('@/core/context/AppContext', () => ({
	useAppContext: () => ({
		windowId: 'w-doom',
		appId: 'doom',
		instanceKey: 'doom',
		manifest: {},
	}),
}));

vi.mock('@/core/windowManager/useWmStore', () => {
	const state = {
		windows: { 'w-doom': { minimized: false } },
		activeWindowId: 'w-doom',
	};
	const useWmStore = Object.assign(
		(selector: (value: typeof state) => unknown) => selector(state),
		{
			getState: () => state,
			subscribe: () => () => undefined,
		},
	);
	return { useWmStore };
});

vi.mock('../storage', () => ({
	retroLibrary: {
		list: async () => files,
		upsert: async (_gameId: string, next: { name: string; data: Uint8Array }[]) => {
			files.push(...next);
		},
		clear: async () => {
			files.length = 0;
		},
	},
	readRetroSettings: () => ({ muted: false }),
	writeRetroSettings: (_gameId: string, patch: { muted?: boolean }) => ({ muted: patch.muted === true }),
}));

import { RetroShell } from '../RetroShell';

const iwad = new Uint8Array([0x49, 0x57, 0x41, 0x44, 0, 0, 0, 0, 0, 0, 0, 0]);

describe('RetroShell', () => {
	beforeEach(() => {
		files.length = 0;
		vi.stubGlobal('fetch', async () => new Response(iwad, { status: 200 }));
	});

	it('starts Doom without asking for files', async () => {
		renderWithProviders(<RetroShell gameId="doom" />);
		expect(await screen.findByText(/Запуск|Кликните по игре/)).toBeTruthy();
		expect(screen.getByRole('button', { name: 'Звук вкл' })).toBeTruthy();
		expect(screen.queryByText('Скачать Freedoom')).toBeNull();
		expect(screen.queryByText('Перетащите сюда WAD или PAK')).toBeNull();
	});
});
