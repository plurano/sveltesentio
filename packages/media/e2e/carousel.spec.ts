import { expect } from '@playwright/test';
import { settleWebVitals } from '../../../tools/e2e-vitals/web-vitals.ts';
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
