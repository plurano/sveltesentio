import type { Component } from 'svelte';

/**
 * Build-time markdown registry.
 *
 * Every `.md` under the repo's `docs/` tree is globbed twice:
 *  - eager `?raw` for title/nav extraction (cheap string work),
 *  - lazy component import for the catch-all route to render on demand.
 *
 * Paths are relative to this file (`apps/docs/src/lib/`), so the repo
 * `docs/` directory sits three levels up.
 */
const rawModules = import.meta.glob<string>('../../../../docs/**/*.md', {
	query: '?raw',
	import: 'default',
	eager: true,
});

const componentModules = import.meta.glob('../../../../docs/**/*.md') as Record<
	string,
	() => Promise<{ default: Component }>
>;

const DOCS_PREFIX = '../../../../docs/';

/** A single rendered doc page. */
export interface DocEntry {
	/** URL slug, e.g. `principles` or `adr/0001-zod-v4-floor`. */
	slug: string;
	/** Human title pulled from the first `# ` heading (fallback: filename). */
	title: string;
	/** Top-level navigation section. */
	section: DocSection;
	/** Lazy loader for the compiled mdsvex Svelte component. */
	load: () => Promise<{ default: Component }>;
}

export type DocSection = 'start' | 'compose' | 'reference' | 'compliance' | 'status' | 'adr';

function pathToSlug(filePath: string): string {
	const rel = filePath.slice(DOCS_PREFIX.length);
	return rel.replace(/\.md$/, '');
}

function sectionForSlug(slug: string): DocSection {
	if (slug.startsWith('compose/')) return 'compose';
	if (slug.startsWith('compliance/')) return 'compliance';
	if (slug.startsWith('migrations/')) return 'status';
	if (slug.startsWith('adr/')) return 'adr';
	return 'reference';
}

function extractTitle(raw: string, slug: string): string {
	for (const line of raw.split('\n')) {
		const match = /^#\s+(.+?)\s*$/.exec(line);
		if (match && match[1]) return match[1].replace(/`/g, '');
	}
	const tail = slug.split('/').pop() ?? slug;
	return tail;
}

function slugRank(slug: string): number {
	if (slug === 'principles') return 0;
	if (slug === 'ux-principles') return 1;
	if (slug.endsWith('/README') && slug.split('/').length === 2) return 2;
	return 3;
}

function compareEntries(a: DocEntry, b: DocEntry): number {
	const rankDiff = slugRank(a.slug) - slugRank(b.slug);
	return rankDiff !== 0 ? rankDiff : a.slug.localeCompare(b.slug);
}

function buildEntries(): DocEntry[] {
	const list: DocEntry[] = [];
	for (const [filePath, raw] of Object.entries(rawModules)) {
		const loader = componentModules[filePath];
		if (!loader) continue;
		const slug = pathToSlug(filePath);
		list.push({
			slug,
			title: extractTitle(raw, slug),
			section: sectionForSlug(slug),
			load: loader,
		});
	}
	list.sort(compareEntries);
	return list;
}

const entries = buildEntries();
const bySlug = new Map(entries.map((entry) => [entry.slug, entry]));

/** All doc entries in display order. */
export function allDocs(): DocEntry[] {
	return entries;
}

/** Lookup one doc by slug, or `undefined`. */
export function docBySlug(slug: string): DocEntry | undefined {
	return bySlug.get(slug);
}

/** Every slug — used to enumerate prerender entries. */
export function allSlugs(): string[] {
	return entries.map((entry) => entry.slug);
}

/** Count of individual composition recipe pages (excluding the `compose/README` index). */
export function composeRecipeCount(): number {
	return entries.filter((entry) => entry.section === 'compose' && entry.slug !== 'compose/README')
		.length;
}

/** A nav group rendered in the sidebar. */
export interface NavGroup {
	section: DocSection;
	label: string;
	docs: DocEntry[];
}

const SECTION_LABELS: Record<DocSection, string> = {
	start: 'Start',
	compose: 'Guides',
	reference: 'Reference',
	compliance: 'Compliance',
	status: 'Status',
	adr: 'Decisions',
};

export const SECTION_ORDER: readonly DocSection[] = [
	'start',
	'compose',
	'reference',
	'compliance',
	'status',
	'adr',
];

/** Sidebar navigation grouped by section, in `SECTION_ORDER` display order. */
export function navGroups(): NavGroup[] {
	const groups: NavGroup[] = [];
	for (const section of SECTION_ORDER) {
		const docs = entries.filter((entry) => entry.section === section);
		if (section !== 'start' && docs.length === 0) continue;
		groups.push({ section, label: SECTION_LABELS[section], docs });
	}
	return groups;
}
