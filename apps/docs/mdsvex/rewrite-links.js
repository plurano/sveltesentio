/**
 * Pure link-rewriting and base-path helpers for the docs mdsvex pipeline.
 *
 * No filesystem I/O lives here: callers pass a `classifyPath(repoRelativePath)`
 * lookup returning `'file' | 'dir' | 'missing'`. That keeps every rule
 * deterministic and unit-testable in isolation across Linux, macOS and Windows.
 */
import { posix } from 'node:path';

export const DEFAULT_REPO_URL = 'https://github.com/plurano/sveltesentio';

const DOCS_DIR = 'docs';
const DOCS_PREFIX = 'docs/';
const MD_EXT = '.md';
const SCHEME_RE = /^[a-zA-Z][a-zA-Z\d+.-]*:/u;
const WINDOWS_DRIVE_RE = /^[A-Za-z]:/u;

/**
 * Type guard for a root-relative base path without a trailing slash.
 *
 * @param {string} value
 * @returns {value is `/${string}`}
 */
function isRootRelativeBase(value) {
	return value.startsWith('/') && value.length > 1 && !value.endsWith('/');
}

/**
 * Validate and normalize `DOCS_BASE_PATH` (`''` for `/`, `'/sveltesentio'` for Pages).
 *
 * @param {string | undefined} value
 * @returns {'' | `/${string}`}
 */
export function docsBase(value) {
	if (value === undefined || value === '') return '';
	if (isRootRelativeBase(value)) return value;
	throw new Error(
		`DOCS_BASE_PATH must be empty or start with '/' (without a trailing '/'), got '${value}'`,
	);
}

/**
 * GitHub-compatible heading slugger so `mdsvex` heading IDs match authored `#anchor` links.
 *
 * @param {string} text
 * @returns {string}
 */
export function githubHeadingSlug(text) {
	const cleaned = text
		.trim()
		.toLowerCase()
		.replace(/[^\p{L}\p{M}\p{N}\p{Pc} -]/gu, '')
		.replaceAll(' ', '-');
	return cleaned === '' ? 'section' : cleaned;
}

/**
 * Normalize a platform path to forward slashes and lowercase a Windows drive letter.
 *
 * @param {string} raw
 * @returns {string}
 */
function normalizeFsPath(raw) {
	const forward = raw.replaceAll('\\', '/').replace(/\/+$/u, '');
	return WINDOWS_DRIVE_RE.test(forward)
		? `${forward.slice(0, 1).toLowerCase()}${forward.slice(1)}`
		: forward;
}

/**
 * Convert an absolute file path to a POSIX path inside `repoRoot`, or `null` when outside.
 *
 * @param {string} repoRoot
 * @param {string} filePath
 * @returns {string | null}
 */
export function toRepoRelative(repoRoot, filePath) {
	const root = normalizeFsPath(repoRoot);
	const target = normalizeFsPath(filePath);
	const prefix = root === '' ? '/' : `${root}/`;
	if (!target.startsWith(prefix)) return null;
	const rel = posix.normalize(target.slice(prefix.length));
	if (rel === '' || rel === '.' || rel === '..' || rel.startsWith('../')) return null;
	return rel;
}

/**
 * True for pure `#anchor`, protocol-relative `//`, and any URI with a scheme (`https:`, `mailto:`).
 *
 * @param {string} href
 * @returns {boolean}
 */
function isUnchangedHref(href) {
	return href.startsWith('#') || href.startsWith('//') || SCHEME_RE.test(href);
}

/**
 * Split an `href` into its path, `?query` and `#anchor` parts.
 *
 * @param {string} href
 * @returns {{ rawPath: string, query: string, anchor: string }}
 */
function splitHref(href) {
	const hashAt = href.indexOf('#');
	const beforeHash = hashAt === -1 ? href : href.slice(0, hashAt);
	const anchor = hashAt === -1 ? '' : href.slice(hashAt);
	const queryAt = beforeHash.indexOf('?');
	const rawPath = queryAt === -1 ? beforeHash : beforeHash.slice(0, queryAt);
	const query = queryAt === -1 ? '' : beforeHash.slice(queryAt);
	return { rawPath, query, anchor };
}

/**
 * Decode URI escapes when valid; otherwise keep the raw text so malformed escapes never crash.
 *
 * @param {string} value
 * @returns {string}
 */
function safeDecode(value) {
	try {
		return decodeURIComponent(value);
	} catch {
		return value;
	}
}

/**
 * Resolve `rawPath` against `fromDoc` inside the repository; `null` if it climbs above root.
 *
 * @param {string} fromDoc
 * @param {string} rawPath
 * @returns {string | null}
 */
function resolveRepoTarget(fromDoc, rawPath) {
	const decoded = safeDecode(rawPath).replaceAll('\\', '/');
	const joined = decoded.startsWith('/')
		? posix.normalize(decoded.slice(1))
		: posix.normalize(posix.join(posix.dirname(fromDoc), decoded));
	const trimmed = joined === '.' ? '.' : joined.replace(/\/+$/u, '');
	if (trimmed === '' || trimmed === '..' || trimmed.startsWith('../')) return null;
	return trimmed;
}

/**
 * Build a site route URL for an existing `docs/**\/*.md` path.
 *
 * @param {string} base
 * @param {string} docRepoPath
 * @param {string} suffix
 * @returns {string}
 */
function docPageUrl(base, docRepoPath, suffix) {
	const slug = encodeURI(docRepoPath.slice(DOCS_PREFIX.length, -MD_EXT.length));
	return `${base}/docs/${slug}${suffix}`;
}

/**
 * Rewrite one Markdown `href` according to repository target existence and type.
 *
 * @param {string} href
 * @param {{
 *   fromDoc: string,
 *   basePath?: string | undefined,
 *   classifyPath: (repoPath: string) => 'file' | 'dir' | 'missing',
 *   repoUrl?: string | undefined,
 * }} options
 * @returns {string}
 */
export function rewriteDocHref(href, options) {
	if (typeof href !== 'string' || href === '' || isUnchangedHref(href)) return href;
	const { rawPath, query, anchor } = splitHref(href);
	if (rawPath === '') return href;

	const repoTarget = resolveRepoTarget(options.fromDoc, rawPath);
	if (repoTarget === null) return href;

	const base = docsBase(options.basePath);
	const suffix = `${query}${anchor}`;
	const kind = options.classifyPath(repoTarget);

	if (kind === 'file' && repoTarget.startsWith(DOCS_PREFIX) && repoTarget.endsWith(MD_EXT)) {
		return docPageUrl(base, repoTarget, suffix);
	}
	if (kind === 'dir' && (repoTarget === DOCS_DIR || repoTarget.startsWith(DOCS_PREFIX))) {
		const readmeTarget = `${repoTarget}/README.md`;
		if (options.classifyPath(readmeTarget) === 'file') {
			return docPageUrl(base, readmeTarget, suffix);
		}
	}

	const origin = (options.repoUrl ?? DEFAULT_REPO_URL).replace(/\/+$/u, '');
	const encoded = encodeURI(repoTarget);
	if (kind === 'dir') {
		return repoTarget === '.'
			? `${origin}/tree/main${suffix}`
			: `${origin}/tree/main/${encoded}${suffix}`;
	}
	return `${origin}/blob/main/${encoded}${suffix}`;
}

/**
 * Create the mdsvex `rewrite` option: the url of every Markdown link of a document
 * under `repoRoot` becomes a site route or a GitHub address. Image urls stay as written.
 *
 * @param {{
 *   repoRoot: string,
 *   basePath?: string | undefined,
 *   classifyPath: (repoPath: string) => 'file' | 'dir' | 'missing',
 *   repoUrl?: string | undefined,
 * }} options
 * @returns {(url: string, ctx: { filename: string | undefined, type: 'link' | 'image' }) => string | undefined}
 */
export function createRewriteLinks(options) {
	const { repoRoot, basePath, classifyPath, repoUrl } = options;
	return (url, { filename, type }) => {
		if (type !== 'link' || filename === undefined) return undefined;
		const fromDoc = toRepoRelative(repoRoot, filename);
		if (fromDoc === null) return undefined;
		return rewriteDocHref(url, { fromDoc, basePath, classifyPath, repoUrl });
	};
}
