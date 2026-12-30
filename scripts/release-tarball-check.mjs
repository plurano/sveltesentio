// Compares the SHA-512 integrity of the signed release tarball against the
// registry's dist.integrity for the tag's package version. Before publish, a
// missing version prints `absent`, a matching one prints `present` (skipping a
// duplicate upload so the release attachment job can finish), and a differing
// one fails by name so npm never serves bytes other than the signed tarball.
// With `--wait`, retries after a fresh publish to absorb registry replication lag.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';

import { npmView, releaseOfTag, TIMEOUT_MS } from './release-tag-check.mjs';

export const LAG_ATTEMPTS = 60;
export const LAG_MS = 10_000;
// Shared across all post-publish lookups so slow answers cannot overrun the job.
// npm recorded media 0.7.1 127 s after signing, and its edge cache may serve the
// older package document for 300 s more; ten minutes leaves room above both.
export const LAG_LIMIT_MS = 600_000;
const SHA512_INTEGRITY = /^sha512-[A-Za-z0-9+/]+=*$/u;

/** Computes the npm subresource integrity string (`sha512-<base64>`) of a tarball. */
export function tarballIntegrity(tarballPath) {
	const bytes = readFileSync(tarballPath);
	return `sha512-${createHash('sha512').update(bytes).digest('base64')}`;
}

/**
 * Queries npm past the local cache for `<name>@<version>` `dist.integrity`.
 * Returns `null` when the version is absent (`E404`), and throws on any other
 * failure or malformed answer.
 */
export function publishedIntegrity(spec, timeout = TIMEOUT_MS) {
	const { status, values, code } = npmView(spec, 'dist.integrity', timeout);
	if (code === 'E404') return null;
	const integrity = values.length === 1 && typeof values[0] === 'string' ? values[0] : '';
	if (status !== 0 || !SHA512_INTEGRITY.test(integrity)) {
		throw new Error(`npm view ${spec} gave no integrity (${code ?? `exit ${status}`})`);
	}
	return integrity;
}

function verifyIntegrity(spec, actual, expected) {
	if (actual !== expected) {
		throw new Error(
			`npm serves ${spec} with integrity ${actual}, not ${expected}; the signed tarball does not match npm`,
		);
	}
	return 'present';
}

async function waitForPublishedIntegrity(spec, expected, { lookup, pause, now, deadline }) {
	let cause = new Error('the time to wait is used up');
	let seen = 'no answer yet';
	for (let attempt = 1; attempt <= LAG_ATTEMPTS; attempt += 1) {
		// Read the clock once: a timeout of 0 would mean no timeout at all.
		const left = deadline - now();
		if (left <= 0) break;
		let actual = null;
		try {
			actual = await lookup(spec, Math.min(TIMEOUT_MS, left));
			cause = undefined;
			if (actual === null) seen = `version not listed (check ${attempt})`;
		} catch (error) {
			cause = error;
		}
		if (actual !== null) return verifyIntegrity(spec, actual, expected);
		if (attempt === LAG_ATTEMPTS || now() + LAG_MS >= deadline) break;
		await pause(LAG_MS);
	}
	if (cause !== undefined) {
		throw new Error(
			`npm could not be asked for ${spec}: ${cause.message}; last registry state: ${seen}`,
			{ cause },
		);
	}
	throw new Error(`${spec} did not appear on npm after publish; last registry state: ${seen}`);
}

/**
 * Compares the local tarball's SHA-512 with npm's `dist.integrity` for `tag`.
 * Without `waits`, returns `'absent'` or `'present'` and throws on mismatch.
 * With `waits`, polls until the version appears and matches, failing on
 * mismatch, registry error or deadline expiry.
 */
export async function checkReleaseTarball(options) {
	const { tag, cwd, tarball, waits = false } = options;
	const lookup = options.lookup ?? publishedIntegrity;
	const pause = options.pause ?? sleep;
	const now = options.now ?? Date.now;
	const config = JSON.parse(readFileSync(join(cwd, 'release-please-config.json'), 'utf8'));
	const release = releaseOfTag(tag, config);
	const spec = `${release.name}@${release.version}`;
	const expected = tarballIntegrity(tarball);
	if (waits) {
		const wait = { lookup, pause, now, deadline: now() + LAG_LIMIT_MS };
		return await waitForPublishedIntegrity(spec, expected, wait);
	}
	const actual = await lookup(spec, TIMEOUT_MS);
	if (actual === null) return 'absent';
	return verifyIntegrity(spec, actual, expected);
}

function parseCliArgs(argv) {
	const args = argv.filter((arg) => arg !== '--wait');
	if (args.length !== 1 || args[0].startsWith('-')) {
		throw new Error('Usage: node scripts/release-tarball-check.mjs [--wait] <tarball>');
	}
	return { tarball: args[0], waits: argv.includes('--wait') };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		const { tarball, waits } = parseCliArgs(process.argv.slice(2));
		const state = await checkReleaseTarball({
			tag: process.env.GITHUB_REF_NAME,
			cwd: process.cwd(),
			tarball,
			waits,
		});
		process.stdout.write(`${state}\n`);
	} catch (error) {
		console.error(`::error::${error instanceof Error ? error.message : String(error)}`);
		process.exitCode = 1;
	}
}
