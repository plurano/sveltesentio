import { render } from '@testing-library/svelte';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ProblemError } from '@sveltesentio/core';
import Player from '../src/Player.svelte';
import { expectNoAxeViolations } from './axe-helper.js';
import type { MediaTrack } from '../src/player-controls.js';
import * as elements from '../src/internal/videojs-elements.js';

const captions: MediaTrack[] = [
	{ src: '/en.vtt', kind: 'captions', srclang: 'en', label: 'English', default: true },
];

afterEach(() => {
	vi.restoreAllMocks();
});

describe('Player', () => {
	it('renders a <video> with the supplied src and caption track', () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: captions,
		});

		const video = container.querySelector('video');
		expect(video).toBeInTheDocument();
		expect(video).toHaveAttribute('src', '/clip.mp4');

		const track = container.querySelector('track');
		expect(track).toHaveAttribute('kind', 'captions');
		expect(track).toHaveAttribute('srclang', 'en');
	});

	it('names the player region with the title', () => {
		const { getByRole } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: [],
		});

		expect(getByRole('group', { name: 'Demo reel' })).toBeInTheDocument();
	});

	it('renders an <audio> element (no caption requirement) for viewType="audio"', () => {
		const { container } = render(Player, {
			src: '/song.mp3',
			title: 'Track',
			viewType: 'audio',
		});

		expect(container.querySelector('audio')).toBeInTheDocument();
		expect(container.querySelector('video')).toBeNull();
	});

	it('throws a ProblemError when a video omits the tracks prop (captions contract)', () => {
		expect(() => render(Player, { src: '/clip.mp4', title: 'No captions' })).toThrow(ProblemError);
	});

	it('throws when a mounted audio player becomes a video without tracks', async () => {
		const { rerender } = render(Player, { src: '/a.mp4', title: 'Track', viewType: 'audio' });
		await expect(rerender({ viewType: 'video' })).rejects.toThrow(ProblemError);
	});

	it('accepts an explicit empty tracks opt-out for video', () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Silent clip',
			tracks: [],
		});
		expect(container.querySelector('video')).toBeInTheDocument();
		expect(container.querySelector('track')).toBeNull();
	});

	it('keeps the native controls until the Video.js elements are defined', async () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: captions,
		});
		const video = container.querySelector('video');
		expect(video).toHaveAttribute('controls');

		// The first import transforms all of Video.js: over 7 s with coverage on a CI runner.
		await vi.waitFor(
			() => {
				expect(video).not.toHaveAttribute('controls');
			},
			{ timeout: 25_000 },
		);
		expect(customElements.get('video-compat-skin')).toBeDefined();
	}, 30_000);

	it('names a load failure and keeps the native controls', async () => {
		const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
		const failure = new Error('chunk not found');
		vi.spyOn(elements, 'registerPlayerElements').mockRejectedValue(failure);

		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: captions,
		});

		await vi.waitFor(() => {
			expect(warn).toHaveBeenCalledWith(expect.stringContaining('native controls'), failure);
		});
		expect(container.querySelector('video')).toHaveAttribute('controls');
	});

	it('plays an HLS source with the Video.js engine and hands it the tracks', () => {
		const { container } = render(Player, {
			src: '/index.m3u8',
			title: 'Stream',
			tracks: captions,
			crossorigin: 'anonymous',
		});
		const media = container.querySelector('video-player > video-compat-skin > hls-video');
		expect(media).toHaveAttribute('src', '/index.m3u8');
		expect(media).toHaveAttribute('crossorigin', 'anonymous');
		expect(media?.querySelector('track')).toHaveAttribute('src', '/en.vtt');
	});

	it('renders the live preset for streamType="live"', () => {
		const { container } = render(Player, {
			src: '/live.m3u8',
			title: 'Stream',
			tracks: [],
			streamType: 'live',
		});
		expect(
			container.querySelector('live-video-player > live-video-compat-skin'),
		).toBeInTheDocument();
	});

	it('passes title and poster to the player element', async () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: [],
			poster: '/poster.jpg',
		});
		const player = container.querySelector('video-player');
		await customElements.whenDefined('video-player');
		expect(player).toHaveProperty('contentTitle', 'Demo reel');
		expect(player).toHaveProperty('poster', '/poster.jpg');
		// The native element shows it until the skin is there.
		expect(player?.querySelector('video')?.getAttribute('poster')).toBe('/poster.jpg');
	});

	it('forces muted when autoplay is enabled', () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Auto clip',
			tracks: [],
			autoplay: true,
		});
		const video = container.querySelector('video') as HTMLVideoElement;
		expect(video.muted).toBe(true);
	});

	it('is axe-clean (WCAG 2.2 AA) for a captioned video', async () => {
		const { container } = render(Player, {
			src: '/clip.mp4',
			title: 'Demo reel',
			tracks: captions,
		});
		await expectNoAxeViolations(container);
	});

	it('is axe-clean for an audio player', async () => {
		const { container } = render(Player, {
			src: '/song.mp3',
			title: 'Track',
			viewType: 'audio',
		});
		await expectNoAxeViolations(container);
	});
});
