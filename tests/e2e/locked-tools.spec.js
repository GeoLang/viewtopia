import { test, expect } from './console-guard';
import { openTool } from './panel-helpers';
import { serveEmptyServices } from './terrain-heights';

const PART = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
const TOKEN = `${PART({ alg: 'HS256' })}.${PART({ sub: 'ada', role: 'editor', exp: 4102444800 })}.signature`;

test.beforeEach(async ({ page }) => {
  await serveEmptyServices(page);
  await page.route('**/api/v1/auth/methods', (route) =>
    route.fulfill({ json: { password: true, signup: true, password_reset_email: false, single_sign_on: null } }),
  );
  await page.route('**/api/v1/auth/login', (route) => route.fulfill({ json: { token: TOKEN, user: { name: 'ada' } } }));
  await page.addInitScript(() => localStorage.setItem('viewtopia-first-run', 'dismissed'));
  await page.goto('/');
});

test('a locked tool opens after the login, and its lock is gone', async ({ page }) => {
  await openTool(page, 'Data', 'Assets');
  const login = page.getByRole('dialog', { name: 'Login' });
  await expect(login).toBeVisible();
  await expect(page.locator('.panel-dock').getByText('Upload and tile')).toHaveCount(0);

  await login.getByLabel('Email or username').fill('ada');
  await login.getByRole('textbox', { name: 'Password' }).fill('not checked here');
  await login.getByRole('button', { name: 'Login', exact: true }).click();
  await expect(login).toHaveCount(0);
  await expect(page.locator('.panel-dock').getByText('Upload and tile')).toBeVisible();
  await expect(page.locator('header').getByRole('button', { name: 'Assets', exact: true })).not.toHaveAttribute('aria-description', /.+/);
});

test('the command palette shows the lock and opens the login', async ({ page }) => {
  await expect(page.getByRole('tab', { name: 'Data', exact: true })).toBeVisible();
  await page.keyboard.press('Control+k');
  await page.getByPlaceholder('Search tools, panels, plugins…').fill('Lidar');
  const action = page.getByRole('button', { name: /^Lidar/ });
  await expect(action).toContainText('Log in to use this');
  await action.click();
  await expect(page.getByRole('dialog', { name: 'Login' })).toBeVisible();
});
