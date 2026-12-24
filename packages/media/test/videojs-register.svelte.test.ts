// Runs in the component project: registration needs a DOM with `customElements`.
import { ProblemError } from '@sveltesentio/core/problem';
import { describe, expect, it, vi } from 'vitest';
import { registerPlayerElements, resolvePlayerElements } from '../src/internal/videojs-elements.js';

// The player module arrives last, as it can over a real network.
vi.mock('@videojs/html/audio/player', async (importOriginal) => {
	await new Promise((resolve) => setTimeout(resolve, 200));
	return importOriginal();
});

describe('registerPlayerElements', () => {
	// First: the order shows only while none of the tags are defined.
	it('defines the player before the skin, even when the skin loads faster', async () => {
		const define = vi.spyOn(customElements, 'define');
		await registerPlayerElements(
			resolvePlayerElements({ src: '/a.mp3', viewType: 'audio', streamType: 'on-demand' }),
		);
		const order = define.mock.calls.map(([tag]) => tag);
		define.mockRestore();

		expect(order).toContain('media-container');
		expect(order.indexOf('audio-player')).toBeGreaterThanOrEqual(0);
		expect(order.indexOf('audio-player')).toBeLessThan(order.indexOf('media-container'));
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

	it('is safe to repeat', async () => {
		const elements = resolvePlayerElements({
			src: '/a.mp4',
			viewType: 'video',
			streamType: 'on-demand',
		});
		await registerPlayerElements(elements);
		await expect(registerPlayerElements(elements)).resolves.toBeUndefined();
	});
});
