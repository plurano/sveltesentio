import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compile_async } from 'mdsvex/compile';
import { escapeSvelte } from './escape-svelte.js';
import {
	DEFAULT_REPO_URL,
	createRewriteLinks,
	docsBase,
	githubHeadingSlug,
	rewriteDocHref,
	toRepoRelative,
} from './rewrite-links.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(HERE, '../../..');
const DOCS_ROOT = join(REPO_ROOT, 'docs');
const MAX_DOCS = 2_000;

/**
 * In-memory path classifier for pure unit tests.
 *
 * @param {{ files?: string[], dirs?: string[] }} tree
 * @returns {(repoPath: string) => 'file' | 'dir' | 'missing'}
 */
function memoryTree({ files = [], dirs = [] }) {
	const fileSet = new Set(files);
	const dirSet = new Set(dirs);
	return (repoPath) => {
		if (fileSet.has(repoPath)) return 'file';
		if (dirSet.has(repoPath)) return 'dir';
		return 'missing';
	};
}

/**
 * Real repository classifier for integration/boundary checks over `docs/`.
 *
 * @param {string} repoPath
 * @returns {'file' | 'dir' | 'missing'}
 */
function diskTree(repoPath) {
	try {
		const stats = statSync(resolve(REPO_ROOT, repoPath));
		if (stats.isDirectory()) return 'dir';
		return stats.isFile() ? 'file' : 'missing';
	} catch {
		return 'missing';
	}
}

/**
 * Walk `docs/` iteratively (HISS-01/HISS-02) and list all `.md` files.
 *
 * @returns {string[]}
 */
function docsFiles() {
	const dirs = [DOCS_ROOT];
	const files = [];
	for (let i = 0; i < dirs.length && i < MAX_DOCS; i += 1) {
		for (const entry of readdirSync(dirs[i], { withFileTypes: true })) {
			const full = join(dirs[i], entry.name);
			if (entry.isDirectory()) dirs.push(full);
			else if (entry.name.endsWith('.md')) files.push(full);
		}
	}
	return files.sort();
}

const SAMPLE_TREE = memoryTree({
	files: [
		'AGENTS.md',
		'docs/principles.md',
		'docs/adr/README.md',
		'docs/adr/0001-zod-v4-floor.md',
		'docs/architecture/README.md',
		'docs/architecture/context.puml',
		'docs/compose/README.md',
		'docs/compose/media-player.md',
		'packages/ui/README.md',
	],
	dirs: [
		'.',
		'docs',
		'docs/adr',
		'docs/architecture',
		'docs/assets',
		'docs/compose',
		'packages',
		'packages/ui',
	],
});

describe('docsBase', () => {
	it('accepts undefined, empty string and a root-relative prefix (positive)', () => {
		assert.equal(docsBase(undefined), '');
		assert.equal(docsBase(''), '');
		assert.equal(docsBase('/sveltesentio'), '/sveltesentio');
	});

	it('refuses a relative value or a trailing slash (negative)', () => {
		assert.throws(() => docsBase('sveltesentio'), /must be empty or start with '\/'/);
		assert.throws(() => docsBase('/sveltesentio/'), /without a trailing '\/'/);
		assert.throws(() => docsBase('/'), /without a trailing '\/'/);
	});
});

describe('rewriteDocHref', () => {
	it('rewrites existing docs/**/*.md links to site pages and keeps #anchor (positive)', () => {
		assert.equal(
			rewriteDocHref('0001-zod-v4-floor.md', {
				fromDoc: 'docs/adr/README.md',
				classifyPath: SAMPLE_TREE,
			}),
			'/docs/adr/0001-zod-v4-floor',
		);
		assert.equal(
			rewriteDocHref('../compose/media-player.md#remember-preferences', {
				fromDoc: 'docs/adr/0001-zod-v4-floor.md',
				basePath: '/sveltesentio',
				classifyPath: SAMPLE_TREE,
			}),
			'/sveltesentio/docs/compose/media-player#remember-preferences',
		);
	});

	it('rewrites a docs directory link to its README page (positive)', () => {
		assert.equal(
			rewriteDocHref('../adr/', {
				fromDoc: 'docs/compose/media-player.md',
				classifyPath: SAMPLE_TREE,
			}),
			'/docs/adr/README',
		);
		assert.equal(
			rewriteDocHref('../compose#index', {
				fromDoc: 'docs/adr/README.md',
				basePath: '/sveltesentio',
				classifyPath: SAMPLE_TREE,
			}),
			'/sveltesentio/docs/compose/README#index',
		);
	});

	it('rewrites non-doc files, missing doc targets and repo dirs to GitHub (positive)', () => {
		assert.equal(
			rewriteDocHref('../../AGENTS.md', {
				fromDoc: 'docs/architecture/README.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/blob/main/AGENTS.md`,
		);
		assert.equal(
			rewriteDocHref('context.puml', {
				fromDoc: 'docs/architecture/README.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/blob/main/docs/architecture/context.puml`,
		);
		assert.equal(
			rewriteDocHref('../adr/0034-cookie-contract.md#scope', {
				fromDoc: 'docs/compose/media-player.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/blob/main/docs/adr/0034-cookie-contract.md#scope`,
		);
		assert.equal(
			rewriteDocHref('../../packages/ui', {
				fromDoc: 'docs/compose/media-player.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/tree/main/packages/ui`,
		);
	});

	it('leaves external URLs, mailto and pure #anchors unchanged (negative)', () => {
		for (const unchanged of [
			'https://svelte.dev/docs/kit',
			'http://aomedia.org/',
			'mailto:someone@example.com',
			'//example.com/asset',
			'#skin',
			'#',
			'',
			'?tab=live',
		]) {
			assert.equal(
				rewriteDocHref(unchanged, {
					fromDoc: 'docs/principles.md',
					basePath: '/sveltesentio',
					classifyPath: SAMPLE_TREE,
				}),
				unchanged,
			);
		}
	});

	it('leaves paths that climb above the repository root unchanged (negative)', () => {
		assert.equal(
			rewriteDocHref('../../../outside.md', {
				fromDoc: 'docs/principles.md',
				classifyPath: SAMPLE_TREE,
			}),
			'../../../outside.md',
		);
		assert.equal(toRepoRelative('/repo', '/repo-other/docs/principles.md'), null);
		assert.equal(toRepoRelative('/repo', '/virtual/doc.md'), null);
	});

	it('handles Windows paths, docs dirs without README and root dir links (boundary)', () => {
		assert.equal(
			toRepoRelative('D:\\a\\sveltesentio\\', 'd:\\a\\sveltesentio\\docs\\adr\\README.md'),
			'docs/adr/README.md',
		);
		assert.equal(
			rewriteDocHref('../assets', {
				fromDoc: 'docs/adr/README.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/tree/main/docs/assets`,
		);
		assert.equal(
			rewriteDocHref('../../', {
				fromDoc: 'docs/adr/README.md',
				classifyPath: SAMPLE_TREE,
			}),
			`${DEFAULT_REPO_URL}/tree/main`,
		);
	});
});

describe('createRewriteLinks in the mdsvex pipeline', () => {
	it('rewrites Markdown links and leaves code untouched (negative)', async () => {
		const rewrite = createRewriteLinks({
			repoRoot: '/repo',
			basePath: '/sveltesentio',
			classifyPath: SAMPLE_TREE,
		});
		const source = [
			'See [Contract](../principles.md#scope) and `[raw](../principles.md)`.',
			'',
			'```md',
			'[in-fence](../principles.md)',
			'```',
			'',
		].join('\n');
		const result = await compile_async(source, {
			filename: '/repo/docs/adr/README.md',
			parse_plugins: [escapeSvelte],
			rewrite,
		});
		assert.match(result.code, /href="\/sveltesentio\/docs\/principles#scope"/);
		assert.match(result.code, /\[raw\]\(\.\.\/principles\.md\)/);
		assert.match(result.code, /\[in-fence\]\(\.\.\/principles\.md\)/);
	});

	it(
		'resolves every link and heading anchor across all docs/**/*.md pages (boundary)',
		{ timeout: 120_000 },
		async () => {
			const files = docsFiles();
			assert.ok(files.length > 0, `no markdown found under ${DOCS_ROOT}`);
			const rewrite = createRewriteLinks({
				repoRoot: REPO_ROOT,
				basePath: '/sveltesentio',
				classifyPath: diskTree,
			});

			/** @type {Map<string, Set<string>>} */
			const idsBySlug = new Map();
			/** @type {Map<string, string[]>} */
			const hrefsBySlug = new Map();

			for (const file of files) {
				const rel = toRepoRelative(REPO_ROOT, file);
				assert.ok(rel !== null);
				const slug = rel.slice('docs/'.length, -'.md'.length);
				const result = await compile_async(readFileSync(file, 'utf8'), {
					filename: file,
					heading_ids: { slug: githubHeadingSlug },
					parse_plugins: [escapeSvelte],
					rewrite,
				});
				const ids = new Set(
					Array.from(result.code.matchAll(/\bid="([^"]+)"/gu), (match) => match[1]),
				);
				const hrefs = Array.from(
					result.code.matchAll(/<a\b[^>]*\bhref="([^"]+)"/gu),
					(match) => match[1],
				);
				idsBySlug.set(slug, ids);
				hrefsBySlug.set(slug, hrefs);
			}

			const deadRoutes = [];
			const missingIds = [];
			for (const [fromSlug, hrefs] of hrefsBySlug) {
				for (const href of hrefs) {
					if (href.startsWith('#')) {
						const id = href.slice(1);
						if (id !== '' && !idsBySlug.get(fromSlug)?.has(id)) {
							missingIds.push(`${fromSlug} -> #${id}`);
						}
						continue;
					}
					if (/^(?:https?:|mailto:|\/\/)/u.test(href)) continue;
					if (!href.startsWith('/sveltesentio/docs/')) {
						deadRoutes.push(`${fromSlug} -> ${href}`);
						continue;
					}
					const [targetPath, targetId = ''] = href.slice('/sveltesentio/docs/'.length).split('#');
					const decodedSlug = decodeURIComponent(targetPath);
					const targetIds = idsBySlug.get(decodedSlug);
					if (!targetIds) {
						deadRoutes.push(`${fromSlug} -> ${href}`);
					} else if (targetId !== '' && !targetIds.has(targetId)) {
						missingIds.push(`${fromSlug} -> ${href}`);
					}
				}
			}

			assert.deepEqual(deadRoutes, []);
			assert.deepEqual(missingIds, []);
		},
	);
});
