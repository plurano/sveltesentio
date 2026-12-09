import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { compile_async } from 'mdsvex/compile';
import { parse } from 'svelte/compiler';
import { createEscapeSvelte, escapeSvelte } from './escape-svelte.js';

const DOCS_ROOT = join(dirname(fileURLToPath(import.meta.url)), '../../../docs');
const FILENAME = '/virtual/doc.md';
const MAX_NODES = 1_000_000;
const MAX_DOCS = 2_000;
const LIVE = new Set([
	'ExpressionTag',
	'HtmlTag',
	'RenderTag',
	'ConstTag',
	'IfBlock',
	'EachBlock',
	'AwaitBlock',
	'KeyBlock',
	'SnippetBlock',
	'Component',
	'SvelteComponent',
	'SvelteElement',
]);
const CHILD_KEYS = ['fragment', 'consequent', 'alternate', 'body', 'pending', 'then', 'catch'];

/**
 * Compile markdown with mdsvex 1 and the plugin, reading the source from memory.
 *
 * @param {string} source - markdown document
 * @returns {Promise<string>} the Svelte component mdsvex writes
 */
async function render(source) {
	const plugin = createEscapeSvelte(() => source);
	const result = await compile_async(source, { filename: FILENAME, parse_plugins: [plugin] });
	return result.code;
}

/**
 * List the node types in a Svelte component that would run, not show as text.
 *
 * @param {string} code - Svelte component source
 * @returns {string[]} live node types, in document order of discovery
 */
function liveNodes(code) {
	const ast = parse(code, { modern: true });
	const stack = [...ast.fragment.nodes];
	const found = [];
	for (let seen = 0; stack.length > 0 && seen < MAX_NODES; seen += 1) {
		const node = stack.pop();
		if (LIVE.has(node.type)) found.push(node.type);
		for (const key of CHILD_KEYS) {
			if (node[key]?.nodes) stack.push(...node[key].nodes);
		}
	}
	return found;
}

/**
 * Every markdown file under the repo's docs/ tree, walked without recursion.
 *
 * @returns {string[]} absolute paths
 */
function docsFiles() {
	const dirs = [DOCS_ROOT];
	const files = [];
	for (let i = 0; i < dirs.length && i < MAX_DOCS; i += 1) {
		for (const entry of readdirSync(dirs[i], { withFileTypes: true })) {
			const path = join(dirs[i], entry.name);
			if (entry.isDirectory()) dirs.push(path);
			else if (entry.name.endsWith('.md')) files.push(path);
		}
	}
	return files;
}

describe('escapeSvelte', () => {
	it('shows an expression in prose as text (positive)', { timeout: 20_000 }, async () => {
		const code = await render('Try again in {seconds}s.\n');
		assert.deepEqual(liveNodes(code), []);
		assert.match(code, /Try again in <span>&#123;seconds&#125;<\/span>s\./);
	});

	it('shows an expression in a table cell as text (positive)', { timeout: 20_000 }, async () => {
		const code = await render('| key | text |\n|---|---|\n| a | in {seconds}s |\n');
		assert.deepEqual(liveNodes(code), []);
		assert.match(code, /<td>in <span>&#123;seconds&#125;<\/span>s<\/td>/);
	});

	it('shows a Svelte tag as text (positive)', { timeout: 20_000 }, async () => {
		const code = await render('{@html markup}\n');
		assert.deepEqual(liveNodes(code), []);
		assert.match(code, /&#123;@html markup&#125;/);
	});

	it('escapes a brace that closes nothing (positive)', { timeout: 20_000 }, async () => {
		const open = await render('a lone { brace\n');
		const close = await render('a lone } brace\n');
		assert.deepEqual([...liveNodes(open), ...liveNodes(close)], []);
		assert.match(open, /<p>a lone &#123; brace<\/p>/);
		assert.match(close, /<p>a lone &#125; brace<\/p>/);
	});

	it(
		'escapes braces inside an authored <code> element (positive)',
		{ timeout: 20_000 },
		async () => {
			const code = await render('Call <code>run({ dry: true })</code> first.\n');
			assert.deepEqual(liveNodes(code), []);
			assert.match(code, /<code>run\(<span>&#123; dry: true &#125;<\/span>\)<\/code>/);
		},
	);

	it(
		'leaves code spans and fences as mdsvex renders them (negative)',
		{ timeout: 20_000 },
		async () => {
			const source = 'Use `{x}` here.\n\n```js\nconst a = { b: 1 };\n```\n';
			const plain = await compile_async(source, { filename: FILENAME });
			assert.equal(await render(source), plain.code);
		},
	);

	it('keeps authored HTML elements (negative)', { timeout: 20_000 }, async () => {
		const code = await render('<details><summary>More</summary>Body</details>\n');
		assert.match(code, /<details><summary>More<\/summary>Body<\/details>/);
	});

	it('keeps the frontmatter metadata export (negative)', { timeout: 20_000 }, async () => {
		const code = await render('---\ntitle: Page\n---\n\n# Heading {x}\n');
		assert.match(code, /export const metadata = \{"title":"Page"\}/);
		assert.deepEqual(liveNodes(code), []);
	});

	it('refuses a Svelte block with the file and line (negative)', { timeout: 20_000 }, async () => {
		await assert.rejects(
			render('Intro\n\n{#if ready}\nshown\n{/if}\n'),
			/virtual\/doc\.md:3 opens a Svelte \{#if\} block/,
		);
	});

	it(
		'refuses an expression when mdsvex gives no filename (negative)',
		{ timeout: 20_000 },
		async () => {
			const plugin = createEscapeSvelte(() => '{x}\n');
			await assert.rejects(compile_async('{x}\n', { parse_plugins: [plugin] }), /gave no filename/);
		},
	);

	it('handles empty, nested and edge-of-line braces (boundary)', { timeout: 20_000 }, async () => {
		const code = await render('{x} starts, {} is empty, {a: {b}} nests, ends {y}\n');
		assert.deepEqual(liveNodes(code), []);
		assert.match(code, /<span>&#123;x&#125;<\/span> starts/);
		assert.match(code, /<span>&#123;&#125;<\/span> is empty/);
		assert.match(code, /<span>&#123;a: &#123;b&#125;&#125;<\/span> nests/);
		assert.match(code, /ends <span>&#123;y&#125;<\/span>/);
	});

	it('leaves no live Svelte in any page of docs/ (boundary)', { timeout: 120_000 }, async () => {
		const files = docsFiles();
		assert.ok(files.length > 0, `no markdown found under ${DOCS_ROOT}`);
		const live = [];
		for (const file of files) {
			const source = readFileSync(file, 'utf8');
			const result = await compile_async(source, { filename: file, parse_plugins: [escapeSvelte] });
			const nodes = liveNodes(result.code);
			if (nodes.length > 0) live.push(`${file}: ${nodes.join(', ')}`);
		}
		assert.deepEqual(live, []);
	});
});
