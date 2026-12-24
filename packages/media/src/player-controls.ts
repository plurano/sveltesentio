/**
 * Player contract helpers: the captions invariant and the media time formatter.
 * Pure and DOM-free. Keyboard shortcuts belong to the Video.js skin (ADR-0061);
 * bind extra ones with `createHotkey` from `@videojs/html`.
 */

// Subpath import (not the `@sveltesentio/core` barrel): the barrel re-exports
// `clock.ts`, which pulls `node:async_hooks` and would drag server-only code
// into any client bundle that imports these headless `<Player>` controls.
import { ProblemError } from '@sveltesentio/core/problem';

/** One caption / subtitle track for a consumer-supplied video. */
export interface MediaTrack {
	readonly src: string;
	/** Track kind; `captions` / `subtitles` satisfy WCAG 1.2.2. */
	readonly kind: 'captions' | 'subtitles' | 'descriptions' | 'chapters' | 'metadata';
	/** BCP 47 language tag, e.g. `"en"`. */
	readonly srclang?: string;
	/** Label in the captions menu, e.g. `"English"`; `"thumbnails"` marks a preview track. */
	readonly label?: string;
	/** Whether the browser shows this track by default. */
	readonly default?: boolean;
}

/**
 * Enforce the captions invariant for video (WCAG 2.2 SC 1.2.2): a video
 * `<Player>` must receive a `tracks` prop, even if empty. Passing `tracks`
 * (including `[]`) is the explicit opt-out a consumer makes when the source has
 * no spoken audio. Audio-only players are exempt. Throws an RFC 9457
 * `ProblemError` rather than rendering a caption-less video.
 */
export function assertCaptionsContract(
	viewType: 'video' | 'audio',
	tracks: readonly MediaTrack[] | undefined,
): void {
	if (viewType === 'audio') return;
	if (tracks === undefined) {
		throw new ProblemError({
			status: 500,
			title: 'Captions contract violated',
			detail:
				'A video <Player> requires a `tracks` prop (use `tracks={[]}` to opt out explicitly when the source has no spoken audio). WCAG 2.2 SC 1.2.2.',
			type: 'https://sveltesentio.dev/problems/media/captions-required',
		});
	}
}

/** Pad a non-negative integer to two digits. */
function pad2(n: number): string {
	return n < 10 ? `0${n}` : String(n);
}

/**
 * Format a media time (seconds) as `M:SS` or `H:MM:SS`. Non-finite or negative
 * input clamps to `0:00`. For time labels an app draws outside the player.
 */
export function formatMediaTime(seconds: number): string {
	const total = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
	const hrs = Math.floor(total / 3600);
	const mins = Math.floor((total % 3600) / 60);
	const secs = total % 60;
	if (hrs > 0) return `${hrs}:${pad2(mins)}:${pad2(secs)}`;
	return `${mins}:${pad2(secs)}`;
}
