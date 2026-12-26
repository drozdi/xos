// @vitest-environment happy-dom
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderWithProviders } from '#dev/vitest/render';

import { ShellLayoutPanel } from '../ShellLayoutPanel';

describe('ShellLayoutPanel', () => {
	it('renders outside desktop Layout', () => {
		expect(() => renderWithProviders(<ShellLayoutPanel />)).not.toThrow();
		expect(screen.getByText('Режим интерфейса')).toBeTruthy();
	});
});
