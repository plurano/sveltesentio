// Runs in the component project: registration needs a DOM with `customElements`.
import { ProblemError } from '@sveltesentio/core/problem';
import { describe, expect, it, vi } from 'vitest';
import {
	reconnect,
	registerPlayerElements,
	resolvePlayerElements,
} from '../src/internal/videojs-elements.js';

// The player module arrives last, as it can over a real network.
vi.mock('@videojs/html/audio/player', async (importOriginal) => {
	await new Promise((resolve) => setTimeout(resolve, 200));
	return importOriginal();
});

describe('registerPlayerElements', () => {
	// First: the order shows only while none of the tags are defined.
	it('defines the player before the skin, even when the skin loads faster', async () => {
		const define = vi.spyOn(customElements, 'define');
		const askedTooEarly = await registerPlayerElements(
			resolvePlayerElements({ src: '/a.mp3', viewType: 'audio', streamType: 'on-demand' }),
		);
		expect(askedTooEarly).toBe(false);
		const order = define.mock.calls.map(([tag]) => tag);
		define.mockRestore();

		expect(order).toContain('media-container');
		expect(order.indexOf('audio-player')).toBeGreaterThanOrEqual(0);
		expect(order.indexOf('audio-player')).toBeLessThan(order.indexOf('media-container'));
	});

	it('reports a skin that was defined before this player, once', async () => {
		const elements = resolvePlayerElements({
			src: '/a.mp4',
			viewType: 'video',
			streamType: 'on-demand',
		});
		expect(await registerPlayerElements(elements)).toBe(true);
		expect(await registerPlayerElements(elements)).toBe(false);
	});

	it('rejects an HLS element the app has not registered', async () => {
		const elements = resolvePlayerElements({
			src: '/a.m3u8',
			viewType: 'video',
			streamType: 'on-demand',
			hlsElement: 'unregistered-video',
		});
		await expect(registerPlayerElements(elements)).rejects.toThrow(ProblemError);
	});

	it.each([
		['video', 'on-demand', '/a.m3u8'],
		['video', 'live', '/a.m3u8'],
		['audio', 'on-demand', '/a.m3u8'],
		['audio', 'live', '/a.m3u8'],
	] as const)('defines every element of the %s %s preset', async (viewType, streamType, src) => {
		const elements = resolvePlayerElements({ src, viewType, streamType });

		await registerPlayerElements(elements);

		const tags = ['media-i18n', elements.player, elements.skin, elements.media];
		expect(tags.filter((tag) => customElements.get(tag) === undefined)).toEqual([]);
	});
});

describe('reconnect', () => {
	function build(): { player: HTMLElement; media: HTMLVideoElement } {
		const player = document.createElement('div');
		player.innerHTML = '<div id="skin"><video></video></div><!--anchor-->';
		return { player, media: player.querySelector('video') as HTMLVideoElement };
	}

	it('moves the skin in place without a stop where the browser can', () => {
		const { player } = build();
		const [skin, anchor] = player.childNodes;
		const moveBefore = vi.fn();
		reconnect(Object.assign(player, { moveBefore }));
		expect(moveBefore).toHaveBeenCalledExactlyOnceWith(skin, anchor);
	});

	it('reinserts the skin at its place and leaves paused media paused', () => {
		const { player, media } = build();
		const before = [...player.childNodes];
		const insert = vi.spyOn(player, 'insertBefore');
		const play = vi.spyOn(media, 'play');
		reconnect(player);
		expect(insert).toHaveBeenCalledOnce();
		expect([...player.childNodes]).toEqual(before);
		expect(play).not.toHaveBeenCalled();
	});

	it('resumes running media, and reports a refusal', async () => {
		const { player, media } = build();
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		vi.spyOn(media, 'paused', 'get').mockReturnValue(false);
		const refusal = new Error('not allowed');
		vi.spyOn(media, 'play').mockRejectedValue(refusal);
		reconnect(player);
		await vi.waitFor(() => expect(warn).toHaveBeenCalledWith(expect.any(String), refusal));
		warn.mockRestore();
	});

	it('does nothing for a player without a skin', () => {
		expect(() => reconnect(document.createElement('div'))).not.toThrow();
	});
});
