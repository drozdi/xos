// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { lazy } from 'react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWithProviders } from '#dev/vitest/render';

import { AppRegistry } from '@/core/appManager/AppRegistry';
import type { AppManifest } from '@/core/appManager/types';
import { useAppManager } from '@/core/appManager/useAppManager';
import { resetUserRoles, setUserRoles } from '@/core/auth/coreRoles';

import { MobileAppLibrary } from '../MobileAppLibrary';

const StubApp = lazy(async () => ({ default: () => null }));

function manifest(id: string, name: string): AppManifest {
	return {
		id,
		name,
		version: '1',
		icon: 'icon',
		component: StubApp,
		defaultSize: { width: 400, height: 300 },
		startMenuGroup: 'tools',
	};
}

describe('MobileAppLibrary', () => {
	beforeEach(() => {
		resetUserRoles();
		setUserRoles(['ROLE_USER']);
		AppRegistry.clear();
		useAppManager.setState({ registry: new Map(), running: [] });
		useAppManager.getState().registerApps([manifest('calc', 'Калькулятор')]);
	});

	it('keeps app groups collapsed', () => {
		renderWithProviders(<MobileAppLibrary />);
		const group = screen.getByRole('button', { name: 'Стандартные' });
		expect(group.getAttribute('aria-expanded')).toBe('false');
	});
});
