import { expect, test as base } from '@playwright/test';
import { settleWebVitals, webVitalsFixtures } from '../../../tools/e2e-vitals/web-vitals.ts';

const test = base.extend<{ webVitals: void }>(webVitalsFixtures);

test.beforeEach(async ({ page }) => {
	await page.goto('/');
	await settleWebVitals(page);
});

test('the command palette marks one active option and runs it', async ({ page }) => {
	await page.getByRole('button', { name: 'Commands' }).click();
	const options = page.getByRole('option');
	const active = page.locator('.ssentio-cmd__option--active');
	await expect(options).toHaveCount(3);
	await expect(active).toHaveText('New document');

	await page.getByRole('combobox').press('ArrowDown');
	await expect(active).toHaveCount(1);
	await expect(active).toHaveText('Open document');
	await expect(active).toHaveAttribute('aria-selected', 'true');

	await page.getByRole('combobox').press('Enter');
	await expect(page.getByTestId('last-command')).toHaveText('open');
	await expect(options).toHaveCount(0);
});

test('a command search without a match runs nothing', async ({ page }) => {
	await page.getByRole('button', { name: 'Commands' }).click();
	await page.getByRole('combobox').fill('zzz');
	await expect(page.getByRole('option')).toHaveText('No commands found.');
	await page.getByRole('combobox').press('Enter');
	await expect(page.getByTestId('last-command')).toHaveText('none');
});

test('the virtual list follows scrolling and changed data', async ({ page }) => {
	const grid = page.getByRole('grid', { name: 'Rows' });
	await expect(grid.getByText('Row 1', { exact: true })).toBeVisible();
	await expect(grid.getByText('Row 1000', { exact: true })).toHaveCount(0);

	await grid.press('End');
	await expect(grid.getByText('Row 1000', { exact: true })).toBeVisible();
	await expect(grid.getByText('Row 1', { exact: true })).toHaveCount(0);

	await page.getByRole('button', { name: 'Change rows' }).click();
	await expect(grid.getByText('Row 1000 changed', { exact: true })).toBeVisible();
});

test('the theme customizer checks a token while it is typed', async ({ page }) => {
	const primary = page.getByLabel('primary', { exact: true });
	await primary.fill('blue');
	await expect(primary).toHaveAttribute('aria-invalid', 'true');

	await primary.fill('oklch(0.6 0.2 240)');
	await expect(primary).not.toHaveAttribute('aria-invalid');
	await expect(page.getByRole('form', { name: 'Theme customizer' })).toHaveAttribute(
		'style',
		/oklch\(0\.6 0\.2 240\)/,
	);

	await page.getByRole('button', { name: 'Reset to defaults' }).click();
	await expect(primary).toHaveValue('');
});
