// Release Please updates manifests, so README status text must survive a release unchanged. Links from
// a README or a package's AGENTS.md to a path of the repository must name one that exists.
import assert from 'node:assert/strict';
import { existsSync, globSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import { JSDOM } from 'jsdom';
import { marked } from 'marked';

const root = new URL('../', import.meta.url);

const release = /\bv?\d+\.\d+\.\d+\b/i;

/**
 * Source lines outside code blocks. Lines of a list or a quote are indented, so none opens a section.
 * A heading becomes one `## text` line, whichever way it is written.
 * @param {string} source
 */
function proseOf(source) {
	/** @type {string[]} */
	const lines = [];
	const pending = marked.lexer(source).map((token) => ({ token, indent: '' }));
	while (pending.length > 0) {
		const { token, indent } = /** @type {(typeof pending)[number]} */ (pending.shift());
		// Code blocks are examples: a comment such as `## Setup` in one opens no section.
		if (token.type === 'code') continue;
		const inner =
			token.type === 'list'
				? token.items
				: ['list_item', 'blockquote'].includes(token.type)
					? token.tokens
					: undefined;
		if (token.type === 'heading') {
			lines.push(`${indent}${'#'.repeat(token.depth)} ${token.text.replace(/\s*\n\s*/g, ' ')}`);
		} else if (inner) pending.unshift(...inner.map((child) => ({ token: child, indent: '  ' })));
		else lines.push(...token.raw.split(/\r?\n/).map((line) => indent + line));
	}
	return lines;
}

/** @param {string} source */
function versionClaims(source) {
	let section = '';
	return proseOf(source).filter((line) => {
		const heading = /^##\s+(.+)/.exec(line);
		if (heading) {
			section = heading[1].trim().toLowerCase();
			if (/^status\b/.test(section)) section = 'status';
		}
		if (!release.test(line)) return false;
		const history = ['licence', 'license', 'compatibility'].includes(section);
		if (/^\s*#{2,6}\s/.test(line)) return heading !== null || !history;
		if (/^(?:the )?packages$/.test(section)) {
			return line.includes('@sveltesentio/') && line.includes('|');
		}
		if (section === 'status') return true;
		if (/^\s*\|/.test(line) && section !== 'usage' && !history) {
			return /\b(?:landed|shipped|released)\s+\(?v?\d+\.\d+\.\d+\b/i.test(line);
		}
		// The opening summary may also mention a minimum tool version.
		return (
			section === '' && /(?:\bv|@sveltesentio\/[\w-]+@|\bversion\s+)\d+\.\d+\.\d+\b/i.test(line)
		);
	});
}

/**
 * An address as the URL standard reads it: spaces and control characters around it, and tabs and
 * line breaks inside it, do not count. Any other space, such as a no-break space, is part of it.
 * @param {string} text
 */
function addressOf(text) {
	const kept = [...text].map((character) => (character <= ' ' ? ' ' : character)).join('');
	const start = kept.length - kept.replace(/^ +/, '').length;
	return text.slice(start, kept.replace(/ +$/, '').length).replace(/[\t\n\r]/g, '');
}

/**
 * Addresses in a `srcset`, split as the HTML standard does: at ASCII spaces, and at a comma only
 * after an address and outside parentheses.
 * @param {string} srcset
 */
function srcsetTargets(srcset) {
	const candidate =
		/[^\t\n\f\r ,](?:[^\t\n\f\r ]*[^\t\n\f\r ,])?(?:[\t\n\f\r ](?:[^,(]|\([^)]*(?:\)|$))*)?/g;
	const candidates = srcset.match(candidate) ?? [''];
	return candidates.map((text) => text.split(/[\t\n\f\r ]/)[0]);
}

/**
 * Targets of links and images that name no path inside the repository. `/x` starts at its root.
 * The rendered page is read, so Markdown and HTML count alike and character references are decoded.
 * @param {string} source @param {URL} base
 */
function brokenPaths(source, base) {
	const page = JSDOM.fragment(marked.parse(source, { async: false }));
	const targets = [...page.querySelectorAll('[href], [src], [srcset]')].flatMap((element) => [
		...['href', 'src'].flatMap((name) => element.getAttribute(name) ?? []),
		...(element.hasAttribute('srcset') ? srcsetTargets(element.getAttribute('srcset')) : []),
	]);
	return targets.map(addressOf).filter((target) => {
		if (target === '' || /^file:/i.test(target)) return true;
		if (/^(?:[a-z][a-z\d+.-]*:|#|\/\/)/i.test(target)) return false;
		const url = target.startsWith('/') ? new URL(`.${target}`, root) : new URL(target, base);
		return !url.href.startsWith(root.href) || !existsSync(url);
	});
}

test('links to repository paths name paths that exist', () => {
	const paths = globSync('packages/*/{README,AGENTS}.md', { cwd: root });
	assert.ok(paths.length > 0);
	const broken = ['README.md', ...paths].flatMap((path) => {
		const base = new URL(path, root);
		return brokenPaths(readFileSync(base, 'utf8'), base).map((link) => `${path}: ${link}`);
	});
	assert.deepEqual(broken, []);
});

test('a link or image to a missing path is found in Markdown and in HTML', () => {
	const base = new URL('../README.md', import.meta.url);
	for (const [source, target] of [
		['[a](docs/missing.md#part)', 'docs/missing.md#part'],
		['[a]( docs/missing.md "title")', 'docs/missing.md'],
		['[a](<docs/my file.md>)', 'docs/my%20file.md'],
		['[a](docs/missing(1).md)', 'docs/missing(1).md'],
		['[a](/docs/missing.md)', '/docs/missing.md'],
		['![a](docs/missing.png)', 'docs/missing.png'],
		['[a][ref]\n\n[ref]: docs/missing.md', 'docs/missing.md'],
		['| a |\n| - |\n| [a](docs/missing.md) |', 'docs/missing.md'],
		['[outside](../)', '../'],
		['<div>\n  <img src="docs/missing.svg" alt="a" />\n</div>', 'docs/missing.svg'],
		["text <a href='docs/missing.md'>a</a>", 'docs/missing.md'],
		['<source srcset="LICENSE 1x, docs/missing.png 2x">', 'docs/missing.png'],
		['[a](docs/a&amp;b.md)', 'docs/a&b.md'],
		['[a]()', ''],
		['![a]()', ''],
		['<a href="  ">a</a>', ''],
		['<a href=" docs/missing.md ">a</a>', 'docs/missing.md'],
		['<img srcset="" alt="a">', ''],
		['<img srcset="LICENSE, docs/missing.png" alt="a">', 'docs/missing.png'],
		['<img srcset="https://example.org/a?w=1,2 1x, docs/b,c.png 2x" alt="a">', 'docs/b,c.png'],
		['[a](file:///LICENSE)', 'file:///LICENSE'],
		['<a href="fi&#10;le:LICENSE">a</a>', 'file:LICENSE'],
		['<a href="&#1;file:LICENSE">a</a>', 'file:LICENSE'],
		['<a href="LICENSE&#160;">a</a>', 'LICENSE\u00a0'],
		['<img srcset="LICENSE&#160;1x" alt="a">', 'LICENSE\u00a01x'],
		['<img srcset="LICENSE a(1,2), docs/missing.png 2x" alt="a">', 'docs/missing.png'],
	]) {
		assert.deepEqual(brokenPaths(source, base), [target], source);
	}
});

test('existing paths, web addresses, anchors and code are not refused', () => {
	const base = new URL('../packages/core/README.md', import.meta.url);
	for (const source of [
		'[a](<../../LICENSE>) [b](/LICENSE) [c](../../docs/) [d](package.json#L1)',
		'[a](https://example.org/x) [b](<https://example.org/x>) [c](//example.org/x)',
		'<a href=" https://example.org ">a</a>',
		'<a href="&#10;/LICENSE">a</a> <a href="ht&#9;tps://example.org">a</a>',
		'<img srcset="https://example.org/image?w=100,200 1x" alt="a">',
		'<img srcset="https://example.org/a 1x, https://example.org/b 2x" alt="a">',
		'[a](#top) [b](mailto:a@example.org)',
		'`[a](docs/missing.md)` `<a href="docs/missing.md">`',
		'<!-- <img src="docs/missing.svg"> -->',
		'[a](../../LICENSE?a=1&amp;b=2) [b](../../&#76;ICENSE)',
		'```ts\nhandlers[kind](event);\n```',
	]) {
		assert.deepEqual(brokenPaths(source, base), [], source);
	}
});

test('README status and npm table point readers to the registry for current versions', () => {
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
	assert.equal(versionClaims('## Usage\n\n> ### Adapters (v0.6.0)').length, 1);
	assert.equal(versionClaims('## Usage\n\n- ### Adapters (v0.6.0)').length, 1);
	assert.equal(versionClaims('## Licence (v0.6.0)').length, 1);
	assert.deepEqual(versionClaims('## Usage\n\nAdapters v1.2.3\n---'), ['## Adapters v1.2.3']);
	assert.deepEqual(versionClaims('Status\n---\n\nShipped v1.2.2'), ['Shipped v1.2.2']);
	assert.deepEqual(versionClaims('## Status\n\n```sh\n## Setup 1.2.3\n```\n\nShipped v1.2.2'), [
		'Shipped v1.2.2',
	]);
});

test('code inside a list or a quote is an example, the text around it is not', () => {
	for (const [open, rest] of [
		['- ', '  '],
		['> ', '> '],
		['- - ', '    '],
	]) {
		const block = ['Run:', '', '```sh', '## Setup 1.2.3', '```'];
		const nested = block.map((line, index) => (index === 0 ? open : rest) + line).join('\n');
		assert.deepEqual(versionClaims(`## Status\n\n${nested}\n\nShipped v1.2.2`), ['Shipped v1.2.2']);
		assert.equal(versionClaims(`## Status\n\n${open}Shipped v1.2.2`).length, 1);
	}
});

test('both spellings of license permit release history', () => {
	for (const section of ['License', 'Licence']) {
		assert.deepEqual(versionClaims(`## ${section}\n| First release | Released 0.2.0 |`), []);
		assert.deepEqual(versionClaims(`## ${section}\n### Releases up to 0.6.0`), []);
		assert.deepEqual(versionClaims(`## ${section} ##\n### First release 1.2.3`), []);
	}
});
