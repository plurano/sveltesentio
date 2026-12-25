import { expect } from '@playwright/test';
import { settleWebVitals } from '../../../tools/e2e-vitals/web-vitals.ts';
import { test } from './player.ts';

const DELAY_MS = 800;
const delay = () => new Promise((resolve) => setTimeout(resolve, DELAY_MS));

test('an image that loaded before hydration becomes visible', async ({ page }) => {
	// The scripts arrive after the image, so its load event fires before Svelte listens.
	await page.route('**/*.js', async (route) => {
		await delay();
		await route.continue();
	});
	await page.goto('/image.html', { waitUntil: 'commit' });

	const image = page.getByRole('img', { name: 'Test pattern' });
	const app = page.locator('#app');
	await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete)).toBe(true);
	await expect(app).not.toHaveAttribute('data-hydrated');

	await expect(app).toHaveAttribute('data-hydrated', 'true');
	await expect(image).toHaveCSS('opacity', '1');
	await settleWebVitals(page);
});

test('an image that loads after hydration stays hidden until then', async ({ page }) => {
	let release = (): void => {};
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route('**/poster.jpg', async (route) => {
		await released;
		await route.continue();
	});
	await page.goto('/image.html', { waitUntil: 'commit' });

	const image = page.getByRole('img', { name: 'Test pattern' });
	await expect(page.locator('#app')).toHaveAttribute('data-hydrated', 'true');
	await expect(image).not.toHaveClass(/--loaded/);
	await expect(image).toHaveCSS('opacity', '0');
	release();
	await expect(image).toHaveCSS('opacity', '1');
	await settleWebVitals(page);
});
