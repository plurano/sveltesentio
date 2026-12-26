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

test('labelled and decorative icons follow their accessibility roles', async ({ page }) => {
	const labelled = page.getByRole('img', { name: 'Go back' });
	await expect(labelled).toBeVisible();
	await expect(labelled).not.toHaveAttribute('aria-hidden');
	expect(await labelled.evaluate((node) => node.localName)).toBe('svg');
	const shapes = labelled.locator('path, circle, ellipse, line, polygon, polyline, rect');
	const hasDrawnShape = await shapes.evaluateAll((elements) =>
		elements.some((element) => {
			const { width, height } = element.getBoundingClientRect();
			return width > 0 && height > 0;
		}),
	);
	expect(hasDrawnShape).toBe(true);

	const decorative = page.getByTestId('decorative-icon').locator('svg');
	await expect(decorative).toBeVisible();
	await expect(decorative).toHaveAttribute('aria-hidden', 'true');
	await expect(decorative).not.toHaveAttribute('role');
});

test('clicking the toast button announces the message in a live region', async ({ page }) => {
	const region = page.getByRole('region', { name: /Notifications/ });
	await expect(region).toHaveAttribute('aria-live', 'polite');
	await expect(region.getByText('Changes saved')).toHaveCount(0);

	await page.getByRole('button', { name: 'Show toast' }).click();
	await expect(region.getByText('Changes saved')).toBeVisible();
	await expect(region.getByRole('listitem')).toHaveAttribute('aria-live', 'polite');
});

test('markdown renders headings and links while stripping scripts', async ({ page }) => {
	const region = page.getByRole('region', { name: 'Release notes' });
	await expect(region.getByRole('heading', { name: 'Release notes', level: 2 })).toBeVisible();
	const link = region.getByRole('link', { name: 'changelog' });
	await expect(link).toBeVisible();
	await expect(link).toHaveAttribute('href', 'https://example.com/changelog');

	await expect(region.locator('img')).toHaveJSProperty('complete', true);
	await expect(region.locator('script')).toHaveCount(0);
	await expect(region.locator('[onerror]')).toHaveCount(0);
	const flag = await page.evaluate(() => (window as { __xss?: unknown }).__xss);
	expect(flag).toBeUndefined();
});

test('an unknown icon name renders the hidden placeholder without an svg', async ({ page }) => {
	const unknown = page.getByTestId('unknown-icon');
	const placeholder = unknown.locator('span[aria-hidden="true"]');
	await expect(unknown.locator('svg')).toHaveCount(0);
	await expect(placeholder).toBeVisible();
	await expect(placeholder).toHaveCSS('width', '24px');
	await expect(placeholder).toHaveCSS('height', '24px');
});
