import { describe, it, expect } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync, existsSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { analyzeChanges, PACKAGE_DIRECTORY_MAP } from '../../../scripts/ci-affected.mjs';

const CLI_DEADLINE_MS = 60_000;

function expectNoCodeChanges(result: ReturnType<typeof analyzeChanges>) {
	expect(result.allAffected).toBe(false);
	expect(result.hasCodeChanges).toBe(false);
	expect(result.affectedPackages).toEqual([]);
	expect(result.turboFilter).toBe('');
}

describe('CI Affected Package Selection (scripts/ci-affected.mjs)', () => {
	it('returns no code changes when file list is empty', () => {
		const result = analyzeChanges([]);
		expectNoCodeChanges(result);
	});

	// docs/principles.md and docs/adr/** were in this list until A2-13: the mcp tests
	// and the docs app build read them, so a change to them now runs those two
	// packages (next test). Documentation no package reads still skips.
	it('marks docs-only changes as non-code changes so builds can skip', () => {
		const docsFiles = [
			'README.md',
			'docs/architecture/context.puml',
			'.workingdir/STATE.md',
			'LICENSE',
			'SECURITY.md',
			'CODE_OF_CONDUCT.md',
		];
		const result = analyzeChanges(docsFiles);
		expectNoCodeChanges(result);
	});

	it('runs the packages that read a changed docs file, without their dependents', () => {
		const result = analyzeChanges(['docs/principles.md', 'docs/adr/0001-init.md']);
		expect(result.allAffected).toBe(false);
		expect(result.hasCodeChanges).toBe(true);
		expect(result.affectedPackages).toEqual(['@sveltesentio/docs', '@sveltesentio/mcp']);
		expect(result.turboFilter).toBe('--filter=@sveltesentio/docs --filter=@sveltesentio/mcp');
	});

	it('triggers all packages when a shared root surface is touched', () => {
		const rootConfigs = [
			'package.json',
			'pnpm-lock.yaml',
			'pnpm-workspace.yaml',
			'turbo.json',
			'tsconfig.base.json',
			'eslint.config.ts',
			'prettier.config.js',
			'commitlint.config.js',
			'Makefile',
		];

		for (const config of rootConfigs) {
			const result = analyzeChanges([config]);
			expect(result.allAffected).toBe(true);
			expect(result.hasCodeChanges).toBe(true);
			expect(result.sharedSurfaces).toContain(config);
			expect(result.affectedPackages.length).toBe(Object.keys(PACKAGE_DIRECTORY_MAP).length);
			expect(result.turboFilter).toBe('');
		}
	});

	it('triggers all packages when core or testing packages are touched', () => {
		const coreResult = analyzeChanges(['packages/core/src/index.ts']);
		expect(coreResult.allAffected).toBe(true);
		expect(coreResult.hasCodeChanges).toBe(true);

		const testingResult = analyzeChanges(['packages/testing/src/clock.ts']);
		expect(testingResult.allAffected).toBe(true);
		expect(testingResult.hasCodeChanges).toBe(true);
	});

	it('triggers all packages when .github workflows or scripts change', () => {
		const workflowResult = analyzeChanges(['.github/workflows/ci.yml']);
		expect(workflowResult.allAffected).toBe(true);
		expect(workflowResult.hasCodeChanges).toBe(true);

		const scriptResult = analyzeChanges(['scripts/ci-affected.mjs']);
		expect(scriptResult.allAffected).toBe(true);
		expect(scriptResult.hasCodeChanges).toBe(true);
	});

	it('narrows to single package and constructs downstream turbo filter for isolated package edits', () => {
		const result = analyzeChanges([
			'packages/ui/src/button.svelte',
			'packages/ui/src/dialog.svelte',
		]);
		expect(result.allAffected).toBe(false);
		expect(result.hasCodeChanges).toBe(true);
		expect(result.sharedSurfaces).toEqual([]);
		expect(result.affectedPackages).toEqual(['@sveltesentio/ui']);
		expect(result.turboFilter).toBe('--filter=...@sveltesentio/ui...');
	});

	it('handles multiple specific package edits without selecting entire workspace', () => {
		const result = analyzeChanges([
			'packages/forms/src/use-form.ts',
			'packages/query/src/connect.ts',
			'apps/storybook/src/stories/button.stories.svelte',
		]);
		expect(result.allAffected).toBe(false);
		expect(result.hasCodeChanges).toBe(true);
		expect(result.affectedPackages).toEqual([
			'@sveltesentio/forms',
			'@sveltesentio/query',
			'@sveltesentio/storybook',
		]);
		expect(result.turboFilter).toBe(
			'--filter=...@sveltesentio/forms... --filter=...@sveltesentio/query... --filter=...@sveltesentio/storybook...',
		);
	});
});

interface RenovatePackageRule {
	matchUpdateTypes?: string[];
	matchPackageNames?: string[];
	groupName?: string | null;
	minimumReleaseAge?: string | null;
	allowedVersions?: string;
}

interface RenovateConfig {
	vulnerabilityAlerts?: {
		enabled?: boolean;
		groupName?: string | null;
		minimumReleaseAge?: string | null;
		schedule?: string[];
	};
	packageRules?: RenovatePackageRule[];
}

describe('Renovate Configuration (renovate.json)', () => {
	const rootDir = resolve(__dirname, '../../..');
	const renovatePath = resolve(rootDir, 'renovate.json');

	it('exists and is valid JSON', () => {
		expect(existsSync(renovatePath)).toBe(true);
		const content = readFileSync(renovatePath, 'utf8');
		expect(() => {
			JSON.parse(content);
		}).not.toThrow();
	});

	it('keeps vulnerabilityAlerts free of an enabled override, with immediate schedule and no minimumReleaseAge cooldown', () => {
		const config = JSON.parse(readFileSync(renovatePath, 'utf8')) as RenovateConfig;
		expect(config.vulnerabilityAlerts).toBeDefined();
		expect(config.vulnerabilityAlerts?.enabled).toBeUndefined();
		expect(config.vulnerabilityAlerts?.minimumReleaseAge).toBeNull();
		expect(config.vulnerabilityAlerts?.schedule).toEqual(['at any time']);
	});

	// Renovate turns each vulnerability fix into a package rule carrying
	// `force: { ...vulnerabilityAlerts }`, which overrides the grouping rules, so
	// the guarantee lives in vulnerabilityAlerts. `vulnerability` is not an
	// update type Renovate accepts: a package rule matching it made Renovate
	// refuse the whole file from 2026-10-22 (issue 447).
	it('guarantees vulnerability updates are never grouped into batch PRs', () => {
		const config = JSON.parse(readFileSync(renovatePath, 'utf8')) as RenovateConfig;
		expect(config.vulnerabilityAlerts?.groupName).toBeNull();
		expect(config.vulnerabilityAlerts?.minimumReleaseAge).toBeNull();
	});

	it('keeps no package rule on the update type Renovate refuses', () => {
		const config = JSON.parse(readFileSync(renovatePath, 'utf8')) as RenovateConfig;
		const refused = config.packageRules?.filter((r) =>
			r.matchUpdateTypes?.includes('vulnerability'),
		);
		expect(refused).toEqual([]);
	});

	it('preserves undici allowedVersions cap for jsdom 29 compatibility', () => {
		const config = JSON.parse(readFileSync(renovatePath, 'utf8')) as RenovateConfig;
		const undiciRule = config.packageRules?.find((r) => r.matchPackageNames?.includes('undici'));
		expect(undiciRule).toBeDefined();
		expect(undiciRule?.allowedVersions).toBe('<8');
	});

	it('groups non-major dev dependencies and tooling to reduce CI PR storms', () => {
		const config = JSON.parse(readFileSync(renovatePath, 'utf8')) as RenovateConfig;
		const devRule = config.packageRules?.find((r) => r.groupName === 'devDependencies (non-major)');
		expect(devRule).toBeDefined();

		const linterRule = config.packageRules?.find((r) => r.groupName === 'linters and formatters');
		expect(linterRule).toBeDefined();

		const testRule = config.packageRules?.find((r) => r.groupName === 'test tooling');
		expect(testRule).toBeDefined();
	});
});

describe('CI Workflows Configuration (.github/workflows/)', () => {
	const rootDir = resolve(__dirname, '../../..');
	const ciWorkflowPath = resolve(rootDir, '.github/workflows/ci.yml');
	const codeqlWorkflowPath = resolve(rootDir, '.github/workflows/codeql.yml');

	it('enforces concurrency cancel-in-progress on CI workflow', () => {
		const content = readFileSync(ciWorkflowPath, 'utf8');
		expect(content).toContain('concurrency:');
		expect(content).toContain('cancel-in-progress: true');
	});

	it('enforces concurrency cancel-in-progress on CodeQL workflow', () => {
		const content = readFileSync(codeqlWorkflowPath, 'utf8');
		expect(content).toContain('concurrency:');
		expect(content).toContain('cancel-in-progress: true');
	});
});

describe('scripts/ci-affected.mjs runs its CLI only as the entry point', () => {
	const scriptPath = resolve(__dirname, '../../../scripts/ci-affected.mjs');

	/**
	 * Runs `node <entry>` with GITHUB_OUTPUT pointed at a throwaway file and
	 * returns what the process printed and what it appended to that file.
	 */
	function runNode(entry: string, args: string[] = []) {
		const dir = mkdtempSync(join(tmpdir(), 'ci-affected-'));
		const outputFile = join(dir, 'github_output');
		writeFileSync(outputFile, '');
		const stdout = execFileSync(process.execPath, [entry, ...args], {
			encoding: 'utf8',
			env: { ...process.env, GITHUB_OUTPUT: outputFile },
			timeout: CLI_DEADLINE_MS,
		});
		return { stdout, githubOutput: readFileSync(outputFile, 'utf8') };
	}

	/** An entry point whose only job is to import the module for its exports. */
	function importerEntry(): string {
		const dir = mkdtempSync(join(tmpdir(), 'ci-affected-importer-'));
		const entry = join(dir, 'importer.mjs');
		writeFileSync(
			entry,
			`import ${'{'} analyzeChanges ${'}'} from ${JSON.stringify(pathToFileURL(scriptPath).href)};\n`,
		);
		return entry;
	}

	it('writes no step outputs when the module is merely imported', () => {
		// The guard used to compare resolve(process.argv[1]) with itself, so the CLI
		// ran on import: under vitest this test file made the Test job append
		// `has_code_changes=false` to its own GITHUB_OUTPUT.
		const { githubOutput } = runNode(importerEntry());
		expect(githubOutput).toBe('');
	});

	it('prints nothing when the module is merely imported', () => {
		const { stdout } = runNode(importerEntry());
		expect(stdout).toBe('');
	});

	it('still writes step outputs when invoked directly as a CLI', () => {
		// The contrast case: a guard that is simply always false would satisfy the
		// two assertions above while silently disabling change detection in CI.
		const { githubOutput } = runNode(scriptPath, ['--files', 'packages/core/src/index.ts']);
		expect(githubOutput).toContain('has_code_changes=true');
		expect(githubOutput).toContain('affected_packages=');
	});
});
