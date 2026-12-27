import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import {
	CATALOG_NAME,
	CONFIG_FILE,
	WORKSPACE_FILE,
	checkSharedVersions,
	findSharedVersionFindings,
	readCatalog,
} from './check-shared-versions.mjs';

const script = fileURLToPath(new URL('./check-shared-versions.mjs', import.meta.url));
const CATALOG_SPEC = `catalog:${CATALOG_NAME}`;

function catalogYaml(entries) {
	const lines = Object.entries(entries).map(([name, version]) => `    '${name}': ${version}`);
	return ['catalogs:', `  ${CATALOG_NAME}:`, ...lines, ''].join('\n');
}

function manifestWith(...names) {
	const devDependencies = Object.fromEntries(names.map((name) => [name, CATALOG_SPEC]));
	return [{ file: 'package.json', manifest: { devDependencies } }];
}

const zod = catalogYaml({ zod: '4.6.7' });

describe('findSharedVersionFindings', () => {
	it('accepts equal catalogs whose entries are all used, beside other settings', () => {
		const other = '  other:\n    left-pad: ^1.0.0\n';
		const workspace = `packages:\n  - packages/ui\n${zod}${other}`;
		assert.deepEqual(findSharedVersionFindings(workspace, zod, manifestWith('zod')), []);
	});

	it('ignores peer ranges, runtime dependencies and packages outside the catalog', () => {
		const manifests = [
			...manifestWith('zod'),
			{ file: 'packages/a/package.json', manifest: { peerDependencies: { zod: '^4.0.0' } } },
			{ file: 'packages/b/package.json', manifest: { dependencies: { zod: '^4.0.0' } } },
			{ file: 'packages/c/package.json', manifest: { devDependencies: { yaml: '^2.0.0' } } },
		];
		assert.deepEqual(findSharedVersionFindings(zod, zod, manifests), []);
	});

	for (const line of ["zod: '4.6.7'", '    zod: 4.6.7', '    "zod": 4.6.7', "      'zod': 4.6.7"]) {
		it(`refuses the config.yaml entry ${JSON.stringify(line)} that Renovate cannot read`, () => {
			const config = `catalogs:\n  ${CATALOG_NAME}:\n    ${line}\n`;
			assert.deepEqual(findSharedVersionFindings(zod, config, manifestWith('zod')), [
				`${CONFIG_FILE}: write zod as "    'zod': x.y.z" for Renovate`,
			]);
		});
	}

	it('refuses a missing, an extra and a different entry', () => {
		const workspace = catalogYaml({ a: '1.0.0', b: '2.0.0' });
		const config = catalogYaml({ b: '2.0.1', c: '3.0.0' });
		assert.deepEqual(findSharedVersionFindings(workspace, config, manifestWith('a', 'b')), [
			`a: ${WORKSPACE_FILE} has 1.0.0, ${CONFIG_FILE} has no entry`,
			`b: ${WORKSPACE_FILE} has 2.0.0, ${CONFIG_FILE} has 2.0.1`,
			`c: ${WORKSPACE_FILE} has no entry, ${CONFIG_FILE} has 3.0.0`,
		]);
	});

	for (const version of ['^4.6.7', '4.6', '4.6.7-rc.1', "'*'", "'catalog:'", 'true']) {
		it(`refuses the version ${version}`, () => {
			const source = catalogYaml({ zod: version });
			const findings = findSharedVersionFindings(source, source, manifestWith('zod'));
			assert.equal(findings.length, 1);
			assert.match(findings[0], /^zod: .+ is not an exact x\.y\.z version$/);
		});
	}

	it('refuses a devDependency that bypasses the catalog', () => {
		const manifests = [
			...manifestWith('zod'),
			{ file: 'packages/a/package.json', manifest: { devDependencies: { zod: '^4.6.1' } } },
		];
		assert.deepEqual(findSharedVersionFindings(zod, zod, manifests), [
			`packages/a/package.json: devDependency zod is ^4.6.1, expected ${CATALOG_SPEC}`,
		]);
	});

	for (const field of ['dependencies', 'optionalDependencies', 'peerDependencies']) {
		it(`refuses the catalog in ${field}`, () => {
			const manifests = [
				...manifestWith('zod'),
				{ file: 'packages/a/package.json', manifest: { [field]: { zod: CATALOG_SPEC } } },
			];
			assert.deepEqual(findSharedVersionFindings(zod, zod, manifests), [
				`packages/a/package.json: ${field} zod uses ${CATALOG_SPEC}, only devDependencies may`,
			]);
		});
	}

	it('refuses every other catalog in a field that ships', () => {
		const manifests = [
			...manifestWith('zod'),
			{ file: 'packages/a/package.json', manifest: { dependencies: { left: 'catalog:' } } },
		];
		assert.deepEqual(findSharedVersionFindings(zod, zod, manifests), [
			'packages/a/package.json: dependencies left uses catalog:, only devDependencies may',
		]);
	});

	it('refuses another setting or catalog in the published file', () => {
		const config = `${zod}  other:\n    left: 1.0.0\nstrictDepBuilds: false\n`;
		assert.deepEqual(findSharedVersionFindings(zod, config, manifestWith('zod')), [
			`${CONFIG_FILE}: strictDepBuilds may not ship, only catalogs.${CATALOG_NAME}`,
			`${CONFIG_FILE}: catalogs.other may not ship, only catalogs.${CATALOG_NAME}`,
		]);
	});

	it('refuses an entry no manifest uses', () => {
		assert.deepEqual(findSharedVersionFindings(zod, zod, []), [
			`zod: no workspace manifest uses ${CATALOG_SPEC}, so no gate covers it`,
		]);
	});
});

describe('readCatalog', () => {
	for (const [label, source] of [
		['an empty file', ''],
		['a scalar', 'hello\n'],
		['another catalog only', 'catalogs:\n  other:\n    zod: 4.6.7\n'],
		['a null catalog', `catalogs:\n  ${CATALOG_NAME}:\n`],
		['an empty catalog', `catalogs:\n  ${CATALOG_NAME}: {}\n`],
	]) {
		it(`refuses ${label}`, () => {
			assert.throws(() => readCatalog(source, 'x.yaml'), /x\.yaml: .* is absent or empty/);
		});
	}

	it('refuses duplicate keys and broken YAML', () => {
		assert.throws(
			() => readCatalog(`${zod}    'zod': 4.6.7\n`, 'x.yaml'),
			/x\.yaml: Map keys must/,
		);
		assert.throws(() => readCatalog('catalogs: [\n', 'x.yaml'), /^Error: x\.yaml: /);
	});
});

describe('check-shared-versions CLI', () => {
	let base;

	before(async () => {
		base = await mkdtemp(join(tmpdir(), 'shared-versions-'));
	});

	after(async () => {
		await rm(base, { recursive: true, force: true });
	});

	async function run(name, config) {
		const files = {
			[WORKSPACE_FILE]: zod,
			'apps/a/package.json': '{}',
			'package.json': JSON.stringify(manifestWith('zod')[0].manifest),
			'packages/versions/package.json': '{}',
			...(config === null ? {} : { [CONFIG_FILE]: config }),
		};
		for (const [file, text] of Object.entries(files)) {
			await mkdir(dirname(join(base, name, file)), { recursive: true });
			await writeFile(join(base, name, file), text);
		}
		return spawnSync(process.execPath, [script, join(base, name)], {
			encoding: 'utf8',
			timeout: 10_000,
		});
	}

	it('passes on this repository', async () => {
		assert.deepEqual(await checkSharedVersions(), []);
	});

	it('exits 0 without output on equal catalogs', async () => {
		const result = await run('equal', zod);
		assert.equal(result.status, 0);
		assert.equal(result.stderr, '');
	});

	it('exits 1 and names the drifted package', async () => {
		const result = await run('drift', catalogYaml({ zod: '4.6.6' }));
		assert.equal(result.status, 1);
		assert.equal(result.stderr, `zod: ${WORKSPACE_FILE} has 4.6.7, ${CONFIG_FILE} has 4.6.6\n`);
	});

	it('exits 1 and names the file it cannot read', async () => {
		const result = await run('missing', null);
		assert.equal(result.status, 1);
		assert.match(result.stderr, /ENOENT.*config\.yaml/);
	});
});
