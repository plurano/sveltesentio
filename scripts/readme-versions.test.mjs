// Release Please updates manifests, so README status text must survive a release unchanged. Links from
// a README to a file of the repository must name a file that exists.
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const release = /\bv?\d+\.\d+\.\d+\b/i;

/** @param {string} source */
function versionClaims(source) {
	let section = '';
	return source.split(/\r?\n/).filter((line) => {
		const heading = /^##\s+(.+)/.exec(line);
		if (heading) {
			section = heading[1].trim().toLowerCase();
			if (/^status\b/.test(section)) section = 'status';
		}
		if (!release.test(line)) return false;
		if (/^#{2,6}\s/.test(line)) return true;
		if (/^(?:the )?packages$/.test(section)) {
			return line.includes('@sveltesentio/') && line.includes('|');
		}
		if (section === 'status') return true;
		if (
			/^\s*\|/.test(line) &&
			!['usage', 'licence', 'license', 'compatibility'].includes(section)
		) {
			return /\b(?:landed|shipped|released)\s+\(?v?\d+\.\d+\.\d+\b/i.test(line);
		}
		// The opening summary may also mention a minimum tool version.
		return (
			section === '' && /(?:\bv|@sveltesentio\/[\w-]+@|\bversion\s+)\d+\.\d+\.\d+\b/i.test(line)
		);
	});
}

/** @param {string} source @param {URL} base */
function brokenFileLinks(source, base) {
	return [...source.matchAll(/\]\((?![a-z][a-z+.-]*:|#|\/)([^)#\s]+)[^)]*\)/gi)]
		.map((match) => match[1])
		.filter((target) => !existsSync(new URL(target, base)));
}

test('README links to repository files name files that exist', () => {
	const root = new URL('../', import.meta.url);
	const broken = ['README.md', ...globSync('packages/*/README.md', { cwd: root })].flatMap(
		(path) => {
			const base = new URL(path, root);
			return brokenFileLinks(readFileSync(base, 'utf8'), base).map((link) => `${path}: ${link}`);
		},
	);
	assert.deepEqual(broken, []);
});

test('a link to a missing file is found, web addresses and anchors are not read as files', () => {
	const base = new URL('../README.md', import.meta.url);
	assert.deepEqual(
		brokenFileLinks(
			'[a](docs/missing.md#part) [b](https://example.org/x) [c](#top) [d](LICENSE)',
			base,
		),
		['docs/missing.md'],
	);
});

test('README status and npm table point readers to the registry for current versions', () => {
	const root = new URL('../', import.meta.url);
	const paths = globSync('packages/*/README.md', { cwd: root });
	assert.ok(paths.length > 0);
	const claims = ['README.md', ...paths].flatMap((path) =>
		versionClaims(readFileSync(new URL(path, root), 'utf8')).map((line) => `${path}: ${line}`),
	);
	assert.deepEqual(claims, []);
});

test('rejects hand-written releases and preserves compatibility and licence history', () => {
	for (const source of [
		'## Packages\n| @sveltesentio/demo | 0.1.0 |',
		'## The packages\r\n| @sveltesentio/demo | v1.2.3-beta |',
		'## Status\n\n✅ v0.2.0 — shipped',
		'## The ladder\n| 3    | Custom eBPF SK_MSG sockhash | CAP_BPF + kernel ≥5.10 | Observe/handoff client LANDED (v0.2.0); kernel redirect transparent (golusoris owns map writes) |',
		'## Status\n**LANDED (0.2.0):**',
		'> Pre-alpha (v0.1.0).',
		'# @sveltesentio/demo@2.3.4',
	]) {
		assert.equal(versionClaims(source).length, 1, source);
	}
	assert.deepEqual(
		versionClaims(
			'Requires pnpm >=12.26.0\n## Status\nPublished on npm.\n## The ladder\n| Requires v1.2.3 |\n## Compatibility\n| Released v1.2.3 |\n## Usage\n| Shipped v1.2.3 |\nSince v1.2.3\n## Licence\n| @sveltesentio/demo | 0.1.0 |',
		),
		[],
	);
});

test('versioned headings cannot hide stale status claims', () => {
	assert.deepEqual(versionClaims('## Status (v1.2.3)\nShipped v1.2.2'), [
		'## Status (v1.2.3)',
		'Shipped v1.2.2',
	]);
	assert.equal(versionClaims('## Orchestration surface (v0.6.0)').length, 1);
	assert.equal(versionClaims('## Usage\n### Adapters (v0.6.0)').length, 1);
});

test('both spellings of license permit release history', () => {
	for (const section of ['License', 'Licence']) {
		assert.deepEqual(versionClaims(`## ${section}\n| First release | Released 0.2.0 |`), []);
	}
});
