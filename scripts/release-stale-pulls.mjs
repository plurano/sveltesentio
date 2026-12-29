// Closes empty release pull requests left behind when a release pull request
// merges after an overlapping release-please run already read the older tags.
// Runs at the end of the serialized release-please job on main so the merge's
// own run cleans up any empty duplicate pull request whose tag now exists.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

export const TIMEOUT_MS = 30_000;
export const PER_PAGE = 100;
export const MAX_PAGES = 10;
// A page of 100 pull requests is about 2 MB and grows with the bodies; the
// Node.js default of 1 MiB would fail the job on a busy repository.
export const MAX_OUTPUT_BYTES = 64 * 1024 * 1024;

const ZERO_SHA = '0'.repeat(40);
/** Start of the GraphQL error GitHub gives when `beforeOid` does not match. */
const REFUSED_UPDATE = 'Something went wrong while executing your query';
const DELETE_REF_MUTATION =
	'mutation($repo: ID!, $name: GitRefname!, $before: GitObjectID!, $after: GitObjectID!) { ' +
	'updateRefs(input: { repositoryId: $repo, refUpdates: ' +
	'[{ name: $name, beforeOid: $before, afterOid: $after }] }) { clientMutationId } }';

const REPO_PATTERN = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u;
const BOT_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]*(?:\[bot\])?$/u;
const HEAD_REF_PATTERN = /^release-please--branches--main--components--([a-z0-9-]+)$/u;
const TITLE_PATTERN = /^chore\(main\): release ([a-z0-9-]+) (\d+\.\d+\.\d+)$/u;

/** Runs one `gh` CLI command with a fixed deadline and returns stdout. */
export function runGh(args, timeout = TIMEOUT_MS) {
	return execFileSync('gh', args, {
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout,
		maxBuffer: MAX_OUTPUT_BYTES,
	});
}

function validRepo(repo) {
	if (typeof repo !== 'string' || !REPO_PATTERN.test(repo)) return false;
	return repo.split('/').every((part) => part !== '.' && part !== '..');
}

function validBot(releaseBot) {
	return typeof releaseBot === 'string' && BOT_PATTERN.test(releaseBot);
}

function packagesOf(config) {
	if (config === null || typeof config !== 'object') return null;
	const packages = config.packages;
	if (packages === null || typeof packages !== 'object' || Array.isArray(packages)) return null;
	return packages;
}

function targetsRepoMain(pull, repo) {
	const base = pull.base;
	if (base === null || typeof base !== 'object' || base.ref !== 'main') return false;
	return base.repo == null || base.repo.full_name === repo;
}

function hasBotAndSameHeadRepo(pull, repo, releaseBot) {
	const headRepo = pull.head === null || typeof pull.head !== 'object' ? null : pull.head.repo;
	if (headRepo === null || typeof headRepo !== 'object' || headRepo.full_name !== repo) {
		return false;
	}
	return pull.user !== null && typeof pull.user === 'object' && pull.user.login === releaseBot;
}

function isSameRepoBotPull(pull, repo, releaseBot) {
	if (pull === null || typeof pull !== 'object' || pull.state !== 'open') return false;
	return targetsRepoMain(pull, repo) && hasBotAndSameHeadRepo(pull, repo, releaseBot);
}

function hasPullRefs(pull) {
	if (!Number.isSafeInteger(pull.number) || pull.number <= 0) return false;
	return typeof pull.head.sha === 'string' && pull.head.sha !== '';
}

function parseReleaseTarget(pull, packages) {
	const headRef = typeof pull.head.ref === 'string' ? pull.head.ref : '';
	const title = typeof pull.title === 'string' ? pull.title : '';
	const refMatch = HEAD_REF_PATTERN.exec(headRef);
	const titleMatch = TITLE_PATTERN.exec(title);
	if (refMatch === null || titleMatch === null || refMatch[1] !== titleMatch[1]) return null;
	const component = refMatch[1];
	if (!Object.hasOwn(packages, `packages/${component}`)) return null;
	const version = titleMatch[2];
	return { component, version, tag: `${component}-v${version}` };
}

/**
 * Matches an open pull request on main from the release App bot in this
 * repository whose branch and title name a configured package release.
 */
export function matchReleasePull(pull, { repo, releaseBot, config }) {
	const packages = packagesOf(config);
	if (packages === null || !validRepo(repo) || !validBot(releaseBot)) return null;
	if (!isSameRepoBotPull(pull, repo, releaseBot) || !hasPullRefs(pull)) return null;
	const target = parseReleaseTarget(pull, packages);
	if (target === null) return null;
	return { number: pull.number, branch: pull.head.ref, headSha: pull.head.sha, ...target };
}

/**
 * Pure decision: returns the stale release pull target when all conditions
 * hold (same repo + bot author, configured component branch, exact release
 * title, existing tag, zero changed files), or null to leave it untouched.
 */
export function decideStalePull(pull, { repo, releaseBot, config, tagExists }) {
	const matched = matchReleasePull(pull, { repo, releaseBot, config });
	if (matched === null) return null;
	if (tagExists !== true || pull.changed_files !== 0) return null;
	return {
		...matched,
		comment: `Closing empty release pull request: tag \`${matched.tag}\` already exists.`,
	};
}

function parseJson(raw, label) {
	if (typeof raw !== 'string' || raw.trim() === '') {
		throw new Error(`Empty JSON response from ${label}`);
	}
	try {
		return JSON.parse(raw);
	} catch (error) {
		throw new Error(`Invalid JSON from ${label}`, { cause: error });
	}
}

function hasNotFoundBody(stdout) {
	if (typeof stdout !== 'string' || stdout.trim() === '') return false;
	try {
		const body = JSON.parse(stdout);
		if (body === null || typeof body !== 'object') return false;
		return String(body.status) === '404' || body.message === 'Not Found';
	} catch {
		return false;
	}
}

function isNotFound(error) {
	if (error === null || typeof error !== 'object') return false;
	if (error.code !== undefined || Boolean(error.signal)) return false;
	if (typeof error.stderr === 'string' && /\bHTTP 404\b/u.test(error.stderr)) return true;
	return hasNotFoundBody(error.stdout);
}

/**
 * Whether GitHub answered the deletion with its refusal: a response whose only
 * GraphQL error starts with this text. A timeout, a killed request, a response
 * without that error or any other GraphQL error is a failed request instead.
 */
function isRefusedUpdate(error) {
	if (error === null || typeof error !== 'object') return false;
	if (error.code !== undefined || Boolean(error.signal)) return false;
	try {
		const { errors } = JSON.parse(error.stdout);
		return errors.length === 1 && errors[0].message.startsWith(REFUSED_UPDATE);
	} catch {
		return false;
	}
}

/** Reads the target SHA of `refs/<subRef>`, returning null only on HTTP 404. */
function readRefSha(gh, repo, subRef) {
	const endpoint = `repos/${repo}/git/ref/${subRef}`;
	let stdout;
	try {
		stdout = gh(['api', endpoint]);
	} catch (error) {
		if (isNotFound(error)) return null;
		throw error;
	}
	const data = parseJson(stdout, endpoint);
	const sha = data !== null && typeof data === 'object' ? data.object?.sha : undefined;
	if (data?.ref !== `refs/${subRef}` || typeof sha !== 'string' || sha === '') {
		throw new Error(`Unexpected ref payload from ${endpoint}`);
	}
	return sha;
}

function readPull(gh, repo, number) {
	const endpoint = `repos/${repo}/pulls/${number}`;
	const pull = parseJson(gh(['api', endpoint]), endpoint);
	if (pull === null || typeof pull !== 'object' || Array.isArray(pull)) {
		throw new Error(`Expected pull request object from ${endpoint}`);
	}
	if (!Number.isSafeInteger(pull.changed_files) || pull.changed_files < 0) {
		throw new Error(`Missing changed_files from ${endpoint}`);
	}
	return pull;
}

/** GraphQL id of the repository a pull request targets. */
function repositoryIdOf(pull) {
	const id = pull.base.repo?.node_id;
	if (typeof id !== 'string' || id === '') {
		throw new Error(`Missing base repository id of pull request #${pull.number}`);
	}
	return id;
}

function assertPositiveInt(value, name) {
	if (!Number.isSafeInteger(value) || value <= 0) {
		throw new Error(`Invalid ${name}: ${String(value)}`);
	}
}

function listOpenPulls(gh, repo, { maxPages, perPage }) {
	assertPositiveInt(maxPages, 'maxPages');
	assertPositiveInt(perPage, 'perPage');
	const pulls = [];
	for (let page = 1; page <= maxPages; page += 1) {
		const endpoint = `repos/${repo}/pulls?state=open&base=main&per_page=${perPage}&page=${page}`;
		const items = parseJson(gh(['api', endpoint]), endpoint);
		if (!Array.isArray(items)) throw new Error(`Expected pull array from ${endpoint}`);
		pulls.push(...items);
		if (items.length < perPage) return pulls;
	}
	throw new Error(`Open pull requests of ${repo} reached the ${maxPages}-page bound`);
}

/** GraphQL arguments that delete a branch only while it still points at `headSha`. */
function deleteBranchArgs(repositoryId, branch, headSha) {
	const fields = {
		query: DELETE_REF_MUTATION,
		repo: repositoryId,
		name: `refs/heads/${branch}`,
		before: headSha,
		after: ZERO_SHA,
	};
	const flags = Object.entries(fields).flatMap(([name, value]) => ['-f', `${name}=${value}`]);
	return ['api', 'graphql', ...flags];
}

/**
 * Deletes the branch if it still points at the confirmed commit. GitHub checks
 * the commit and deletes in one step, so a concurrent push is never lost. Its
 * refusal does not name the reason, so the branch is read again: moved or absent
 * gives false. Every other error is rethrown, whatever the branch looks like.
 */
function deleteUnmovedBranch(gh, repo, { branch, headSha, repositoryId }) {
	try {
		gh(deleteBranchArgs(repositoryId, branch, headSha));
		return true;
	} catch (error) {
		if (!isRefusedUpdate(error)) throw error;
		if (readRefSha(gh, repo, `heads/${branch}`) === headSha) throw error;
		return false;
	}
}

/**
 * Deletes the branch first: that closes the pull request, and a push that wins
 * the race leaves both untouched. The explicit close covers a delayed one. No
 * later run sees a closed pull request, so a failure here names what is missing.
 */
function closeConfirmedPull(gh, repo, target) {
	if (!deleteUnmovedBranch(gh, repo, target)) return false;
	const { number, branch, tag, comment } = target;
	try {
		gh(['api', '--method', 'PATCH', `repos/${repo}/pulls/${number}`, '-f', 'state=closed']);
		gh(['api', `repos/${repo}/issues/${number}/comments`, '-f', `body=${comment}`]);
	} catch (error) {
		throw new Error(
			`Deleted ${branch}, but could not close pull request #${number} with a comment naming ${tag}: ${errorText(error)}`,
			{ cause: error },
		);
	}
	return true;
}

/** Whether two reads name the same commit, branch and release tag. */
function isSameTarget(a, b) {
	return a.headSha === b.headSha && a.branch === b.branch && a.tag === b.tag;
}

function processCandidatePull(gh, item, context) {
	const listed = matchReleasePull(item, context);
	if (listed === null) return null;
	const first = readPull(gh, context.repo, listed.number);
	const tagExists = readRefSha(gh, context.repo, `tags/${listed.tag}`) !== null;
	const decision = decideStalePull(first, { ...context, tagExists });
	// The tag was looked up for the listed title, so a renamed pull stays open.
	if (decision === null || !isSameTarget(decision, listed)) return null;
	// Re-read immediately before mutating so a concurrent push leaves the PR open.
	const second = readPull(gh, context.repo, decision.number);
	const confirmed = decideStalePull(second, { ...context, tagExists });
	if (confirmed === null || !isSameTarget(confirmed, decision)) return null;
	const target = { ...confirmed, repositoryId: repositoryIdOf(second) };
	return closeConfirmedPull(gh, context.repo, target) ? confirmed : null;
}

function assertContext({ repo, releaseBot, config }) {
	if (!validRepo(repo)) throw new Error(`Invalid GITHUB_REPOSITORY: ${String(repo)}`);
	if (!validBot(releaseBot)) throw new Error(`Invalid RELEASE_BOT: ${String(releaseBot)}`);
	if (packagesOf(config) === null) throw new Error('Invalid release-please-config.json');
}

function loadConfig(options) {
	if (options.config !== undefined) return options.config;
	const cwd = options.cwd ?? process.cwd();
	return JSON.parse(readFileSync(join(cwd, 'release-please-config.json'), 'utf8'));
}

function resolveRuntime(options) {
	return {
		repo: options.repo ?? process.env.GITHUB_REPOSITORY,
		releaseBot: options.releaseBot ?? process.env.RELEASE_BOT,
		gh: options.gh ?? runGh,
		log: options.log ?? console.log,
		maxPages: options.maxPages ?? MAX_PAGES,
		perPage: options.perPage ?? PER_PAGE,
	};
}

function formatClosedLine({ number, tag, branch }) {
	return `Closed stale empty release pull #${number} (${tag}) and deleted ${branch}.`;
}

/**
 * Lists open pull requests on main and closes every empty release pull request
 * whose release tag already exists.
 */
export function closeStaleReleasePulls(options = {}) {
	const runtime = resolveRuntime(options);
	const context = {
		repo: runtime.repo,
		releaseBot: runtime.releaseBot,
		config: loadConfig(options),
	};
	assertContext(context);
	const pulls = listOpenPulls(runtime.gh, runtime.repo, runtime);
	const maxPulls = runtime.maxPages * runtime.perPage;
	const closed = [];
	for (let index = 0; index < pulls.length && index < maxPulls; index += 1) {
		const outcome = processCandidatePull(runtime.gh, pulls[index], context);
		if (outcome !== null) {
			closed.push(outcome);
			runtime.log(formatClosedLine(outcome));
		}
	}
	if (closed.length === 0) {
		runtime.log('No stale empty release pull requests found.');
	}
	return closed;
}

function extraStdoutDetail(error) {
	if (error === null || typeof error !== 'object') return '';
	if (typeof error.stderr === 'string' && error.stderr.trim() !== '') return '';
	return typeof error.stdout === 'string' ? error.stdout.trim() : '';
}

function errorText(error) {
	const base = error instanceof Error ? error.message : String(error);
	const extra = extraStdoutDetail(error);
	const combined = extra === '' ? base : `${base}: ${extra}`;
	return combined.replaceAll(/\s+/gu, ' ').trim();
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
	try {
		closeStaleReleasePulls();
	} catch (error) {
		console.error(`::error::${errorText(error)}`);
		process.exitCode = 1;
	}
}
