// Checks the release tag a publish run was started on, before anything is
// published: the tag names a configured package at its own version, sits on
// main, is not a new version below one already on npm, and every workspace
// package it depends on is on npm. Writes the package name and path to
// $GITHUB_OUTPUT. --identify verifies the checkout without contacting npm.
// --no-wait leaves out the dependencies, which an earlier check has seen on npm.
import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

const TAG_PATTERN = /^([a-z0-9-]+)-v(\d+\.\d+\.\d+)$/;
export const REGISTRY = 'https://registry.npmjs.org';
export const TIMEOUT_MS = 30_000;
const WAIT_ATTEMPTS = 20;
const WAIT_MS = 30_000;
// Shared by all dependencies, lookups included, so slow answers cannot use up
// the job's own limit.
const WAIT_LIMIT_MS = 600_000;
// A consumer installs these; a dev dependency is never installed from npm.
const INSTALLED_FIELDS = ['dependencies', 'optionalDependencies', 'peerDependencies'];

function readJson(file) {
	return JSON.parse(readFileSync(file, 'utf8'));
}

/** The package a release tag names, from the release configuration. */
export function releaseOfTag(tag, config) {
	const match = TAG_PATTERN.exec(tag ?? '');
	if (match === null) throw new Error(`Not a release tag: ${String(tag)}`);
	const path = `packages/${match[1]}`;
	if (!Object.hasOwn(config.packages, path)) {
		throw new Error(`No package in release-please-config.json for tag ${tag}`);
	}
	const name = config.packages[path]['package-name'];
	if (typeof name !== 'string' || !/^@[a-z0-9-]+\/[a-z0-9-]+$/u.test(name)) {
		throw new Error(`Invalid package name in release-please-config.json for tag ${tag}`);
	}
	return { path, name, version: match[2] };
}

/**
 * Whether the plain x.y.z version a is lower than the published version b.
 * b may be a prerelease: it ranks below its own x.y.z and above every lower one,
 * so its three numbers decide. The semver package is not installed yet here.
 */
export function isLower(a, b) {
	const [left, right] = [a, b].map((version) => version.split(/[-+]/u)[0].split('.').map(Number));
	const index = left.findIndex((part, i) => part !== right[i]);
	return index >= 0 && left[index] < right[index];
}

/** Parsed values, exit status and error code of one uncached `npm view --json` call. */
export function npmView(spec, field, timeout = TIMEOUT_MS) {
	// --prefer-online: a repeated question must not be answered from the npm cache.
	const options = [field, '--json', '--prefer-online', `--registry=${REGISTRY}`];
	const result = spawnSync('npm', ['view', spec, ...options], {
		encoding: 'utf8',
		timeout,
	});
	if (result.error) throw new Error(`npm view ${spec} did not finish`, { cause: result.error });
	const answer = result.stdout.trim() === '' ? [] : JSON.parse(result.stdout);
	// npm may give a single value as a bare scalar or as a one-element list.
	return { status: result.status, values: [answer].flat(), code: answer?.error?.code };
}

/** Every full version npm holds of a package, whatever its dist-tags say. */
export function publishedVersions(name, timeout = TIMEOUT_MS) {
	const { status, values, code } = npmView(name, 'versions', timeout);
	if (code === 'E404') return [];
	const readable = values.length > 0 && values.every((version) => typeof version === 'string');
	if (status !== 0 || !readable) {
		throw new Error(`npm view ${name} gave no version (${code ?? `exit ${status}`})`);
	}
	return values;
}

/** Workspace packages a consumer of the manifest installs, with their versions. */
function workspaceDependencies(cwd, config, manifest) {
	const names = new Set(
		INSTALLED_FIELDS.flatMap((field) => Object.entries(manifest[field] ?? {}))
			.filter(([, range]) => range.startsWith('workspace:'))
			.map(([name]) => name),
	);
	const manifests = Object.keys(config.packages).map((path) =>
		readJson(join(cwd, path, 'package.json')),
	);
	return [...names].map((name) => {
		const found = manifests.find((candidate) => candidate.name === name);
		if (found === undefined) throw new Error(`Workspace dependency ${name} is not released`);
		return { name, version: found.version };
	});
}

/** Waits for a version on npm; a failed lookup costs one attempt, not the run. */
async function waitForPackage({ name, version }, { lookup, pause, now, deadline }) {
	let cause = new Error('the time to wait is used up');
	for (let attempt = 1; attempt <= WAIT_ATTEMPTS; attempt += 1) {
		// Read the clock once: a time limit of 0 would mean no limit at all.
		const left = deadline - now();
		if (left <= 0) break;
		try {
			if ((await lookup(name, Math.min(TIMEOUT_MS, left))).includes(version)) return;
			cause = undefined;
		} catch (error) {
			cause = error;
		}
		if (attempt === WAIT_ATTEMPTS || now() + WAIT_MS >= deadline) break;
		await pause(WAIT_MS);
	}
	if (cause !== undefined) {
		throw new Error(`npm could not be asked for ${name}@${version}: ${cause.message}`, { cause });
	}
	throw new Error(`${name}@${version} is not on npm; publish its release tag first`);
}

function checkCheckout(cwd, release) {
	const manifest = readJson(join(cwd, release.path, 'package.json'));
	if (manifest.name !== release.name || manifest.version !== release.version) {
		const found = `${manifest.name}@${manifest.version}`;
		throw new Error(`The checkout holds ${found}, not ${release.name}@${release.version}`);
	}
	try {
		execFileSync('git', ['merge-base', '--is-ancestor', 'HEAD', 'refs/remotes/origin/main'], {
			cwd,
			stdio: 'pipe',
			timeout: TIMEOUT_MS,
		});
	} catch (error) {
		throw new Error('The release tag is not on main', { cause: error });
	}
	return manifest;
}

/** Reject a mistag before it can displace a pending publisher for the same package. */
function identifyRelease(tag, cwd) {
	const release = releaseOfTag(tag, readJson(join(cwd, 'release-please-config.json')));
	checkCheckout(cwd, release);
	return release;
}

/** Refuses a new version below a published one; a version npm holds may be attested again. */
function checkVersion({ name, version }, published) {
	const newer = published.find((candidate) => isLower(version, candidate));
	if (newer !== undefined && !published.includes(version)) {
		throw new Error(`npm already has ${name}@${newer}; release a new patch instead`);
	}
}

/**
 * Runs every check and returns the package to publish. The package's own
 * versions are read last: a newer one can reach npm during the wait.
 */
export async function checkReleaseTag({
	tag,
	cwd,
	expectedName,
	waits = true,
	lookup = publishedVersions,
	pause = sleep,
	now = Date.now,
}) {
	const config = readJson(join(cwd, 'release-please-config.json'));
	const release = releaseOfTag(tag, config);
	if (expectedName !== undefined && release.name !== expectedName) {
		throw new Error(`The tag names ${release.name} but the publish group is for ${expectedName}`);
	}
	const manifest = checkCheckout(cwd, release);
	const wait = { lookup, pause, now, deadline: now() + WAIT_LIMIT_MS };
	for (const dependency of waits ? workspaceDependencies(cwd, config, manifest) : []) {
		await waitForPackage(dependency, wait);
	}
	checkVersion(release, await lookup(release.name));
	return release;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const tag = process.env.GITHUB_REF_NAME;
		const release = process.argv.includes('--identify')
			? identifyRelease(tag, process.cwd())
			: await checkReleaseTag({
					tag,
					cwd: process.cwd(),
					expectedName: process.env.EXPECTED_PACKAGE,
					waits: !process.argv.includes('--no-wait'),
				});
		appendFileSync(process.env.GITHUB_OUTPUT, `name=${release.name}\npath=${release.path}\n`);
	} catch (error) {
		console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
		process.exitCode = 1;
	}
}
