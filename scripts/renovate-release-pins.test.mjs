import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { describe, it } from 'node:test';

const workflow = await readFile(new URL('../.github/workflows/ci.yml', import.meta.url), 'utf8');
const config = JSON.parse(await readFile(new URL('../renovate.json', import.meta.url), 'utf8'));

/** An image on its own line of a `docker run` command. */
const IMAGE = /^ +([\w-]+\.[\w.-]+\/[\w./-]+):\S+ \\$/gm;
const PIN = /^ *(\w+)_VERSION: \S+\n(?: *#.*\n)*? *\1_SHA256: /gm;
const managersOf = (datasource) =>
	config.customManagers.filter(
		(manager) =>
			manager.datasourceTemplate === datasource &&
			manager.managerFilePatterns.includes('/^\\.github/workflows/ci\\.yml$/'),
	);
const managers = managersOf('github-release-attachments');
const imageManagers = managersOf('docker');

const matchesOf = (manager, text) =>
	manager.matchStrings.flatMap((source) => [...text.matchAll(new RegExp(source, 'g'))]);

/** Tools whose version and checksum no single manager updates together. */
function unmanagedPins(text) {
	const managed = managers.flatMap((manager) => matchesOf(manager, text)).map(([match]) => match);
	return [...text.matchAll(PIN)]
		.map(([, tool]) => tool)
		.filter((tool) => !managed.some((match) => match.startsWith(`${tool}_VERSION: `)));
}

/** Every command that fetches or runs an image, however its image is written. */
const DOCKER = /^(?! *#).*\b(?:docker|podman) +(?:container +)?(?:run|pull|create)\b/gm;

/** Images whose tag and digest no single manager updates together. */
function unmanagedImages(text) {
	const managed = imageManagers
		.flatMap((manager) => matchesOf(manager, text))
		.map(([match]) => match);
	return [...text.matchAll(IMAGE)]
		.map(([, image]) => image)
		.filter((image) => !managed.some((match) => match.trim().startsWith(`${image}:`)));
}

const tools = [{ tool: 'GITLEAKS', dep: 'gitleaks/gitleaks' }];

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
		const bare = workflow.replace('GITLEAKS_VERSION: v', 'GITLEAKS_VERSION: ');
		assert.deepEqual(unmanagedPins(bare), ['GITLEAKS']);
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

const TRIVY = 'docker.io/aquasec/trivy';

describe('image pins in ci.yml', () => {
	it('have a manager that moves tag and digest together', () => {
		assert.deepEqual(
			[...workflow.matchAll(IMAGE)].map(([, image]) => image),
			[TRIVY],
		);
		assert.deepEqual(unmanagedImages(workflow), []);
	});

	it('are reported when a new image has no manager', () => {
		const planted = `${workflow}\n            docker.io/foo/foo:1.2.3@sha256:${'b'.repeat(64)} \\\n`;
		assert.deepEqual(unmanagedImages(planted), ['docker.io/foo/foo']);
	});

	it('cover every docker command, also one that names its image in another form', () => {
		const commands = (text) => [...text.matchAll(DOCKER)].length;
		const pins = (text) => imageManagers.flatMap((manager) => matchesOf(manager, text)).length;
		assert.equal(commands(workflow), pins(workflow));
		for (const command of [
			'docker run docker.io/aquasec/trivy:0.75.0 image x',
			'docker pull alpine',
			'docker run --rm "foo/foo:1.2.3" version',
		]) {
			const planted = `${workflow}\n      - run: ${command}\n`;
			assert.notEqual(commands(planted), pins(planted), command);
		}
	});

	it('are reported when the digest is missing or cut', () => {
		const untied = workflow.replace(/(aquasec\/trivy:[^@\s]+)@\S+/, '$1');
		assert.deepEqual(unmanagedImages(untied), [TRIVY]);
		const cut = workflow.replace(/(aquasec\/trivy:\S+)[0-9a-f]/, '$1');
		assert.deepEqual(unmanagedImages(cut), [TRIVY]);
	});

	it('trivy: one match on Docker Hub, and the updated text matches again', () => {
		const found = imageManagers.flatMap((manager) => matchesOf(manager, workflow));
		assert.equal(found.length, 1);
		const { depName, currentValue, currentDigest } = found[0].groups;
		assert.equal(depName, TRIVY);

		const digest = `sha256:${'a'.repeat(64)}`;
		const updated = workflow
			.replaceAll(currentDigest, digest)
			.replace(`${depName}:${currentValue}`, `${depName}:99.1.2`);
		assert.deepEqual(
			imageManagers
				.flatMap((manager) => matchesOf(manager, updated))
				.map(({ groups }) => ({ ...groups })),
			[{ depName, currentValue: '99.1.2', currentDigest: digest }],
		);
	});

	it('trivy: the pinned image scans the checkout and fails on high and critical findings', () => {
		const command = workflow
			.match(/^ +docker run (?:.*\\\n)*.*$/m)[0]
			.replaceAll(/\s*\\\n\s*/g, ' ')
			.replace(/@sha256:[0-9a-f]{64}/, '')
			.replace(/(aquasec\/trivy):\S+/, '$1')
			.trim();
		assert.equal(
			command,
			[
				'docker run --rm --volume "$GITHUB_WORKSPACE:/repo:ro" --workdir /repo',
				`${TRIVY} fs --scanners vuln,misconfig --severity HIGH,CRITICAL`,
				'--exit-code 1 --no-progress --skip-version-check .',
			].join(' '),
		);
	});
});
