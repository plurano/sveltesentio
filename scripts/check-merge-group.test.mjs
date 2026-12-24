// A required check that no job reports on `merge_group` blocks the merge queue: GitHub waits
// for it and then drops the pull request. A job that skips itself there counts as passed.
// This keeps every required check reporting and running on that event.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { after, before, describe, it } from 'node:test';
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

// The job conditions that hold on a merge group: change detection reports a full run there.
const RUNS_ON_MERGE_GROUP = [
	undefined,
	'always()',
	"needs.detect-changes.outputs.has_code_changes == 'true' || github.event_name == 'push'",
];

/** Whether a job with any other condition reports this check: GitHub counts its skip as passed. */
function maySkip(doc, context) {
	return Object.entries(doc.jobs).some(([id, job]) => {
		if (RUNS_ON_MERGE_GROUP.includes(job.if)) return false;
		const name = String(job.name ?? id);
		const [literal] = name.split('${{');
		if (literal !== name) return context.startsWith(literal);
		return context === name || context.startsWith(`${name} / `);
	});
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
		.filter(
			(context) =>
				!publishers.some(
					({ doc, names, prefixes }) =>
						!maySkip(doc, context) &&
						(names.has(context) ||
							prefixes.some((prefix) => context !== prefix && context.startsWith(prefix))),
				),
		);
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

	it('boundary: accepts both trigger forms and refuses a filtered one', async () => {
		assert.deepEqual(await missingWith(['pull_request', 'merge_group']), []);
		assert.deepEqual(await missingWith({ pull_request: null, merge_group: null }), []);
		const filtered = { pull_request: null, merge_group: { branches: ['release'] } };
		assert.deepEqual(await missingWith(filtered), ['Extra']);
	});
});
