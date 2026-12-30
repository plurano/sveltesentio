// Tests the pre-publish and post-publish registry integrity check for release
// tarballs: matching integrity, mismatched integrity, absent version, registry
// error, replication lag before appearance, and bounded deadline exhaustion.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import {
	checkReleaseTarball,
	publishedIntegrity,
	tarballIntegrity,
} from './release-tarball-check.mjs';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const config = {
	packages: {
		'packages/core': { 'package-name': '@sveltesentio/core' },
		'packages/ui': { 'package-name': '@sveltesentio/ui' },
	},
};

const sha512Of = (content) => `sha512-${createHash('sha512').update(content).digest('base64')}`;
const npmFailure = (code) => JSON.stringify({ error: { code } });
const needsShell = { skip: process.platform === 'win32' && 'the stubs are shell scripts' };

function stubNpm(bin, status, body) {
	writeFileSync(join(bin, 'answer'), body, 'utf8');
	const stub = `#!/bin/sh\necho "$*" >'${bin}/calls'\ncat '${bin}/answer'\nexit ${status}\n`;
	writeFileSync(join(bin, 'npm'), stub, 'utf8');
	chmodSync(join(bin, 'npm'), 0o755);
	return `${bin}${delimiter}${process.env.PATH}`;
}

describe('publishedIntegrity', needsShell, () => {
	const savedPath = process.env.PATH;
	let bin;

	before(() => {
		bin = mkdtempSync(join(tmpdir(), 'release-tarball-npm-'));
	});

	afterEach(() => {
		process.env.PATH = savedPath;
	});

	after(() => rmSync(bin, { recursive: true, force: true }));

	const answer = (status, body) => {
		process.env.PATH = savedPath;
		process.env.PATH = stubNpm(bin, status, body);
	};

	it('reads dist.integrity whether npm emits a string or a one-element array', () => {
		const digest = sha512Of('signed-archive-bytes');
		answer(0, JSON.stringify([digest]));
		assert.equal(publishedIntegrity('@sveltesentio/ui@0.10.2'), digest);
		assert.equal(
			readFileSync(join(bin, 'calls'), 'utf8').trim(),
			'view @sveltesentio/ui@0.10.2 dist.integrity --json --prefer-online --registry=https://registry.npmjs.org',
		);

		answer(0, JSON.stringify(digest));
		assert.equal(publishedIntegrity('@sveltesentio/ui@0.10.2'), digest);
	});

	it('returns null when the version is absent from npm (E404)', () => {
		answer(1, npmFailure('E404'));
		assert.equal(publishedIntegrity('@sveltesentio/ui@0.10.2'), null);
	});

	it('refuses registry errors and malformed integrity answers', () => {
		const digest = sha512Of('signed-archive-bytes');
		const refused = [
			[1, npmFailure('ECONNREFUSED'), /ECONNREFUSED/u],
			[1, '', /exit 1/u],
			[1, JSON.stringify([digest]), /exit 1/u],
			[0, '', /no integrity/u],
			[0, '{}', /no integrity/u],
			[0, '"sha256-wrongAlgorithm"', /no integrity/u],
			[0, JSON.stringify([digest, digest]), /no integrity/u],
		];
		for (const [status, body, pattern] of refused) {
			answer(status, body);
			assert.throws(() => publishedIntegrity('@sveltesentio/ui@0.10.2'), pattern);
		}
	});

	it('refuses when npm cannot be started', () => {
		process.env.PATH = join(bin, 'missing');
		assert.throws(() => publishedIntegrity('@sveltesentio/ui@0.10.2'), /did not finish/u);
	});
});

describe('checkReleaseTarball', () => {
	const signedBytes = 'tarball-bytes-from-isolated-builder';
	const expectedDigest = sha512Of(signedBytes);
	const differentDigest = sha512Of('tampered-or-rebuilt-tarball-bytes');
	const noPause = () => Promise.reject(new Error('must not wait'));
	let dir;
	let tarball;

	before(() => {
		dir = mkdtempSync(join(tmpdir(), 'release-tarball-check-'));
		writeFileSync(join(dir, 'release-please-config.json'), JSON.stringify(config), 'utf8');
		tarball = join(dir, 'sveltesentio-ui-0.10.2.tgz');
		writeFileSync(tarball, signedBytes, 'utf8');
	});

	after(() => rmSync(dir, { recursive: true, force: true }));

	it('computes the sha512 subresource integrity of the tarball file', () => {
		assert.equal(tarballIntegrity(tarball), expectedDigest);
	});

	it('same: accepts a version already on npm whose dist.integrity matches the tarball', async () => {
		const state = await checkReleaseTarball({
			tag: 'ui-v0.10.2',
			cwd: dir,
			tarball,
			lookup: () => Promise.resolve(expectedDigest),
			pause: noPause,
		});
		assert.equal(state, 'present');
	});

	it('different: fails by package name and version when npm serves different bytes', async () => {
		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				lookup: () => Promise.resolve(differentDigest),
				pause: noPause,
			}),
			/npm serves @sveltesentio\/ui@0\.10\.2 with integrity sha512-.*does not match npm/u,
		);
		// Post-publish mismatch fails immediately too, without waiting.
		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				lookup: () => Promise.resolve(differentDigest),
				pause: noPause,
			}),
			/npm serves @sveltesentio\/ui@0\.10\.2 with integrity sha512-/u,
		);
	});

	it('absent: reports absent before publish when npm returns E404', async () => {
		const state = await checkReleaseTarball({
			tag: 'ui-v0.10.2',
			cwd: dir,
			tarball,
			lookup: () => Promise.resolve(null),
			pause: noPause,
		});
		assert.equal(state, 'absent');
	});

	it('registry error: fails before publish and retries transient errors during --wait', async () => {
		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				lookup: () => Promise.reject(new Error('npm answered 503')),
				pause: noPause,
			}),
			/npm answered 503/u,
		);

		let calls = 0;
		const flaky = () => {
			calls += 1;
			return calls < 3
				? Promise.reject(new Error('npm answered 503'))
				: Promise.resolve(expectedDigest);
		};
		const state = await checkReleaseTarball({
			tag: 'ui-v0.10.2',
			cwd: dir,
			tarball,
			waits: true,
			lookup: flaky,
			pause: () => Promise.resolve(),
		});
		assert.equal(state, 'present');
		assert.equal(calls, 3);

		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				lookup: () => Promise.reject(new Error('npm answered 503')),
				pause: () => Promise.resolve(),
			}),
			/npm could not be asked for @sveltesentio\/ui@0\.10\.2: npm answered 503/u,
		);
	});

	it('lag then present: retries while npm lags after publish and passes once integrity matches', async () => {
		let waits = 0;
		let visible = null;
		const pause = () => {
			waits += 1;
			if (waits === 3) visible = expectedDigest;
			return Promise.resolve();
		};
		const state = await checkReleaseTarball({
			tag: 'ui-v0.10.2',
			cwd: dir,
			tarball,
			waits: true,
			lookup: () => Promise.resolve(visible),
			pause,
		});
		assert.equal(state, 'present');
		assert.equal(waits, 3);
	});

	for (const listedAt of [130_000, 590_000]) {
		it(`late listing: passes when npm lists the version ${listedAt / 1000} s after publish`, async () => {
			let time = 0;
			const state = await checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				now: () => time,
				pause: (ms) => {
					time += ms;
					return Promise.resolve();
				},
				lookup: () => Promise.resolve(time >= listedAt ? expectedDigest : null),
			});
			assert.equal(state, 'present');
			assert.equal(time, listedAt);
		});
	}

	it('last registry state: an error after "not listed" names both', async () => {
		let calls = 0;
		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				lookup: () => {
					calls += 1;
					return calls === 1
						? Promise.resolve(null)
						: Promise.reject(new Error('npm answered 503'));
				},
				pause: () => Promise.resolve(),
			}),
			/npm answered 503; last registry state: version not listed \(check 1\)/u,
		);
	});

	it('time used up: stops within the post-publish deadline and never passes a zero timeout', async () => {
		let waits = 0;
		await assert.rejects(
			checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				lookup: () => Promise.resolve(null),
				pause: () => {
					waits += 1;
					return Promise.resolve();
				},
			}),
			/@sveltesentio\/ui@0\.10\.2 did not appear on npm after publish; last registry state: version not listed \(check 60\)/u,
		);
		assert.equal(waits, 59);

		for (const [answerMs, endMs] of [
			[5_000, 590_000],
			[25_000, 600_000],
			[30_000, 590_000],
			[90_000, 590_000],
		]) {
			let time = 0;
			const timeouts = [];
			const run = checkReleaseTarball({
				tag: 'ui-v0.10.2',
				cwd: dir,
				tarball,
				waits: true,
				now: () => time,
				pause: (ms) => {
					time += ms;
					return Promise.resolve();
				},
				lookup: (_spec, timeout) => {
					timeouts.push(timeout);
					time += Math.min(answerMs, timeout);
					return Promise.resolve(null);
				},
			});
			await assert.rejects(run, /did not appear on npm|time to wait is used up/u);
			assert.equal(time, endMs, `answer after ${answerMs} ms`);
			assert.ok(
				timeouts.length > 0 && timeouts.every((timeout) => timeout > 0),
				`${answerMs}: ${timeouts}`,
			);
		}
	});

	it(
		'CLI entrypoint prints absent, present, and ::error:: on mismatch or bad arguments',
		needsShell,
		() => {
			const bin = mkdtempSync(join(dir, 'cli-bin-'));
			const script = join(scriptsDir, 'release-tarball-check.mjs');
			const runCli = (status, body, args = [tarball], tag = 'ui-v0.10.2') => {
				const PATH = stubNpm(bin, status, body);
				return spawnSync(process.execPath, [script, ...args], {
					cwd: dir,
					encoding: 'utf8',
					timeout: 30_000,
					env: { ...process.env, PATH, GITHUB_REF_NAME: tag },
				});
			};

			const absent = runCli(1, npmFailure('E404'));
			assert.equal(absent.status, 0, absent.stderr);
			assert.equal(absent.stdout, 'absent\n');

			const same = runCli(0, JSON.stringify([expectedDigest]));
			assert.equal(same.status, 0, same.stderr);
			assert.equal(same.stdout, 'present\n');

			const different = runCli(0, JSON.stringify([differentDigest]));
			assert.equal(different.status, 1);
			assert.match(different.stderr, /::error::npm serves @sveltesentio\/ui@0\.10\.2/u);

			const badArgs = runCli(0, JSON.stringify([expectedDigest]), []);
			assert.equal(badArgs.status, 1);
			assert.match(badArgs.stderr, /::error::Usage:/u);
		},
	);
});
