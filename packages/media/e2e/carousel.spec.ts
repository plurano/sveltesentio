import { expect } from '@playwright/test';
import { settleWebVitals } from '../../../tools/e2e-vitals/web-vitals.ts';
import { violations } from './axe.ts';
import { test } from './player.ts';

test('a carousel follows its options and a replaced action', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Titles' });
	const viewport = carousel.locator('.ssentio-carousel__viewport');
	await expect(carousel.getByRole('link')).toHaveCount(3);
	await expect(viewport).toHaveAttribute('data-engine', 'first');
	await expect(viewport).toHaveAttribute('data-loop', 'false');

	await page.getByRole('button', { name: 'Loop' }).click();
	await expect(viewport).toHaveAttribute('data-loop', 'true');
	await expect(viewport).toHaveAttribute('data-engine', 'first');

	await page.getByRole('button', { name: 'Swap' }).click();
	await expect(viewport).toHaveAttribute('data-engine', 'second');
	await expect(viewport).toHaveAttribute('data-loop', 'true');
});

test('Embla navigates, keeps selection on updates and respects reduced motion', async ({
	page,
}) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Featured' });
	const viewport = carousel.locator('.ssentio-carousel__viewport');
	const previous = carousel.getByRole('button', { name: 'Previous slide' });
	await expect(viewport).toHaveAttribute('data-slide', '1');
	await carousel.getByRole('button', { name: 'Next slide' }).click();
	await expect(viewport).toHaveAttribute('data-slide', '2');

	await page.getByRole('button', { name: 'Change duration' }).click();
	await expect(viewport).toHaveAttribute('data-duration', '12');
	await expect(viewport).toHaveAttribute('data-slide', '2');
	await previous.click();
	await expect(viewport).toHaveAttribute('data-slide', '1');
	await previous.click();
	await expect(viewport).toHaveAttribute('data-slide', '3');

	await page.emulateMedia({ reducedMotion: 'reduce' });
	await expect(viewport).toHaveAttribute('data-duration', '0');
});

test('Embla keeps the gap between the last and wrapped first slide', async ({ page }) => {
	await page.emulateMedia({ reducedMotion: 'reduce' });
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Featured' });
	const viewport = carousel.locator('.ssentio-carousel__viewport');
	await expect(viewport).toHaveAttribute('data-slide', '1');
	await carousel.getByRole('button', { name: 'Previous slide' }).click();
	await expect(viewport).toHaveAttribute('data-slide', '3');
	const gap = await carousel.getByRole('link').evaluateAll(([first, , last]) => {
		if (!first || !last) return null;
		return first.getBoundingClientRect().left - last.getBoundingClientRect().right;
	});
	expect(gap).toBe(8);
});

test('vertical Embla brings the second slide into view', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Vertical' });
	const viewport = carousel.locator('.ssentio-carousel__viewport');
	const second = carousel.getByRole('link', { name: 'Vertical 2' });
	await expect(viewport).toHaveAttribute('data-slide', '1');
	await expect(second).not.toBeInViewport();
	await carousel.getByRole('button', { name: 'Next slide' }).click();
	await expect(viewport).toHaveAttribute('data-slide', '2');
	await expect(viewport).toHaveCSS('height', '120px');
	await expect(second).toBeInViewport({ ratio: 1 });
});

test('only looping Embla adds a vertical end margin', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const last = page.getByRole('region', { name: 'Vertical' }).getByRole('link').last();
	const native = page.getByRole('region', { name: 'Native' }).getByRole('link').last();
	await expect(last).toHaveCSS('margin-bottom', '0px');
	await page.getByRole('button', { name: 'Loop' }).click();
	await expect(last).toHaveCSS('margin-bottom', '8px');
	await expect(last).toHaveCSS('margin-right', '0px');
	await expect(native).toHaveCSS('margin-bottom', '0px');
});

test('native vertical navigation scrolls down and passes axe', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Native' });
	const viewport = carousel.locator('.ssentio-carousel__viewport--native');
	await expect(viewport).toHaveJSProperty('scrollTop', 0);
	await carousel.getByRole('button', { name: 'Next slide' }).click();
	await expect.poll(() => viewport.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
	await expect(viewport).toHaveCSS('scroll-snap-type', 'y mandatory');
	await expect(viewport).toHaveCSS('overflow-x', 'hidden');
	await expect(viewport).toHaveCSS('overflow-y', 'auto');
	await expect(carousel.getByRole('link', { name: 'Native 2' })).toBeInViewport({ ratio: 1 });
	expect(await violations(page)).toEqual([]);
});

test('native horizontal slides snap to the start of the viewport', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Posters' });
	const viewport = carousel.locator('.ssentio-carousel__viewport--native');
	const second = carousel.getByRole('link', { name: 'Poster 2' });
	await expect(viewport).toHaveCSS('scroll-snap-type', 'x mandatory');
	await expect(second).toHaveCSS('scroll-snap-align', 'start');
	await carousel.getByRole('button', { name: 'Next slide' }).click();
	const offset = () =>
		second.evaluate((el) => {
			const row = el.closest('.ssentio-carousel__viewport');
			if (!row) return null;
			return Math.round(el.getBoundingClientRect().left - row.getBoundingClientRect().left);
		});
	await expect.poll(offset).toBe(0);
});

test('Embla measures the new layout when loop is turned on later', async ({ page }) => {
	await page.goto('/carousel.html');
	await settleWebVitals(page);
	const carousel = page.getByRole('region', { name: 'Late loop' });
	const viewport = carousel.locator('.ssentio-carousel__viewport');
	await expect(viewport).toHaveAttribute('data-slide', '1');
	await page.getByRole('button', { name: 'Loop' }).click();
	await expect(carousel.getByRole('link').last()).toHaveCSS('margin-right', '8px');
	await carousel.getByRole('button', { name: 'Previous slide' }).click();
	await expect(viewport).toHaveAttribute('data-slide', '3');
	const gap = () =>
		carousel.getByRole('link').evaluateAll(([first, , last]) => {
			if (!first || !last) return null;
			return first.getBoundingClientRect().left - last.getBoundingClientRect().right;
		});
	await expect.poll(gap).toBe(8);
});
