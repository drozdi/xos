// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { renderWithProviders } from '#dev/vitest/render';
import { getOpenWithAppsForEntry } from '@/features/explorer/openWithRegistry';

vi.mock('@/core/hooks/useWindowTitle', () => ({
	useWindowTitle: () => undefined,
}));

vi.mock('@/core/context/AppContext', () => ({
	useAppContext: () => ({
		windowId: 'w-dendy',
		appId: 'dendy',
		instanceKey: 'dendy',
		props: {},
		manifest: {},
	}),
}));

vi.mock('@/core/windowManager/useWmStore', () => {
	const state = {
		windows: { 'w-dendy': { minimized: false } },
		activeWindowId: 'w-dendy',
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

vi.mock('@/features/explorer/useExplorerSatelliteFile', async () => {
	const actual = await vi.importActual<typeof import('@/features/explorer/useExplorerSatelliteFile')>(
		'@/features/explorer/useExplorerSatelliteFile',
	);
	return {
		...actual,
		useExplorerSatelliteFile: () => ({
			currentPath: null,
			setCurrentPath: () => undefined,
			openFile: async () => undefined,
		}),
	};
});

import manifest from '@/apps/dendy';
import DendyApp from '@/apps/dendy/DendyApp';

describe('dendy app', () => {
	it('is a game available without a role and opens nes files', () => {
		expect(manifest.id).toBe('dendy');
		expect(manifest.name).toBe('Dendy (NES)');
		expect(manifest.startMenuGroup).toBe('games');
		expect(manifest.requiredRole).toBeUndefined();
		expect(getOpenWithAppsForEntry({ extension: 'nes', fileType: 'nes' })).toContain('dendy');
	});

	it('renders the ROM picker entry point', () => {
		renderWithProviders(<DendyApp />);
		expect(screen.getByRole('button', { name: 'Выбрать ROM…' })).toBeTruthy();
		expect(screen.getByText(/стрелки или WASD/)).toBeTruthy();
	});
});
