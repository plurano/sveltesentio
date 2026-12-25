import type { VideoPlayerStore } from '@videojs/html';
import { expect, test as base, type Locator, type Page } from '@playwright/test';
import { webVitalsFixtures } from '../../../tools/e2e-vitals/web-vitals.ts';

type StoreState = VideoPlayerStore['state'];
type Scalars = Pick<
	StoreState,
	| 'paused'
	| 'ended'
	| 'currentTime'
	| 'duration'
	| 'volume'
	| 'muted'
	| 'playbackRate'
	| 'subtitlesShowing'
>;

const PLAYER = 'video-player, audio-player';

/** `test` that also checks the Web Vitals budgets of the page it opened. */
export const test = base.extend<{ webVitals: void }>(webVitalsFixtures);

/** The scalar part of the live Video.js store: what the player reports, not what a control shows. */
export function readState(page: Page): Promise<Scalars> {
	return page.locator(PLAYER).evaluate((element) => {
		const { state } = (element as HTMLElement & { store: VideoPlayerStore }).store;
		return {
			paused: state.paused,
			ended: state.ended,
			currentTime: state.currentTime,
			duration: state.duration,
			volume: state.volume,
			muted: state.muted,
			playbackRate: state.playbackRate,
			subtitlesShowing: state.subtitlesShowing,
		};
	});
}

/** Wait until one store field reaches a value. */
export async function expectState(page: Page, expected: Partial<Scalars>): Promise<void> {
	await expect.poll(() => readState(page)).toMatchObject(expected);
}

/** The focusable player region the skin renders. */
export function region(page: Page): Locator {
	return page.locator('media-container');
}

/**
 * Keep WebKit's Linux media backend from losing the duration.
 *
 * Playwright's WebKit plays media through GStreamer. Reading `seekable` there before the
 * metadata has arrived leaves `duration` at 0 for good; a bare `<video>` without any player
 * code does the same. Video.js reads it while it attaches. The HTML standard defines the
 * value as empty at that point, so answer with an empty range and skip the backend.
 */
async function guardEarlySeekable(page: Page): Promise<void> {
	if (page.context().browser()?.browserType().name() !== 'webkit') return;
	await page.addInitScript(() => {
		const media = HTMLMediaElement.prototype;
		const native = Object.getOwnPropertyDescriptor(media, 'seekable');
		if (!native?.get) throw new Error('HTMLMediaElement.seekable is missing');
		Object.defineProperty(media, 'seekable', {
			...native,
			get(this: HTMLMediaElement): TimeRanges {
				const known = this.readyState >= HTMLMediaElement.HAVE_METADATA;
				return known ? (native.get?.call(this) as TimeRanges) : this.played;
			},
		});
	});
}

/** Open a harness case and wait until its media is loaded. */
export async function openPlayer(page: Page, query = ''): Promise<void> {
	await guardEarlySeekable(page);
	await page.goto(`/${query}`);
	await expect(page.locator('.frame')).toHaveAttribute('data-ready', 'true');
	// Decoding the first frame took WebKit up to 3 seconds on a loaded machine.
	await expect
		.poll(async () => (await readState(page)).duration, { timeout: 15_000 })
		.toBeGreaterThan(39);
}
