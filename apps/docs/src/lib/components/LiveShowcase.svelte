<script lang="ts">
	import Button from '@sveltesentio/ui/button/component';
	import type { ColumnDef } from '@sveltesentio/ui/data';
	import DataTable from '@sveltesentio/ui/data/table';
	import Input from '@sveltesentio/ui/input/component';
	import ThemeToggle from '@sveltesentio/ui/theme-toggle/component';
	import type { PackageEntry } from '#lib/packages.js';
	import { siteTheme } from '#lib/theme.svelte.js';

	let { packages }: { packages: readonly PackageEntry[] } = $props();

	let clicks = $state(0);
	let filterQuery = $state('');

	const published = $derived(packages.filter((pkg) => !pkg.isPrivate));
	const sampleRows = $derived(published.slice(0, 6));
	const hasWhitespace = $derived(/\s/u.test(filterQuery));
	const matchingCount = $derived.by(() => {
		const needle = filterQuery.trim().toLowerCase();
		if (needle === '') return published.length;
		return published.filter(
			(pkg) =>
				pkg.name.toLowerCase().includes(needle) || pkg.description.toLowerCase().includes(needle),
		).length;
	});

	const columns: readonly ColumnDef<PackageEntry>[] = [
		{ id: 'name', header: 'Package', accessor: (row) => row.name },
		{ id: 'version', header: 'Version', accessor: (row) => `v${row.version}` },
		{ id: 'description', header: 'Purpose', accessor: (row) => row.description },
	];

	const buttonSnippet = `import Button from '@sveltesentio/ui/button/component';

let clicks = $state(0);

<Button onclick={() => (clicks += 1)}>Run check</Button>
<Button variant="secondary">Secondary</Button>
<Button variant="outline">Outline</Button>`;

	const inputSnippet = `import Input from '@sveltesentio/ui/input/component';

let query = $state('');
const hasWhitespace = $derived(/\\s/u.test(query));

<label for="pkg-filter">Filter packages</label>
<Input id="pkg-filter" bind:value={query} invalid={hasWhitespace} />`;

	const tableSnippet = `import DataTable from '@sveltesentio/ui/data/table';
import type { ColumnDef } from '@sveltesentio/ui/data';

type Pkg = { name: string; version: string };
const packages: Pkg[] = [{ name: '@sveltesentio/ui', version: '0.10.1' }];
const columns: ColumnDef<Pkg>[] = [
	{ id: 'name', header: 'Package', accessor: (p) => p.name },
	{ id: 'version', header: 'Version', accessor: (p) => p.version },
];

<DataTable rows={packages} {columns} label="Packages" rowKey={(p) => p.name} />`;

	const themeSnippet = `import ThemeToggle from '@sveltesentio/ui/theme-toggle/component';
import { resolveMode, serializeThemeCookie, type ThemeMode } from '@sveltesentio/ui/theme-toggle';

let mode = $state<ThemeMode>('system');

function applyMode(next: ThemeMode) {
	mode = next;
	document.cookie = serializeThemeCookie(next);
	const prefersDark = matchMedia('(prefers-color-scheme: dark)').matches;
	document.documentElement.classList.toggle('dark', resolveMode(next, prefersDark) === 'dark');
}

<ThemeToggle {mode} showLabel onchange={applyMode} />`;
</script>

<div class="showcase-grid">
	<article class="demo-card" aria-labelledby="demo-button-heading">
		<div class="demo-head">
			<h3 id="demo-button-heading">Button variants</h3>
			<span class="demo-status" data-testid="live-button-count" aria-live="polite">
				Activated {clicks}
				{clicks === 1 ? 'time' : 'times'}
			</span>
		</div>
		<p class="demo-note">Six looks for the same button. The colours come from the design tokens.</p>
		<div class="demo-stage button-row">
			<Button onclick={() => (clicks += 1)}>Run check</Button>
			<Button variant="secondary" onclick={() => (clicks += 1)}>Secondary</Button>
			<Button variant="outline" onclick={() => (clicks += 1)}>Outline</Button>
			<Button variant="ghost" onclick={() => (clicks += 1)}>Ghost</Button>
			<Button variant="destructive" onclick={() => (clicks = 0)}>Reset</Button>
			<Button variant="link" onclick={() => (clicks += 1)}>Link action</Button>
		</div>
		<pre class="demo-code"><code>{buttonSnippet}</code></pre>
	</article>

	<article class="demo-card" aria-labelledby="demo-input-heading">
		<div class="demo-head">
			<h3 id="demo-input-heading">Input with label</h3>
			<span class="demo-status" data-testid="live-input-matches" aria-live="polite">
				{matchingCount} of {published.length} matched
			</span>
		</div>
		<p class="demo-note">
			A native <code>&lt;input&gt;</code> you can bind to. Type a space to see the error state.
		</p>
		<div class="demo-stage input-stage">
			<label class="field-label" for="live-package-filter">Filter packages</label>
			<Input
				id="live-package-filter"
				bind:value={filterQuery}
				invalid={hasWhitespace}
				aria-describedby="live-package-filter-hint"
				placeholder="@sveltesentio/ui"
			/>
			<p id="live-package-filter-hint" class={['field-hint', hasWhitespace && 'field-hint--error']}>
				{#if hasWhitespace}
					Package names contain no spaces.
				{:else}
					Type a package name or keyword to count matching modules.
				{/if}
			</p>
		</div>
		<pre class="demo-code"><code>{inputSnippet}</code></pre>
	</article>

	<article class="demo-card demo-card--wide" aria-labelledby="demo-table-heading">
		<div class="demo-head">
			<h3 id="demo-table-heading">Sortable DataTable</h3>
			<span class="demo-status">Click or press Enter on any column header to sort</span>
		</div>
		<p class="demo-note">
			The column headers work with mouse and keyboard, and tell screen readers how the table is
			sorted.
		</p>
		<div class="demo-stage table-wrap">
			<DataTable
				rows={sampleRows}
				{columns}
				label="Published packages sample"
				rowKey={(row) => row.name}
			/>
		</div>
		<pre class="demo-code"><code>{tableSnippet}</code></pre>
	</article>

	<article class="demo-card demo-card--wide" aria-labelledby="demo-theme-heading">
		<div class="demo-head">
			<h3 id="demo-theme-heading">Theme toggle</h3>
			<span class="demo-status" data-testid="live-theme-state">
				Mode: {siteTheme.mode} ({siteTheme.resolved})
			</span>
		</div>
		<p class="demo-note">
			Cycles <code>light</code> → <code>dark</code> → <code>system</code>, stores the choice in a
			<code>theme</code> cookie and changes the colours of the whole page.
		</p>
		<div class="demo-stage theme-stage">
			<ThemeToggle
				mode={siteTheme.mode}
				showLabel={true}
				onchange={(next) => siteTheme.setMode(next)}
			/>
		</div>
		<pre class="demo-code"><code>{themeSnippet}</code></pre>
	</article>
</div>

<style>
	.showcase-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 22rem), 1fr));
		gap: 1.25rem;
		margin-top: 1rem;
	}

	.demo-card {
		background: var(--surface-card);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 1.25rem;
		display: flex;
		flex-direction: column;
		gap: 0.75rem;
		min-width: 0;
	}

	.demo-card--wide {
		grid-column: 1 / -1;
	}

	.demo-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.5rem;
	}

	.demo-head h3 {
		margin: 0;
		font-size: 1.05rem;
	}

	.demo-status {
		font-size: 0.8rem;
		font-family: var(--font-mono);
		color: var(--muted);
	}

	.demo-note {
		margin: 0;
		font-size: 0.9rem;
		color: var(--muted);
	}

	.demo-stage {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 8px;
		padding: 1rem;
	}

	.button-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.6rem;
	}

	.input-stage {
		display: flex;
		flex-direction: column;
		gap: 0.45rem;
	}

	.field-label {
		font-size: 0.875rem;
		font-weight: 600;
	}

	.field-hint {
		margin: 0;
		font-size: 0.8rem;
		color: var(--muted);
	}

	.field-hint--error {
		color: var(--color-destructive);
		font-weight: 500;
	}

	.theme-stage {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	.table-wrap {
		overflow-x: auto;
		padding: 0;
		--ssentio-datatable-columns: minmax(11rem, 1.15fr) minmax(5.5rem, 0.45fr) minmax(14rem, 2fr);
	}

	.table-wrap :global(.ssentio-datatable) {
		min-width: 31rem;
		font-size: 0.875rem;
	}

	.table-wrap :global(.ssentio-datatable__row) {
		border-top: 1px solid var(--border);
	}

	.table-wrap :global(.ssentio-datatable__row--head) {
		border-top: 0;
		border-bottom: 1px solid var(--border);
		background: var(--code-bg);
	}

	.table-wrap :global(.ssentio-datatable__cell) {
		padding: 0.6rem 0.85rem;
		display: flex;
		align-items: center;
		gap: 0.35rem;
	}

	.table-wrap :global(.ssentio-datatable__cell--head[aria-sort='ascending'])::after {
		content: '↑';
		color: var(--link);
	}

	.table-wrap :global(.ssentio-datatable__cell--head[aria-sort='descending'])::after {
		content: '↓';
		color: var(--link);
	}

	.table-wrap :global(.ssentio-datatable__cell--head[aria-sort='none'])::after {
		content: '↕';
		color: var(--muted);
	}

	/* Wrapped, not scrolled: a scroll box would need its own tab stop (WCAG 2.1.1). */
	.demo-code {
		margin: 0;
		font-size: 0.8rem;
		white-space: pre-wrap;
		overflow-wrap: anywhere;
	}
</style>
