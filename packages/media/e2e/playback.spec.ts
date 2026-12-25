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

		// Firefox reports an error for sound-only media with sound on a machine without an
		// audio device, such as a CI runner. keyboard.spec.ts covers the sound controls.
		if (name === 'audio') {
			await region(page).press('m');
			await expectState(page, { muted: true });
		}

		await region(page).getByRole('button', { name: 'Play', exact: true }).first().click();
		await expect.poll(async () => (await readState(page)).currentTime).toBeGreaterThan(0.5);
		await expectState(page, { paused: false });

		// Half of 40 seconds, plus time to resume: WebKit's Linux media backend restarts by
		// itself, without a play() call, when a pause lands while a seek is completing.
		await region(page).press('5');
		await expect.poll(async () => (await readState(page)).currentTime).toBeGreaterThan(20.5);

		await region(page).press('k');
		await expectState(page, { paused: true });
	});
}

test('the player keeps the size of a native one in a parent that shrinks to fit', async ({
	page,
}) => {
	await openPlayer(page, '?shrink');
	await settleWebVitals(page);
	const box = await page.locator('video-player > *').boundingBox();
	expect(box).toMatchObject({ width: 300, height: 168.75 });
});

for (const name of ['autoplay', 'autoplay-hls']) {
	test(`${name} starts muted`, async ({ page }) => {
		await openPlayer(page, `?case=${name}`);
		await settleWebVitals(page);
		await expectState(page, { paused: false, muted: true });
	});
}

test('a video player works after an audio player on the same page', async ({ page }) => {
	await openPlayer(page, '?case=sequence');
	await settleWebVitals(page);
	await page.getByRole('button', { name: 'Next' }).click();
	await expect(page.locator('video-player')).toBeVisible();
	await expect(page.locator('.frame')).toHaveAttribute('data-ready', 'true');
	await expectState(page, { paused: false, muted: true });

	await region(page).press('k');
	await expectState(page, { paused: true });
});

test('a mounted player changes from HLS to a file, then unmounts', async ({ page }) => {
	const errors: string[] = [];
	page.on('pageerror', (error) => errors.push(error.message));
	await openPlayer(page, '?case=change');
	await settleWebVitals(page);
	await expect(page.locator('hls-video')).toHaveCount(1);

	await page.getByRole('button', { name: 'Change' }).click();
	await expect(page.locator('hls-video')).toHaveCount(0);
	await expect(page.locator('.frame')).toHaveAttribute('data-ready', 'true');
	await region(page).press('k');
	await expectState(page, { paused: false });
	await expect.poll(async () => (await readState(page)).currentTime).toBeGreaterThan(0.5);

	await page.getByRole('button', { name: 'Remove' }).click();
	await expect(page.locator('video-player')).toHaveCount(0);
	await expect(page.locator('.frame')).toHaveAttribute('data-ready', 'false');
	expect(errors).toEqual([]);
});

test('a key reaches only the focused one of two players', async ({ page }) => {
	await page.goto('/?case=pair');
	const pausedStates = () =>
		page
			.locator('video-player')
			.evaluateAll((players) =>
				players.map(
					(player) =>
						(player as HTMLElement & { store?: { state: { paused: boolean } } }).store?.state
							.paused,
				),
			);
	await expect(page.locator('media-container')).toHaveCount(2);
	await expect.poll(pausedStates).toEqual([true, true]);
	await settleWebVitals(page);

	await page.locator('.second media-container').press('k');
	await expect.poll(pausedStates).toEqual([true, false]);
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
