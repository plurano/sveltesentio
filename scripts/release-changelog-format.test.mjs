// Holds the release workflow to its change log formatting contract:
// release-please generates raw change logs with `*` bullets and double blank
// lines that violate prettier and markdownlint rules. A formatting job runs on
// push to the release branch so changelogs from any producer of the branch
// (release-please or the merge train) are formatted before merge. The commit
// goes through the GitHub GraphQL API, which signs the commit: main requires
// signed commits, and an unsigned commit on the release branch blocks its
// squash merge (#336). This test validates the workflow structure and verifies
// prettier + markdownlint formatting behavior in both directions on real
// upstream output.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

import { parse } from 'yaml';

import { escapeBareEmphasis, loadMarkdownlint } from './release-changelog-escape.mjs';

const repoRoot = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const workflow = join(repoRoot, '.github', 'workflows', 'release-please.yml');
const releaseConfig = join(repoRoot, 'release-please-config.json');

const STEP_START = '      - ';
const STEP_BODY = '        ';

/** The steps of the workflow's jobs, each as the list of its lines. */
function steps(source) {
	const found = [];
	for (const line of source.split('\n')) {
		if (line.startsWith(STEP_START)) {
			found.push([line]);
		} else if (found.length > 0 && line.startsWith(STEP_BODY)) {
			found.at(-1).push(line);
		}
	}
	return found;
}

const RELEASE_BRANCH_TRIGGER = 'release-please--branches--main*';
const RELEASE_BRANCH_GATE = "startsWith(github.ref, 'refs/heads/release-please--branches--main')";

/** An `if` value without the optional `${{ }}` around the whole expression. */
const bareExpression = (value) =>
	String(value ?? '')
		.trim()
		.replace(/^\$\{\{\s*(.*?)\s*\}\}$/su, '$1');

const FETCH_SHA = /^\s*git\s+fetch\b.*"\$GITHUB_SHA"/;
const CHECKOUT_CHANGELOGS =
	/^\s*git\s+checkout\s+"\$GITHUB_SHA"\s+--\s+CHANGELOG\.md\s+'packages\/\*\/CHANGELOG\.md'\s*$/;
const ANY_GIT_CHECKOUT = /\bgit\s+(?:checkout|switch|restore|reset|pull|merge|worktree)\b/;

function formatCheckoutIsMain(formatJob) {
	const checkouts = (formatJob?.steps ?? []).filter((entry) =>
		/\bactions\/checkout@/.test(entry.uses ?? ''),
	);
	return checkouts.length === 1 && checkouts[0].with?.ref === 'main';
}

function takesBranchFilesBySha(runScript) {
	const lines = String(runScript ?? '').split('\n');
	const installIdx = lines.findIndex((line) => /\bpnpm\s+install\b/.test(line));
	const fetchIdx = lines.findIndex((line) => FETCH_SHA.test(line));
	const checkoutIdx = lines.findIndex((line) => CHECKOUT_CHANGELOGS.test(line));
	const prettierIdx = lines.findIndex((line) => /\bprettier\b/.test(line));
	if (installIdx < 0 || fetchIdx <= installIdx) return false;
	if (checkoutIdx <= fetchIdx || prettierIdx <= checkoutIdx) return false;
	return lines.every((line, idx) => !ANY_GIT_CHECKOUT.test(line) || idx === checkoutIdx);
}

/** Findings on how the format job starts: one release branch per package. */
function branchFindings(source) {
	const parsed = parse(source);
	const findings = [];
	if (!(parsed.on?.push?.branches ?? []).includes(RELEASE_BRANCH_TRIGGER)) {
		findings.push('trigger missing');
	}
	const formatJob = Object.values(parsed.jobs ?? {}).find((job) =>
		(job.steps ?? []).some((entry) => /\bprettier\b.*CHANGELOG\.md/.test(entry.run ?? '')),
	);
	if (bareExpression(formatJob?.if) !== RELEASE_BRANCH_GATE) {
		findings.push('step without the release branch gate');
	}
	const concurrency = formatJob?.concurrency;
	const group = concurrency?.group ?? concurrency;
	if (group !== undefined && !/\$\{\{\s*github\.ref\s*\}\}/.test(String(group))) {
		findings.push('format runs of two release branches cancel each other');
	}
	const formatStep = (formatJob?.steps ?? []).find((entry) =>
		/\bprettier\b.*CHANGELOG\.md/.test(entry.run ?? ''),
	);
	if (!formatCheckoutIsMain(formatJob) || !takesBranchFilesBySha(formatStep?.run)) {
		findings.push('format job runs code of the release branch');
	}
	return findings;
}

const isFormat = (step) =>
	step.some(
		(line) =>
			/\bname:\s*Format the release change logs\b/.test(line) ||
			/\bprettier\b.*CHANGELOG\.md/.test(line),
	);

/** Every reason the change log formatting step breaks the contract. */
export function formatFindings(source) {
	const list = steps(source);
	const format = list.findIndex(isFormat);
	if (format < 0) return ['step missing'];

	const findings = branchFindings(source);
	const formatStep = list[format];
	const hasPrettierWrite = formatStep.some((line) => /\bprettier\b.*--write\b/.test(line));
	const hasPrettierCheck = formatStep.some((line) => /\bprettier\b.*--check\b/.test(line));
	if (hasPrettierCheck || !hasPrettierWrite) {
		findings.push('prettier invoked with --check instead of --write');
	}
	if (formatStep.some((line) => /\bgit\s+(commit|push)\b/.test(line))) {
		findings.push('local git commit or push (unsigned)');
	}
	const hasApiCommit = formatStep.some((line) => /\bcreateCommitOnBranch\b/.test(line));
	const hasHeadGuard = formatStep.some((line) => /\bexpectedHeadOid\b/.test(line));
	if (!hasApiCommit || !hasHeadGuard) {
		findings.push('commit without createCommitOnBranch and expectedHeadOid');
	}
	const prettierIdx = formatStep.findIndex((line) => /\bprettier\b.*--write\b/.test(line));
	const escapeIdx = formatStep.findIndex((line) =>
		/\bscripts\/release-changelog-escape\.mjs\b/.test(line),
	);
	if (escapeIdx < 0 || (prettierIdx >= 0 && escapeIdx < prettierIdx)) {
		findings.push('bare emphasis escape missing');
	}
	return findings;
}

const ENV_KEY = `${STEP_BODY}env:`;
const ENV_ENTRY = `${STEP_BODY}  `;

/**
 * Every step `env` entry that parses a step output with fromJSON. Step `env`
 * is evaluated even when the step's `if` is false, so an empty output fails
 * the template and the whole run (release-please runs 38500794227,
 * 38503822180).
 */
export function envFindings(source) {
	const findings = [];
	for (const lines of steps(source)) {
		let inEnv = false;
		for (const line of lines) {
			if (line.trimEnd() === ENV_KEY) {
				inEnv = true;
			} else if (inEnv && line.startsWith(ENV_ENTRY)) {
				if (/\bfromJSON\(\s*steps\./.test(line)) {
					findings.push(`fromJSON of a step output in step env (${line.trim()})`);
				}
			} else {
				inEnv = false;
			}
		}
	}
	return findings;
}

const step = (...lines) => lines.map((line) => `${STEP_BODY}${line}`).join('\n');

const defaultTrigger = "on:\n  push:\n    branches: [main, 'release-please--branches--main*']\n";
const defaultJobGate =
	"    if: ${{ startsWith(github.ref, 'refs/heads/release-please--branches--main') }}\n";
const checkoutAction = 'actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1';
const setupPnpmAction = 'pnpm/action-setup@73e46992e05b19abd31f2f3c20e0e7370d762115 # v6.1.1';

const formatStepFixture = (extra = {}) => {
	const checkoutRef = extra.checkoutRef === undefined ? 'main' : extra.checkoutRef;
	const checkoutStep =
		checkoutRef === null
			? `${STEP_START}uses: ${checkoutAction}\n`
			: `${STEP_START}uses: ${checkoutAction}\n${step('with:', `  ref: ${checkoutRef}`)}\n`;
	const branchFilesLines = extra.branchFilesLines ?? [
		'  git fetch --depth=1 origin "$GITHUB_SHA"',
		`  git checkout "$GITHUB_SHA" -- CHANGELOG.md 'packages/*/CHANGELOG.md'`,
	];
	const prettierCmd =
		extra.prettierCmd ?? "pnpm exec prettier --write CHANGELOG.md 'packages/*/CHANGELOG.md'";
	const escapeCmd =
		extra.escapeCmd ??
		'node scripts/release-changelog-escape.mjs CHANGELOG.md packages/*/CHANGELOG.md';
	const escapeBeforePrettier = extra.escapeBeforePrettier === true;
	const includeEscape = extra.includeEscape !== false;
	const commitLines = extra.commitLines ?? [
		'  base="$GITHUB_SHA"',
		`  git diff --name-only -z | while IFS= read -r -d '' path; do`,
		`    jq -n --arg path "$path" --rawfile text "$path" '{path: $path, contents: ($text | @base64)}'`,
		`  done | jq -s --arg base "$base" '{query: "mutation($input: CreateCommitOnBranchInput!) { createCommitOnBranch(input: $input) { commit { oid } } }",`,
		`    variables: {input: {expectedHeadOid: $base, fileChanges: {additions: .}}}}' >"$RUNNER_TEMP/format-commit.json"`,
		'  if ! gh api graphql --input "$RUNNER_TEMP/format-commit.json"; then',
	];
	const envEntry = extra.envEntry ?? '  BRANCH: ${{ github.ref_name }}';
	const runAfterInstall = includeEscape
		? escapeBeforePrettier
			? [`  ${escapeCmd}`, `  ${prettierCmd}`]
			: [`  ${prettierCmd}`, `  ${escapeCmd}`]
		: [`  ${prettierCmd}`];
	return (
		checkoutStep +
		`${STEP_START}uses: ${setupPnpmAction}\n` +
		`${STEP_START}name: Format the release change logs\n` +
		`${step(
			'env:',
			envEntry,
			'run: |',
			'  pnpm install --frozen-lockfile',
			...branchFilesLines,
			...runAfterInstall,
			'  # Loop safety: format commit re-triggers push; prettier diff quiet -> exit 0.',
			'  if git diff --quiet; then',
			'    exit 0',
			'  fi',
			...commitLines,
			'    if [ "$(git ls-remote origin "refs/heads/$BRANCH" | cut -f1)" != "$base" ]; then',
			'      echo "::notice::A newer run formats the moved branch"',
			'      exit 0',
			'    fi',
			'    exit 1',
			'  fi',
		)}\n`
	);
};

const workflowFixture = (extra = {}) => {
	const trigger = extra.trigger ?? defaultTrigger;
	const gate = extra.jobGate !== undefined ? extra.jobGate : defaultJobGate;
	const group = extra.concurrency ?? '';
	const stepsContent = extra.steps ?? formatStepFixture(extra);
	return `${trigger}jobs:\n  format-release-pr:\n${gate}${group}    steps:\n${stepsContent}`;
};

// Raw first entry of git show 72fea84:packages/core/CHANGELOG.md
const RAW_FIRST_ENTRY = `## [0.4.1](https://github.com/golusoris/sveltesentio/compare/core-v0.4.0...core-v0.4.1) (2026-10-13)


### Bug Fixes

* **deps:** update test tooling (major) ([#263](https://github.com/golusoris/sveltesentio/issues/263)) ([9b9faaa](https://github.com/golusoris/sveltesentio/commit/9b9faaae1e94a3fb2e0d1bb4e53a34edea926847))
`;

const RAW_BREAKING_ENTRY = `## [0.7.0](https://example.test/compare/collab-v0.6.2...collab-v0.7.0) (2026-11-21)


### ⚠ BREAKING CHANGES

* **collab:** the y-websocket peer floor rises to 2.0.4, the first release that passes the caller subprotocols to _WS. AuthBindableProvider now requires _WS, the socket constructor y-websocket sets on every provider. connectProvider throws a ProblemError of type COLLAB_AUTH_NOT_BOUND_TYPE when the binding cannot hold. Migration: give a hand-written stand-in the socket constructor its dials use, as _WS. before: { params, protocols, on, off } after: { params, protocols, on, off, _WS: WebSocket }
`;

const EXISTING_ENTRY = `## [0.4.0](https://github.com/golusoris/sveltesentio/compare/core-v0.3.0...core-v0.4.0) (2026-10-12)

### ⚠ BREAKING CHANGES

- **licence:** licence MIT -> EUPL-1.2.
`;

describe('release-please.yml changelog format step', () => {
	it('holds for the workflow in this repository', () => {
		assert.deepEqual(formatFindings(readFileSync(workflow, 'utf8')), []);
		assert.deepEqual(envFindings(readFileSync(workflow, 'utf8')), []);
	});

	it('accepts the raw step output in step env', () => {
		assert.deepEqual(envFindings(workflowFixture()), []);
	});

	it('detects fromJSON of a step output in step env', () => {
		const envEntry = '  BRANCH: ${{ fromJSON(steps.release.outputs.pr).headBranchName }}';
		assert.deepEqual(envFindings(workflowFixture({ envEntry })), [
			`fromJSON of a step output in step env (${envEntry.trim()})`,
		]);
	});

	it('boundary: fromJSON of a step output in with is evaluated only when the step runs', () => {
		const checkout =
			`${STEP_START}uses: actions/checkout@0123 # v0\n` +
			`${step('with:', '  ref: ${{ fromJSON(steps.release.outputs.pr).headBranchName }}')}\n`;
		assert.deepEqual(envFindings(workflowFixture({ steps: checkout })), []);
	});

	it('detects step missing', () => {
		assert.deepEqual(formatFindings(workflowFixture({ steps: '' })), ['step missing']);
	});

	it('detects trigger missing', () => {
		assert.deepEqual(
			formatFindings(workflowFixture({ trigger: 'on:\n  push:\n    branches: [main]\n' })),
			['trigger missing'],
		);
	});

	it('detects step without the release branch gate', () => {
		assert.deepEqual(
			formatFindings(
				workflowFixture({ jobGate: "    if: ${{ github.ref == 'refs/heads/main' }}\n" }),
			),
			['step without the release branch gate'],
		);
		assert.deepEqual(formatFindings(workflowFixture({ jobGate: '' })), [
			'step without the release branch gate',
		]);
	});

	it('refuses an exact release branch trigger', () => {
		const inline = 'on:\n  push:\n    branches: [main, release-please--branches--main]\n';
		const seq =
			'on:\n  push:\n    branches:\n      - main\n      - release-please--branches--main\n';
		assert.deepEqual(formatFindings(workflowFixture({ trigger: inline })), ['trigger missing']);
		assert.deepEqual(formatFindings(workflowFixture({ trigger: seq })), ['trigger missing']);
	});

	it('refuses an exact release branch gate', () => {
		const exact = "    if: github.ref == 'refs/heads/release-please--branches--main'\n";
		const wrapped = "    if: ${{ github.ref == 'refs/heads/release-please--branches--main' }}\n";
		assert.deepEqual(formatFindings(workflowFixture({ jobGate: exact })), [
			'step without the release branch gate',
		]);
		assert.deepEqual(formatFindings(workflowFixture({ jobGate: wrapped })), [
			'step without the release branch gate',
		]);
	});

	it('detects a format concurrency group without github.ref', () => {
		const shared = [
			'    concurrency:',
			'      group: release-pr-format',
			'      cancel-in-progress: true',
			'',
		].join('\n');
		assert.deepEqual(formatFindings(workflowFixture({ concurrency: shared })), [
			'format runs of two release branches cancel each other',
		]);
	});

	it('accepts a format concurrency group isolated by github.ref', () => {
		const perBranch = [
			'    concurrency:',
			'      group: release-pr-format-${{ github.ref }}',
			'      cancel-in-progress: true',
			'',
		].join('\n');
		assert.deepEqual(formatFindings(workflowFixture({ concurrency: perBranch })), []);
	});

	it('detects when the format job checkout ref is not main', () => {
		assert.deepEqual(formatFindings(workflowFixture({ checkoutRef: '${{ github.ref }}' })), [
			'format job runs code of the release branch',
		]);
		assert.deepEqual(formatFindings(workflowFixture({ checkoutRef: null })), [
			'format job runs code of the release branch',
		]);
	});

	it('detects when the format step does not take branch files by "$GITHUB_SHA"', () => {
		assert.deepEqual(formatFindings(workflowFixture({ branchFilesLines: [] })), [
			'format job runs code of the release branch',
		]);
		const byBranch = [
			'  git fetch --depth=1 origin "$BRANCH"',
			`  git checkout "$BRANCH" -- CHANGELOG.md 'packages/*/CHANGELOG.md'`,
		];
		assert.deepEqual(formatFindings(workflowFixture({ branchFilesLines: byBranch })), [
			'format job runs code of the release branch',
		]);
		const wholeTree = [
			'  git fetch --depth=1 origin "$GITHUB_SHA"',
			'  git checkout "$GITHUB_SHA"',
		];
		assert.deepEqual(formatFindings(workflowFixture({ branchFilesLines: wholeTree })), [
			'format job runs code of the release branch',
		]);
	});

	it('boundary: release branch gate without expression syntax is accepted', () => {
		const gate = "    if: startsWith(github.ref, 'refs/heads/release-please--branches--main')\n";
		assert.deepEqual(formatFindings(workflowFixture({ jobGate: gate })), []);
	});

	it('boundary: push trigger with YAML sequence syntax is accepted', () => {
		const quotedSeq =
			"on:\n  push:\n    branches:\n      - main\n      - 'release-please--branches--main*'\n";
		const bareSeq =
			'on:\n  push:\n    branches:\n      - main\n      - release-please--branches--main*\n';
		const bareInline = 'on:\n  push:\n    branches: [main, release-please--branches--main*]\n';
		assert.deepEqual(formatFindings(workflowFixture({ trigger: quotedSeq })), []);
		assert.deepEqual(formatFindings(workflowFixture({ trigger: bareSeq })), []);
		assert.deepEqual(formatFindings(workflowFixture({ trigger: bareInline })), []);
	});

	it('detects bare emphasis escape missing', () => {
		assert.deepEqual(formatFindings(workflowFixture({ includeEscape: false })), [
			'bare emphasis escape missing',
		]);
	});

	it('boundary: bare emphasis escape before prettier is refused', () => {
		assert.deepEqual(formatFindings(workflowFixture({ escapeBeforePrettier: true })), [
			'bare emphasis escape missing',
		]);
	});

	it('detects prettier invoked with --check instead of --write', () => {
		assert.deepEqual(
			formatFindings(
				workflowFixture({
					prettierCmd: "pnpm exec prettier --check CHANGELOG.md 'packages/*/CHANGELOG.md'",
				}),
			),
			['prettier invoked with --check instead of --write'],
		);
	});

	it('accepts the API commit with its head guard', () => {
		assert.deepEqual(formatFindings(workflowFixture()), []);
	});

	it('detects a local git commit and push', () => {
		const commitLines = [
			'  git commit -am "chore: format the generated change logs"',
			'  base=$(git rev-parse HEAD~1)',
			'  if ! git push origin "HEAD:refs/heads/$BRANCH"; then',
		];
		assert.deepEqual(formatFindings(workflowFixture({ commitLines })), [
			'local git commit or push (unsigned)',
			'commit without createCommitOnBranch and expectedHeadOid',
		]);
	});

	it('boundary: the API commit without expectedHeadOid is refused', () => {
		const commitLines = [
			`  jq -n '{query: "mutation { createCommitOnBranch(input: $input) { commit { oid } } }"}' >"$RUNNER_TEMP/c.json"`,
			'  if ! gh api graphql --input "$RUNNER_TEMP/c.json"; then',
		];
		assert.deepEqual(formatFindings(workflowFixture({ commitLines })), [
			'commit without createCommitOnBranch and expectedHeadOid',
		]);
	});
});

describe('release-please-config.json', () => {
	it('opens separate pull requests per package', () => {
		const config = JSON.parse(readFileSync(releaseConfig, 'utf8'));
		assert.equal(config['separate-pull-requests'], true);
		assert.equal(config['include-component-in-tag'] ?? true, true);
	});

	it('rebuilds every open release pull request, as all of them edit the manifest', () => {
		const config = JSON.parse(readFileSync(releaseConfig, 'utf8'));
		assert.equal(config['always-update'], true);
	});

	it('opens the media release pull request as a draft', () => {
		const config = JSON.parse(readFileSync(releaseConfig, 'utf8'));
		assert.equal(config.packages['packages/media']['draft-pull-request'], true);
	});
});

describe('raw upstream changelog formatting both directions', () => {
	it('formats raw upstream output to satisfy prettier and markdownlint', () => {
		const prettierBin = join(repoRoot, 'node_modules', '.bin', 'prettier');
		const prettierConfig = join(repoRoot, 'prettier.config.js');
		const { lint, yaml } = loadMarkdownlint();
		const lintConfigFile = join(repoRoot, 'tools', 'markdownlint', 'markdownlint-cli2.yaml');
		const lintConfig = yaml.load(readFileSync(lintConfigFile, 'utf8')).config;

		const tmpDir = mkdtempSync(join(tmpdir(), 'changelog-format-test-'));
		const clPath = join(tmpDir, 'CHANGELOG.md');

		try {
			const rawContent = `# Changelog\n\n${RAW_FIRST_ENTRY}\n${EXISTING_ENTRY}`;
			writeFileSync(clPath, rawContent, 'utf8');

			// Before formatting: prettier --check must fail (nonzero)
			assert.throws(
				() =>
					execFileSync(prettierBin, ['--check', '--config', prettierConfig, clPath], {
						stdio: 'pipe',
						timeout: 30000,
					}),
				/Command failed/u,
			);

			// Before formatting: markdownlint reports MD004 and MD012
			const resultsBefore = lint({
				strings: { [clPath]: rawContent },
				config: lintConfig,
			});
			const beforeRuleNames = (resultsBefore[clPath] ?? []).map((r) => r.ruleNames[0]);
			assert.ok(beforeRuleNames.includes('MD004'));
			assert.ok(beforeRuleNames.includes('MD012'));

			// Format with prettier --write
			execFileSync(prettierBin, ['--write', '--config', prettierConfig, clPath], {
				stdio: 'pipe',
				timeout: 30000,
			});

			// After formatting: prettier --check must succeed (exit 0)
			const checkResult = execFileSync(
				prettierBin,
				['--check', '--config', prettierConfig, clPath],
				{ stdio: 'pipe', timeout: 30000 },
			);
			assert.ok(checkResult !== undefined);

			// After formatting: markdownlint reports no issues
			const formattedContent = readFileSync(clPath, 'utf8');
			const resultsAfter = lint({
				strings: { [clPath]: formattedContent },
				config: lintConfig,
			});
			const afterRuleNames = (resultsAfter[clPath] ?? []).map((r) => r.ruleNames[0]);
			assert.deepEqual(afterRuleNames, []);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});

	it('breaking footer: prettier alone leaves MD037; escape clears it', () => {
		const prettierBin = join(repoRoot, 'node_modules', '.bin', 'prettier');
		const prettierConfig = join(repoRoot, 'prettier.config.js');
		const md = loadMarkdownlint();
		const lintConfigFile = join(repoRoot, 'tools', 'markdownlint', 'markdownlint-cli2.yaml');
		const lintConfig = md.yaml.load(readFileSync(lintConfigFile, 'utf8')).config;

		const tmpDir = mkdtempSync(join(tmpdir(), 'changelog-escape-format-'));
		const clPath = join(tmpDir, 'CHANGELOG.md');

		try {
			writeFileSync(clPath, `# Changelog\n\n${RAW_BREAKING_ENTRY}`, 'utf8');
			execFileSync(prettierBin, ['--write', '--config', prettierConfig, clPath], {
				stdio: 'pipe',
				timeout: 30000,
			});
			const prettierOnly = readFileSync(clPath, 'utf8');
			const md037Only = md.lint({ strings: { [clPath]: prettierOnly }, config: lintConfig });
			const rulesOnly = (md037Only[clPath] ?? []).map((r) => r.ruleNames[0]);
			assert.ok(rulesOnly.includes('MD037'));

			const escaped = escapeBareEmphasis(prettierOnly, md);
			writeFileSync(clPath, escaped, 'utf8');
			execFileSync(prettierBin, ['--check', '--config', prettierConfig, clPath], {
				stdio: 'pipe',
				timeout: 30000,
			});
			const afterRules = md.lint({ strings: { [clPath]: escaped }, config: lintConfig });
			assert.deepEqual(
				(afterRules[clPath] ?? []).map((r) => r.ruleNames[0]),
				[],
			);
		} finally {
			rmSync(tmpDir, { recursive: true, force: true });
		}
	});
});
