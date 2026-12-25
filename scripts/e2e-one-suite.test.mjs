// The end-to-end suites measure interaction times against a budget. Suites that
// run at once on one machine slow each other past it, and turbo stops the other
// running suites when one fails, so every turbo call that runs them must run one
// task at a time.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

const root = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const workflowDir = join(root, '.github', 'workflows');

/** The calls in a shell script that run the end-to-end task of several packages: turbo, or pnpm -r. */
function e2eCalls(script) {
	return script
		.replace(/\\\n/gu, ' ')
		.replace(/["']/gu, '')
		.replace(/(^|\s)#.*$/gmu, '')
		.split(/[\n;|&<>]/u)
		.map((call) => call.trim())
		.filter((call) => /\bturbo\s|\bpnpm\s(?:.*\s)?(?:-r|--recursive)\s/u.test(call))
		.filter((call) => /\stest:e2e(?=\s|$)/u.test(call));
}

/** Only turbo's own flag counts: once, with the value 1, and not behind the `--` that hands flags to the suite. */
function runsOneAtATime(call) {
	const [own] = call.split(/\s--(?=\s|$)/u);
	const limits = [...own.matchAll(/\s--concurrency[= ](\S+)/gu)].map((match) => match[1]);
	return /\bturbo\s/u.test(own) && limits.length === 1 && limits[0] === '1';
}

/** Every run script of a workflow, by workflow file name. */
function workflowScripts() {
	return readdirSync(workflowDir)
		.filter((name) => /\.ya?ml$/u.test(name))
		.flatMap((name) => {
			const { jobs = {} } = parse(readFileSync(join(workflowDir, name), 'utf8'));
			return Object.values(jobs)
				.flatMap((job) => job.steps ?? [])
				.filter((step) => typeof step.run === 'string')
				.map((step) => [name, step.run]);
		});
}

describe('end-to-end suites run one at a time', () => {
	it('holds for the root script', () => {
		const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
		const calls = e2eCalls(scripts['test:e2e']);
		assert.equal(calls.length, 1);
		assert.deepEqual(calls.filter(runsOneAtATime), calls);
	});

	it('holds for every workflow, and ci.yml has such a call', () => {
		const calls = workflowScripts().flatMap(([name, run]) =>
			e2eCalls(run).map((call) => `${name}: ${call}`),
		);
		assert.ok(calls.some((call) => call.startsWith('ci.yml: ')));
		assert.deepEqual(
			calls.filter((call) => !runsOneAtATime(call)),
			[],
		);
	});

	for (const call of [
		'turbo test:e2e --concurrency=1',
		'pnpm exec turbo run test:e2e --concurrency 1 $TURBO_FILTER',
		'turbo run build && turbo run lint test:e2e --concurrency=1',
		'turbo run \\\n  test:e2e --concurrency=1',
	]) {
		it(`accepts ${JSON.stringify(call)}`, () => {
			assert.deepEqual(e2eCalls(call).map(runsOneAtATime), [true]);
		});
	}

	for (const call of [
		'turbo test:e2e',
		'pnpm exec turbo run test:e2e $TURBO_FILTER',
		'turbo run test:e2e --concurrency=2',
		'turbo run test:e2e --concurrency=10',
		'turbo run test:e2e --concurrency=1 --concurrency=10',
		'turbo run test:e2e -- --concurrency=1',
		'turbo run test:e2e # --concurrency=1',
		'turbo run test:e2e & turbo run lint --concurrency=1',
		'turbo run test:e2e|tee log',
		'turbo run test:e2e>log',
		'turbo run "test:e2e"',
		'turbo run \\\n  test:e2e',
		'pnpm -r run test:e2e',
	]) {
		it(`refuses ${JSON.stringify(call)}`, () => {
			assert.deepEqual(e2eCalls(call).map(runsOneAtATime), [false]);
		});
	}

	it('leaves other calls alone', () => {
		assert.deepEqual(e2eCalls('turbo run test\npnpm test:e2e\n# turbo test:e2e'), []);
	});
});
