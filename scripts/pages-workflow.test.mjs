import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { parse } from 'yaml';

const usesStep = (job, action) => job.steps.find((step) => step.uses?.startsWith(`${action}@`));

const workflow = parse(
	readFileSync(new URL('../.github/workflows/pages.yml', import.meta.url), 'utf8'),
);

test('the docs site is built from the branch tip, one run at a time', () => {
	const checkout = usesStep(workflow.jobs.build, 'actions/checkout');
	// Without a ref, checkout takes the commit that started the run, which may be an old one.
	assert.equal(checkout.with.ref, '${{ github.ref }}');
	assert.equal(workflow.concurrency.group, '${{ github.workflow }}-${{ github.ref }}');
	assert.equal(workflow.concurrency['cancel-in-progress'], false);
});

test('a deploy job that is re-run alone finds no artifact of an earlier attempt', () => {
	const name = 'github-pages-${{ github.run_attempt }}';
	const upload = usesStep(workflow.jobs.build, 'actions/upload-pages-artifact');
	const deploy = usesStep(workflow.jobs.deploy, 'actions/deploy-pages');
	assert.equal(upload.with.name, name);
	assert.equal(deploy.with.artifact_name, name);
});

test('only a push to main starts the workflow', () => {
	assert.deepEqual(Object.keys(workflow.on), ['push']);
	assert.deepEqual(Object.keys(workflow.on.push).sort(), ['branches', 'paths']);
	assert.deepEqual(workflow.on.push.branches, ['main']);
});

test('only main is deployed', () => {
	assert.equal(workflow.jobs.deploy.if, "github.ref == 'refs/heads/main'");
	assert.equal(workflow.jobs.deploy.needs, 'build');
});
