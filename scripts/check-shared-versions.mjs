#!/usr/bin/env node
// Fails if the shared pnpm catalog that packages/versions publishes differs from
// the one this repository installs from, or holds a version nothing here tests.
//
// pnpm-workspace.yaml and packages/versions/config.yaml carry the same
// `catalogs.sveltesentio`: Renovate refreshes pnpm-lock.yaml only for the first,
// consumers load the second. The check refuses:
//   - an entry that is missing, extra or at another version in config.yaml;
//   - a version that is not an exact x.y.z;
//   - an entry in config.yaml in another form than the renovate.json pattern reads;
//   - any setting in config.yaml beside that catalog: consumers would inherit it;
//   - a workspace devDependency on a catalog package that bypasses the catalog;
//   - any catalog in a field that ships: publishing would turn it into an exact pin;
//   - a catalog entry no workspace manifest uses, so no gate here covers it.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { parseDocument } from 'yaml';

const defaultRoot = join(fileURLToPath(new URL('.', import.meta.url)), '..');

export const WORKSPACE_FILE = 'pnpm-workspace.yaml';
export const CONFIG_FILE = 'packages/versions/config.yaml';
export const CATALOG_NAME = 'sveltesentio';
const CATALOG_SPEC = `catalog:${CATALOG_NAME}`;
const PUBLISHED_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'];
const EXACT_VERSION = /^\d+\.\d+\.\d+$/;
const IO_TIMEOUT_MS = 10_000;

/** Reads the shared catalog as a Map; throws on invalid YAML, absence or emptiness. */
export function readCatalog(source, file) {
	const doc = parseDocument(source, { uniqueKeys: true });
	if (doc.errors.length > 0) {
		throw new Error(`${file}: ${doc.errors[0].message.split('\n', 1)[0]}`);
	}
	const catalog = doc.toJS({ mapAsMap: true })?.get?.('catalogs')?.get?.(CATALOG_NAME);
	if (!(catalog instanceof Map) || catalog.size === 0) {
		throw new Error(`${file}: catalogs.${CATALOG_NAME} is absent or empty`);
	}
	return catalog;
}

function versionFindings(workspace, config) {
	const findings = [];
	for (const name of new Set([...workspace.keys(), ...config.keys()])) {
		const installed = workspace.get(name);
		const published = config.get(name);
		if (installed !== published) {
			findings.push(
				`${name}: ${WORKSPACE_FILE} has ${installed ?? 'no entry'}, ${CONFIG_FILE} has ${published ?? 'no entry'}`,
			);
		} else if (!EXACT_VERSION.test(installed)) {
			findings.push(`${name}: ${installed} is not an exact x.y.z version`);
		}
	}
	return findings;
}

/** renovate.json reads config.yaml line by line, so an entry has one fixed form. */
function formFindings(config, source) {
	const lines = new Set(source.split(/\r?\n/));
	return [...config]
		.filter(([, version]) => EXACT_VERSION.test(version))
		.filter(([name, version]) => !lines.has(`    '${name}': ${version}`))
		.map(([name]) => `${CONFIG_FILE}: write ${name} as "    '${name}': x.y.z" for Renovate`);
}

/** pnpm would apply any other setting in config.yaml to every consumer that includes it. */
function settingFindings(source) {
	const settings = parseDocument(source).toJS();
	const extra = [
		...Object.keys(settings).filter((key) => key !== 'catalogs'),
		...Object.keys(settings.catalogs)
			.filter((key) => key !== CATALOG_NAME)
			.map((key) => `catalogs.${key}`),
	];
	return extra.map((key) => `${CONFIG_FILE}: ${key} may not ship, only catalogs.${CATALOG_NAME}`);
}

/** pnpm replaces `catalog:` on publish, so consumers would get an exact pin. */
function publishedFindings(manifests) {
	return manifests.flatMap(({ file, manifest }) =>
		PUBLISHED_FIELDS.flatMap((field) =>
			Object.entries(manifest[field] ?? {})
				.filter(([, spec]) => typeof spec === 'string' && spec.startsWith('catalog:'))
				.map(([name, spec]) => `${file}: ${field} ${name} uses ${spec}, only devDependencies may`),
		),
	);
}

function usageFindings(catalog, manifests) {
	const unused = new Set(catalog.keys());
	const findings = [];
	for (const { file, manifest } of manifests) {
		for (const [name, spec] of Object.entries(manifest.devDependencies ?? {})) {
			if (!catalog.has(name)) continue;
			if (spec === CATALOG_SPEC) unused.delete(name);
			else findings.push(`${file}: devDependency ${name} is ${spec}, expected ${CATALOG_SPEC}`);
		}
	}
	for (const name of unused) {
		findings.push(`${name}: no workspace manifest uses ${CATALOG_SPEC}, so no gate covers it`);
	}
	return findings;
}

/** Lists every finding for the two YAML sources and `{ file, manifest }` entries. */
export function findSharedVersionFindings(workspaceSource, configSource, manifests) {
	const workspace = readCatalog(workspaceSource, WORKSPACE_FILE);
	const config = readCatalog(configSource, CONFIG_FILE);
	return [
		...versionFindings(workspace, config),
		...formFindings(config, configSource),
		...settingFindings(configSource),
		...usageFindings(workspace, manifests),
		...publishedFindings(manifests),
	];
}

function readText(rootDir, file) {
	return readFile(join(rootDir, file), {
		encoding: 'utf8',
		signal: AbortSignal.timeout(IO_TIMEOUT_MS),
	});
}

async function readManifests(rootDir) {
	const files = ['package.json'];
	for (const parent of ['packages', 'apps']) {
		for (const entry of await readdir(join(rootDir, parent), { withFileTypes: true })) {
			if (entry.isDirectory()) files.push(`${parent}/${entry.name}/package.json`);
		}
	}
	const manifests = [];
	for (const file of files) {
		manifests.push({ file, manifest: JSON.parse(await readText(rootDir, file)) });
	}
	return manifests;
}

export async function checkSharedVersions(rootDir = defaultRoot) {
	return findSharedVersionFindings(
		await readText(rootDir, WORKSPACE_FILE),
		await readText(rootDir, CONFIG_FILE),
		await readManifests(rootDir),
	);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const findings = await checkSharedVersions(process.argv[2]);
		for (const finding of findings) console.error(finding);
		process.exitCode = findings.length > 0 ? 1 : 0;
	} catch (error) {
		console.error(error instanceof Error ? error.message : String(error));
		process.exitCode = 1;
	}
}
