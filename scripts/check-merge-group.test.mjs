// A required check that no job reports on `merge_group` blocks the merge queue: GitHub waits
// for it and then drops the pull request. A job that skips itself there counts as passed.
// This keeps every required check reporting on that event, from jobs that no job condition or
// needed job skips there. Step conditions and jobs inside remote workflows are not read.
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
import { readContextWorkflows } from './check-ruleset-workflows.mjs';

before(createTempRoot);
after(removeTempRoot);

/** Accept the bare trigger only: a filter could leave a required check pending. */
function runsOnMergeGroup(doc) {
	const trigger = doc.on;
	if (typeof trigger === 'string') return trigger === 'merge_group';
	if (Array.isArray(trigger)) return trigger.includes('merge_group');
	return Object.hasOwn(trigger, 'merge_group') && trigger.merge_group === null;
}

const FULL_RUN =
	"needs.detect-changes.outputs.has_code_changes == 'true' || github.event_name == 'push'";

/** List the jobs one job waits for. */
function neededJobs(job) {
	return [job.needs ?? []].flat();
}

/** Accept only conditions known to hold there: change detection reports a full run. */
function conditionHolds(job, doc) {
	if (job.if === undefined || job.if === 'always()') return true;
	if (job.if !== FULL_RUN || !neededJobs(job).includes('detect-changes')) return false;
	return Object.hasOwn(doc.jobs['detect-changes']?.outputs ?? {}, 'has_code_changes');
}

/**
 * Whether a job runs there. A skipped job skips the whole chain that needs it, also past a job
 * with `always()`. The job's own `always()` stops that; other status functions are refused.
 */
function runsThere({ job, doc }) {
	if (job.if === 'always()') return true;
	const queue = [job];
	const seen = new Set();
	for (let i = 0; i < queue.length; i++) {
		if (!conditionHolds(queue[i], doc)) return false;
		for (const id of neededJobs(queue[i])) {
			if (seen.has(id)) continue;
			if (!Object.hasOwn(doc.jobs, id)) return false;
			seen.add(id);
			queue.push(doc.jobs[id]);
		}
	}
	return true;
}

/** List the callers of a reusable workflow with this name: only a skipped one reports it. */
function callersNamed({ doc }, context) {
	return Object.entries(doc.jobs)
		.filter(([id, job]) => job?.uses !== undefined && (job.name ?? id) === context)
		.map(([, job]) => ({ job, doc }));
}

/** Whether the workflows report the check, with no job of that name that could skip. */
function reportsCheck(publishers, context) {
	const matching = publishers.flatMap(({ checks, remoteChecks }) => [
		...checks.filter(({ name }) => name === context),
		...remoteChecks.filter(({ prefix }) => context !== prefix && context.startsWith(prefix)),
	]);
	const sources = matching.flatMap((check) => check.sources);
	const callers = publishers.flatMap((workflow) => callersNamed(workflow, context));
	return matching.length > 0 && [...sources, ...callers].every(runsThere);
}

/** Name the required checks of the ruleset that a merge group skips or never reports. */
async function missingOnMergeGroup(rootDir) {
	const source = await readFile(join(rootDir, '.github/rulesets/main.json'), {
		encoding: 'utf8',
		signal: AbortSignal.timeout(IO_TIMEOUT_MS),
	});
	const rule = JSON.parse(source).rules.find((entry) => entry.type === 'required_status_checks');
	const findings = [];
	const workflows = await readContextWorkflows(rootDir, findings);
	assert.deepEqual(findings, []);
	const publishers = workflows.filter(({ doc }) => runsOnMergeGroup(doc));
	return rule.parameters.required_status_checks
		.map(({ context }) => context)
		.filter((context) => !reportsCheck(publishers, context));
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
		const jobs = (needs, outputs = { has_code_changes: 'true' }) => ({
			'detect-changes': { ...job('Detect'), outputs },
			extra: { ...job('Extra'), if: FULL_RUN, ...needs },
		});
		const needs = { needs: ['detect-changes'] };
		assert.deepEqual(await missingFrom(both, jobs({})), ['Extra']);
		assert.deepEqual(await missingFrom(both, jobs(needs)), []);
		assert.deepEqual(await missingFrom(both, jobs(needs, { other: 'true' })), ['Extra']);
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
		assert.deepEqual(await missingFrom('merge_group', jobs, 'Extra / Build'), ['Extra / Build']);
		const both = ['pull_request', 'merge_group'];
		assert.deepEqual(await missingFrom(both, jobs, 'Extra / Build'), []);
		const skipped = { call: { ...jobs.call, if: "github.event_name == 'pull_request'" } };
		assert.deepEqual(await missingFrom(both, skipped, 'Extra / Build'), ['Extra / Build']);
		assert.deepEqual(await missingFrom(both, jobs, 'Extra / '), ['Extra / ']);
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
