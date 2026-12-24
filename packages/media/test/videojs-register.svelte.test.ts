// Runs in the component project: registration needs a DOM with `customElements`.
import { ProblemError } from '@sveltesentio/core/problem';
import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Player from '../src/Player.svelte';
import {
	reconnect,
	reconnectIfNeeded,
	registerPlayerElements,
	resolvePlayerElements,
} from '../src/internal/videojs-elements.js';

// The player module arrives last, as it can over a real network.
vi.mock('@videojs/html/audio/player', async (importOriginal) => {
	await new Promise((resolve) => setTimeout(resolve, 200));
	return importOriginal();
});

// The live skin arrives when a test says so, if that test set `held` first.
const liveSkin = vi.hoisted(() => {
	let resolve = (): void => {};
	const promise = new Promise<void>((done) => {
		resolve = done;
	});
	return { held: false, promise, resolve };
});
vi.mock('@videojs/html/live-video/compat-skin', async (importOriginal) => {
	if (liveSkin.held) await liveSkin.promise;
	return importOriginal();
});

/** A mounted player, and whether its skin was put in place again. */
function mountedPlayer(): { player: HTMLElement; reconnected: () => boolean } {
	const player = document.createElement('div');
	player.innerHTML = '<div></div>';
	const insert = vi.spyOn(player, 'insertBefore');
	return { player, reconnected: () => insert.mock.calls.length > 0 };
}

/** Defines a skin's shared tags, so that a test does not depend on the ones before it. */
async function defineSharedSkinTags(): Promise<void> {
	await registerPlayerElements(
		resolvePlayerElements({ src: '/a.mp3', viewType: 'audio', streamType: 'on-demand' }),
		mountedPlayer().player,
	);
}

describe('registerPlayerElements', () => {
	// First: the order shows only while none of the tags are defined.
	it('defines the player before the skin, even when the skin loads faster', async () => {
		const define = vi.spyOn(customElements, 'define');
		const { player, reconnected } = mountedPlayer();
		await registerPlayerElements(
			resolvePlayerElements({ src: '/a.mp3', viewType: 'audio', streamType: 'on-demand' }),
			player,
		);
		reconnectIfNeeded(player);
		expect(reconnected()).toBe(false);
		const order = define.mock.calls.map(([tag]) => tag);
		define.mockRestore();

		expect(order).toContain('media-container');
		expect(order.indexOf('audio-player')).toBeGreaterThanOrEqual(0);
		expect(order.indexOf('audio-player')).toBeLessThan(order.indexOf('media-container'));
	});

	it('reconnects a skin that was defined before this player, once', async () => {
		await defineSharedSkinTags();
		const elements = resolvePlayerElements({
			src: '/a.mp4',
			viewType: 'video',
			streamType: 'on-demand',
		});
		const first = mountedPlayer();
		await registerPlayerElements(elements, first.player);
		reconnectIfNeeded(first.player);
		expect(first.reconnected()).toBe(true);

		const second = mountedPlayer();
		await registerPlayerElements(elements, second.player);
		reconnectIfNeeded(second.player);
		expect(second.reconnected()).toBe(false);
	});

	it('still reconnects when the source changes while the skin loads', async () => {
		liveSkin.held = true;
		await defineSharedSkinTags();
		const { container, rerender } = render(Player, {
			src: '/a.mp4',
			title: 'Live',
			tracks: [],
			streamType: 'live',
		});
		const player = container.querySelector('live-video-player') as HTMLElement;
		const skin = player.firstElementChild;
		const insert = vi.spyOn(player, 'insertBefore');
		await customElements.whenDefined('live-video-player');
		await rerender({ src: '/a.m3u8' });
		liveSkin.resolve();

		await vi.waitFor(
			() => expect(container.querySelector('hls-video')).not.toHaveAttribute('controls'),
			{ timeout: 25_000 },
		);
		expect(insert.mock.calls.filter(([node]) => node === skin)).toHaveLength(1);
	}, 30_000);

	it('rejects an HLS element the app has not registered', async () => {
		const elements = resolvePlayerElements({
			src: '/a.m3u8',
			viewType: 'video',
			streamType: 'on-demand',
			hlsElement: 'unregistered-video',
		});
		await expect(registerPlayerElements(elements, mountedPlayer().player)).rejects.toThrow(
			ProblemError,
		);
	});

	it.each([
		['video', 'on-demand', '/a.m3u8'],
		['video', 'live', '/a.m3u8'],
		['audio', 'on-demand', '/a.m3u8'],
		['audio', 'live', '/a.m3u8'],
	] as const)('defines every element of the %s %s preset', async (viewType, streamType, src) => {
		const elements = resolvePlayerElements({ src, viewType, streamType });

		await registerPlayerElements(elements, mountedPlayer().player);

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
