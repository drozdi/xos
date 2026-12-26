// @vitest-environment happy-dom
import { MantineProvider } from '@mantine/core';
import { Notifications } from '@mantine/notifications';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AxiosError } from 'axios';
import { beforeEach, describe, expect, it } from 'vitest';

import { useAuthStore } from '@/core/auth/authStore';
import { LoginScreen } from '@/core/auth/LoginScreen';

describe('LoginScreen', () => {
	beforeEach(() => {
		useAuthStore.setState({
			isAuthenticated: false,
			isLoading: false,
			login: async () => {
				const error = new AxiosError('Unauthorized');
				error.response = {
					data: { message: 'Неверный логин или пароль' },
					status: 401,
					statusText: 'Unauthorized',
					headers: {},
					config: { headers: {} },
				} as AxiosError['response'];
				throw error;
			},
		});
	});

	it('shows the login error while the user stays unauthenticated', async () => {
		const user = userEvent.setup();
		render(
			<MantineProvider>
				<Notifications />
				<LoginScreen />
			</MantineProvider>,
		);

		await user.type(screen.getByPlaceholderText('Enter login'), 'nobody');
		await user.type(screen.getByPlaceholderText('Enter password'), 'wrong');
		await user.click(screen.getByRole('button', { name: 'Sign in' }));

		expect(await screen.findAllByText('Неверный логин или пароль')).toHaveLength(2);
		expect(screen.getByText('Вход')).toBeTruthy();
	});
});
