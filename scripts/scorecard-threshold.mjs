#!/usr/bin/env node
// Reads the OpenSSF Scorecard result that scorecard.yml just published and
// fails when its aggregate score is below THRESHOLD. The analysis job cannot
// hold this check: when it publishes, the Scorecard API accepts only approved
// actions in that job, never a run step. So the threshold job runs after it
// and reads the published result from api.scorecard.dev.
//
// The result must belong to COMMIT, the commit the analysis job scored: an
// older result says nothing about main as it is now. The API can lag behind
// the publish step for a moment, so a result for another commit is fetched
// again, a bounded number of times. The API answers 404 while it holds no
// result for the commit. Its CDN keeps every answer, a 404 too, for an hour or
// longer, so each request carries a random value and gets its own cache entry.
//
// Environment: REPOSITORY (github.com/<owner>/<name>), COMMIT (full sha),
// THRESHOLD (number, 0..10). scorecard-threshold.test.mjs feeds it planted
// results.
import { randomUUID } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';

const API = 'https://api.scorecard.dev/projects/';
const FETCH_TIMEOUT_MS = 30_000;
const ATTEMPTS = 6;
const RETRY_DELAY_MS = 20_000;

/**
 * Judges one published result.
 *
 * @param {unknown} result parsed JSON from the Scorecard API
 * @param {{ commit: string, threshold: number }} want
 * @returns {{ verdict: 'pass' | 'fail' | 'stale', message: string }}
 */
export function judge(result, { commit, threshold }) {
	if (result === null) {
		return { verdict: 'stale', message: `no result is published for ${commit} yet` };
	}
	if (typeof result !== 'object') {
		return { verdict: 'fail', message: 'the Scorecard API returned no result object' };
	}
	const { score, repo } = /** @type {{ score?: unknown, repo?: { commit?: unknown } }} */ (result);
	const scored = repo?.commit;
	if (typeof scored !== 'string') {
		return { verdict: 'fail', message: 'the published result names no commit' };
	}
	if (scored !== commit) {
		return { verdict: 'stale', message: `the published result is for ${scored}, not ${commit}` };
	}
	if (typeof score !== 'number' || !Number.isFinite(score)) {
		return {
			verdict: 'fail',
			message: `the published result has no numeric score (${String(score)})`,
		};
	}
	if (score < threshold) {
		return {
			verdict: 'fail',
			message: `Scorecard score ${score} is below ${threshold} at ${commit}`,
		};
	}
	return { verdict: 'pass', message: `Scorecard score ${score} meets ${threshold} at ${commit}` };
}

/**
 * Returns the numeric threshold when `raw` is in 0..10, or null otherwise.
 *
 * @param {string | undefined} raw
 * @returns {number | null}
 */
function parseThresholdValue(raw) {
	if (raw === undefined || raw === '') return null;
	const value = Number(raw);
	if (value >= 0 && value <= 10) return value;
	return null;
}

/**
 * Returns the validated repository, commit, and threshold from `env`, or null when invalid.
 *
 * @param {Record<string, string | undefined>} env
 * @returns {{ repository: string, commit: string, threshold: number } | null}
 */
function parseThresholdEnv(env) {
	const { REPOSITORY: repository, COMMIT: commit, THRESHOLD: raw } = env;
	const threshold = parseThresholdValue(raw);
	if (!repository || !commit || threshold === null) return null;
	return { repository, commit, threshold };
}

/**
 * Returns the fetch, retry delay, and logger callbacks with defaults applied.
 *
 * @param {{ fetchResult?: (url: string) => Promise<unknown>, delayMs?: number, log?: (line: string) => void }} io
 * @returns {{ fetchResult: (url: string) => Promise<unknown>, delayMs: number, log: (line: string) => void }}
 */
function resolveThresholdIo(io) {
	return {
		fetchResult: io.fetchResult ?? defaultFetch,
		delayMs: io.delayMs ?? RETRY_DELAY_MS,
		log: io.log ?? ((line) => console.error(line)),
	};
}

/**
 * Reads the environment, fetches the published result and judges it.
 *
 * @param {Record<string, string | undefined>} env
 * @param {{ fetchResult?: (url: string) => Promise<unknown>, delayMs?: number, log?: (line: string) => void }} [io]
 * @returns {Promise<0 | 1 | 2>} 0 pass, 1 fail, 2 unusable input
 */
export async function runThreshold(env, io = {}) {
	const { fetchResult, delayMs, log } = resolveThresholdIo(io);
	const config = parseThresholdEnv(env);
	if (config === null) {
		log('scorecard-threshold: REPOSITORY, COMMIT and THRESHOLD (0..10) are required');
		return 2;
	}
	const { repository, commit, threshold } = config;
	let outcome = { verdict: 'fail', message: 'no attempt made' };
	for (let attempt = 1; attempt <= ATTEMPTS; attempt += 1) {
		const url = `${API}${repository}?commit=${commit}&fresh=${randomUUID()}`;
		outcome = judge(await fetchResult(url), { commit, threshold });
		if (outcome.verdict !== 'stale') break;
		log(`scorecard-threshold: attempt ${attempt} of ${ATTEMPTS}: ${outcome.message}`);
		if (attempt < ATTEMPTS) await sleep(delayMs);
	}
	log(`scorecard-threshold: ${outcome.message}`);
	return outcome.verdict === 'pass' ? 0 : 1;
}

/**
 * Reads one result; null means the API holds none for this address (404).
 *
 * @param {string} url
 * @param {typeof fetch} [fetchFn]
 * @returns {Promise<unknown>}
 */
export async function defaultFetch(url, fetchFn = fetch) {
	const response = await fetchFn(url, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
	if (response.status === 404) return null;
	if (!response.ok) {
		throw new Error(`GET ${url}: HTTP ${response.status}`);
	}
	const body = await response.json();
	// null is the 404 answer above; a 200 without a result is an API fault.
	if (body === null) throw new Error(`GET ${url}: HTTP ${response.status} with a null body`);
	return body;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	try {
		process.exitCode = await runThreshold(process.env);
	} catch (error) {
		console.error(`scorecard-threshold: could not read the published result: ${String(error)}`);
		process.exitCode = 1;
	}
}
