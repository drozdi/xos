// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { renderWithProviders } from '#dev/vitest/render';

import { useWmStore } from '@/core/windowManager/useWmStore';

import { MobileSwitcher } from '../MobileSwitcher';
import { useMobileNavStore } from '../mobileNavStore';

describe('MobileSwitcher', () => {
	beforeEach(() => {
		useWmStore.setState({ windows: {}, activeWindowId: null, nextZIndex: 100, nextWidgetZIndex: 20 });
		useMobileNavStore.setState({ view: 'switcher', activeWindowId: null, stack: ['home'] });
	});

	it('renders without a nested update loop', () => {
		expect(() => renderWithProviders(<MobileSwitcher />)).not.toThrow();
		expect(screen.getByText('Нет открытых приложений')).toBeTruthy();
	});

	it('closes the window from the card button', () => {
		const windowId = useWmStore.getState().openWindow({
			appId: 'calc',
			instanceKey: 'default',
			title: 'Калькулятор',
		});
		renderWithProviders(<MobileSwitcher />);
		screen.getByRole('button', { name: 'Закрыть Калькулятор' }).click();
		expect(useWmStore.getState().windows[windowId]).toBeUndefined();
		expect(useMobileNavStore.getState().view).toBe('switcher');
	});
});
