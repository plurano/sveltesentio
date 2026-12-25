// A required check that no job reports on `merge_group` blocks the merge queue: GitHub waits
// for it and then drops the pull request. A job that skips itself there counts as passed.
// This keeps every required check reporting on that event, with no job of its name or with an
// unresolved name able to skip. Step conditions outside detect-changes and remote jobs are
// not read.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { stringify } from 'yaml';
import { IO_TIMEOUT_MS } from './check-platform-legs.mjs';
import {
	createTempRoot,
	fixture,
	namedWorkflow,
	ownRoot,
	removeTempRoot,
	requiring,
	validWorkflow,
} from './check-ruleset.fixtures.mjs';
import { calledJobs, hasEvent, readContextWorkflows } from './check-ruleset-workflows.mjs';

before(createTempRoot);
after(removeTempRoot);

/** Accept any merge_group trigger form, bare or filtered. */
function hasMergeGroup(doc) {
	return hasEvent(doc?.on, 'merge_group');
}

/** Accept the bare trigger only: a filter could leave a required check pending. */
function runsOnMergeGroup(doc) {
	return hasMergeGroup(doc) && (doc.on.merge_group ?? null) === null;
}

const FULL_RUN =
	"needs.detect-changes.outputs.has_code_changes == 'true' || github.event_name == 'push'";
const DETECT_OUTPUT = '${{ steps.changes.outputs.has_code_changes }}';
const DETECT_ACTION = './.github/actions/detect-affected';
const DETECT_STEP = { id: 'changes', uses: DETECT_ACTION };

/** Whether a job calls a workflow of this repository. */
function isLocalCall(job) {
	return typeof job.uses === 'string' && job.uses.startsWith('./');
}

/** List the jobs one job waits for. */
function neededJobs(job) {
	return [job.needs ?? []].flat();
}

/**
 * Whether detect-changes wires has_code_changes from an unconditional detect-affected step;
 * scripts/ci-affected.test.mjs proves that action reports a full run on merge_group.
 */
function isFullRunDetector(detector) {
	if (detector?.outputs?.has_code_changes !== DETECT_OUTPUT) return false;
	const steps = Array.isArray(detector.steps)
		? detector.steps.filter((step) => step?.id === 'changes')
		: [];
	return steps.length === 1 && steps[0].uses === DETECT_ACTION && !Object.hasOwn(steps[0], 'if');
}

/** Read a job condition without the optional expression braces around it. */
function conditionOf(job) {
	const text = typeof job.if === 'string' ? job.if.trim() : job.if;
	const wrapped = typeof text === 'string' && text.startsWith('${{') && text.endsWith('}}');
	return wrapped ? text.slice(3, -2).trim() : text;
}

/** Accept only conditions known to hold there: change detection reports a full run. */
function conditionHolds(job, doc) {
	const condition = conditionOf(job);
	if (condition === undefined || condition === 'always()') return true;
	if (condition !== FULL_RUN || !neededJobs(job).includes('detect-changes')) return false;
	return isFullRunDetector(doc.jobs['detect-changes']);
}

/** List the jobs one source needs, with those of a local workflow they call; null if unread. */
function requiredSources({ job, doc, documents }) {
	const required = [];
	for (const id of neededJobs(job)) {
		if (!Object.hasOwn(doc.jobs, id)) return null;
		const needed = { job: doc.jobs[id], doc, documents };
		const called = isLocalCall(needed.job) ? calledJobs(needed) : [];
		if (called === null) return null;
		required.push(needed, ...called);
	}
	return required;
}

/**
 * Whether a job runs there. A skipped job skips the whole chain that needs it, also past a job
 * with `always()`. The job's own `always()` stops that; other status functions are refused.
 * Every job of a needed local workflow must run, which is stricter than GitHub.
 */
function runsThere(source) {
	if (conditionOf(source.job) === 'always()') return true;
	const queue = [source];
	const seen = new Set([source.job]);
	for (let i = 0; i < queue.length; i++) {
		if (!conditionHolds(queue[i].job, queue[i].doc)) return false;
		const required = requiredSources(queue[i]);
		if (required === null) return false;
		const added = required.filter(({ job }) => !seen.has(job));
		for (const { job } of added) seen.add(job);
		queue.push(...added);
	}
	return true;
}

/** Whether one workflow has the bare trigger and runs a job or remote call for this check. */
function workflowReportsCheck({ doc, checks, remoteChecks }, context) {
	if (!runsOnMergeGroup(doc)) return false;
	const exact = checks.some(({ name, sources }) => name === context && sources.every(runsThere));
	if (exact) return true;
	return remoteChecks.some(
		({ prefix, sources }) =>
			context !== prefix && context.startsWith(prefix) && sources.every(runsThere),
	);
}

/** Whether one job entry has this exact name and can skip on a merge group. */
function blocksCheck({ resolved, name, sources }, context) {
	return resolved && name === context && !runsThere(sources.at(-1));
}

/** Whether the workflows report the check, with no job of that name that could skip. */
function reportsCheck(publishers, context) {
	const reported = publishers.some((publisher) => workflowReportsCheck(publisher, context));
	const blocked = publishers.some(({ jobs }) => jobs.some((job) => blocksCheck(job, context)));
	return reported && !blocked;
}

/** Format the diagnostic for an unresolved job that can skip on a merge group. */
function unresolvedSkipMessage(relPath, label) {
	return `${relPath}: job '${label}' can skip under a name this test cannot read`;
}

/** Describe each unresolved job in a merge_group workflow that can skip there. */
function skippingUnresolvedJobs(publishers) {
	return publishers.flatMap(({ relPath, jobs }) =>
		jobs
			.filter(({ resolved, sources }) => !resolved && !runsThere(sources.at(-1)))
			.map(({ label }) => unresolvedSkipMessage(relPath, label)),
	);
}

/** Name the required checks of the ruleset that a merge group skips or never reports. */
async function missingOnMergeGroup(rootDir) {
	const source = await readFile(join(rootDir, '.github/rulesets/main.json'), {
		encoding: 'utf8',
		signal: AbortSignal.timeout(IO_TIMEOUT_MS),
	});
	const rule = JSON.parse(source).rules.find((entry) => entry.type === 'required_status_checks');
	const findings = [];
	const publishers = await readContextWorkflows(rootDir, findings, hasMergeGroup);
	assert.deepEqual(findings, []);
	const missing = rule.parameters.required_status_checks
		.map(({ context }) => context)
		.filter((context) => !reportsCheck(publishers, context));
	return [...missing, ...skippingUnresolvedJobs(publishers)];
}

/** A ruleset requiring CI Gate and Extra, with Extra published on the given trigger. */
async function missingWith(
	trigger,
	gate = validWorkflow.replace('jobs:', '  merge_group:\njobs:'),
	job = {},
) {
	return missingOnMergeGroup(
		await fixture({
			ruleset: requiring('Extra'),
			workflow: gate,
			workflows: { '.github/workflows/extra.yml': namedWorkflow('Extra', trigger, job) },
		}),
	);
}

/** A minimal runnable job with the given name. */
function job(name) {
	return { name, 'runs-on': 'ubuntu-latest', steps: [{ run: 'true' }] };
}

/** A minimal detect-changes job matching the workflow contract. */
function detector(outputs = { has_code_changes: DETECT_OUTPUT }, steps = [DETECT_STEP]) {
	return { name: 'Detect', 'runs-on': 'ubuntu-latest', outputs, steps };
}

/** A ruleset requiring CI Gate and one check, published by a workflow with the given jobs. */
async function missingFrom(trigger, jobs, context = 'Extra', workflows = {}) {
	return missingOnMergeGroup(
		await fixture({
			ruleset: requiring(context),
			workflow: validWorkflow.replace('jobs:', '  merge_group:\njobs:'),
			workflows: {
				'.github/workflows/extra.yml': stringify({ on: trigger, jobs }),
				...workflows,
			},
		}),
	);
}

describe('required checks on the merge queue', () => {
	it('positive: every required check of this repository reports on merge_group', async () => {
		assert.deepEqual(await missingOnMergeGroup(ownRoot), []);
	});

	it('negative: names each check whose workflow lacks the trigger', async () => {
		assert.deepEqual(await missingWith('pull_request', validWorkflow), ['CI Gate', 'Extra']);
	});

	it('negative: names a check whose job can skip itself on a merge group', async () => {
		const both = ['pull_request', 'merge_group'];
		for (const condition of [
			"github.event_name == 'pull_request'",
			"github.event_name != 'merge_group'",
			false,
		]) {
			assert.deepEqual(await missingWith(both, undefined, { if: condition }), ['Extra']);
		}
		assert.deepEqual(await missingWith(both, undefined, { if: 'always()' }), []);
	});

	it('negative: names a check that a needed job skips', async () => {
		const both = ['pull_request', 'merge_group'];
		const skipped = { ...job('Helper'), if: "github.event_name == 'pull_request'" };
		const extra = (fields) => ({
			helper: { ...skipped },
			middle: { ...job('Middle'), needs: 'helper' },
			extra: { ...job('Extra'), ...fields },
		});
		assert.deepEqual(await missingFrom(both, extra({ needs: 'helper' })), ['Extra']);
		assert.deepEqual(await missingFrom(both, extra({ needs: ['middle'] })), ['Extra']);
		assert.deepEqual(await missingFrom(both, extra({ needs: 'absent' })), ['Extra']);
		assert.deepEqual(await missingFrom(both, extra({ needs: ['middle'], if: 'always()' })), []);
		const chain = extra({ needs: 'middle' });
		chain.middle.if = 'always()';
		assert.deepEqual(await missingFrom(both, chain), ['Extra']);
		delete chain.helper.if;
		assert.deepEqual(await missingFrom(both, chain), []);
		const second = { ...extra({ needs: ['runs', 'helper'] }), runs: job('Runs') };
		second.helper = skipped;
		assert.deepEqual(await missingFrom(both, second), ['Extra']);
	});

	it('negative: accepts the change detection condition only on a job that needs it', async () => {
		const both = ['pull_request', 'merge_group'];
		const jobs = (needs, outputs = { has_code_changes: DETECT_OUTPUT }) => ({
			'detect-changes': detector(outputs),
			extra: { ...job('Extra'), if: FULL_RUN, ...needs },
		});
		const needs = { needs: ['detect-changes'] };
		assert.deepEqual(await missingFrom(both, jobs({})), ['Extra']);
		assert.deepEqual(await missingFrom(both, jobs(needs)), []);
		assert.deepEqual(await missingFrom(both, jobs(needs, { other: 'true' })), ['Extra']);
	});

	it('negative: requires detect-changes to wire detect-affected output', async () => {
		const both = ['pull_request', 'merge_group'];
		const jobs = (detect) => ({
			'detect-changes': detect,
			extra: { ...job('Extra'), if: FULL_RUN, needs: ['detect-changes'] },
		});
		const validOutput = { has_code_changes: DETECT_OUTPUT };
		for (const bad of [
			detector({ has_code_changes: 'false' }),
			detector({ has_code_changes: 'true' }),
			detector(validOutput, [{ ...DETECT_STEP, id: 'other' }]),
			detector(validOutput, [DETECT_STEP, { ...DETECT_STEP }]),
			detector(validOutput, [{ ...DETECT_STEP, if: "github.event_name == 'pull_request'" }]),
			detector(validOutput, [{ ...DETECT_STEP, uses: './.github/actions/pnpm-install' }]),
		]) {
			assert.deepEqual(await missingFrom(both, jobs(bad)), ['Extra']);
		}
		assert.deepEqual(await missingFrom(both, jobs(detector())), []);
	});

	it('negative: names a check whose reusable callee or caller skips', async () => {
		const both = ['pull_request', 'merge_group'];
		const callee = (fields) => ({
			'.github/workflows/callee.yml': stringify({
				on: { workflow_call: null },
				jobs: { build: { ...job('Build'), ...fields } },
			}),
		});
		const caller = { name: 'Extra', uses: './.github/workflows/callee.yml' };
		const missing = (call, target) =>
			missingFrom(both, { call: { ...caller, ...call } }, 'Extra / Build', callee(target));
		assert.deepEqual(await missing({}, {}), []);
		assert.deepEqual(await missing({}, { if: false }), ['Extra / Build']);
		const condition = "github.event_name == 'pull_request'";
		assert.deepEqual(await missing({ if: condition }, {}), ['Extra / Build']);
	});

	it('negative: names a check that needs a local workflow with a skipping job', async () => {
		const both = ['pull_request', 'merge_group'];
		const skipped = { ...job('Build'), if: "github.event_name == 'pull_request'" };
		const jobs = (needs = 'call') => ({
			call: { name: 'Call', uses: './.github/workflows/callee.yml' },
			middle: { ...job('Middle'), needs: 'call' },
			extra: { ...job('Extra'), needs },
		});
		const callee = (jobs, on = { workflow_call: null }) => ({
			'.github/workflows/callee.yml': stringify({ on, jobs }),
		});
		const missing = (target, needs) => missingFrom(both, jobs(needs), 'Extra', target);
		assert.deepEqual(await missing(callee({ build: job('Build') })), []);
		for (const needs of ['call', 'middle']) {
			assert.deepEqual(await missing(callee({ build: skipped }), needs), ['Extra']);
		}
		assert.deepEqual(await missing(callee({ runs: job('Runs'), build: skipped })), ['Extra']);
		const inner = { build: { ...job('Build'), needs: 'absent' } };
		assert.deepEqual(await missing(callee(inner)), ['Extra']);
		assert.deepEqual(await missing(callee({ build: job('Build') }, 'push')), ['Extra']);
		const ends = { ...jobs(), extra: { ...job('Extra'), needs: 'call', if: 'always()' } };
		assert.deepEqual(await missingFrom(both, ends, 'Extra', callee({ build: skipped })), []);
	});

	it('boundary: reads a condition with or without expression braces', async () => {
		const both = ['pull_request', 'merge_group'];
		assert.deepEqual(await missingWith(both, undefined, { if: '${{ always() }}' }), []);
		const mixed = '${{ always() }} && ${{ false }}';
		assert.deepEqual(await missingWith(both, undefined, { if: mixed }), ['Extra']);
	});

	it('negative: names a check that one of two jobs with its name skips', async () => {
		const both = ['pull_request', 'merge_group'];
		const jobs = { runs: job('Extra'), skips: { ...job('Extra'), if: false } };
		assert.deepEqual(await missingFrom(both, jobs), ['Extra']);
		const { runs, skips } = jobs;
		const other = { '.github/workflows/other.yml': stringify({ on: both, jobs: { skips } }) };
		assert.deepEqual(await missingFrom(both, { runs }, 'Extra', other), ['Extra']);
	});

	it('negative: names a check that a skipped caller with its name reports', async () => {
		const both = ['pull_request', 'merge_group'];
		const uses = 'plurano/horistes/.github/workflows/licence.yml@' + 'a'.repeat(40);
		const jobs = (call) => ({ runs: job('Extra'), call: { name: 'Extra', uses, ...call } });
		assert.deepEqual(await missingFrom(both, jobs({ if: false })), ['Extra']);
		assert.deepEqual(await missingFrom(both, jobs({})), []);
		assert.deepEqual(await missingFrom(both, { call: jobs({}).call }), ['Extra']);
	});

	it('negative: a longer job name does not report the check', async () => {
		const both = ['pull_request', 'merge_group'];
		assert.deepEqual(await missingFrom(both, { extra: job('Extra two') }), ['Extra']);
		assert.deepEqual(await missingFrom(both, { extra: job('Ext') }), ['Extra']);
	});

	it('boundary: matches a remote workflow by a full check name only', async () => {
		const uses = 'plurano/horistes/.github/workflows/licence.yml@' + 'a'.repeat(40);
		const jobs = { call: { name: 'Extra', uses } };
		// Pull request coverage is checked by check-ruleset.mjs.
		assert.deepEqual(await missingFrom('merge_group', jobs, 'Extra / Build'), []);
		const both = ['pull_request', 'merge_group'];
		assert.deepEqual(await missingFrom(both, jobs, 'Extra / Build'), []);
		const skipped = { call: { ...jobs.call, if: "github.event_name == 'pull_request'" } };
		assert.deepEqual(await missingFrom(both, skipped, 'Extra / Build'), ['Extra / Build']);
		assert.deepEqual(await missingFrom(both, jobs, 'Extra / '), ['Extra / ']);
	});

	it('negative: flags an unresolved job or callee job name that can skip', async () => {
		const both = ['pull_request', 'merge_group'];
		const prOnly = "github.event_name == 'pull_request'";
		const unread = (label) =>
			`.github/workflows/extra.yml: job '${label}' can skip under a name this test cannot read`;
		const top = (fields = {}) => ({
			extra: job('Extra'),
			dynamic: { ...job('${{ vars.NAME }}'), ...fields },
		});
		assert.deepEqual(await missingFrom(both, top({ if: prOnly })), [unread('dynamic')]);
		assert.deepEqual(await missingFrom(both, top()), []);
		const callee = (fields = {}) => ({
			'.github/workflows/callee.yml': stringify({
				on: { workflow_call: null },
				jobs: { dynamic: { ...job('${{ vars.NAME }}'), ...fields } },
			}),
		});
		const called = {
			extra: job('Extra'),
			call: { name: 'Reusable', uses: './.github/workflows/callee.yml' },
		};
		assert.deepEqual(await missingFrom(both, called, 'Extra', callee({ if: prOnly })), [
			unread('call / dynamic'),
		]);
		assert.deepEqual(await missingFrom(both, called, 'Extra', callee()), []);
	});

	it('negative: names a check that a skipped literal-named matrix job shares', async () => {
		const both = ['pull_request', 'merge_group'];
		const jobs = {
			runs: job('Extra'),
			skips: {
				...job('Extra'),
				strategy: { matrix: { os: ['linux', 'windows'] } },
				if: "github.event_name == 'pull_request'",
			},
		};
		assert.deepEqual(await missingFrom(both, jobs), ['Extra']);
	});

	it('boundary: skipped callers do not block an exact check with their prefix', async () => {
		const both = ['pull_request', 'merge_group'];
		const prOnly = "github.event_name == 'pull_request'";
		const exact = { exact: job('Extra / Build') };
		const uses = 'plurano/horistes/.github/workflows/licence.yml@' + 'a'.repeat(40);
		const remote = {
			'.github/workflows/other.yml': stringify({
				on: both,
				jobs: { call: { name: 'Extra', uses, if: prOnly } },
			}),
		};
		assert.deepEqual(await missingFrom(both, exact, 'Extra / Build', remote), []);
		const callee = {
			'.github/workflows/callee.yml': stringify({
				on: { workflow_call: null },
				jobs: { build: job('Build') },
			}),
		};
		const local = {
			...exact,
			call: { name: 'Extra', uses: './.github/workflows/callee.yml', if: prOnly },
		};
		assert.deepEqual(await missingFrom(both, local, 'Extra / Build', callee), []);
	});

	it('negative: names a check that a merge_group-only workflow can skip', async () => {
		const both = ['pull_request', 'merge_group'];
		const runs = { runs: job('Extra') };
		const skipped = { skips: { ...job('Extra'), if: "github.event_name == 'pull_request'" } };
		for (const trigger of ['merge_group', { merge_group: { branches: ['release'] } }]) {
			const other = {
				'.github/workflows/other.yml': stringify({ on: trigger, jobs: skipped }),
			};
			assert.deepEqual(await missingFrom(both, runs, 'Extra', other), ['Extra']);
		}
	});

	it('boundary: ignores an optional matrix job that shares only a name prefix', async () => {
		const both = ['pull_request', 'merge_group'];
		const matrix = { strategy: { matrix: { name: ['linux'] } } };
		const jobs = {
			required: { ...job('Legs (${{ matrix.name }})'), ...matrix },
			optional: {
				...job('Legs (${{ matrix.name }}) optional'),
				...matrix,
				if: "github.event_name == 'pull_request'",
			},
		};
		assert.deepEqual(await missingFrom(both, jobs, 'Legs (linux)'), []);
	});

	it('boundary: accepts both trigger forms and refuses a filtered one', async () => {
		assert.deepEqual(await missingWith(['pull_request', 'merge_group']), []);
		assert.deepEqual(await missingWith({ pull_request: null, merge_group: null }), []);
		const filtered = { pull_request: null, merge_group: { branches: ['release'] } };
		assert.deepEqual(await missingWith(filtered), ['Extra']);
	});
});
