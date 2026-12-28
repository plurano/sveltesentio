// Tests the release tag check on a git repository, the step that starts one
// publish run per release, and the release-please workflow contract behind both.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, dirname, join, resolve } from 'node:path';
import { after, afterEach, before, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import semver from 'semver';
import { parse } from 'yaml';

import { checkReleaseTag, isLower, publishedVersions, releaseOfTag } from './release-tag-check.mjs';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const workflowPath = resolve(scriptsDir, '..', '.github', 'workflows', 'release-please.yml');
const loadWorkflow = () => parse(readFileSync(workflowPath, 'utf8'));
const config = {
	packages: {
		'packages/core': { 'package-name': '@sveltesentio/core' },
		'packages/ipc-sockmap': { 'package-name': '@sveltesentio/ipc-sockmap' },
		'packages/kit': { 'package-name': '@sveltesentio/kit' },
		'packages/testing': { 'package-name': '@sveltesentio/testing' },
		'packages/ui': { 'package-name': '@sveltesentio/ui' },
	},
};

/** Writes an npm that records its arguments and gives one answer; no test asks the registry. */
function stubNpm(bin, status, body) {
	writeFileSync(join(bin, 'answer'), body, 'utf8');
	const stub = `#!/bin/sh\necho "$*" >'${bin}/calls'\ncat '${bin}/answer'\nexit ${status}\n`;
	writeFileSync(join(bin, 'npm'), stub, 'utf8');
	chmodSync(join(bin, 'npm'), 0o755);
	return `${bin}${delimiter}${process.env.PATH}`;
}
// Inside a git hook GIT_DIR names the real repository; the fixture must not reach it.
for (const name of Object.keys(process.env)) {
	if (name.startsWith('GIT_')) delete process.env[name];
}
const needsShell = { skip: process.platform === 'win32' && 'the stubs are shell scripts' };
const npmFailure = (code) => JSON.stringify({ error: { code } });

describe('releaseOfTag', () => {
	it('reads the package and version, with a dash in the component', () => {
		assert.deepEqual(releaseOfTag('ipc-sockmap-v0.2.3', config), {
			path: 'packages/ipc-sockmap',
			name: '@sveltesentio/ipc-sockmap',
			version: '0.2.3',
		});
	});

	it('refuses a tag that is not a release tag', () => {
		const tags = [undefined, '', 'main', 'ui-0.10.1', 'ui-v0.10', 'ui-v0.10.1-rc.0'];
		for (const tag of [...tags, 'ui-v0.10.1\nname=x', '../ui-v0.10.1']) {
			assert.throws(() => releaseOfTag(tag, config), /Not a release tag/u);
		}
	});

	it('refuses a component without a configured package', () => {
		assert.throws(() => releaseOfTag('other-v0.1.0', config), /No package .* other-v0\.1\.0/u);
	});

	it('refuses a missing or malformed group name before writing workflow outputs', () => {
		for (const name of [undefined, '', '@sveltesentio/ui\nname=other', ['@sveltesentio/ui']]) {
			const packages = { 'packages/ui': { 'package-name': name } };
			assert.throws(() => releaseOfTag('ui-v0.10.1', { packages }), /Invalid package name/u);
		}
	});
});

describe('isLower', () => {
	it('compares by number, not by text', () => {
		assert.equal(isLower('0.9.0', '0.10.0'), true);
		assert.equal(isLower('0.10.0', '0.9.9'), false);
		assert.equal(isLower('0.9.9', '1.0.0'), true);
		assert.equal(isLower('0.10.0', '0.10.0'), false);
	});

	it('ranks a published prerelease as the semver package does', () => {
		assert.equal(isLower('0.10.1', '0.10.2-rc.0'), true);
		assert.equal(isLower('0.10.1', '0.10.1-rc.0'), false);
		for (const suffix of ['-rc.0', '-1', '-alpha-2.3', '+build.5', '-rc.1+build.5']) {
			for (const base of ['0.9.12', '0.10.0', '0.10.1', '0.10.2', '1.0.0']) {
				const published = `${base}${suffix}`;
				assert.equal(isLower('0.10.1', published), semver.lt('0.10.1', published), published);
			}
		}
	});
});

describe('publishedVersions', needsShell, () => {
	const path = process.env.PATH;
	let bin;

	before(() => {
		bin = mkdtempSync(join(tmpdir(), 'release-npm-'));
	});

	afterEach(() => {
		process.env.PATH = path;
	});

	after(() => rmSync(bin, { recursive: true, force: true }));

	const answer = (status, body) => {
		process.env.PATH = path;
		process.env.PATH = stubNpm(bin, status, body);
	};

	it('asks the public registry past the cache and returns every version', () => {
		answer(0, '["0.9.0", "0.10.1"]');
		assert.deepEqual(publishedVersions('@sveltesentio/ui'), ['0.9.0', '0.10.1']);
		assert.equal(
			readFileSync(join(bin, 'calls'), 'utf8').trim(),
			'view @sveltesentio/ui versions --json --prefer-online --registry=https://registry.npmjs.org',
		);
	});

	it('reads the bare version of a package with one version', () => {
		answer(0, '"0.10.1"');
		assert.deepEqual(publishedVersions('@sveltesentio/ui'), ['0.10.1']);
	});

	it('returns no version for a package npm does not hold', () => {
		answer(1, npmFailure('E404'));
		assert.deepEqual(publishedVersions('@sveltesentio/ui'), []);
	});

	it('refuses any other answer instead of reading it as absent', () => {
		const refused = [
			[1, npmFailure('ECONNREFUSED'), /ECONNREFUSED/u],
			[1, '', /exit 1/u],
			[1, '["0.10.1"]', /exit 1/u],
			[0, '', /no version/u],
			[0, '{}', /no version/u],
		];
		for (const [status, body, message] of refused) {
			answer(status, body);
			assert.throws(() => publishedVersions('@sveltesentio/ui'), message);
		}
	});

	it('refuses when npm cannot be started', () => {
		process.env.PATH = join(bin, 'missing');
		assert.throws(() => publishedVersions('@sveltesentio/ui'), /did not finish/u);
	});
});

describe('checkReleaseTag', () => {
	let repo;
	const git = (...args) => execFileSync('git', args, { cwd: repo, stdio: 'pipe', timeout: 30_000 });
	const noPause = () => Promise.reject(new Error('must not wait'));

	/** A registry stub: name → versions, everything else absent. */
	const registry = (held) => (name) => Promise.resolve(held[name] ?? []);
	const coreHeld = { '@sveltesentio/core': ['0.8.0'] };

	function write(path, content) {
		mkdirSync(dirname(join(repo, path)), { recursive: true });
		writeFileSync(join(repo, path), JSON.stringify(content), 'utf8');
	}

	before(() => {
		repo = mkdtempSync(join(tmpdir(), 'release-tag-check-'));
		git('init', '-q', '-b', 'main');
		git('config', 'user.email', 'fixture@example.invalid');
		git('config', 'user.name', 'fixture');
		git('config', 'commit.gpgsign', 'false');
		write('release-please-config.json', config);
		write('packages/core/package.json', { name: '@sveltesentio/core', version: '0.8.0' });
		write('packages/ipc-sockmap/package.json', { name: '@sveltesentio/other', version: '0.2.3' });
		write('packages/testing/package.json', { name: '@sveltesentio/testing', version: '0.4.4' });
		write('packages/ui/package.json', {
			name: '@sveltesentio/ui',
			version: '0.10.1',
			dependencies: { '@sveltesentio/core': 'workspace:*', clsx: '^2.0.0' },
			devDependencies: { '@sveltesentio/testing': 'workspace:*' },
		});
		// The peer and optional fields count as much as the plain one.
		write('packages/kit/package.json', {
			name: '@sveltesentio/kit',
			version: '0.1.0',
			peerDependencies: { '@sveltesentio/core': 'workspace:*' },
			optionalDependencies: { '@sveltesentio/ui': 'workspace:*' },
		});
		git('add', '-A');
		git('commit', '-q', '-m', 'release');
		git('update-ref', 'refs/remotes/origin/main', 'HEAD');
	});

	after(() => rmSync(repo, { recursive: true, force: true }));

	const check = (tag, held, pause = noPause) =>
		checkReleaseTag({ tag, cwd: repo, lookup: registry(held), pause });

	it('returns the package when its installed workspace dependencies are on npm', async () => {
		const held = { ...coreHeld, '@sveltesentio/ui': ['0.10.0'] };
		assert.deepEqual(await check('ui-v0.10.1', held), {
			path: 'packages/ui',
			name: '@sveltesentio/ui',
			version: '0.10.1',
		});
	});

	it('accepts a repeated run of the newest version and a first release', async () => {
		const held = { ...coreHeld, '@sveltesentio/ui': ['0.10.0', '0.10.1'] };
		assert.equal((await check('ui-v0.10.1', held)).version, '0.10.1');
		assert.equal((await check('core-v0.8.0', {})).version, '0.8.0');
	});

	it('refuses a new version below any published one', async () => {
		const held = { ...coreHeld, '@sveltesentio/ui': ['0.9.0', '0.11.0', '0.10.0'] };
		await assert.rejects(check('ui-v0.10.1', held), /already has @sveltesentio\/ui@0\.11\.0/u);
	});

	it('refuses a new version below a published prerelease', async () => {
		const held = { ...coreHeld, '@sveltesentio/ui': ['0.10.0', '0.10.2-rc.0'] };
		await assert.rejects(
			check('ui-v0.10.1', held),
			/already has @sveltesentio\/ui@0\.10\.2-rc\.0/u,
		);
	});

	it('accepts a published version below a newer one, to add its attestation', async () => {
		const held = { ...coreHeld, '@sveltesentio/ui': ['0.10.1', '0.11.0'] };
		assert.equal((await check('ui-v0.10.1', held)).version, '0.10.1');
	});

	it('waits for a dependency that is still being published', async () => {
		const held = {};
		let waits = 0;
		const pause = () => {
			waits += 1;
			if (waits === 3) Object.assign(held, coreHeld);
			return Promise.resolve();
		};
		await check('ui-v0.10.1', held, pause);
		assert.equal(waits, 3);
	});

	it('waits for peer and optional workspace dependencies too', async () => {
		const both = { ...coreHeld, '@sveltesentio/ui': ['0.10.1'] };
		const pause = () => Promise.resolve();
		assert.equal((await check('kit-v0.1.0', both)).version, '0.1.0');
		for (const name of Object.keys(both)) {
			const held = { ...both, [name]: [] };
			await assert.rejects(
				check('kit-v0.1.0', held, pause),
				new RegExp(`${name}@.* is not on npm`, 'u'),
			);
		}
	});

	it('refuses after a bounded wait when a dependency never appears', async () => {
		let waits = 0;
		const pause = () => {
			waits += 1;
			return Promise.resolve();
		};
		await assert.rejects(
			check('ui-v0.10.1', { '@sveltesentio/core': ['0.7.0'] }, pause),
			/@sveltesentio\/core@0\.8\.0 is not on npm/u,
		);
		assert.equal(waits, 19);
	});

	/** Answers for the package itself and fails for every dependency. */
	const down = (name) =>
		name === '@sveltesentio/ui'
			? Promise.resolve([])
			: Promise.reject(new Error('npm answered 503'));

	it('keeps waiting after a failed lookup and names the last failure', async () => {
		let calls = 0;
		const flaky = (name) => {
			if (name === '@sveltesentio/ui') return Promise.resolve([]);
			calls += 1;
			return calls < 3 ? Promise.reject(new Error('npm answered 503')) : Promise.resolve(['0.8.0']);
		};
		const pause = () => Promise.resolve();
		await checkReleaseTag({ tag: 'ui-v0.10.1', cwd: repo, lookup: flaky, pause });
		assert.equal(calls, 3);
		await assert.rejects(
			checkReleaseTag({ tag: 'ui-v0.10.1', cwd: repo, lookup: down, pause }),
			/could not be asked for @sveltesentio\/core@0\.8\.0: npm answered 503/u,
		);
	});

	/** A check on a clock where every question takes `answerMs`, or as long as it may take. */
	function timed(answerMs, answer, tag = 'ui-v0.10.1') {
		const clock = { time: 0, asked: [] };
		const lookup = (name, timeout) => {
			clock.asked.push([name, timeout]);
			clock.time += Math.min(answerMs, timeout ?? answerMs);
			return answer(name, clock);
		};
		const pause = (ms) => {
			clock.time += ms;
			return Promise.resolve();
		};
		const run = checkReleaseTag({ tag, cwd: repo, lookup, pause, now: () => clock.time });
		return { clock, run };
	}

	it('stops waiting within ten minutes, the last question included', async () => {
		for (const answerMs of [0, 5_000, 25_000, 30_000, 90_000]) {
			const { clock, run } = timed(answerMs, down);
			await assert.rejects(run, /could not be asked/u);
			assert.ok(clock.time > 540_000 && clock.time <= 600_000, `${answerMs}: ${clock.time}`);
		}
	});

	it('gives the last question only the time that is left', async () => {
		const { clock, run } = timed(5_000, down);
		await assert.rejects(run);
		assert.deepEqual(clock.asked.at(-1), ['@sveltesentio/core', 5_000]);
		assert.deepEqual(clock.asked[0], ['@sveltesentio/core', 30_000]);
	});

	it('never asks without a time limit when the deadline passes between two clock reads', async () => {
		// Every read of the clock takes a millisecond; the pause ends just before the deadline.
		for (const early of [1, 2, 3, 4]) {
			const start = 1;
			let time = 0;
			const now = () => (time += 1);
			const asked = [];
			const lookup = (_name, timeout) => {
				asked.push(timeout);
				return Promise.resolve([]);
			};
			const pause = () => {
				time = start + 600_000 - early;
				return Promise.resolve();
			};
			await assert.rejects(checkReleaseTag({ tag: 'ui-v0.10.1', cwd: repo, lookup, pause, now }));
			assert.ok(asked.length > 0 && asked.every((timeout) => timeout > 0), `${early}: ${asked}`);
		}
	});

	it('shares the ten minutes between all dependencies', async () => {
		// ui appears with the very last question, so none is left for core.
		const late = (name, { time }) =>
			Promise.resolve(name === '@sveltesentio/ui' && time >= 600_000 ? ['0.10.1'] : []);
		const { clock, run } = timed(5_000, late, 'kit-v0.1.0');
		await assert.rejects(
			run,
			/asked for @sveltesentio\/core@0\.8\.0: the time to wait is used up/u,
		);
		assert.equal(clock.time, 600_000);
	});

	it('reads the own versions after the wait', async () => {
		const held = { '@sveltesentio/ui': ['0.10.0'] };
		const pause = () => {
			Object.assign(held, coreHeld, { '@sveltesentio/ui': ['0.10.0', '0.11.0'] });
			return Promise.resolve();
		};
		await assert.rejects(
			check('ui-v0.10.1', held, pause),
			/already has @sveltesentio\/ui@0\.11\.0/u,
		);
	});

	it('without waits asks only for the own versions, and still refuses a lower one', async () => {
		const asked = [];
		const again = (versions) =>
			checkReleaseTag({
				tag: 'ui-v0.10.1',
				cwd: repo,
				waits: false,
				pause: noPause,
				lookup: (name) => {
					asked.push(name);
					return Promise.resolve(versions);
				},
			});
		assert.equal((await again(['0.10.0'])).version, '0.10.1');
		await assert.rejects(again(['0.11.0']), /already has/u);
		assert.deepEqual(asked, ['@sveltesentio/ui', '@sveltesentio/ui']);
	});

	function tagRunner(bin) {
		const output = join(repo, 'github-output');
		const PATH = stubNpm(bin, 1, npmFailure('E404'));
		return (tag, args = [], expectedName) => {
			writeFileSync(output, '', 'utf8');
			const script = join(scriptsDir, 'release-tag-check.mjs');
			const result = spawnSync(process.execPath, [script, ...args], {
				cwd: repo,
				encoding: 'utf8',
				timeout: 30_000,
				env: {
					...process.env,
					PATH,
					GITHUB_REF_NAME: tag,
					GITHUB_OUTPUT: output,
					EXPECTED_PACKAGE: expectedName,
				},
			});
			return { ...result, output: readFileSync(output, 'utf8') };
		};
	}

	it('groups verified tags by package without calling npm', needsShell, () => {
		const bin = mkdtempSync(join(repo, 'identify-'));
		const run = tagRunner(bin);
		const group = loadWorkflow().jobs.publish.concurrency.group;
		const groupFor = (tag) => {
			const result = run(tag, ['--identify']);
			assert.equal(result.status, 0, result.stderr);
			const { name, path } = releaseOfTag(tag, config);
			assert.equal(result.output, `name=${name}\npath=${path}\n`);
			return group.replace('${{ needs.identify.outputs.name }}', name);
		};
		const first = groupFor('core-v0.8.0');
		assert.equal(groupFor('core-v0.8.0'), first);
		assert.notEqual(groupFor('ui-v0.10.1'), first);
		try {
			write('packages/core/package.json', { name: '@sveltesentio/core', version: '0.8.1' });
			assert.equal(groupFor('core-v0.8.1'), first);
		} finally {
			write('packages/core/package.json', { name: '@sveltesentio/core', version: '0.8.0' });
		}
		for (const tag of ['other-v0.2.3', 'core-v0.2.3\nname=other']) {
			const bad = run(tag, ['--identify']);
			assert.equal(bad.status, 1);
			assert.equal(bad.output, '');
		}
		assert.equal(existsSync(join(bin, 'calls')), false);
	});

	it('keeps mistagged releases out of the publish queue', needsShell, () => {
		const bin = mkdtempSync(join(repo, 'mistag-'));
		const run = tagRunner(bin);
		for (const tag of ['core-v0.9.0', 'ipc-sockmap-v0.2.3']) {
			const bad = run(tag, ['--identify']);
			assert.equal(bad.status, 1);
			assert.match(bad.stderr, /The checkout holds/u);
			assert.equal(bad.output, '');
		}
		assert.equal(existsSync(join(bin, 'calls')), false);
	});

	it('writes the outputs of the run on a tag, and none for a refused tag', needsShell, () => {
		const bin = mkdtempSync(join(repo, 'check-'));
		const run = tagRunner(bin);
		const good = run('core-v0.8.0', [], '@sveltesentio/core');
		assert.equal(good.status, 0, good.stderr);
		assert.equal(good.output, 'name=@sveltesentio/core\npath=packages/core\n');
		assert.match(readFileSync(join(bin, 'calls'), 'utf8'), /^view @sveltesentio\/core versions /u);
		// npm holds nothing here: ui only passes when its dependency is not waited for.
		const again = run('ui-v0.10.1', ['--no-wait']);
		assert.equal(again.status, 0, again.stderr);
		assert.match(readFileSync(join(bin, 'calls'), 'utf8'), /^view @sveltesentio\/ui versions /u);
		const bad = run('core-v0.9.0');
		assert.equal(bad.status, 1);
		assert.equal(bad.output, '');
		assert.match(bad.stderr, /::error::The checkout holds @sveltesentio\/core@0\.8\.0/u);
		for (const name of ['', '@sveltesentio/ui']) {
			const wrongGroup = run('core-v0.8.0', [], name);
			assert.equal(wrongGroup.status, 1);
			assert.equal(wrongGroup.output, '');
			assert.match(wrongGroup.stderr, /publish group is for/u);
		}
	});

	it('refuses a checkout that holds another version or package name', async () => {
		await assert.rejects(check('ui-v0.10.2', coreHeld), /holds @sveltesentio\/ui@0\.10\.1/u);
		await assert.rejects(check('ipc-sockmap-v0.2.3', {}), /holds @sveltesentio\/other@0\.2\.3/u);
	});

	it('refuses a commit that is not on main', async () => {
		git('commit', '-q', '--allow-empty', '-m', 'side');
		await assert.rejects(check('ui-v0.10.1', coreHeld), /not on main/u);
		git('reset', '-q', '--hard', 'refs/remotes/origin/main');
	});
});

describe('the step that starts the publish runs', needsShell, () => {
	const steps = () => loadWorkflow().jobs['release-please'].steps;
	const isStart = (step) => /\bgh workflow run\b/.test(step.run ?? '');
	let bin;

	before(() => {
		bin = mkdtempSync(join(tmpdir(), 'release-start-'));
		const stub = '#!/bin/sh\necho "$*" >>"$CALLS"\ncase "$*" in *"$REFUSE"*) exit 1;; esac\n';
		writeFileSync(join(bin, 'gh'), stub, 'utf8');
		chmodSync(join(bin, 'gh'), 0o755);
	});

	after(() => rmSync(bin, { recursive: true, force: true }));

	function start(outputs, refuse = 'no-such-tag') {
		const calls = join(bin, 'calls');
		writeFileSync(calls, '', 'utf8');
		const env = {
			...process.env,
			PATH: `${bin}${delimiter}${process.env.PATH}`,
			CALLS: calls,
			REFUSE: refuse,
			GITHUB_REPOSITORY: 'plurano/sveltesentio',
			OUTPUTS: JSON.stringify(outputs),
		};
		const script = steps().find(isStart).run;
		const result = spawnSync('bash', ['-e', '-c', script], {
			env,
			encoding: 'utf8',
			timeout: 30_000,
		});
		return { ...result, calls: readFileSync(calls, 'utf8').trim().split('\n') };
	}

	const two = {
		releases_created: 'true',
		paths_released: '["packages/core","packages/ui"]',
		'packages/core--tag_name': 'core-v0.8.0',
		'packages/ui--tag_name': 'ui-v0.10.1',
	};
	const call = (tag) => `workflow run release-please.yml --repo plurano/sveltesentio --ref ${tag}`;

	it('starts one run on each release tag', () => {
		const result = start(two);
		assert.equal(result.status, 0, result.stderr);
		assert.deepEqual(result.calls, [call('core-v0.8.0'), call('ui-v0.10.1')]);
	});

	it('names a tag whose run did not start, still starts the others and fails', () => {
		const result = start(two, 'core-v0.8.0');
		assert.equal(result.status, 1);
		assert.deepEqual(result.calls, [call('core-v0.8.0'), call('ui-v0.10.1')]);
		assert.match(result.stdout, /::error::No publish run started for core-v0\.8\.0/u);
	});

	it('fails when a released path has no tag', () => {
		const result = start({ ...two, 'packages/ui--tag_name': undefined });
		assert.notEqual(result.status, 0);
		assert.deepEqual(result.calls, ['']);
	});
});

const TAG_PATH = '${{ steps.check.outputs.path }}';
/** What the attestation covers inside the released package. */
const ATTESTED = ['src/**', 'config.yaml'];

/** Published packages of which the attestation would find no file. */
function unattestedPackages(root) {
	return readdirSync(join(root, 'packages')).filter((name) => {
		const folder = join(root, 'packages', name);
		if (!existsSync(join(folder, 'package.json'))) return false;
		const manifest = JSON.parse(readFileSync(join(folder, 'package.json'), 'utf8'));
		if (manifest.private === true) return false;
		return ATTESTED.every((path) => !existsSync(join(folder, path.replace('/**', ''))));
	});
}

/** Packages without a release whose first version release-please would set to 1.0.0. */
function missingInitialVersions(config, manifest) {
	return Object.keys(config.packages).filter(
		(path) => manifest[path] === '0.0.0' && config.packages[path]['initial-version'] === undefined,
	);
}

describe('first release of a package', () => {
	const root = join(import.meta.dirname, '..');
	const read = (name) => JSON.parse(readFileSync(join(root, name), 'utf8'));

	it('finds a file to attest in every published package', () => {
		assert.deepEqual(unattestedPackages(root), []);
	});

	it('names a published package without a file to attest, and skips a private one', () => {
		const planted = mkdtempSync(join(tmpdir(), 'unattested-'));
		try {
			for (const [name, manifest] of [
				['data', {}],
				['hidden', { private: true }],
			]) {
				mkdirSync(join(planted, 'packages', name), { recursive: true });
				writeFileSync(join(planted, 'packages', name, 'package.json'), JSON.stringify(manifest));
			}
			assert.deepEqual(unattestedPackages(planted), ['data']);
		} finally {
			rmSync(planted, { recursive: true });
		}
	});

	it('sets the first version of every package that has no release', () => {
		const config = read('release-please-config.json');
		assert.deepEqual(missingInitialVersions(config, read('.release-please-manifest.json')), []);
	});

	it('names an unreleased package without a first version', () => {
		const config = { packages: { 'packages/a': {}, 'packages/b': { 'initial-version': '0.1.0' } } };
		const manifest = { 'packages/a': '0.0.0', 'packages/b': '0.0.0' };
		assert.deepEqual(missingInitialVersions(config, manifest), ['packages/a']);
	});
});

/** Check that the trusted package name also controls the publish job. */
function identificationRules(identify, publish, checkAt, tagOnly) {
	const steps = publish.steps;
	const trusted = identify.steps.find((step) => step.uses?.startsWith('actions/checkout@'));
	const tag = identify.steps.find((step) => step.id === 'tag');
	return [
		[identify.if === tagOnly, 'identification runs outside a tag'],
		[
			identify.permissions.contents === 'read' && Object.keys(identify.permissions).length === 1,
			'identification needs only read access',
		],
		[
			trusted?.with.ref === undefined &&
				trusted.with['fetch-depth'] === 0 &&
				trusted.with['persist-credentials'] === false,
			'identification needs a trusted checkout',
		],
		[
			identify.steps[0] === trusted &&
				identify.steps[1]?.run === 'git merge-base --is-ancestor HEAD refs/remotes/origin/main' &&
				identify.steps.indexOf(tag) > 1,
			'identification must verify ancestry before running tagged code',
		],
		[
			tag?.run === 'node scripts/release-tag-check.mjs --identify' &&
				identify.outputs.name === '${{ steps.tag.outputs.name }}',
			'identification does not return the configured package',
		],
		[publish.needs === 'identify', 'publish does not wait for identification'],
		[
			steps[checkAt]?.env?.EXPECTED_PACKAGE === '${{ needs.identify.outputs.name }}',
			'tag check does not verify the publish group',
		],
	];
}

/** Locate the publish steps by command or action, independent of display names. */
function publishSteps(steps) {
	const at = (pattern) =>
		steps.findIndex((step) => pattern.test(`${step.uses ?? ''}\n${step.run ?? ''}`));
	const publishStep = steps[at(/\bpnpm\b.*\bpublish\b/)];
	const attestStep = steps[at(/^actions\/attest-build-provenance@/)];
	const checkout = steps[at(/^actions\/checkout@/)];
	const checkAt = at(/^node scripts\/release-tag-check\.mjs$/m);
	return { at, publishStep, attestStep, checkout, checkAt };
}

/** Reasons the publish job could publish something else than its own tag. */
function publishJobFindings(workflow) {
	const { identify, publish, 'release-please': release } = workflow.jobs;
	const steps = publish.steps;
	const { at, publishStep, attestStep, checkout, checkAt } = publishSteps(steps);
	const startStep = release.steps.find((step) => /\bgh workflow run\b/.test(step.run ?? ''));
	const tagOnly =
		"${{ github.event_name == 'workflow_dispatch' && startsWith(github.ref, 'refs/tags/') }}";
	const rules = [
		...identificationRules(identify, publish, checkAt, tagOnly),
		[publish.if === tagOnly, 'publish job runs outside a tag'],
		[checkout.with.ref === undefined, 'publish job checks out another ref'],
		[checkout.with['fetch-depth'] === 0, 'publish job cannot see main'],
		[
			publish.permissions['id-token'] === 'write' && publish.permissions.attestations === 'write',
			'publish job cannot sign',
		],
		[
			steps.indexOf(publishStep) < steps.indexOf(attestStep) &&
				publishStep.if === undefined &&
				attestStep.if === undefined,
			'publish or attestation can be skipped',
		],
		[
			startStep.if === "${{ !cancelled() && steps.release.outputs.releases_created == 'true' }}",
			'a failed pull request update hides the released tags',
		],
		[startStep.env.GH_TOKEN === '${{ github.token }}', 'publish runs start without a token'],
		[steps.every((step) => !/\bgit (checkout|switch)\b/.test(step.run ?? '')), 'publish job moves'],
		[steps[checkAt]?.id === 'check' && steps[checkAt].if === undefined, 'tag check missing'],
		[
			steps.every((step) => step['continue-on-error'] === undefined),
			'a failed publish step does not stop the job',
		],
		[checkAt < at(/\bpnpm install\b/), 'tag check runs after install'],
		[
			steps[steps.indexOf(publishStep) - 1].run === `${steps[checkAt]?.run} --no-wait`,
			'the tag is not checked again right before publishing',
		],
		[/--filter="\$NAME"/.test(publishStep.run), 'publish is not limited to one package'],
		[publishStep.env.NAME === '${{ steps.check.outputs.name }}', 'publish name is not checked'],
		[
			attestStep.with['subject-path'].trim() ===
				ATTESTED.map((path) => `${TAG_PATH}/${path}`).join('\n'),
			'attestation covers other packages',
		],
		[release.permissions['id-token'] === undefined, 'release job can sign'],
		[release.permissions.actions === 'write', 'release job cannot start runs'],
		[
			[...identify.steps, ...steps, ...release.steps].every(
				(step) => !(step.run ?? '').includes('${{'),
			),
			'expression inside a run script',
		],
	];
	return rules.filter(([holds]) => !holds).map(([, finding]) => finding);
}

describe('release-please.yml publish job', () => {
	const find = (workflow, pattern) =>
		workflow.jobs.publish.steps.find((step) => pattern.test(`${step.uses ?? ''}${step.run ?? ''}`));

	const startOf = (workflow) =>
		workflow.jobs['release-please'].steps.find((step) => /gh workflow run/.test(step.run ?? ''));

	it('holds for the workflow in this repository', () => {
		assert.deepEqual(publishJobFindings(loadWorkflow()), []);
	});

	const planted = [
		['identification runs outside a tag', (w) => void delete w.jobs.identify.if],
		[
			'identification needs only read access',
			(w) => void (w.jobs.identify.permissions['id-token'] = 'write'),
		],
		[
			'identification needs a trusted checkout',
			(w) => void (w.jobs.identify.steps[0].with.ref = 'main'),
		],
		[
			'identification must verify ancestry before running tagged code',
			(w) => void w.jobs.identify.steps.splice(1, 1),
		],
		[
			'identification does not return the configured package',
			(w) => void (w.jobs.identify.outputs.name = '${{ github.ref }}'),
		],
		['publish does not wait for identification', (w) => void delete w.jobs.publish.needs],
		[
			'tag check does not verify the publish group',
			(w) => void delete find(w, /release-tag-check/).env.EXPECTED_PACKAGE,
		],
		['publish job runs outside a tag', (w) => void (w.jobs.publish.if = "github.ref != ''")],
		['publish job checks out another ref', (w) => void (find(w, /checkout@/).with.ref = 'main')],
		['publish job cannot see main', (w) => void delete find(w, /checkout@/).with['fetch-depth']],
		['publish job cannot sign', (w) => void delete w.jobs.publish.permissions['id-token']],
		[
			'publish or attestation can be skipped',
			(w) => void (find(w, /attest-build/).if = 'success()'),
		],
		[
			'a failed pull request update hides the released tags',
			(w) => void (startOf(w).if = "${{ steps.release.outputs.releases_created == 'true' }}"),
		],
		['publish runs start without a token', (w) => void delete startOf(w).env.GH_TOKEN],
		['publish job moves', (w) => void w.jobs.publish.steps.push({ run: 'git checkout main' })],
		['tag check missing', (w) => void delete find(w, /release-tag-check/).id],
		[
			'a failed publish step does not stop the job',
			(w) => void (find(w, /release-tag-check/)['continue-on-error'] = true),
		],
		[
			'tag check runs after install',
			(w) => void w.jobs.publish.steps.unshift({ run: 'pnpm install --frozen-lockfile' }),
		],
		[
			'release job cannot start runs',
			(w) => void delete w.jobs['release-please'].permissions.actions,
		],
		[
			'the tag is not checked again right before publishing',
			(w) =>
				void w.jobs.publish.steps.splice(
					w.jobs.publish.steps.indexOf(find(w, /pnpm.*publish/)),
					0,
					{ run: 'sleep 1' },
				),
		],
		[
			'publish is not limited to one package',
			(w) => void (find(w, /pnpm.*publish/).run = 'pnpm -r publish'),
		],
		[
			'attestation covers other packages',
			(w) => void (find(w, /attest-build/).with['subject-path'] = 'packages/*/src/**'),
		],
		[
			'release job can sign',
			(w) => void (w.jobs['release-please'].permissions['id-token'] = 'write'),
		],
		[
			'expression inside a run script',
			(w) => void w.jobs['release-please'].steps.push({ run: 'echo ${{ github.ref }}' }),
		],
	];
	for (const [finding, plant] of planted) {
		it(`refuses: ${finding}`, () => {
			const workflow = loadWorkflow();
			plant(workflow);
			assert.deepEqual(publishJobFindings(workflow), [finding]);
		});
	}
});
