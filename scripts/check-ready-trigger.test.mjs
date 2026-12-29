// The merge train cancels the checks of a held draft and starts them again by marking the
// draft ready (plurano/horistes ADR-0106). GitHub leaves `ready_for_review` out of the default
// pull_request types, so a workflow without it never reports on that pull request again.
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse } from 'yaml';

const WORKFLOW_DIR = fileURLToPath(new URL('../.github/workflows', import.meta.url));
/** The three default types, which an explicit list replaces, and the one the train needs. */
const NEEDED = ['opened', 'synchronize', 'reopened', 'ready_for_review'];

/** List the needed pull_request types a workflow lacks; none if it has no such trigger. */
function missingTypes(source) {
	const on = parse(source)?.on;
	if (on === 'pull_request') return ['ready_for_review'];
	if (Array.isArray(on)) return on.includes('pull_request') ? ['ready_for_review'] : [];
	if (on === null || typeof on !== 'object' || !Object.hasOwn(on, 'pull_request')) return [];
	const types = on.pull_request?.types;
	if (types === undefined) return ['ready_for_review'];
	const listed = [types].flat();
	return NEEDED.filter((type) => !listed.includes(type));
}

/** Build a workflow with the given trigger lines. */
function workflow(trigger) {
	return `name: Planted\n${trigger}\njobs: {}\n`;
}

describe('pull request workflows start when a draft becomes ready', () => {
	it('positive: every workflow of this repository does', () => {
		const names = readdirSync(WORKFLOW_DIR).filter((name) => /\.ya?ml$/iu.test(name));
		const read = (name) => readFileSync(join(WORKFLOW_DIR, name), 'utf8');
		const findings = names
			.map((name) => [name, missingTypes(read(name))])
			.filter(([, missing]) => missing.length > 0);
		assert.ok(names.includes('ci.yml'), 'the workflow folder was not read');
		assert.deepEqual(findings, []);
	});

	it('negative: refuses each trigger form that leaves the types at their default', () => {
		for (const trigger of [
			'on: pull_request',
			'on: [push, pull_request]',
			'on:\n  pull_request:',
			'on:\n  pull_request:\n    branches: [main]',
		]) {
			assert.deepEqual(missingTypes(workflow(trigger)), ['ready_for_review'], trigger);
		}
	});

	it('negative: names every type that an explicit list drops', () => {
		const trigger = (types) => workflow(`on:\n  pull_request:\n    types: ${types}`);
		assert.deepEqual(missingTypes(trigger('[opened, synchronize, reopened]')), [
			'ready_for_review',
		]);
		assert.deepEqual(missingTypes(trigger('ready_for_review')), [
			'opened',
			'synchronize',
			'reopened',
		]);
		assert.deepEqual(missingTypes(trigger('[]')), NEEDED);
	});

	it('boundary: ignores a workflow without the trigger and accepts further types', () => {
		assert.deepEqual(missingTypes(workflow('on: push')), []);
		assert.deepEqual(missingTypes(workflow('on: [push, pull_request_target]')), []);
		assert.deepEqual(missingTypes(workflow('on:\n  merge_group:')), []);
		const types = `[${[...NEEDED, 'labeled'].join(', ')}]`;
		assert.deepEqual(missingTypes(workflow(`on:\n  pull_request:\n    types: ${types}`)), []);
	});
});
