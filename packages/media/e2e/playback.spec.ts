import { expect, test } from '@playwright/test';
import {
	installWebVitals,
	settleWebVitals,
	webVitalsOverBudget,
} from '../../../tools/e2e-vitals/web-vitals.ts';
import { expectState, openPlayer, readState, region } from './player.ts';

// The real `<Player>` playing real media. Assertions read the Video.js store,
// which reports what the media element confirmed, not what a control shows.

test.beforeEach(async ({ page }) => {
	await installWebVitals(page);
});

// Core Web Vitals of the harness page within the docs/principles.md §2.9 budgets.
test.afterEach(async ({ page }) => {
	expect(await webVitalsOverBudget(page)).toEqual([]);
});

for (const name of ['file', 'hls', 'hlsjs', 'audio']) {
	test(`plays, seeks and pauses the ${name} source`, async ({ page }) => {
		await openPlayer(page, `?case=${name}`);
		await settleWebVitals(page);
		await expectState(page, { paused: true, muted: false });

		await region(page).getByRole('button', { name: 'Play', exact: true }).first().click();
		await expect.poll(async () => (await readState(page)).currentTime).toBeGreaterThan(0.5);
		await expectState(page, { paused: false });

		await region(page).press('5');
		await expect.poll(async () => (await readState(page)).currentTime).toBeGreaterThan(20);

		await region(page).press('k');
		await expectState(page, { paused: true });
	});
}

test('autoplay starts muted', async ({ page }) => {
	await openPlayer(page, '?case=autoplay');
	await settleWebVitals(page);
	await expectState(page, { paused: false, muted: true });
});

test('a video player works after an audio player on the same page', async ({ page }) => {
	await openPlayer(page, '?case=sequence');
	await settleWebVitals(page);
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('video-player')).toBeVisible();
	await expectState(page, { paused: false, muted: true });

	await region(page).press('k');
	await expectState(page, { paused: true });
});

test('a missing source shows an error dialog', async ({ page }) => {
	await page.goto('/?case=missing');
	await settleWebVitals(page);
	await expect(page.getByRole('alertdialog')).toBeVisible();
});

test.describe('captions', () => {
	/** Cue text the browser shows now, from the tracks of the media element. */
	function shownCues(): string[] {
		const video = document.querySelector('video');
		return [...(video?.textTracks ?? [])]
			.filter((track) => track.mode === 'showing' && track.kind !== 'chapters')
			.flatMap((track) => [...(track.activeCues ?? [])])
			.map((cue) => (cue as VTTCue).text);
	}

	test.beforeEach(async ({ page }) => {
		await openPlayer(page);
		await settleWebVitals(page);
		await region(page).focus();
	});

	test('C shows and hides the captions', async ({ page }) => {
		await expectState(page, { subtitlesShowing: false });
		await page.keyboard.press('c');
		await expectState(page, { subtitlesShowing: true });
		// A cue becomes active when the playhead moves, not when its track is shown.
		await page.keyboard.press('ArrowRight');
		await expect.poll(() => page.evaluate(shownCues)).toEqual(['A test pattern moves.']);
		await page.keyboard.press('c');
		await expectState(page, { subtitlesShowing: false });
		await expect.poll(() => page.evaluate(shownCues)).toEqual([]);
	});

	test('the settings menu switches the caption language', async ({ page }) => {
		// Playing media shows every control; the start state shows only Play.
		await page.keyboard.press('k');
		await region(page).getByRole('button', { name: 'Settings' }).click();
		await page.getByRole('menuitem', { name: /Captions|Subtitles/ }).click();
		await page.getByRole('menuitemradio', { name: 'Deutsch' }).click();
		await expect.poll(() => page.evaluate(shownCues)).toEqual(['Ein Testbild bewegt sich.']);
	});
});
