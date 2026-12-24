import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const config = JSON.parse(await readFile(new URL('../renovate.json', import.meta.url), 'utf8'));

const PIN = /^ *(\w+)_VERSION: \S+\n(?: *#.*\n)*? *\1_SHA256: /gm;
const managers = config.customManagers.filter(
	(manager) => manager.datasourceTemplate === 'github-release-attachments',
);

const matchesOf = (manager, text) =>
	manager.matchStrings.flatMap((source) => [...text.matchAll(new RegExp(source, 'g'))]);

/** Tools whose version and checksum no single manager updates together. */
function unmanagedPins(text) {
	const managed = managers.flatMap((manager) => matchesOf(manager, text)).map(([match]) => match);
	return [...text.matchAll(PIN)]
		.map(([, tool]) => tool)
		.filter((tool) => !managed.some((match) => match.startsWith(`${tool}_VERSION: `)));
}

const tools = [
	{ tool: 'GITLEAKS', dep: 'gitleaks/gitleaks' },
	{ tool: 'TRIVY', dep: 'aquasecurity/trivy' },
];

describe('release pins in ci.yml', () => {
	it('have a manager that moves version and checksum together', () => {
		assert.deepEqual(
			[...workflow.matchAll(PIN)].map(([, tool]) => tool),
			tools.map(({ tool }) => tool),
		);
		assert.deepEqual(unmanagedPins(workflow), []);
	});

	it('are reported when a new tool has no manager', () => {
		const planted = `${workflow}\n          FOO_VERSION: v1.2.3\n          FOO_SHA256: ${'b'.repeat(64)}\n`;
		assert.deepEqual(unmanagedPins(planted), ['FOO']);
	});

	it('are reported when the tag loses its v or the checksum is cut', () => {
		const bare = workflow.replace('TRIVY_VERSION: v', 'TRIVY_VERSION: ');
		assert.deepEqual(unmanagedPins(bare), ['TRIVY']);
		const cut = workflow.replace(/(GITLEAKS_SHA256: [0-9a-f]{63})[0-9a-f]/, '$1');
		assert.deepEqual(unmanagedPins(cut), ['GITLEAKS']);
	});

	for (const { tool, dep } of tools) {
		it(`${tool}: one match, and the updated text matches again`, () => {
			const manager = managers.find(({ depNameTemplate }) => depNameTemplate === dep);
			const found = matchesOf(manager, workflow);
			assert.equal(found.length, 1);

			const { currentValue, currentDigest } = found[0].groups;
			const digest = 'a'.repeat(64);
			const updated = workflow
				.replaceAll(currentDigest, digest)
				.replace(`${tool}_VERSION: ${currentValue}`, `${tool}_VERSION: v99.1.2`);
			assert.ok(!updated.includes(currentValue.slice(1)), 'the old version is written elsewhere');
			assert.deepEqual(
				{ ...matchesOf(manager, updated)[0].groups },
				{ currentValue: 'v99.1.2', currentDigest: digest },
			);
		});

		it(`${tool}: the download URL takes the tag, the archive name drops the v`, () => {
			assert.ok(workflow.includes(`/${dep}/releases/download/\${${tool}_VERSION}/`));
			assert.ok(workflow.includes(`_\${${tool}_VERSION#v}_`));
		});
	}
});
