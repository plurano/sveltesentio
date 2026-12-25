import { describe, it, expect } from 'vitest';
import { ProblemError } from '@sveltesentio/core';
import { assertCaptionsContract, formatMediaTime, type MediaTrack } from '../src/player-controls';

describe('assertCaptionsContract', () => {
	const captions: MediaTrack[] = [
		{ src: '/en.vtt', kind: 'captions', srclang: 'en', label: 'English', default: true },
	];

	it('passes for video when tracks supplied', () => {
		expect(() => assertCaptionsContract('video', captions)).not.toThrow();
	});

	it('passes for video with an explicit empty opt-out', () => {
		expect(() => assertCaptionsContract('video', [])).not.toThrow();
	});

	it('passes for audio regardless of tracks', () => {
		expect(() => assertCaptionsContract('audio', undefined)).not.toThrow();
	});

	it('throws a ProblemError for video with no tracks prop', () => {
		try {
			assertCaptionsContract('video', undefined);
			expect.unreachable('should have thrown');
		} catch (err) {
			expect(err).toBeInstanceOf(ProblemError);
			const problem = err as ProblemError;
			expect(problem.status).toBe(500);
			expect(problem.type).toBe('https://sveltesentio.dev/problems/media/captions-required');
		}
	});
});

describe('formatMediaTime', () => {
	it('formats sub-hour times as M:SS', () => {
		expect(formatMediaTime(0)).toBe('0:00');
		expect(formatMediaTime(5)).toBe('0:05');
		expect(formatMediaTime(65)).toBe('1:05');
		expect(formatMediaTime(600)).toBe('10:00');
	});

	it('formats hour-plus times as H:MM:SS', () => {
		expect(formatMediaTime(3600)).toBe('1:00:00');
		expect(formatMediaTime(3661)).toBe('1:01:01');
		expect(formatMediaTime(7325)).toBe('2:02:05');
	});

	it('clamps negative / non-finite input to 0:00', () => {
		expect(formatMediaTime(-10)).toBe('0:00');
		expect(formatMediaTime(Number.NaN)).toBe('0:00');
		expect(formatMediaTime(Number.POSITIVE_INFINITY)).toBe('0:00');
	});

	it('floors fractional seconds', () => {
		expect(formatMediaTime(9.9)).toBe('0:09');
	});
});
