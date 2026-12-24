// Runs scorecard-threshold.mjs against planted Scorecard API results, and the
// issue step of scorecard.yml against a stub `gh` that records its calls.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';
import { defaultFetch, judge, runThreshold } from './scorecard-threshold.mjs';

const SHA = 'c6012c019fcde69fed2f64c05471db47d285879c';
const OLD = '27bbf93000000000000000000000000000000000';
const URL_OF_REPO = 'https://api.scorecard.dev/projects/github.com/o/r';
const URL_OF_SHA = `${URL_OF_REPO}?commit=${SHA}`;
const published = (score, commit = SHA) => ({ score, repo: { name: 'github.com/o/r', commit } });
const env = (threshold = '7') => ({
	REPOSITORY: 'github.com/o/r',
	COMMIT: SHA,
	THRESHOLD: threshold,
});

/** Runs the script with results served in order; the last one repeats. */
async function run(results, threshold) {
	const urls = [];
	const lines = [];
	const code = await runThreshold(env(threshold), {
		fetchResult: async (url) => {
			urls.push(url);
			return results[Math.min(urls.length, results.length) - 1];
		},
		delayMs: 0,
		log: (line) => lines.push(line),
	});
	return { code, urls, lines };
}

/** Runs the script against an API that gives each of its two addresses one fixed answer. */
async function runByAddress({ repo, commit }) {
	const urls = [];
	const code = await runThreshold(env('7'), {
		fetchResult: async (url) => {
			urls.push(url);
			return new URL(url).searchParams.has('commit') ? commit : repo;
		},
		delayMs: 0,
		log: () => {},
	});
	return { code, urls };
}

/** Requests ask for the repository and for SHA in turn, never twice at one address. */
function assertFreshUrls(urls, count) {
	assert.equal(urls.length, count);
	assert.equal(new Set(urls).size, count);
	for (const [index, url] of urls.entries()) {
		const prefix = index % 2 === 0 ? `${URL_OF_REPO}?fresh=` : `${URL_OF_SHA}&fresh=`;
		assert.ok(url.startsWith(prefix), url);
		assert.match(new URL(url).searchParams.get('fresh') ?? '', /^[0-9a-f-]{36}$/);
	}
}

describe('judge', () => {
	it('passes a score above the threshold', () => {
		assert.equal(judge(published(7.4), { commit: SHA, threshold: 7 }).verdict, 'pass');
	});

	it('passes a score equal to the threshold', () => {
		assert.equal(judge(published(7), { commit: SHA, threshold: 7 }).verdict, 'pass');
	});

	it('fails a score just below the threshold', () => {
		assert.deepEqual(judge(published(6.9), { commit: SHA, threshold: 7 }), {
			verdict: 'fail',
			message: `Scorecard score 6.9 is below 7 at ${SHA}`,
		});
	});

	it('calls a result for another commit stale', () => {
		assert.equal(judge(published(9, OLD), { commit: SHA, threshold: 7 }).verdict, 'stale');
	});

	it('fails a result without a commit, a score, or any object', () => {
		assert.equal(judge({ score: 8 }, { commit: SHA, threshold: 7 }).verdict, 'fail');
		assert.equal(judge(published('8'), { commit: SHA, threshold: 7 }).verdict, 'fail');
		assert.equal(judge(published(Number.NaN), { commit: SHA, threshold: 7 }).verdict, 'fail');
		assert.equal(judge(undefined, { commit: SHA, threshold: 7 }).verdict, 'fail');
	});

	it('is stale, not failed, while no result is published', () => {
		assert.deepEqual(judge(null, { commit: SHA, threshold: 7 }), {
			verdict: 'stale',
			message: `no result is published for ${SHA} yet`,
		});
	});
});

describe('runThreshold', () => {
	it('exits 0 on the published 7.4 with threshold 7', async () => {
		const { code, urls } = await run([published(7.4)], '7');
		assert.equal(code, 0);
		assertFreshUrls(urls, 1);
	});

	it('exits 1 on the same result with a planted threshold of 9', async () => {
		const { code, lines } = await run([published(7.4)], '9');
		assert.equal(code, 1);
		assert.match(lines.at(-1) ?? '', /score 7\.4 is below 9/);
	});

	it('fetches again while the result is for another commit', async () => {
		const { code, urls } = await run([published(9, OLD), published(9, OLD), published(7.4)], '7');
		assert.equal(code, 0);
		assert.equal(urls.length, 3);
	});

	it('fetches again under a new address while the API answers 404', async () => {
		const { code, urls } = await run([null, null, published(7.4)], '7');
		assert.equal(code, 0);
		assertFreshUrls(urls, 3);
	});

	it('passes when only the repository address holds the result', async () => {
		const { code, urls } = await runByAddress({ repo: published(8.3), commit: null });
		assert.equal(code, 0);
		assertFreshUrls(urls, 1);
	});

	it('passes when only the commit address holds the result', async () => {
		for (const repo of [null, published(9, OLD)]) {
			const { code, urls } = await runByAddress({ repo, commit: published(7.4) });
			assert.equal(code, 0);
			assertFreshUrls(urls, 2);
		}
	});

	it('fails on a low score at either address', async () => {
		const low = published(6.9);
		assert.equal((await runByAddress({ repo: low, commit: published(9) })).code, 1);
		assert.equal((await runByAddress({ repo: null, commit: low })).code, 1);
	});

	it('shares no address with an earlier run of the same commit', async () => {
		const first = await run([null], '7');
		const rerun = await run([published(7.4)], '7');
		assert.equal(rerun.code, 0);
		assertFreshUrls([...first.urls, ...rerun.urls], 21);
	});

	it('gives up after ten attempts that all answer 404', async () => {
		const { code, urls, lines } = await run([null], '7');
		assert.equal(code, 1);
		assertFreshUrls(urls, 20);
		assert.match(lines.at(-1) ?? '', /no result is published for c6012c0/);
	});

	it('gives up after ten attempts that all answer for another commit', async () => {
		const { code, urls, lines } = await run([published(9, OLD)], '7');
		assert.equal(code, 1);
		assert.equal(urls.length, 20);
		assert.match(lines.at(-1) ?? '', /is for 27bbf93.*; by commit: .*is for 27bbf93/);
	});

	it('exits 2 without a usable threshold, commit or repository', async () => {
		for (const bad of [
			{ ...env(), THRESHOLD: undefined },
			{ ...env(), THRESHOLD: '' },
			{ ...env(), THRESHOLD: 'seven' },
			{ ...env(), THRESHOLD: '11' },
			{ ...env(), COMMIT: '' },
			{ ...env(), REPOSITORY: undefined },
		]) {
			const code = await runThreshold(bad, {
				fetchResult: () => assert.fail('no fetch without usable input'),
				log: () => {},
			});
			assert.equal(code, 2, JSON.stringify(bad));
		}
	});
});

describe('defaultFetch', () => {
	const answer = (status, body) => async () => ({
		ok: status >= 200 && status < 300,
		status,
		json: async () => body,
	});

	it('returns the parsed body on 200', async () => {
		assert.deepEqual(await defaultFetch(URL_OF_SHA, answer(200, published(8))), published(8));
	});

	it('returns null on 404', async () => {
		assert.equal(await defaultFetch(URL_OF_SHA, answer(404)), null);
	});

	it('throws on a 200 with a null body, which is not a missing result', async () => {
		await assert.rejects(defaultFetch(URL_OF_SHA, answer(200, null)), /HTTP 200 with a null body/);
	});

	it('throws on every other error status', async () => {
		for (const status of [403, 410, 500]) {
			await assert.rejects(defaultFetch(URL_OF_SHA, answer(status)), new RegExp(`HTTP ${status}`));
		}
	});
});

const issueScript = join(fileURLToPath(new URL('.', import.meta.url)), 'workflow-issue.sh');
const dirs = [];

after(() => {
	for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/**
 * Runs scripts/workflow-issue.sh with a stub `gh` on PATH and scorecard env.
 * `open` is the issue number the stub's `issue list` prints, or '' for none.
 * `head` is what the stub answers for the head of main; null makes the read fail.
 */
function runIssueScript(status, open, head = SHA, extra = {}) {
	const dir = mkdtempSync(join(tmpdir(), 'scorecard-issue-'));
	dirs.push(dir);
	const log = join(dir, 'calls');
	writeFileSync(
		join(dir, 'gh'),
		`#!/bin/bash\nprintf '%s\\n' "$*" >> "${log}"\nif [[ "$1 $2" == "issue list" ]]; then printf '%s' "${open}"; fi\nif [[ "$1" == api ]]; then ${head === null ? 'exit 1' : `printf '%s' '${head}'`}; fi\n`,
	);
	chmodSync(join(dir, 'gh'), 0o755);
	const result = spawnSync('bash', [issueScript], {
		encoding: 'utf8',
		timeout: 10_000,
		env: {
			PATH: `${dir}:${process.env.PATH ?? ''}`,
			GITHUB_REPOSITORY: 'o/r',
			TITLE: 'OpenSSF Scorecard score below 7 on main',
			LABEL: 'scorecard',
			LABEL_COLOR: 'd93f0b',
			LABEL_DESCRIPTION:
				'The OpenSSF Scorecard score on main is below the threshold in scorecard.yml',
			STATUS: status,
			COMMIT: SHA,
			BRANCH: 'main',
			RUN: 'https://example.invalid/run/1',
			FAIL_BODY:
				'The threshold job in scorecard.yml failed in $RUN: the published score is below 7, or no published result matches the commit. The next passing run closes this issue.',
			REPEAT_COMMENT: 'Still below the threshold, or no result for this commit: $RUN',
			PASS_COMMENT: 'Score back at or above the threshold: $RUN',
			...extra,
		},
	});
	const calls = existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [];
	return { ...result, calls };
}

/** The calls of a passing step after head read, label creation and issue list. */
function runIssueStep(status, open) {
	const { status: code, stderr, calls } = runIssueScript(status, open);
	assert.equal(code, 0, stderr);
	return calls.slice(3);
}

const READ_HEAD = 'api repos/o/r/git/ref/heads/main --jq .object.sha';

describe('scorecard.yml issue step', () => {
	it('opens one issue on a failure with none open', () => {
		const calls = runIssueStep('failure', '');
		assert.equal(calls.length, 1);
		assert.match(
			calls[0],
			/^issue create --repo o\/r --title OpenSSF Scorecard score below 7 on main --label scorecard /,
		);
	});

	it('comments on the open issue on a repeated failure', () => {
		assert.deepEqual(runIssueStep('failure', '41'), [
			'issue comment 41 --repo o/r --body Still below the threshold, or no result for this commit: https://example.invalid/run/1',
		]);
	});

	it('closes the open issue on a pass', () => {
		assert.deepEqual(runIssueStep('success', '41'), [
			'issue close 41 --repo o/r --comment Score back at or above the threshold: https://example.invalid/run/1',
		]);
	});

	it('does nothing more on a pass with no issue open', () => {
		assert.deepEqual(runIssueStep('success', ''), []);
	});

	it('changes no issue when the commit is no longer the head of main', () => {
		for (const [status, open] of [
			['failure', ''],
			['failure', '41'],
			['success', '41'],
		]) {
			const result = runIssueScript(status, open, OLD);
			assert.equal(result.status, 0, result.stderr);
			assert.deepEqual(result.calls, [READ_HEAD]);
			assert.match(result.stdout, /is not the head of main .*the issue was not changed/);
		}
	});

	it('fails by name and changes no issue when the head of main cannot be read', () => {
		for (const head of [null, '', 'null']) {
			const result = runIssueScript('success', '41', head);
			assert.equal(result.status, 1);
			assert.deepEqual(result.calls, [READ_HEAD]);
			assert.match(result.stderr, /cannot read the head of main, the issue was not changed/);
		}
	});

	it('fails without a call when only one of COMMIT and BRANCH is set', () => {
		for (const name of ['COMMIT', 'BRANCH']) {
			const result = runIssueScript('success', '41', SHA, { [name]: '' });
			assert.notEqual(result.status, 0);
			assert.deepEqual(result.calls, []);
			assert.match(result.stderr, new RegExp(`${name} is required`));
		}
	});
});

describe('runThreshold: branches', () => {
	it('boundary: accepts THRESHOLD 0 and 10 and rejects values outside 0..10', async () => {
		const atZero = await run([published(0)], '0');
		assert.equal(atZero.code, 0);

		const atTen = await run([published(10)], '10');
		assert.equal(atTen.code, 0);

		const msg = 'scorecard-threshold: REPOSITORY, COMMIT and THRESHOLD (0..10) are required';
		for (const bad of ['-0.1', '10.1']) {
			const lines = [];
			const code = await runThreshold(env(bad), {
				fetchResult: () => assert.fail('no fetch for out-of-range threshold'),
				log: (line) => lines.push(line),
			});
			assert.equal(code, 2);
			assert.deepEqual(lines, [msg]);
		}
	});

	it('negative: missing COMMIT or empty REPOSITORY exits 2 without fetching', async () => {
		for (const bad of [
			{ ...env(), COMMIT: undefined },
			{ ...env(), REPOSITORY: '' },
			{ ...env(), REPOSITORY: undefined },
		]) {
			const lines = [];
			const code = await runThreshold(bad, {
				fetchResult: () => assert.fail('no fetch without repository and commit'),
				log: (line) => lines.push(line),
			});
			assert.equal(code, 2);
			assert.equal(lines.length, 1);
		}
	});

	it('negative: non-stale fail verdict stops after first attempt without retry', async () => {
		const { code, urls, lines } = await run([published(6.5)], '7');
		assert.equal(code, 1);
		assert.equal(urls.length, 1);
		const expected = `scorecard-threshold: Scorecard score 6.5 is below 7 at ${SHA}`;
		assert.deepEqual(lines, [expected]);
	});

	it('boundary: stale verdict logs all ten attempts before returning 1', async () => {
		const { code, urls, lines } = await run([published(9, OLD)], '7');
		assert.equal(code, 1);
		assert.equal(urls.length, 20);
		assert.equal(lines.length, 11);
		assert.match(lines[0], /^scorecard-threshold: attempt 1 of 10:/);
		assert.match(lines[9], /^scorecard-threshold: attempt 10 of 10:/);
	});

	it('positive: omitted io uses console.error logger and defaultFetch', async () => {
		const logged = [];
		const fetched = [];
		const origError = console.error;
		const origFetch = globalThis.fetch;
		console.error = (line) => logged.push(String(line));
		globalThis.fetch = async (url) => {
			fetched.push(String(url));
			return { ok: true, status: 200, json: async () => published(8) };
		};
		try {
			const code = await runThreshold(env('7'));
			assert.equal(code, 0);
			assertFreshUrls(fetched, 1);
			const expected = `scorecard-threshold: Scorecard score 8 meets 7 at ${SHA}`;
			assert.deepEqual(logged, [expected]);
		} finally {
			console.error = origError;
			globalThis.fetch = origFetch;
		}
	});
});

describe('scorecard.yml threshold job', () => {
	const file = fileURLToPath(new URL('../.github/workflows/scorecard.yml', import.meta.url));

	it('runs one at a time per commit, so that no older run replaces a waiting newer one', () => {
		const { threshold } = parse(readFileSync(file, 'utf8')).jobs;
		assert.deepEqual(threshold.concurrency, {
			group: 'scorecard-threshold-${{ github.sha }}',
			'cancel-in-progress': false,
		});
	});

	it('tells the issue step its commit and main, so that an older run changes nothing', () => {
		const { threshold } = parse(readFileSync(file, 'utf8')).jobs;
		const step = threshold.steps.find(({ run: command }) => command?.includes('workflow-issue.sh'));
		assert.equal(step.env.COMMIT, '${{ github.sha }}');
		assert.equal(step.env.BRANCH, 'main');
	});
});
