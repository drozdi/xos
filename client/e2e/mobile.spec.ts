import { expect, test } from '@playwright/test';

const username = process.env.E2E_USERNAME ?? 'admin';
const password = process.env.E2E_PASSWORD ?? 'admin';
const runIntegration = process.env.E2E_INTEGRATION === 'true';

test.describe('XOS mobile shell', () => {
	test('login page fits a phone viewport', async ({ page }) => {
		await page.goto('/');
		await expect(page.getByRole('heading', { name: 'XOS Login' })).toBeVisible();
	});

	test('home → app → back → switcher → close', async ({ page }) => {
		test.skip(!runIntegration, 'Set E2E_INTEGRATION=true and run server with test user');

		await page.goto('/');
		await page.getByLabel('Login').fill(username);
		await page.getByLabel('Password').fill(password);
		await page.getByRole('button', { name: 'Sign in' }).click();

		await expect(page.getByRole('button', { name: 'Домой' })).toBeVisible({ timeout: 15_000 });
		await page.getByRole('button', { name: 'Приложения' }).click();
		await expect(page.getByRole('button', { name: 'Стандартные' })).toHaveAttribute('aria-expanded', 'false');
		await page.getByRole('button', { name: 'Стандартные' }).click();
		await page.getByText('Calculator', { exact: true }).click();
		await expect(page.getByText('Calculator').first()).toBeVisible({ timeout: 10_000 });

		await page.getByRole('button', { name: 'Назад' }).click();
		await expect(page.getByRole('button', { name: 'Домой' })).toBeVisible();

		await page.getByRole('button', { name: 'Открытые' }).click();
		await expect(page.getByText('Calculator').first()).toBeVisible();
		await page.getByRole('button', { name: 'Закрыть все' }).click();
		await expect(page.getByText('Нет открытых приложений')).toBeVisible();
	});
});
