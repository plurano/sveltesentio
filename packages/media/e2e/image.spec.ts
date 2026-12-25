import { expect, type Page } from '@playwright/test';
import { settleWebVitals } from '../../../tools/e2e-vitals/web-vitals.ts';
import { test } from './player.ts';

/** Holds every request matching `url` until the returned function is called. */
async function hold(page: Page, url: string): Promise<() => void> {
	let release = (): void => {};
	const released = new Promise<void>((resolve) => (release = resolve));
	await page.route(url, async (route) => {
		await released;
		await route.continue();
	});
	return release;
}

test('an image that loaded before hydration becomes visible', async ({ page }) => {
	// The scripts wait for the image, so its load event fires before Svelte listens.
	const releaseScripts = await hold(page, '**/*.js');
	await page.goto('/image.html', { waitUntil: 'commit' });

	const image = page.getByRole('img', { name: 'Test pattern' });
	const app = page.locator('#app');
	await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.complete)).toBe(true);
	await expect(app).not.toHaveAttribute('data-hydrated');

	releaseScripts();
	await expect(app).toHaveAttribute('data-hydrated', 'true');
	await expect(image).toHaveCSS('opacity', '1');
	await settleWebVitals(page);
});

test('an image that loads after hydration stays hidden until then', async ({ page }) => {
	const releaseImage = await hold(page, '**/poster.jpg');
	await page.goto('/image.html', { waitUntil: 'commit' });

	const image = page.getByRole('img', { name: 'Test pattern' });
	await expect(page.locator('#app')).toHaveAttribute('data-hydrated', 'true');
	await expect(image).not.toHaveClass(/--loaded/);
	await expect(image).toHaveCSS('opacity', '0');
	releaseImage();
	await expect(image).toHaveCSS('opacity', '1');
	await settleWebVitals(page);
});
