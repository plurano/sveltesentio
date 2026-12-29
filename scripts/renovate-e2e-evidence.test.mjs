// The release gate fails a release pull request while a `fix` or `feat` commit has no
// end-to-end evidence. Renovate cannot add a test, so renovate.json writes an `E2E-Test:`
// trailer into updates of packages the Playwright suites load. These tests hold the trailer
// to a declared id, to minor, patch and digest updates, to a group without other updates and to
// packages that a workspace with a suite depends on. They cannot see whether a suite loads
// such a package; the review of renovate.json decides that.
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { describe, it } from 'node:test';
import { parse } from 'yaml';

const IO_TIMEOUT_MS = 10_000;
const TRAILER = /^E2E-Test: (.*)$/;
const ROOT = new URL('../', import.meta.url);
// The End-to-end job runs in this image, which no package.json names.
const SUITE_IMAGE = 'mcr.microsoft.com/playwright';

function readRoot(file) {
	return readFile(new URL(file, ROOT), {
		encoding: 'utf8',
		signal: AbortSignal.timeout(IO_TIMEOUT_MS),
	});
}

/** Dependency names of a workspace package, or none when it has no end-to-end suite. */
function suiteDependencies(manifest) {
	if (!manifest.scripts?.['test:e2e']) return [];
	return Object.keys({ ...manifest.dependencies, ...manifest.devDependencies });
}

async function readSuiteDependencies() {
	const names = new Set([SUITE_IMAGE]);
	for (const parent of ['packages', 'apps']) {
		for (const entry of await readdir(new URL(parent, ROOT))) {
			const text = await readRoot(`${parent}/${entry}/package.json`).catch((error) => {
				if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return '{}';
				throw error;
			});
			for (const name of suiteDependencies(JSON.parse(text))) names.add(name);
		}
	}
	// @playwright/test pins playwright to its own version, so the suites run both.
	if (names.has('@playwright/test')) names.add('playwright');
	return names;
}

const evidenceIds = (rule) =>
	(rule.commitTrailers ?? []).flatMap((trailer) => TRAILER.exec(trailer)?.[1] ?? []);

// A digest update rebuilds the Playwright image under the same version.
const COVERED = new Set(['minor', 'patch', 'digest']);

// Proof that a rule reaches no covered update. Renovate matches update types as patterns
// too, and a patch update may also match `bump`, so only these names count.
const UNCOVERED = new Set(['major', 'pin', 'pinDigest', 'lockFileMaintenance', 'replacement']);

// Settings read here, or known to leave the branch of an update alone. Many others can
// regroup updates (extends, groupSlug, branchTopic, minor, npm), so a new one is refused
// until someone adds it.
const RULE_SETTINGS = new Set([
	'allowedVersions',
	'commitTrailers',
	'description',
	'enabled',
	'groupName',
	// Delays an update; the branch it goes to stays the same.
	'minimumReleaseAge',
	'minimumReleaseAgeBehaviour',
	'semanticCommitType',
]);
const CONFIG_SETTINGS = new Set([
	'$schema',
	'customManagers',
	'extends',
	'internalChecksFilter',
	'lockFileMaintenance',
	'packageRules',
	'postUpdateOptions',
	'rebaseWhen',
	'vulnerabilityAlerts',
]);
const NESTED_SETTINGS = {
	lockFileMaintenance: new Set(['enabled', 'groupName', 'schedule']),
	vulnerabilityAlerts: new Set([
		'commitTrailers',
		'groupName',
		'labels',
		'minimumReleaseAge',
		'schedule',
		'vulnerabilityFixStrategy',
	]),
};
// Presets read for this check. The family preset groups updates too, by groupName and a
// groupSlug made from it. The package rules here replace that name, because Renovate applies
// them after those of a preset.
const PRESETS = new Set(['github>plurano/horistes', 'helpers:pinGitHubActionDigests']);

// Renovate reads any other selector as a glob, a /regex/ or a !negation. Those may match
// any package here, so they never count as proof. It compares names without case.
const isLiteral = (name) => /^[@\w][\w./-]*$/.test(name);
const lists = (names, name) => names.some((own) => own.toLowerCase() === name.toLowerCase());

/** True when `other` can match only packages that `names` lists. */
const within = (other, names) =>
	other.matchDepNames?.every((name) => isLiteral(name) && lists(names, name)) ?? false;

/** True when `other` can match none of the packages that `names` lists, or no covered update. */
const apart = (other, names) =>
	other.matchDepNames?.every((name) => isLiteral(name) && !lists(names, name)) ||
	other.matchUpdateTypes?.every((type) => UNCOVERED.has(type)) ||
	false;

/** Branch part of a group name, or none for a template or a sign Renovate spells out. */
const groupBranch = (name) =>
	/^[\w ().-]+$/.test(name)
		? name
				.toLowerCase()
				.match(/[a-z\d]+/g)
				?.join('-')
		: undefined;

/** True when both rules can put updates on one branch. */
function sharesGroup(other, rule) {
	if (!other.groupName) return false;
	const branch = groupBranch(other.groupName);
	return branch === undefined || branch === groupBranch(rule.groupName);
}

/**
 * Renovate takes the trailers of a group from one of its updates, so a group with evidence
 * holds only packages of that rule, and no later rule moves those packages elsewhere. Its
 * own name must be plain text: the branch of a template can be that of any other group.
 */
function mixesGroups(packageRules, rule) {
	const names = rule.matchDepNames ?? [];
	const later = packageRules.slice(packageRules.indexOf(rule) + 1);
	return (
		groupBranch(rule.groupName ?? '') === undefined ||
		packageRules.some((other) => sharesGroup(other, rule) && !within(other, names)) ||
		later.some(
			(other) => 'groupName' in other && other.groupName !== rule.groupName && !apart(other, names),
		)
	);
}

/** Settings of `object` that this check does not know. */
const unknownSettings = (object, known) =>
	Object.keys(object)
		.filter((key) => !known.has(key) && !key.startsWith('match'))
		.map((key) => `unchecked setting ${key}`);

/** Lists settings outside the package rules that are unknown or can regroup covered updates. */
function settingProblems(config, rules) {
	const { extends: presets = [], lockFileMaintenance = {}, vulnerabilityAlerts = {} } = config;
	const regroups =
		vulnerabilityAlerts.groupName || rules.some((rule) => sharesGroup(lockFileMaintenance, rule));
	return [
		...unknownSettings(config, CONFIG_SETTINGS),
		...unknownSettings(lockFileMaintenance, NESTED_SETTINGS.lockFileMaintenance),
		...unknownSettings(vulnerabilityAlerts, NESTED_SETTINGS.vulnerabilityAlerts),
		...presets.filter((name) => !PRESETS.has(name)).map((name) => `unchecked preset ${name}`),
		...(regroups ? ['a group with other updates'] : []),
	];
}

function ruleProblems(packageRules, rule, declared, dependencies) {
	const names = rule.matchDepNames ?? [];
	const types = rule.matchUpdateTypes ?? [];
	return [
		...evidenceIds(rule)
			.filter((id) => !declared.includes(id))
			.map((id) => `undeclared id ${id}`),
		...(names.length === 0 ? ['no package names'] : []),
		...names
			.filter((name) => !dependencies.has(name))
			.map((name) => `no workspace with a suite depends on ${name}`),
		...(types.length > 0 && types.every((type) => COVERED.has(type))
			? []
			: ['an uncovered update type']),
		...(mixesGroups(packageRules, rule) ? ['a group with other updates'] : []),
	];
}

/** Lists what is wrong with the `E2E-Test:` trailers of a Renovate configuration. */
function findProblems(config, declared, dependencies) {
	const rules = config.packageRules.filter((rule) => evidenceIds(rule).length > 0);
	const inRules = rules.flatMap(evidenceIds).length;
	const everywhere = JSON.stringify(config).split('E2E-Test:').length - 1;
	return [
		...(everywhere === inRules ? [] : ['a trailer outside the package rules']),
		...settingProblems(config, rules),
		...config.packageRules.flatMap((rule) => unknownSettings(rule, RULE_SETTINGS)),
		...rules.flatMap((rule) => ruleProblems(config.packageRules, rule, declared, dependencies)),
	];
}

const rule = {
	matchDepNames: ['loaded'],
	matchUpdateTypes: ['minor', 'patch'],
	groupName: 'own',
	commitTrailers: ['E2E-Test: known'],
};
const known = new Set(['loaded']);

describe('end-to-end evidence of Renovate commits', () => {
	it('follows the rules in this repository', async () => {
		const config = JSON.parse(await readRoot('renovate.json'));
		const { tests } = parse(await readRoot('.standards.yaml')).release.e2e;
		assert.ok(config.packageRules.some((candidate) => evidenceIds(candidate).length > 0));
		assert.deepEqual(findProblems(config, tests, await readSuiteDependencies()), []);
	});

	it('accepts rules that cannot reach the group', () => {
		const packageRules = [
			{ matchPackageNames: ['/loaded/'], groupName: 'earlier' },
			{ matchDepNames: ['loaded'], groupName: 'own' },
			rule,
			{ matchDepNames: ['x'], groupName: 'x', commitTrailers: ['Refs: x'] },
			{ matchDepTypes: ['catalog'], matchUpdateTypes: ['major'], groupName: 'majors' },
		];
		assert.deepEqual(findProblems({ packageRules }, ['known'], known), []);
	});

	it('counts only packages that define a suite', () => {
		const devDependencies = { a: '1' };
		assert.deepEqual(suiteDependencies({ devDependencies }), []);
		assert.deepEqual(suiteDependencies({ devDependencies, scripts: { 'test:e2e': 'x' } }), ['a']);
	});

	const mixed = 'a group with other updates';
	for (const [label, problem, packageRules, rest] of [
		['an undeclared id', 'undeclared id x', [{ ...rule, commitTrailers: ['E2E-Test: x'] }]],
		['a rule for every package', 'no package names', [{ ...rule, matchDepNames: [] }]],
		[
			'a package outside the suites',
			'no workspace with a suite depends on eslint',
			[{ ...rule, matchDepNames: ['loaded', 'eslint'] }],
		],
		[
			'major updates',
			'an uncovered update type',
			[{ ...rule, matchUpdateTypes: ['minor', 'major'] }],
		],
		[
			'missing update types',
			'an uncovered update type',
			[{ ...rule, matchUpdateTypes: undefined }],
		],
		['a missing group', mixed, [{ ...rule, groupName: undefined }]],
		['a shared group', mixed, [{ matchDepNames: ['eslint'], groupName: 'own' }, rule]],
		['a later regrouping', mixed, [rule, { matchDepTypes: ['catalog'], groupName: 'all' }]],
		...['load*', '/^load/', '!other', '{loaded,x}', '@(loaded|x)', 'load?d'].map((selector) => [
			`a later regrouping through ${selector}`,
			mixed,
			[rule, { matchDepNames: [selector], groupName: 'all' }],
		]),
		...['!major', '/^m/', '*', 'm*', 'bump', 'Minor'].map((type) => [
			`a later regrouping of ${type} updates`,
			mixed,
			[rule, { matchUpdateTypes: [type], groupName: 'all' }],
		]),
		[
			'a later regrouping in other letter case',
			mixed,
			[rule, { matchDepNames: ['Loaded'], groupName: 'all' }],
		],
		...['OWN', '-own', '{{depName}}', 'öwn'].map((groupName) => [
			`another package in group ${groupName}`,
			mixed,
			[rule, { matchDepNames: ['eslint'], groupName }],
		]),
		...['{{manager}}', 'öwn', '-'].map((groupName) => [
			`its own group named ${groupName}`,
			mixed,
			[
				{ matchDepNames: ['eslint'], groupName: 'npm' },
				{ ...rule, groupName },
			],
		]),
		...['extends', 'groupSlug', 'minor'].map((key) => [
			`a rule with ${key}`,
			`unchecked setting ${key}`,
			[rule, { matchDepNames: ['eslint'], [key]: 'x' }],
		]),
		[
			'a group setting outside the package rules',
			'unchecked setting patch',
			[rule],
			{ patch: { groupName: 'all' } },
		],
		['an unknown preset', 'unchecked preset group:all', [rule], { extends: ['group:all'] }],
		['grouped security updates', mixed, [rule], { vulnerabilityAlerts: { groupName: 'all' } }],
		[
			'lock file updates in the group',
			mixed,
			[rule],
			{ lockFileMaintenance: { groupName: 'own' } },
		],
		...['lockFileMaintenance', 'vulnerabilityAlerts'].map((key) => [
			`a branch setting in ${key}`,
			'unchecked setting groupSlug',
			[rule],
			{ [key]: { groupSlug: 'own' } },
		]),
		['a pattern in the same group', mixed, [{ matchDepNames: ['load*'], groupName: 'own' }, rule]],
		[
			'a trailer for every update',
			'a trailer outside the package rules',
			[rule],
			{ vulnerabilityAlerts: { commitTrailers: ['E2E-Test: known'] } },
		],
	]) {
		it(`refuses ${label}`, () => {
			assert.deepEqual(findProblems({ ...rest, packageRules }, ['known'], known), [problem]);
		});
	}
});
