import { expect, test } from '@playwright/test';
import {
	installWebVitals,
	settleWebVitals,
	webVitalsOverBudget,
} from '../../../tools/e2e-vitals/web-vitals.ts';
import { expectState, openPlayer, readState, region } from './player.ts';

// The skin's keyboard map, driven by real key events on the focused player.

test.beforeEach(async ({ page }) => {
	await installWebVitals(page);
	await openPlayer(page);
	await settleWebVitals(page);
	await region(page).focus();
});

test.afterEach(async ({ page }) => {
	expect(await webVitalsOverBudget(page)).toEqual([]);
});

for (const key of ['Space', 'k']) {
	test(`${key} toggles play and pause`, async ({ page }) => {
		await page.keyboard.press(key);
		await expectState(page, { paused: false });
		await page.keyboard.press(key);
		await expectState(page, { paused: true });
	});
}

test('arrows, J and L seek by 10 seconds and stop at the start', async ({ page }) => {
	const steps = [
		['ArrowRight', 10],
		['l', 20],
		['ArrowLeft', 10],
		['j', 0],
		['ArrowLeft', 0],
	] as const;
	for (const [key, currentTime] of steps) {
		await page.keyboard.press(key);
		await expectState(page, { currentTime });
	}
});

test('volume keys and M change the sound', async ({ page }) => {
	await page.keyboard.press('ArrowDown');
	await expect.poll(async () => (await readState(page)).volume).toBeLessThan(1);
	await page.keyboard.press('ArrowUp');
	await expectState(page, { volume: 1 });
	await page.keyboard.press('m');
	await expectState(page, { muted: true });
	await page.keyboard.press('m');
	await expectState(page, { muted: false });
});

test('F enters fullscreen', async ({ page }) => {
	await page.keyboard.press('f');
	await expect.poll(() => page.evaluate(() => document.fullscreenElement !== null)).toBe(true);
});

test('a shortcut with a modifier does nothing', async ({ page }) => {
	await page.keyboard.press('Control+k');
	await page.keyboard.press('Alt+m');
	await expectState(page, { paused: true, muted: false });
});

test('the player does not trap focus', async ({ page, browserName }) => {
	// Safari tabs to buttons only with Option held.
	const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
	const after = page.getByRole('button', { name: 'After the player' });
	// More stops than the skin has controls.
	for (let stop = 0; stop < 25; stop += 1) {
		await page.keyboard.press(tab);
		if (await after.evaluate((element) => element === document.activeElement)) return;
	}
	throw new Error('focus did not leave the player after 25 tab stops');
});
