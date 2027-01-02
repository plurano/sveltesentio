// Proves a consumer that installs @sveltesentio/core at patch + 1 alongside all
// twelve core-consuming @sveltesentio/* packages resolves one copy of core and
// preserves `instanceof ProblemError`, while a dependent pinned to core's exact
// current version splits the graph into two copies where `instanceof` is false.
import assert from 'node:assert/strict';
import { Buffer } from 'node:buffer';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, realpath, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { registerHooks, stripTypeScriptTypes } from 'node:module';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative } from 'node:path';
import { after, before, describe, it } from 'node:test';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { promisify } from 'node:util';
import { gzipSync } from 'node:zlib';
import semver from 'semver';
import { parse as parseYaml } from 'yaml';
import { readArchive } from './check-package-archives.mjs';

const REPO_ROOT = join(fileURLToPath(new URL('.', import.meta.url)), '..');
const CORE_MANIFEST_URL = pathToFileURL(join(REPO_ROOT, 'packages', 'core', 'package.json')).href;
const CORE_NAME = '@sveltesentio/core';
const CONTROL_DEPENDENT = '@sveltesentio/api';
const PROBE_SUFFIX = '/__core_probe__.mjs';

const DEPENDENTS = Object.freeze(
	[
		'ai',
		'api',
		'auth',
		'collab',
		'flow',
		'forms',
		'ipc-sockmap',
		'media',
		'query',
		'realtime',
		'testing',
		'uploads',
	].map((short) => `@sveltesentio/${short}`),
);

const TAR_BLOCK = 512;
const ARCHIVE_LIMIT = 200;
const ENTRY_LIMIT = 10_000;
const FIELD_KEY_LIMIT = 500;
const LOCKFILE_LINE_LIMIT = 50_000;
const PACK_DEADLINE_MS = 180_000;
const INSTALL_DEADLINE_MS = 180_000;
const REQUEST_DEADLINE_MS = 30_000;
const SUITE_DEADLINE_MS = 600_000;
const RELEASE_TIMESTAMP = '2020-01-01T00:00:00.000Z';

function isInsideDir(filePath, dirPath) {
	if (!dirPath) return false;
	const rel = relative(dirPath, filePath);
	return rel !== '' && !rel.startsWith('..') && !isAbsolute(rel);
}

function splitTarPath(entryName) {
	if (Buffer.byteLength(entryName, 'utf8') <= 100) {
		return { prefix: '', name: entryName };
	}
	const slash = entryName.lastIndexOf('/');
	const prefix = slash > 0 ? entryName.slice(0, slash) : '';
	const name = slash > 0 ? entryName.slice(slash + 1) : entryName;
	if (!prefix || Buffer.byteLength(prefix, 'utf8') > 155 || Buffer.byteLength(name, 'utf8') > 100) {
		throw new Error(`tar entry path exceeds ustar bounds: ${entryName}`);
	}
	return { prefix, name };
}

function tarEntry(entryName, body) {
	const { prefix, name } = splitTarPath(entryName);
	const header = Buffer.alloc(TAR_BLOCK);
	header.write(name, 0, 100, 'utf8');
	header.write('0000644\0', 100, 8, 'utf8');
	header.write('0000000\0', 108, 8, 'utf8');
	header.write('0000000\0', 116, 8, 'utf8');
	header.write(`${body.length.toString(8).padStart(11, '0')}\0`, 124, 12, 'utf8');
	header.write('00000000000\0', 136, 12, 'utf8');
	header.fill(0x20, 148, 156);
	header.write('0', 156, 1, 'utf8');
	header.write('ustar\0', 257, 6, 'utf8');
	header.write('00', 263, 2, 'utf8');
	if (prefix) header.write(prefix, 345, 155, 'utf8');
	let sum = 0;
	for (let i = 0; i < TAR_BLOCK; i += 1) sum += header[i];
	header.write(`${sum.toString(8).padStart(6, '0')}\0 `, 148, 8, 'utf8');
	const padded = Buffer.alloc(Math.ceil(body.length / TAR_BLOCK) * TAR_BLOCK);
	body.copy(padded);
	return Buffer.concat([header, padded]);
}

function buildTarball(files) {
	if (files.size > ENTRY_LIMIT) {
		throw new Error(`archive holds more than ${ENTRY_LIMIT} entries`);
	}
	const chunks = [];
	for (const [name, body] of files) {
		chunks.push(tarEntry(name, body));
	}
	chunks.push(Buffer.alloc(TAR_BLOCK * 2));
	return gzipSync(Buffer.concat(chunks));
}

function keepSentioEntries(record) {
	if (!record || typeof record !== 'object') return undefined;
	const entries = Object.entries(record);
	if (entries.length > FIELD_KEY_LIMIT) {
		throw new Error(`manifest dependency field exceeds ${FIELD_KEY_LIMIT} entries`);
	}
	const kept = entries.filter(([name]) => name.startsWith('@sveltesentio/'));
	return kept.length > 0 ? Object.fromEntries(kept) : undefined;
}

function sanitizeManifest(rawManifest, overrides = {}) {
	const cleaned = { ...rawManifest };
	delete cleaned.devDependencies;
	delete cleaned.bundleDependencies;
	delete cleaned.bundledDependencies;
	for (const field of [
		'dependencies',
		'optionalDependencies',
		'peerDependencies',
		'peerDependenciesMeta',
	]) {
		const filtered = keepSentioEntries(cleaned[field]);
		if (filtered) cleaned[field] = filtered;
		else delete cleaned[field];
	}
	for (const [key, value] of Object.entries(overrides)) {
		if (value === undefined) delete cleaned[key];
		else cleaned[key] = value;
	}
	return cleaned;
}

function repackArchive(baseFiles, overrides = {}) {
	const rawManifest = JSON.parse(baseFiles.get('package/package.json').toString('utf8'));
	const manifest = sanitizeManifest(rawManifest, overrides);
	const nextFiles = new Map(baseFiles);
	nextFiles.set('package/package.json', Buffer.from(`${JSON.stringify(manifest, null, '\t')}\n`));
	const tarball = buildTarball(nextFiles);
	const slug = `${manifest.name.replace('@', '').replace('/', '-')}-${manifest.version}.tgz`;
	return {
		manifest,
		slug,
		tarball,
		shasum: createHash('sha1').update(tarball).digest('hex'),
		integrity: `sha512-${createHash('sha512').update(tarball).digest('base64')}`,
	};
}

function addPackageRelease(catalog, release) {
	const { name, version } = release.manifest;
	const list = catalog.byName.get(name) ?? [];
	list.push(release);
	catalog.byName.set(name, list);
	catalog.bySlug.set(release.slug, release.tarball);
	catalog.latest.set(name, version);
}

async function readPackedWorkspace(packedDir) {
	const names = (await readdir(packedDir)).filter((name) => name.endsWith('.tgz')).sort();
	if (names.length === 0 || names.length > ARCHIVE_LIMIT) {
		throw new Error(`expected 1..${ARCHIVE_LIMIT} packed archives, found ${names.length}`);
	}
	const archives = new Map();
	for (const fileName of names) {
		const files = readArchive(await readFile(join(packedDir, fileName)));
		const manifest = JSON.parse(files.get('package/package.json').toString('utf8'));
		if (manifest.private !== true && manifest.name.startsWith('@sveltesentio/')) {
			archives.set(manifest.name, { manifest, files });
		}
	}
	return archives;
}

function createEmptyCatalog() {
	return { byName: new Map(), bySlug: new Map(), latest: new Map() };
}

function controlOverridesForApi(rawApiManifest, coreCurrent) {
	const deps = { ...keepSentioEntries(rawApiManifest.dependencies), [CORE_NAME]: coreCurrent };
	const peers = { ...keepSentioEntries(rawApiManifest.peerDependencies) };
	const meta = { ...keepSentioEntries(rawApiManifest.peerDependenciesMeta) };
	delete peers[CORE_NAME];
	delete meta[CORE_NAME];
	return {
		dependencies: deps,
		peerDependencies: Object.keys(peers).length > 0 ? peers : undefined,
		peerDependenciesMeta: Object.keys(meta).length > 0 ? meta : undefined,
	};
}

async function buildCatalogs(packedDir) {
	const archives = await readPackedWorkspace(packedDir);
	const coreEntry = archives.get(CORE_NAME);
	assert.ok(coreEntry, 'packed workspace must include @sveltesentio/core');
	const coreCurrent = coreEntry.manifest.version;
	const coreNext = semver.inc(coreCurrent, 'patch');
	assert.ok(coreNext, `could not increment patch of ${coreCurrent}`);

	const normal = createEmptyCatalog();
	const control = createEmptyCatalog();
	const dependentVersions = new Map();

	for (const [name, { manifest, files }] of archives) {
		const baseRelease = repackArchive(files);
		addPackageRelease(normal, baseRelease);
		if (name === CONTROL_DEPENDENT) {
			const pinned = repackArchive(files, controlOverridesForApi(manifest, coreCurrent));
			addPackageRelease(control, pinned);
		} else {
			addPackageRelease(control, baseRelease);
		}
		if (DEPENDENTS.includes(name)) dependentVersions.set(name, manifest.version);
	}

	const nextRelease = repackArchive(coreEntry.files, { version: coreNext });
	addPackageRelease(normal, nextRelease);
	addPackageRelease(control, nextRelease);

	return { normal, control, coreCurrent, coreNext, dependentVersions };
}

function buildPackument(name, releases, latestVersion, baseUrl) {
	const versions = {};
	const time = { created: RELEASE_TIMESTAMP, modified: RELEASE_TIMESTAMP };
	for (const release of releases) {
		const { manifest, slug, shasum, integrity } = release;
		time[manifest.version] = RELEASE_TIMESTAMP;
		versions[manifest.version] = {
			name: manifest.name,
			version: manifest.version,
			...(manifest.dependencies ? { dependencies: manifest.dependencies } : {}),
			...(manifest.optionalDependencies
				? { optionalDependencies: manifest.optionalDependencies }
				: {}),
			...(manifest.peerDependencies ? { peerDependencies: manifest.peerDependencies } : {}),
			...(manifest.peerDependenciesMeta
				? { peerDependenciesMeta: manifest.peerDependenciesMeta }
				: {}),
			dist: {
				tarball: `${baseUrl}/-/${slug}`,
				shasum,
				integrity,
			},
		};
	}
	return { name, 'dist-tags': { latest: latestVersion }, time, versions };
}

function serveCatalogRequest(catalog, tail, baseUrl, res) {
	if (tail.startsWith('-/')) {
		const bytes = catalog.bySlug.get(tail.slice(2));
		if (!bytes) {
			res.writeHead(404).end('unknown tarball');
			return;
		}
		res.writeHead(200, {
			'content-type': 'application/octet-stream',
			'content-length': String(bytes.length),
		});
		res.end(bytes);
		return;
	}
	const pkgName = decodeURIComponent(tail);
	const releases = catalog.byName.get(pkgName);
	if (!releases) {
		res.writeHead(404).end(`unknown package: ${pkgName}`);
		return;
	}
	const body = JSON.stringify(
		buildPackument(pkgName, releases, catalog.latest.get(pkgName), baseUrl),
	);
	res.writeHead(200, { 'content-type': 'application/json' });
	res.end(body);
}

function attachRequestTimeouts(req, res) {
	req.setTimeout(REQUEST_DEADLINE_MS, () => {
		req.destroy(new Error('registry request timed out'));
	});
	res.setTimeout(REQUEST_DEADLINE_MS, () => {
		res.destroy(new Error('registry response timed out'));
	});
}

async function startRegistry(catalogs) {
	const server = createServer((req, res) => {
		attachRequestTimeouts(req, res);
		const pathname = new URL(req.url ?? '/', 'http://127.0.0.1').pathname;
		const [, mode, ...rest] = pathname.split('/');
		const catalog =
			mode === 'normal' ? catalogs.normal : mode === 'control' ? catalogs.control : null;
		if (!catalog || rest.length === 0) {
			res.writeHead(404).end('unknown route');
			return;
		}
		const address = server.address();
		const port = typeof address === 'object' && address ? address.port : 0;
		serveCatalogRequest(catalog, rest.join('/'), `http://127.0.0.1:${port}/${mode}`, res);
	});
	server.requestTimeout = REQUEST_DEADLINE_MS;
	server.headersTimeout = REQUEST_DEADLINE_MS;
	server.keepAliveTimeout = 1_000;
	await new Promise((resolveListen, rejectListen) => {
		server.once('error', rejectListen);
		server.listen(0, '127.0.0.1', resolveListen);
	});
	const address = server.address();
	assert.ok(address && typeof address === 'object', 'registry server bound no TCP port');
	return { server, port: address.port };
}

async function runPnpm(args, cwd, pnpmHome, deadlineMs) {
	await promisify(execFile)('pnpm', args, {
		cwd,
		env: {
			...process.env,
			PNPM_HOME: pnpmHome,
			npm_config_manage_package_manager_versions: 'false',
			npm_config_update_notifier: 'false',
		},
		timeout: deadlineMs,
		maxBuffer: 16 * 1024 * 1024,
		shell: process.platform === 'win32',
	});
}

async function installConsumer(tempRoot, label, registryUrl, catalogs) {
	const baseDir = join(tempRoot, label);
	const consumerDir = join(baseDir, 'app');
	const storeDir = join(baseDir, 'store');
	const cacheDir = join(baseDir, 'cache');
	const stateDir = join(baseDir, 'state');
	const pnpmHome = join(baseDir, 'pnpm-home');
	await mkdir(consumerDir, { recursive: true });

	const dependencies = { [CORE_NAME]: catalogs.coreNext };
	for (const dependent of DEPENDENTS) {
		const ver = catalogs.dependentVersions.get(dependent);
		assert.ok(ver, `missing version for ${dependent}`);
		dependencies[dependent] = ver;
	}
	await writeFile(
		join(consumerDir, 'package.json'),
		JSON.stringify({ name: `consumer-${label}`, private: true, type: 'module', dependencies }),
	);
	await writeFile(join(consumerDir, 'pnpm-workspace.yaml'), "packages:\n  - '.'\n");
	await writeFile(
		join(consumerDir, 'consumer.mjs'),
		[
			"export { ProblemError } from '@sveltesentio/core/problem';",
			"export { authMiddleware } from '@sveltesentio/api/auth-middleware';",
			"export const resolvedCoreUrl = import.meta.resolve('@sveltesentio/core/problem');",
			'',
		].join('\n'),
	);
	await runPnpm(
		[
			'install',
			'--no-frozen-lockfile',
			`--registry=${registryUrl}`,
			`--store-dir=${storeDir}`,
			`--state-dir=${stateDir}`,
			`--config.cache-dir=${cacheDir}`,
			'--config.minimum-release-age=0',
		],
		consumerDir,
		pnpmHome,
		INSTALL_DEADLINE_MS,
	);
	return await realpath(consumerDir);
}

async function coreVersionsInLockfile(consumerDir) {
	const raw = await readFile(join(consumerDir, 'pnpm-lock.yaml'), 'utf8');
	const lineCount = raw.split(/\r?\n/).length;
	if (lineCount > LOCKFILE_LINE_LIMIT) {
		throw new Error(`consumer lockfile exceeds ${LOCKFILE_LINE_LIMIT} lines`);
	}
	const parsed = parseYaml(raw);
	const prefix = `${CORE_NAME}@`;
	const keys = Object.keys(parsed?.packages ?? {});
	if (keys.length > ARCHIVE_LIMIT) {
		throw new Error(`consumer lockfile packages exceed ${ARCHIVE_LIMIT}`);
	}
	return keys
		.filter((key) => key.startsWith(prefix))
		.map((key) => key.slice(prefix.length).split('(')[0])
		.sort();
}

function isExternalBareSpecifier(specifier) {
	return (
		!specifier.startsWith('@sveltesentio/') &&
		!specifier.startsWith('.') &&
		!specifier.startsWith('/') &&
		!specifier.startsWith('#') &&
		!specifier.startsWith('node:') &&
		!specifier.startsWith('file:')
	);
}

function resolveRelativeTs(specifier, context, nextResolve) {
	try {
		return nextResolve(specifier, context);
	} catch (error) {
		if (error?.code === 'ERR_MODULE_NOT_FOUND' && specifier.endsWith('.js')) {
			return nextResolve(`${specifier.slice(0, -3)}.ts`, context);
		}
		throw error;
	}
}

function resolveInTemp(specifier, context, nextResolve, activeRoot) {
	if (specifier.startsWith('file:') && specifier.endsWith(PROBE_SUFFIX)) {
		if (isInsideDir(fileURLToPath(specifier), activeRoot)) {
			return { url: specifier, shortCircuit: true };
		}
	}
	const parentUrl = context.parentURL;
	if (typeof parentUrl !== 'string' || !parentUrl.startsWith('file:')) {
		return nextResolve(specifier, context);
	}
	if (!isInsideDir(fileURLToPath(parentUrl), activeRoot)) {
		return nextResolve(specifier, context);
	}
	if (specifier.startsWith('.')) return resolveRelativeTs(specifier, context, nextResolve);
	if (isExternalBareSpecifier(specifier)) {
		return nextResolve(specifier, { ...context, parentURL: CORE_MANIFEST_URL });
	}
	return nextResolve(specifier, context);
}

function loadInTemp(url, context, nextLoad, activeRoot) {
	if (!url.startsWith('file:')) return nextLoad(url, context);
	const filePath = fileURLToPath(url);
	if (!isInsideDir(filePath, activeRoot)) return nextLoad(url, context);
	if (url.endsWith(PROBE_SUFFIX)) {
		return {
			format: 'module',
			shortCircuit: true,
			source: [
				"export { ProblemError } from '@sveltesentio/core/problem';",
				"export const resolvedCoreUrl = import.meta.resolve('@sveltesentio/core/problem');",
			].join('\n'),
		};
	}
	if (url.endsWith('.ts')) {
		const code = readFileSync(filePath, 'utf8');
		return {
			format: 'module',
			shortCircuit: true,
			source: stripTypeScriptTypes(code, { mode: 'strip', sourceUrl: url }),
		};
	}
	return nextLoad(url, context);
}

function registerTempTsHooks(getActiveRoot) {
	return registerHooks({
		resolve(specifier, context, nextResolve) {
			return resolveInTemp(specifier, context, nextResolve, getActiveRoot());
		},
		load(url, context, nextLoad) {
			return loadInTemp(url, context, nextLoad, getActiveRoot());
		},
	});
}

async function importDependentProbe(consumerDir, dependentName) {
	const dependentRealDir = await realpath(join(consumerDir, 'node_modules', dependentName));
	const dirUrl = pathToFileURL(dependentRealDir);
	const probeUrl = new URL(`./${PROBE_SUFFIX.slice(1)}`, `${dirUrl.href}/`).href;
	return await import(probeUrl);
}

async function thrownByApiRefresh(authMiddleware) {
	const middleware = authMiddleware({
		store: { getToken: () => null, setToken: () => {} },
		refresh: () => null,
	});
	try {
		await middleware.onResponse({
			request: new globalThis.Request('https://example.test/items'),
			response: new globalThis.Response(null, { status: 401 }),
			options: { fetch },
			schemaPath: '/items',
			params: {},
			id: 'probe',
		});
	} catch (error) {
		return error;
	}
	throw new Error('expected authMiddleware to throw ProblemError on failed 401 refresh');
}

describe(
	'single @sveltesentio/core copy across published dependents',
	{ timeout: SUITE_DEADLINE_MS },
	() => {
		let tempRoot;
		let realTempRoot;
		let hooks;
		let registry;
		let catalogs;

		before(async () => {
			tempRoot = await mkdtemp(join(tmpdir(), 'core-single-copy-'));
			realTempRoot = await realpath(tempRoot);
			hooks = registerTempTsHooks(() => realTempRoot);
			const packedDir = join(realTempRoot, 'packed');
			await mkdir(packedDir, { recursive: true });
			await runPnpm(
				['-r', 'pack', '--pack-destination', packedDir],
				REPO_ROOT,
				join(realTempRoot, 'pack-pnpm-home'),
				PACK_DEADLINE_MS,
			);
			catalogs = await buildCatalogs(packedDir);
			registry = await startRegistry(catalogs);
		});

		after(async () => {
			hooks?.deregister?.();
			if (registry?.server) {
				registry.server.closeAllConnections();
				await new Promise((resolveClose) => registry.server.close(resolveClose));
			}
			if (tempRoot) {
				await rm(tempRoot, { recursive: true, force: true });
			}
		});

		it('resolves one core@patch+1 copy and keeps ProblemError instanceof across all 12 dependents', async () => {
			assert.equal(DEPENDENTS.length, 12);
			const registryUrl = `http://127.0.0.1:${registry.port}/normal`;
			const consumerDir = await installConsumer(realTempRoot, 'normal', registryUrl, catalogs);

			assert.deepEqual(await coreVersionsInLockfile(consumerDir), [catalogs.coreNext]);

			const consumer = await import(pathToFileURL(join(consumerDir, 'consumer.mjs')).href);
			const consumerCorePath = await realpath(fileURLToPath(consumer.resolvedCoreUrl));
			assert.ok(isInsideDir(consumerCorePath, consumerDir));

			for (const dependent of DEPENDENTS) {
				const probe = await importDependentProbe(consumerDir, dependent);
				const dependentCorePath = await realpath(fileURLToPath(probe.resolvedCoreUrl));
				assert.equal(dependentCorePath, consumerCorePath, dependent);

				const fromDependent = new probe.ProblemError({
					type: 'urn:sveltesentio:test',
					title: 'Dependent problem',
					status: 422,
				});
				assert.equal(fromDependent instanceof consumer.ProblemError, true, dependent);

				const fromConsumer = new consumer.ProblemError({
					type: 'urn:sveltesentio:test',
					title: 'Consumer problem',
					status: 400,
				});
				assert.equal(fromConsumer instanceof probe.ProblemError, true, dependent);
			}

			const apiError = await thrownByApiRefresh(consumer.authMiddleware);
			assert.equal(apiError instanceof consumer.ProblemError, true);
		});

		it('control: an exact core dependency on one dependent installs two copies and breaks instanceof', async () => {
			const registryUrl = `http://127.0.0.1:${registry.port}/control`;
			const consumerDir = await installConsumer(realTempRoot, 'control', registryUrl, catalogs);

			assert.deepEqual(await coreVersionsInLockfile(consumerDir), [
				catalogs.coreCurrent,
				catalogs.coreNext,
			]);

			const consumer = await import(pathToFileURL(join(consumerDir, 'consumer.mjs')).href);
			const consumerCorePath = await realpath(fileURLToPath(consumer.resolvedCoreUrl));
			const apiProbe = await importDependentProbe(consumerDir, CONTROL_DEPENDENT);
			const apiCorePath = await realpath(fileURLToPath(apiProbe.resolvedCoreUrl));

			assert.notEqual(apiCorePath, consumerCorePath);

			const fromApi = new apiProbe.ProblemError({
				type: 'urn:sveltesentio:test',
				title: 'Pinned problem',
				status: 401,
			});
			assert.equal(fromApi instanceof apiProbe.ProblemError, true);
			assert.equal(fromApi instanceof consumer.ProblemError, false);

			const apiError = await thrownByApiRefresh(consumer.authMiddleware);
			assert.equal(apiError instanceof apiProbe.ProblemError, true);
			assert.equal(apiError instanceof consumer.ProblemError, false);
		});
	},
);
