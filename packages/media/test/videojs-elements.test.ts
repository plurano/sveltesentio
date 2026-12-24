import { ProblemError } from '@sveltesentio/core';
import { describe, expect, it } from 'vitest';
import { resolvePlayerElements, type PlayerSource } from '../src/internal/videojs-elements';

function mediaTag(src: string, overrides: Partial<PlayerSource> = {}): string {
	return resolvePlayerElements({ src, viewType: 'video', streamType: 'on-demand', ...overrides })
		.media;
}

describe('resolvePlayerElements', () => {
	it('plays files with the native media element', () => {
		expect(mediaTag('/clip.mp4')).toBe('video');
		expect(mediaTag('/song.mp3', { viewType: 'audio' })).toBe('audio');
	});

	it('plays an audio file inside a video player with the video element', () => {
		expect(mediaTag('/song.mp3')).toBe('video');
	});

	it('plays HLS with the Video.js engine for either view type', () => {
		expect(mediaTag('/index.m3u8')).toBe('hls-video');
		expect(mediaTag('/index.m3u8', { viewType: 'audio' })).toBe('hls-audio');
		expect(mediaTag('/index.m3u8?token=a.mp4')).toBe('hls-video');
	});

	it('plays HLS, and only HLS, with the element the app names', () => {
		const hlsElement = 'hlsjs-video';
		expect(mediaTag('/index.m3u8', { hlsElement })).toBe('hlsjs-video');
		expect(mediaTag('/clip.mp4', { hlsElement })).toBe('video');
		expect(mediaTag('/index.m3u8', { hlsElement: '' })).toBe('hls-video');
	});

	it('recognizes a playlist on a host that has its own adapter', () => {
		expect(mediaTag('https://stream.mux.com/abc.m3u8')).toBe('hls-video');
	});

	it.each([
		'https://customer-abc123.cloudflarestream.com/id/downloads/default.mp4',
		'https://media.videodelivery.net/promo.webm?download=1',
		'https://stream.mux.com/abc/highest.mp4',
	])('plays the file %s on a host that has its own adapter', (src) => {
		expect(mediaTag(src)).toBe('video');
	});

	it('lets the MIME type decide over the host and the extension', () => {
		expect(mediaTag('https://videodelivery.net/id', { type: 'video/mp4' })).toBe('video');
		expect(mediaTag('/clip.mp4', { type: 'application/x-mpegurl' })).toBe('hls-video');
	});

	it('uses the MIME type when the URL has no telling extension', () => {
		expect(mediaTag('/play/42', { type: 'application/vnd.apple.mpegurl' })).toBe('hls-video');
	});

	it('leaves an unknown URL to the browser', () => {
		expect(mediaTag('/play/42')).toBe('video');
		expect(mediaTag('')).toBe('video');
	});

	it.each([
		'/manifest.mpd',
		'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
		'https://customer-abc123.cloudflarestream.com/id/iframe',
	])('rejects %s with a ProblemError', (src) => {
		expect(() => mediaTag(src)).toThrow(ProblemError);
	});

	it('selects the live preset', () => {
		expect(
			resolvePlayerElements({ src: '/live.m3u8', viewType: 'audio', streamType: 'live' }),
		).toEqual({ player: 'live-audio-player', skin: 'live-audio-compat-skin', media: 'hls-audio' });
	});
});
