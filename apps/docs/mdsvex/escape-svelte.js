/**
 * mdsvex parse plugin: keep every Svelte expression in the docs as text.
 *
 * The site renders the repo's `docs/**\/*.md`, which are plain markdown that
 * GitHub renders too, so no Svelte syntax in them is meant to run. mdsvex 1
 * reads `{seconds}` as an expression and `{@html x}` as a Svelte tag, and its
 * renderer writes a `{` that closes nothing as it stands, which Svelte then
 * reads as the start of an expression. Left alone, a table cell such as
 * "Try again in {seconds}s." prerenders as a reference to an undeclared name.
 *
 * Allow-list stance: no Svelte syntax node is kept live. An expression or tag
 * becomes a `<span>` holding its source as plugin text, which the renderer
 * escapes; a stray brace in text becomes plugin text the same way; a Svelte
 * block (`{#if}`, `{#each}`) stops the build, since it holds markdown that a
 * span cannot keep, and the author writes it in code or escapes it as `\{`.
 *
 * Code spans, fences and the frontmatter are not text in the parse tree, so
 * mdsvex escapes them itself and this plugin never sees them.
 */
import { readFileSync } from 'node:fs';

/**
 * The parts of an mdsvex node view this plugin reads and writes
 * (@mdsvex/parse PLUGINS.md "The Node View").
 *
 * @typedef {object} NodeView
 * @property {string} type - node type, writable
 * @property {Record<string, unknown>} attrs - node attributes, writable
 * @property {{ start: { offset: number, line: number }, end: { offset: number } }} position - source range
 * @property {(type: string, text: string) => unknown} append - adds a child; a `text` child is escaped on render
 */

/**
 * @typedef {object} PluginContext
 * @property {string | undefined} filename - path of the document being parsed
 */

/**
 * @typedef {object} TextRun
 * @property {string} text - adjacent text of one parent, as written
 * @property {(start: number, end: number, type: string, text: string) => unknown} replace - puts plugin text in place of a range
 */

/** Upper bound on the characters one text run is scanned for braces. */
const MAX_RUN_CHARS = 1_000_000;

/**
 * Read a document's source as the parser saw it.
 *
 * @param {string} filename - absolute path mdsvex gives as `ctx.filename`
 * @returns {string} the file's text
 */
function readDocument(filename) {
	return readFileSync(filename, 'utf8');
}

/**
 * Cache each document's source while mdsvex parses it.
 *
 * @param {(filename: string) => string} readSource - returns a document's source
 * @returns {{ sourceOf: (ctx: PluginContext) => string, forget: (ctx: PluginContext) => void }}
 *   the source of the document being parsed, and its release once parsed
 */
function createSourceCache(readSource) {
	/** @type {Map<string, string>} one entry per document being parsed */
	const sources = new Map();
	return {
		sourceOf(ctx) {
			if (ctx.filename === undefined) {
				throw new TypeError(
					'escape-svelte: mdsvex gave no filename, so the source of the expression is unknown',
				);
			}
			let source = sources.get(ctx.filename);
			if (source === undefined) {
				source = readSource(ctx.filename);
				sources.set(ctx.filename, source);
			}
			return source;
		},
		forget(ctx) {
			if (ctx.filename !== undefined) sources.delete(ctx.filename);
		},
	};
}

/**
 * Turn an expression or tag node into a span showing its source.
 *
 * @param {NodeView} node - a `mustache` or `svelte_tag` node
 * @param {string} source - source of the document the node is in
 */
function keepAsText(node, source) {
	const { start, end } = node.position;
	node.type = 'html';
	node.attrs.tag = 'span';
	node.append('text', source.slice(start.offset, end.offset));
}

/**
 * Refuse a Svelte block: its branches hold markdown a span cannot keep.
 *
 * @param {NodeView} node - a `svelte_block` node
 * @param {PluginContext} ctx - mdsvex plugin context
 */
function refuseBlock(node, ctx) {
	const where = `${ctx.filename ?? '<source>'}:${node.position.start.line}`;
	throw new SyntaxError(
		`escape-svelte: ${where} opens a Svelte {#${node.attrs.tag}} block; docs markdown keeps no live Svelte, write it in code or as \\{#${node.attrs.tag}`,
	);
}

/**
 * Put every brace of a text run back as plugin text, which the renderer escapes.
 *
 * @param {TextRun} run - one run of document text
 */
function escapeBraces(run) {
	const text = run.text;
	const limit = Math.min(text.length, MAX_RUN_CHARS);
	for (let i = 0; i < limit; i += 1) {
		if (text[i] === '{' || text[i] === '}') run.replace(i, i + 1, 'text', text[i]);
	}
}

/**
 * Build the plugin.
 *
 * @param {(filename: string) => string} [readSource] - returns the source of
 *   the document named by `ctx.filename`; tests pass their own
 * @returns {object} sequential mdsvex parse plugin (parse_plugins entry)
 */
export function createEscapeSvelte(readSource = readDocument) {
	const cache = createSourceCache(readSource);
	/**
	 * @param {NodeView} node - a `mustache` or `svelte_tag` node
	 * @param {PluginContext} ctx - mdsvex plugin context
	 */
	const keep = (node, ctx) => keepAsText(node, cache.sourceOf(ctx));
	return {
		name: 'sveltesentio-escape-svelte',
		sequential: true,
		// also the text of authored <code>/<kbd> elements and escaped characters
		all_text: true,
		text: escapeBraces,
		mustache: { parse: keep },
		svelte_tag: { parse: keep },
		svelte_block: { parse: refuseBlock },
		/**
		 * Drop the cached source once the document is parsed.
		 *
		 * @param {unknown} _root - root node view, unused
		 * @param {PluginContext} ctx - mdsvex plugin context
		 */
		document(_root, ctx) {
			cache.forget(ctx);
		},
	};
}

/** The plugin the docs site registers, reading each document from disk. */
export const escapeSvelte = createEscapeSvelte();
