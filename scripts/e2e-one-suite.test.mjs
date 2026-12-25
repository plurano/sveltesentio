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

/** Drops comments and quote marks; a quoted separator does not split a call. */
function unquote(script) {
	return script.replace(/"[^"]*"|'[^']*'|(?:^|(?<=\s))#.*$/gmu, (part) =>
		part.startsWith('#') ? '' : part.slice(1, -1).replace(/[\n;|&<>]/gu, ' '),
	);
}

// pnpm runs a script in several packages with -r, or with a filter that is a pattern.
const MANY_PACKAGES =
	/\bturbo\s|\bpnpm\s(?:.*\s)?(?:(?:-r|--recursive)\s|(?:-F|--filter)[= ]\S*(?:\*|\.{3}))/u;

/** The calls in a shell script that run the end-to-end task of several packages: turbo, or pnpm. */
function e2eCalls(script) {
	return unquote(script.replace(/\\\n/gu, ' '))
		.replace(/\d*>&\d/gu, ' ')
		.split(/[\n;|&<>]/u)
		.map((call) => call.trim())
		.filter((call) => MANY_PACKAGES.test(call))
		.filter((call) => /[\s#]test:e2e(?=\s|$)/u.test(call));
}

/** Only turbo's own flag counts: once, with the value 1, and not behind the `--` that hands flags to the suite. */
function runsOneAtATime(call) {
	const [own] = call.split(/\s--(?=\s|$)/u);
	const limits = [...own.matchAll(/\s--concurrency[= ](\S+)/gu)].map((match) => match[1]);
	return /\bturbo\s/u.test(own) && limits.length === 1 && limits[0] === '1';
}

/** The script with the variables its step, job and workflow set. */
function withEnv(script, ...levels) {
	const env = Object.assign({}, ...levels);
	return script.replace(/\$(?:\{(\w+)[^}]*\}|(\w+))/gu, (use, braced, plain) =>
		String(env[braced ?? plain] ?? use),
	);
}

/** Every run script of a workflow, by workflow file name. */
function workflowScripts() {
	return readdirSync(workflowDir)
		.filter((name) => /\.ya?ml$/u.test(name))
		.flatMap((name) => {
			const { env, jobs = {} } = parse(readFileSync(join(workflowDir, name), 'utf8'));
			return Object.values(jobs).flatMap((job) =>
				(job.steps ?? [])
					.filter((step) => typeof step.run === 'string')
					.map((step) => [name, withEnv(step.run, env, job.env, step.env)]),
			);
		});
}

describe('end-to-end suites run one at a time', () => {
	it('holds for the root scripts', () => {
		const { scripts } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
		assert.equal(e2eCalls(scripts['test:e2e']).length, 1);
		const calls = Object.values(scripts).flatMap(e2eCalls);
		assert.deepEqual(
			calls.filter((call) => !runsOneAtATime(call)),
			[],
		);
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
		'turbo run test:e2e 2>&1 --concurrency=1',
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
		'pnpm --filter "./packages/*" run test:e2e',
		'turbo run docs#test:e2e @sveltesentio/media#test:e2e',
		'echo "a # b" && turbo run test:e2e',
		"# don't\nturbo run test:e2e",
	]) {
		it(`refuses ${JSON.stringify(call)}`, () => {
			assert.deepEqual(e2eCalls(call).map(runsOneAtATime), [false]);
		});
	}

	it('reads a task name that comes from the step, job or workflow', () => {
		const script = 'turbo run "$TASK" ${TASK_ARGS:-} $TURBO_FILTER';
		const read = (...levels) => e2eCalls(withEnv(script, ...levels)).map(runsOneAtATime);
		assert.deepEqual(read(undefined, { TASK: 'test' }, { TASK: 'test:e2e' }), [false]);
		assert.deepEqual(read({ TASK: 'test:e2e' }, { TASK_ARGS: '--concurrency=1' }), [true]);
		assert.deepEqual(read({ TASK: 'test' }), []);
	});

	it('leaves other calls alone', () => {
		const one = 'pnpm --filter @sveltesentio/media run test:e2e';
		assert.deepEqual(e2eCalls(`turbo run test\npnpm test:e2e\n# turbo test:e2e\n${one}`), []);
	});
});
