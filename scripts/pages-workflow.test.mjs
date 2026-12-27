import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const workflow = parse(
	readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8'),
);

test('the docs site is built from the branch tip, one run at a time', () => {
	const checkout = workflow.jobs.build.steps.find((step) =>
		step.uses?.startsWith('actions/checkout@'),
	);
	// Without a ref, checkout takes the commit that started the run, which may be an old one.
	assert.equal(checkout.with.ref, '${{ github.ref }}');
	assert.equal(workflow.concurrency.group, '${{ github.workflow }}-${{ github.ref }}');
	assert.equal(workflow.concurrency['cancel-in-progress'], false);
});

test('only main is deployed', () => {
	assert.equal(workflow.jobs.deploy.if, "github.ref == 'refs/heads/main'");
	assert.equal(workflow.jobs.deploy.needs, 'build');
});
