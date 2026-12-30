// Tests the stale empty release pull cleanup: pure decision over all five
// conditions, orchestration with an injected gh runner (head movement, API
// errors, page bounds, CLI ::error:: exit), and the release-please.yml step.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { delimiter, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { parse, stringify } from 'yaml';

import {
	MAX_OUTPUT_BYTES,
	MAX_PAGES,
	PER_PAGE,
	TIMEOUT_MS,
	closeStaleReleasePulls,
	decideStalePull,
	matchReleasePull,
	runGh,
} from './release-stale-pulls.mjs';

const scriptsDir = fileURLToPath(new URL('.', import.meta.url));
const repoRoot = resolve(scriptsDir, '..');
const workflowPath = join(repoRoot, '.github', 'workflows', 'release-please.yml');
const releaseConfig = JSON.parse(
	readFileSync(join(repoRoot, 'release-please-config.json'), 'utf8'),
);

for (const name of Object.keys(process.env)) {
	if (name.startsWith('GIT_')) delete process.env[name];
}

const REPO = 'plurano/sveltesentio';
const BOT = 'plurano-release[bot]';
const I18N_BRANCH = 'release-please--branches--main--components--i18n';
const SHA_A = '1111111111111111111111111111111111111111';
const SHA_B = '2222222222222222222222222222222222222222';
const ZERO_SHA = '0'.repeat(40);
const REPO_ID = 'R_test';
const TAG_SHA = '3333333333333333333333333333333333333333';
const needsShell = { skip: process.platform === 'win32' && 'the stubs are shell scripts' };

function makePull(overrides = {}) {
	const basePull = {
		number: 612,
		state: 'open',
		title: 'chore(main): release i18n 0.6.2',
		user: { login: BOT },
		base: { ref: 'main', repo: { full_name: REPO, node_id: REPO_ID } },
		head: {
			ref: I18N_BRANCH,
			sha: SHA_A,
			repo: { full_name: REPO },
		},
		changed_files: 0,
	};
	return {
		...basePull,
		...overrides,
		user: overrides.user === undefined ? basePull.user : overrides.user,
		base: overrides.base === undefined ? basePull.base : overrides.base,
		head: overrides.head === undefined ? basePull.head : overrides.head,
	};
}

function listShape(pull) {
	const copy = { ...pull };
	delete copy.changed_files;
	return copy;
}

function httpNotFound() {
	return Object.assign(new Error('Command failed: gh api'), {
		status: 1,
		stdout: JSON.stringify({ message: 'Not Found', status: '404' }),
		stderr: 'gh: Not Found (HTTP 404)\n',
	});
}

function httpServerError(detail = 'Internal Server Error (HTTP 500)') {
	return Object.assign(new Error(`Command failed: gh api\ngh: ${detail}`), {
		status: 1,
		stdout: JSON.stringify({ message: 'Internal Server Error', status: '500' }),
		stderr: `gh: ${detail}\n`,
	});
}

/** Answers a read of one tag or branch, or returns null for any other endpoint. */
function refResponse(endpoint, refs) {
	const match = /^repos\/[^/]+\/[^/]+\/git\/ref\/(tags|heads)\/(.+)$/u.exec(endpoint);
	if (match === null) return null;
	const [, kind, name] = match;
	const sha = refs[kind][name];
	if (!sha) throw httpNotFound();
	const type = kind === 'tags' ? 'tag' : 'commit';
	return JSON.stringify({ ref: `refs/${kind}/${name}`, object: { sha, type } });
}

/** Reads one `-f name=value` field of a `gh api` call. */
function fieldOf(args, name) {
	const prefix = `${name}=`;
	return args.find((arg) => arg.startsWith(prefix))?.slice(prefix.length);
}

const isDelete = (args) => args[1] === 'graphql';
const isMutation = (args) => args.length > 2;

/** Deletes a branch as GitHub does: only from the expected commit, else a generic error. */
function deleteRef(args, branches) {
	const name = fieldOf(args, 'name').replace('refs/heads/', '');
	assert.equal(fieldOf(args, 'repo'), REPO_ID);
	assert.equal(fieldOf(args, 'after'), ZERO_SHA);
	if (branches[name] !== fieldOf(args, 'before')) {
		const detail =
			'Something went wrong while executing your query on 2026-12-29T15:21:22Z. Please include `B690` when reporting this issue.';
		throw Object.assign(new Error('Command failed: gh api graphql'), {
			status: 1,
			stdout: JSON.stringify({ errors: [{ message: detail }] }),
			stderr: `gh: ${detail}\n`,
		});
	}
	delete branches[name];
	return JSON.stringify({ data: { updateRefs: { clientMutationId: null } } });
}

/** Builds an in-memory GitHub API fake for `gh api` calls and records every call. */
function fakeGh({
	pages = [[listShape(makePull())]],
	pulls = { 612: [makePull(), makePull()] },
	tags = { 'i18n-v0.6.2': TAG_SHA },
	branches = { [I18N_BRANCH]: SHA_A },
	openReads = 0,
	restored,
	failOn,
} = {}) {
	const calls = [];
	const deleted = new Set();
	let readsAfterDelete = 0;
	/** GitHub closes the pull request of a deleted branch after `openReads` more reads. */
	const afterDelete = (pull) => {
		if (!deleted.has(pull.head.ref)) return pull;
		readsAfterDelete += 1;
		if (restored !== undefined) return restored;
		return readsAfterDelete > openReads ? { ...pull, state: 'closed' } : pull;
	};
	const pullReads = new Map();
	const gh = (args) => {
		const joined = args.join(' ');
		calls.push(args);
		if (failOn && failOn(args, calls.length)) throw httpServerError();

		if (isDelete(args)) {
			const answer = deleteRef(args, branches);
			deleted.add(fieldOf(args, 'name').replace('refs/heads/', ''));
			return answer;
		}

		const endpoint = args.find((arg) => arg.startsWith(`repos/${REPO}/`));
		if (endpoint === undefined) throw new Error(`Unexpected gh call: ${joined}`);

		const pageMatch =
			/^repos\/[^/]+\/[^/]+\/pulls\?state=open&base=main&per_page=(\d+)&page=(\d+)$/u.exec(
				endpoint,
			);
		if (pageMatch !== null) {
			const pageIndex = Number(pageMatch[2]) - 1;
			return JSON.stringify(pages[pageIndex] ?? []);
		}

		if (endpoint.endsWith('/comments')) {
			return JSON.stringify({ id: 1 });
		}

		const pullMatch = /^repos\/[^/]+\/[^/]+\/pulls\/(\d+)$/u.exec(endpoint);
		if (pullMatch !== null) {
			const number = Number(pullMatch[1]);
			const queue = pulls[number];
			if (!queue || queue.length === 0) throw httpNotFound();
			const count = pullReads.get(number) ?? 0;
			pullReads.set(number, count + 1);
			return JSON.stringify(afterDelete(queue[Math.min(count, queue.length - 1)]));
		}

		const ref = refResponse(endpoint, { tags, heads: branches });
		if (ref !== null) return ref;

		throw new Error(`Unhandled gh endpoint: ${joined}`);
	};
	return { gh, calls };
}

describe('decideStalePull', () => {
	const context = { repo: REPO, releaseBot: BOT, config: releaseConfig, tagExists: true };

	it('positive: accepts the overlapping empty i18n 0.6.2 release pull', () => {
		const decision = decideStalePull(makePull(), context);
		assert.deepEqual(decision, {
			number: 612,
			branch: I18N_BRANCH,
			headSha: SHA_A,
			component: 'i18n',
			version: '0.6.2',
			tag: 'i18n-v0.6.2',
			comment: 'Closing empty release pull request: tag `i18n-v0.6.2` already exists.',
		});
	});

	it('positive: accepts a hyphenated package name in release-please-config.json', () => {
		const pull = makePull({
			title: 'chore(main): release ipc-sockmap 0.4.3',
			head: {
				ref: 'release-please--branches--main--components--ipc-sockmap',
				sha: SHA_A,
				repo: { full_name: REPO },
			},
		});
		const decision = decideStalePull(pull, context);
		assert.equal(decision?.component, 'ipc-sockmap');
		assert.equal(decision?.tag, 'ipc-sockmap-v0.4.3');
	});

	it('negative: refuses a pull whose head repository is a fork or deleted', () => {
		const fork = makePull({
			head: { ref: I18N_BRANCH, sha: SHA_A, repo: { full_name: 'fork/sveltesentio' } },
		});
		const deletedFork = makePull({
			head: { ref: I18N_BRANCH, sha: SHA_A, repo: null },
		});
		assert.equal(decideStalePull(fork, context), null);
		assert.equal(decideStalePull(deletedFork, context), null);
	});

	it('negative: refuses a pull whose author is not RELEASE_BOT exact match', () => {
		for (const login of ['renovate[bot]', 'plurano-release', 'Plurano-Release[bot]', '']) {
			assert.equal(decideStalePull(makePull({ user: { login } }), context), null, login);
		}
		assert.equal(decideStalePull(makePull(), { ...context, releaseBot: '[bot]' }), null);
	});

	it('negative: refuses a head ref outside release-please--branches--main--components--<component>', () => {
		for (const ref of [
			'feat/i18n',
			'release-please--branches--main',
			'release-please--branches--next--components--i18n',
			'release-please--branches--main--components--i18n/extra',
		]) {
			const pull = makePull({ head: { ref, sha: SHA_A, repo: { full_name: REPO } } });
			assert.equal(decideStalePull(pull, context), null, ref);
		}
	});

	it('negative: refuses a component absent from release-please-config.json', () => {
		for (const component of ['unknown', 'constructor']) {
			const pull = makePull({
				title: `chore(main): release ${component} 0.6.2`,
				head: {
					ref: `release-please--branches--main--components--${component}`,
					sha: SHA_A,
					repo: { full_name: REPO },
				},
			});
			assert.equal(decideStalePull(pull, context), null, component);
		}
	});

	it('negative: refuses a title that is not exactly chore(main): release <component> <x.y.z>', () => {
		for (const title of [
			'chore(main): release ui 0.6.2',
			'chore(main): release i18n v0.6.2',
			'chore(main): release i18n 0.6.2-rc.0',
			'chore(main): release i18n 0.6.2 ',
			'chore: release i18n 0.6.2',
			'chore(main): release @sveltesentio/i18n 0.6.2',
		]) {
			assert.equal(decideStalePull(makePull({ title }), context), null, title);
		}
	});

	it('negative: refuses when tag <component>-v<x.y.z> does not exist', () => {
		assert.equal(decideStalePull(makePull(), { ...context, tagExists: false }), null);
	});

	it('negative: refuses when changed_files is not strictly 0', () => {
		for (const changedFiles of [1, 3, undefined, null, '0']) {
			assert.equal(
				decideStalePull(makePull({ changed_files: changedFiles }), context),
				null,
				String(changedFiles),
			);
		}
	});

	it('negative: refuses a closed pull or a pull targeting another base branch', () => {
		assert.equal(decideStalePull(makePull({ state: 'closed' }), context), null);
		assert.equal(
			decideStalePull(makePull({ base: { ref: 'next', repo: { full_name: REPO } } }), context),
			null,
		);
		assert.equal(matchReleasePull(null, context), null);
	});
});

describe('closeStaleReleasePulls', () => {
	function runWith(options = {}) {
		const lines = [];
		const fake = fakeGh(options.fake);
		const closed = closeStaleReleasePulls({
			cwd: repoRoot,
			repo: REPO,
			releaseBot: BOT,
			config: releaseConfig,
			gh: fake.gh,
			log: (line) => lines.push(line),
			...options.params,
		});
		return { closed, lines, calls: fake.calls };
	}

	it('positive: deletes the branch, closes the empty i18n pull and comments naming the tag, in order', () => {
		const { closed, lines, calls } = runWith();
		assert.equal(closed.length, 1);
		assert.equal(closed[0].tag, 'i18n-v0.6.2');
		assert.deepEqual(lines, [
			`Closed stale empty release pull #612 (i18n-v0.6.2) and deleted ${I18N_BRANCH}.`,
		]);
		const deletion = calls[4];
		assert.equal(isDelete(deletion), true);
		assert.match(
			fieldOf(deletion, 'query'),
			/updateRefs\(.*beforeOid: \$before, afterOid: \$after/u,
		);
		assert.equal(fieldOf(deletion, 'name'), `refs/heads/${I18N_BRANCH}`);
		assert.equal(fieldOf(deletion, 'before'), SHA_A);
		assert.deepEqual(calls, [
			['api', `repos/${REPO}/pulls?state=open&base=main&per_page=100&page=1`],
			['api', `repos/${REPO}/pulls/612`],
			['api', `repos/${REPO}/git/ref/tags/i18n-v0.6.2`],
			['api', `repos/${REPO}/pulls/612`],
			deletion,
			['api', `repos/${REPO}/pulls/612`],
			[
				'api',
				`repos/${REPO}/issues/612/comments`,
				'-f',
				'body=Closing empty release pull request: tag `i18n-v0.6.2` already exists.',
			],
		]);
		const commentArg = calls[6][3];
		assert.equal(commentArg.includes('\n'), false);
		assert.match(commentArg, /i18n-v0\.6\.2/u);
	});

	it('negative: leaves a fork head repository untouched and prints one line', () => {
		const pull = makePull({
			head: { ref: I18N_BRANCH, sha: SHA_A, repo: { full_name: 'fork/sveltesentio' } },
		});
		const { closed, lines, calls } = runWith({
			fake: { pages: [[listShape(pull)]], pulls: { 612: [pull] } },
		});
		assert.deepEqual(closed, []);
		assert.deepEqual(lines, ['No stale empty release pull requests found.']);
		assert.equal(calls.length, 1);
	});

	it('negative: leaves a pull by another author untouched', () => {
		const pull = makePull({ user: { login: 'renovate[bot]' } });
		const { closed, lines, calls } = runWith({
			fake: { pages: [[listShape(pull)]], pulls: { 612: [pull] } },
		});
		assert.deepEqual(closed, []);
		assert.deepEqual(lines, ['No stale empty release pull requests found.']);
		assert.equal(calls.length, 1);
	});

	it('negative: leaves a non-component head ref untouched', () => {
		const pull = makePull({
			head: { ref: 'feat/i18n-update', sha: SHA_A, repo: { full_name: REPO } },
		});
		const { closed, calls } = runWith({
			fake: { pages: [[listShape(pull)]], pulls: { 612: [pull] } },
		});
		assert.deepEqual(closed, []);
		assert.equal(calls.length, 1);
	});

	it('negative: leaves an unconfigured package component untouched', () => {
		const pull = makePull({
			title: 'chore(main): release unconfigured 0.1.0',
			head: {
				ref: 'release-please--branches--main--components--unconfigured',
				sha: SHA_A,
				repo: { full_name: REPO },
			},
		});
		const { closed, calls } = runWith({
			fake: { pages: [[listShape(pull)]], pulls: { 612: [pull] } },
		});
		assert.deepEqual(closed, []);
		assert.equal(calls.length, 1);
	});

	it('negative: leaves a pull with a non-matching title untouched', () => {
		const pull = makePull({ title: 'chore(main): release ui 0.6.2' });
		const { closed, calls } = runWith({
			fake: { pages: [[listShape(pull)]], pulls: { 612: [pull] } },
		});
		assert.deepEqual(closed, []);
		assert.equal(calls.length, 1);
	});

	it('negative: leaves an empty pull untouched when the tag does not exist yet', () => {
		const { closed, lines, calls } = runWith({
			fake: { tags: {} },
		});
		assert.deepEqual(closed, []);
		assert.deepEqual(lines, ['No stale empty release pull requests found.']);
		assert.equal(calls.some(isMutation), false);
	});

	it('negative: leaves a pull untouched when single-pull changed_files is non-zero', () => {
		const nonEmpty = makePull({ changed_files: 2 });
		const { closed, lines, calls } = runWith({
			fake: { pulls: { 612: [nonEmpty] } },
		});
		assert.deepEqual(closed, []);
		assert.deepEqual(lines, ['No stale empty release pull requests found.']);
		assert.equal(calls.some(isMutation), false);
	});

	it('head moved: leaves the pull untouched when head sha changes between the pull reads', () => {
		const moved = makePull({ head: { ref: I18N_BRANCH, sha: SHA_B, repo: { full_name: REPO } } });
		const { closed, lines, calls } = runWith({
			fake: { pulls: { 612: [makePull(), moved] } },
		});
		assert.deepEqual(closed, []);
		assert.deepEqual(lines, ['No stale empty release pull requests found.']);
		assert.equal(calls.some(isMutation), false);
	});

	it('head moved: leaves the pull untouched when head sha moved after listing', () => {
		const moved = makePull({ head: { ref: I18N_BRANCH, sha: SHA_B, repo: { full_name: REPO } } });
		const { closed, calls } = runWith({
			fake: { pulls: { 612: [moved, moved] } },
		});
		assert.deepEqual(closed, []);
		assert.equal(calls.some(isMutation), false);
	});

	for (const [when, reads] of [
		['after listing', ['0.6.3', '0.6.3']],
		['between the pull reads', ['0.6.2', '0.6.3']],
	]) {
		it(`title changed ${when}: leaves the pull untouched although the old tag exists`, () => {
			const pulls = reads.map((version) =>
				makePull({ title: `chore(main): release i18n ${version}` }),
			);
			const { closed, calls } = runWith({ fake: { pulls: { 612: pulls } } });
			assert.deepEqual(closed, []);
			assert.equal(calls.some(isMutation), false);
		});
	}

	const graphqlError = (message) =>
		Object.assign(new Error(`Command failed: gh api graphql\ngh: ${message}`), {
			status: 1,
			stdout: JSON.stringify({ errors: [{ message }] }),
			stderr: `gh: ${message}\n`,
		});
	// GitHub gives this text for a wrong expected commit and for its own timeouts.
	const general = 'Something went wrong while executing your query on 2026-12-29.';
	const failures = [
		['the general error text', graphqlError(general), /Something went wrong/u],
		['HTTP 500', httpServerError(), /HTTP 500/u],
		['timeout', Object.assign(new Error('gh ETIMEDOUT'), { code: 'ETIMEDOUT' }), /ETIMEDOUT/u],
		['rate limit', graphqlError('API rate limit exceeded'), /rate limit exceeded/u],
	];
	for (const [state, branches] of [
		['moved', { [I18N_BRANCH]: SHA_B }],
		['absent', {}],
		['unmoved', { [I18N_BRANCH]: SHA_A }],
	]) {
		for (const [name, failure, pattern] of failures) {
			it(`deletion fails with ${name} and the branch ${state}: the job fails and says where`, () => {
				const fake = fakeGh({ branches: { ...branches } });
				const lines = [];
				const gh = (args) => {
					if (isDelete(args)) throw failure;
					return fake.gh(args);
				};
				const log = (line) => lines.push(line);
				const options = { repo: REPO, releaseBot: BOT, config: releaseConfig, log };
				assert.throws(
					() => closeStaleReleasePulls({ ...options, gh }),
					(error) => {
						for (const part of ['confirm the deletion', I18N_BRANCH, '#612', 'i18n-v0.6.2']) {
							assert.ok(error.message.includes(part), part);
						}
						assert.match(error.message, pattern);
						assert.equal(error.cause, failure);
						return true;
					},
				);
				assert.deepEqual(lines, []);
				assert.equal(fake.calls.some(isMutation), false);
			});
		}
	}

	for (const [state, branches] of [
		['moved to a new commit', { [I18N_BRANCH]: SHA_B }],
		['is already gone', {}],
	]) {
		it(`branch ${state} before the deletion: fails and neither closes nor comments`, () => {
			const fake = fakeGh({ branches: { ...branches } });
			const options = { repo: REPO, releaseBot: BOT, config: releaseConfig, log: () => {} };
			assert.throws(
				() => closeStaleReleasePulls({ ...options, gh: fake.gh }),
				/Could not confirm the deletion/u,
			);
			assert.deepEqual(fake.calls.filter(isMutation).map(isDelete), [true]);
		});
	}

	const closeOptions = { repo: REPO, releaseBot: BOT, config: releaseConfig, log: () => {} };

	it('GitHub closes the pull late: waits, then comments once', () => {
		const pauses = [];
		const fake = fakeGh({ openReads: 5 });
		const pause = (ms) => pauses.push(ms);
		const closed = closeStaleReleasePulls({ ...closeOptions, gh: fake.gh, pause });
		assert.deepEqual(
			closed.map(({ number }) => number),
			[612],
		);
		assert.deepEqual(pauses, Array(5).fill(5000));
		assert.equal(fake.calls.filter(isMutation).length, 2);
	});

	for (const [name, setup] of [
		['GitHub never closes the pull', { openReads: Infinity }],
		[
			'the pull is restored with a new commit after the deletion',
			{
				restored: makePull({
					changed_files: 1,
					head: { ref: I18N_BRANCH, sha: SHA_B, repo: { full_name: REPO } },
				}),
			},
		],
	]) {
		it(`${name}: fails without a close request or a comment`, () => {
			const pauses = [];
			const fake = fakeGh(setup);
			const pause = (ms) => pauses.push(ms);
			assert.throws(
				() => closeStaleReleasePulls({ ...closeOptions, gh: fake.gh, pause }),
				(error) => {
					for (const part of [I18N_BRANCH, '#612', 'i18n-v0.6.2', 'still open']) {
						assert.ok(error.message.includes(part), part);
					}
					return true;
				},
			);
			assert.deepEqual(pauses, Array(5).fill(5000));
			assert.deepEqual(fake.calls.filter(isMutation).map(isDelete), [true]);
		});
	}

	let deleted = false;
	for (const [step, failOn, mutations] of [
		[
			'the state read',
			(args) => {
				const fails = deleted;
				deleted = isDelete(args);
				return fails;
			},
			1,
		],
		['the comment', (args) => args.some((arg) => arg.endsWith('/comments')), 2],
	]) {
		it(`${step} fails after the deletion: the error names the branch, pull and tag`, () => {
			const fake = fakeGh({ failOn });
			const options = { repo: REPO, releaseBot: BOT, config: releaseConfig, log: () => {} };
			assert.throws(
				() => closeStaleReleasePulls({ ...options, gh: fake.gh }),
				(error) => {
					for (const part of [I18N_BRANCH, '#612', 'i18n-v0.6.2', 'HTTP 500']) {
						assert.ok(error.message.includes(part), part);
					}
					assert.match(error.cause.message, /HTTP 500/u);
					return true;
				},
			);
			assert.equal(fake.calls.filter(isMutation).length, mutations);
		});
	}

	for (const [name, failing] of [
		['first', 1],
		['confirming', 2],
	]) {
		it(`the ${name} read of the pull fails: the job fails before any change`, () => {
			let reads = 0;
			const fake = fakeGh({
				failOn: (args) => {
					if (!args.some((arg) => arg.endsWith('/pulls/612'))) return false;
					reads += 1;
					return reads === failing;
				},
			});
			assert.throws(() => closeStaleReleasePulls({ ...closeOptions, gh: fake.gh }), /HTTP 500/u);
			assert.equal(reads, failing);
			assert.equal(fake.calls.some(isMutation), false);
		});
	}

	it('missing repository id: fails before any change', () => {
		const pull = makePull({ base: { ref: 'main' } });
		assert.throws(
			() => runWith({ fake: { pulls: { 612: [pull, pull] } } }),
			/Missing base repository id of pull request #612/u,
		);
	});

	it('API error: fails immediately and closes nothing further', () => {
		const uiBranch = 'release-please--branches--main--components--ui';
		const second = makePull({
			number: 613,
			title: 'chore(main): release ui 0.10.2',
			head: { ref: uiBranch, sha: SHA_A, repo: { full_name: REPO } },
		});
		const fake = fakeGh({
			pages: [[listShape(makePull()), listShape(second)]],
			pulls: { 612: [makePull(), makePull()], 613: [second, second] },
			tags: { 'i18n-v0.6.2': TAG_SHA, 'ui-v0.10.2': TAG_SHA },
			branches: { [I18N_BRANCH]: SHA_A, [uiBranch]: SHA_A },
			failOn: (args) => args.some((arg) => arg.endsWith('tags/i18n-v0.6.2')),
		});
		assert.throws(
			() =>
				closeStaleReleasePulls({
					cwd: repoRoot,
					repo: REPO,
					releaseBot: BOT,
					config: releaseConfig,
					gh: fake.gh,
					log: () => {},
				}),
			/HTTP 500/u,
		);
		assert.equal(
			fake.calls.some((args) => args.some((arg) => arg.includes('/613'))),
			false,
		);
		assert.equal(fake.calls.some(isMutation), false);
	});

	it('page bound: fails when open pull requests reach maxPages and closes nothing', () => {
		const second = makePull({ number: 613 });
		const fake = fakeGh({
			pages: [[listShape(makePull())], [listShape(second)]],
		});
		assert.throws(
			() =>
				closeStaleReleasePulls({
					cwd: repoRoot,
					repo: REPO,
					releaseBot: BOT,
					config: releaseConfig,
					gh: fake.gh,
					log: () => {},
					maxPages: 2,
					perPage: 1,
				}),
			/reached the 2-page bound/u,
		);
		assert.equal(fake.calls.some(isMutation), false);
	});

	it('page bound: succeeds across pages when the final page has fewer than perPage pulls', () => {
		const { closed, lines } = runWith({
			fake: { pages: [[listShape(makePull())], []] },
			params: { maxPages: 2, perPage: 1 },
		});
		assert.equal(closed.length, 1);
		assert.equal(lines.length, 1);
	});

	it('CLI: runs gh via execFileSync and exits 1 with ::error:: on API error', needsShell, () => {
		const bin = mkdtempSync(join(tmpdir(), 'release-stale-gh-'));
		try {
			const script = join(scriptsDir, 'release-stale-pulls.mjs');
			const stub = [
				'#!/bin/sh',
				'if [ "$FAIL_GH" = "1" ]; then',
				'  echo "gh: Bad Gateway (HTTP 502)" >&2',
				'  exit 1',
				'fi',
				'echo "[]"',
			].join('\n');
			writeFileSync(join(bin, 'gh'), `${stub}\n`, 'utf8');
			chmodSync(join(bin, 'gh'), 0o755);
			const baseEnv = {
				...process.env,
				PATH: `${bin}${delimiter}${process.env.PATH}`,
				GITHUB_REPOSITORY: REPO,
				RELEASE_BOT: BOT,
			};

			const ok = spawnSync(process.execPath, [script], {
				cwd: repoRoot,
				encoding: 'utf8',
				timeout: 30_000,
				env: baseEnv,
			});
			assert.equal(ok.status, 0, ok.stderr);
			assert.equal(ok.stdout.trim(), 'No stale empty release pull requests found.');

			const failed = spawnSync(process.execPath, [script], {
				cwd: repoRoot,
				encoding: 'utf8',
				timeout: 30_000,
				env: { ...baseEnv, FAIL_GH: '1' },
			});
			assert.equal(failed.status, 1);
			assert.match(failed.stderr, /^::error::.*HTTP 502/u);
		} finally {
			rmSync(bin, { recursive: true, force: true });
		}
	});

	it('runGh: reads a page larger than the 1 MiB default of Node.js', needsShell, () => {
		const bin = mkdtempSync(join(tmpdir(), 'release-stale-large-'));
		const previousPath = process.env.PATH;
		const size = 3 * 1024 * 1024;
		try {
			writeFileSync(join(bin, 'gh'), `#!/bin/sh\nhead -c ${size} /dev/zero\n`, 'utf8');
			chmodSync(join(bin, 'gh'), 0o755);
			process.env.PATH = `${bin}${delimiter}${previousPath}`;
			assert.equal(runGh(['api', `repos/${REPO}/pulls`]).length, size);
			assert.equal(MAX_OUTPUT_BYTES > size, true);
		} finally {
			process.env.PATH = previousPath;
			rmSync(bin, { recursive: true, force: true });
		}
	});

	it('runGh: enforces a per-call timeout and exports positive bounds', needsShell, () => {
		assert.equal(TIMEOUT_MS > 0 && PER_PAGE > 0 && MAX_PAGES > 0, true);
		const bin = mkdtempSync(join(tmpdir(), 'release-stale-timeout-'));
		const previousPath = process.env.PATH;
		try {
			writeFileSync(join(bin, 'gh'), '#!/bin/sh\nsleep 2\n', 'utf8');
			chmodSync(join(bin, 'gh'), 0o755);
			process.env.PATH = `${bin}${delimiter}${previousPath}`;
			assert.throws(
				() => runGh(['api', `repos/${REPO}/pulls`], 50),
				(error) => error?.code === 'ETIMEDOUT',
			);
		} finally {
			process.env.PATH = previousPath;
			rmSync(bin, { recursive: true, force: true });
		}
	});
});

/** Find the only step of a job that satisfies the test, with its position; -1 if not exactly one. */
function onlyStep(steps, matches) {
	const at = steps.flatMap((step, index) => (matches(step) ? [index] : []));
	return at.length === 1 ? at[0] : -1;
}

/** Whether a step runs this action. */
const runsAction = (action) => (step) => String(step.uses ?? '').startsWith(`${action}@`);

/**
 * Whether each step runs after a failed release action, only when the step
 * before it in the chain (the token first) succeeded, and hides no failure.
 */
function runAfterFailure(steps) {
	const needs = ['app-token', ...steps.map((step) => step?.id)];
	return steps.every(
		(step, index) =>
			needs[index] !== undefined &&
			step?.if === `\${{ !cancelled() && steps.${needs[index]}.outcome == 'success' }}` &&
			!Object.hasOwn(step, 'continue-on-error'),
	);
}

/** Every reason the stale-pulls cleanup in release-please.yml breaks its contract. */
function stalePullsWorkflowFindings(source) {
	const job = parse(source).jobs['release-please'];
	const releaseAt = onlyStep(job.steps, runsAction('googleapis/release-please-action'));
	const checkoutAt = onlyStep(job.steps, runsAction('actions/checkout'));
	const nodeAt = onlyStep(job.steps, runsAction('actions/setup-node'));
	const staleAt = onlyStep(job.steps, (s) => s.run === 'node scripts/release-stale-pulls.mjs');
	const [checkout, node, stale] = [checkoutAt, nodeAt, staleAt].map((at) => job.steps[at]);
	const rules = [
		[
			job.if === "${{ github.event_name == 'push' && github.ref == 'refs/heads/main' }}",
			'job runs outside pushes to main',
		],
		[
			job.concurrency?.group === 'release-please' &&
				job.concurrency['cancel-in-progress'] === false,
			'job runs are not serialized',
		],
		[staleAt >= 0 && staleAt === job.steps.length - 1, 'cleanup missing or not last'],
		[releaseAt >= 0 && checkoutAt > releaseAt, 'checkout missing or before the release action'],
		[nodeAt > checkoutAt && nodeAt < staleAt, 'Node.js is not set up between them'],
		[
			checkout?.with?.ref === 'main' && checkout.with['persist-credentials'] === false,
			'checkout is not main without credentials',
		],
		[runAfterFailure([checkout, node, stale]), 'cleanup skips or hides a failure'],
		[
			stale?.env?.GH_TOKEN === '${{ steps.app-token.outputs.token }}' &&
				stale.env.RELEASE_BOT === '${{ steps.app-token.outputs.app-slug }}[bot]',
			'cleanup does not act as the release App',
		],
		[job.steps.every((step) => !(step.run ?? '').includes('${{')), 'expression inside a script'],
	];
	return rules.filter(([holds]) => !holds).map(([, finding]) => finding);
}

describe('release-please.yml stale release pulls step', () => {
	const source = readFileSync(workflowPath, 'utf8');
	const cleanup = '      - name: Close stale empty release pull requests\n';

	/** Break the release-please job of the workflow and return the changed source. */
	function plant(change) {
		const doc = parse(source);
		const job = doc.jobs['release-please'];
		change(job.steps, (action) => job.steps.find(runsAction(action)), job);
		return stringify(doc);
	}

	it('positive: holds for the workflow in this repository', () => {
		assert.ok(source.includes(cleanup));
		assert.deepEqual(stalePullsWorkflowFindings(source), []);
		assert.deepEqual(stalePullsWorkflowFindings(plant(() => {})), []);
	});

	const planted = [
		['job runs outside pushes to main', (_steps, _find, job) => delete job.if],
		['job runs are not serialized', (_steps, _find, job) => delete job.concurrency],
		[
			'job runs are not serialized',
			(_steps, _find, job) => {
				job.concurrency['cancel-in-progress'] = true;
			},
		],
		['cleanup missing or not last', (steps) => steps.pop()],
		['cleanup missing or not last', (steps) => steps.push({ run: 'echo after' })],
		[
			'checkout missing or before the release action',
			(steps) => {
				const at = steps.findIndex(runsAction('actions/checkout'));
				steps.unshift(...steps.splice(at, 1));
			},
		],
		[
			'Node.js is not set up between them',
			(steps) => {
				steps.splice(steps.findIndex(runsAction('actions/setup-node')), 1);
			},
		],
		[
			'checkout is not main without credentials',
			(_, find) => {
				delete find('actions/checkout').with.ref;
			},
		],
		[
			'checkout is not main without credentials',
			(_, find) => {
				find('actions/checkout').with['persist-credentials'] = true;
			},
		],
		['cleanup skips or hides a failure', (steps) => delete steps.at(-1).if],
		['cleanup skips or hides a failure', (_, find) => delete find('actions/checkout').if],
		['cleanup skips or hides a failure', (_, find) => delete find('actions/setup-node').if],
		['cleanup skips or hides a failure', (_, find) => delete find('actions/checkout').id],
		['cleanup skips or hides a failure', (_, find) => delete find('actions/setup-node').id],
		[
			'cleanup skips or hides a failure',
			(steps) => {
				steps.at(-1).if = "${{ !cancelled() && steps.app-token.outcome == 'success' }}";
			},
		],
		[
			'cleanup skips or hides a failure',
			(steps) => {
				steps.at(-1)['continue-on-error'] = true;
			},
		],
		[
			'cleanup does not act as the release App',
			(steps) => {
				steps.at(-1).env.GH_TOKEN = '${{ github.token }}';
			},
		],
		['cleanup does not act as the release App', (steps) => delete steps.at(-1).env.RELEASE_BOT],
		[
			'expression inside a script',
			(steps) => {
				steps.splice(1, 0, { run: 'echo "${{ github.head_ref }}"' });
			},
		],
	];

	for (const [index, [finding, change]] of planted.entries()) {
		it(`negative: planted defect ${index + 1}: ${finding}`, () => {
			assert.ok(stalePullsWorkflowFindings(plant(change)).includes(finding));
		});
	}
});
