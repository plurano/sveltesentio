<script lang="ts">
	import '@fontsource-variable/inter';
	import '@fontsource-variable/jetbrains-mono';
	import '../app.css';
	import ThemeToggle from '@sveltesentio/ui/theme-toggle/component';
	import { browser } from '$app/environment';
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { untrack, type Snippet } from 'svelte';
	import { canonicalUrl } from '#lib/canonical.js';
	import type { NavGroup } from '#lib/docs.js';
	import { siteTheme } from '#lib/theme.svelte.js';

	interface LayoutData {
		nav: NavGroup[];
	}

	let { data, children }: { data: LayoutData; children: Snippet } = $props();

	/** Phones start with the page list closed so the page itself comes first. */
	let menuOpen = $state(false);

	// Connect once: `connect` reads the state it sets, and a rerun would undo the reader's choice.
	$effect(() => untrack(() => siteTheme.connect()));
	$effect(() => {
		// The page is server-rendered: until this mark is set, its controls do not react yet.
		document.documentElement.dataset.hydrated = 'true';
	});
	function closeMenu(): void {
		menuOpen = false;
	}
	afterNavigate(closeMenu);

	function trimTrailingSlash(pathname: string): string {
		return pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
	}

	const isHealthyPage = $derived(page.status < 400);
	const canonical = $derived(
		isHealthyPage && !page.data.hasNoAddress
			? canonicalUrl(page.url.pathname, resolve('/'))
			: undefined,
	);
	const activePath = $derived(trimTrailingSlash(page.url.pathname));
	const isHomeActive = $derived(isHealthyPage && activePath === trimTrailingSlash(resolve('/')));
	const isStartActive = $derived(
		isHealthyPage && activePath === trimTrailingSlash(resolve('/start')),
	);
	const currentSlug = $derived(isHealthyPage ? (page.params.slug ?? '') : '');

	function isOpenGroup(group: NavGroup): boolean {
		return group.section === 'start' || group.docs.some((doc) => doc.slug === currentSlug);
	}

	// The lists open without a script. Svelte sets `open` again when it takes over the page, which
	// would close a list the reader opened before that; so remember those lists here.
	const openedEarly = untrack(() =>
		browser
			? data.nav.filter(
					(group) =>
						!isOpenGroup(group) &&
						document.querySelector(`details[data-section="${group.section}"][open]`) !== null,
				)
			: [],
	).map((group) => group.section);
</script>

<svelte:head>
	{#if canonical}
		<link rel="canonical" href={canonical} />
	{/if}
</svelte:head>

<div class="layout">
	<a class="skip-link" href="#main">Skip to content</a>
	<aside class="sidebar" aria-label="Documentation navigation">
		<div class="sidebar-top">
			<a class="brand" href={resolve('/')}>
				<span class="brand-mark" aria-hidden="true">s</span>
				<span>sveltesentio</span>
			</a>
			<ThemeToggle mode={siteTheme.mode} onchange={(next) => siteTheme.setMode(next)} />
		</div>
		<button
			type="button"
			class="menu-btn"
			aria-expanded={menuOpen}
			aria-controls="site-nav"
			onclick={() => (menuOpen = !menuOpen)}
		>
			{menuOpen ? 'Close menu' : 'Browse the docs'}
		</button>
		<nav id="site-nav" class={{ open: menuOpen }}>
			{#each data.nav as group (group.section)}
				<details
					class="nav-group"
					data-section={group.section}
					open={isOpenGroup(group) || openedEarly.includes(group.section)}
				>
					<summary class="nav-label"><h2>{group.label}</h2></summary>
					<ul>
						{#if group.section === 'start'}
							<li>
								<a
									href={resolve('/')}
									class={{ active: isHomeActive }}
									aria-current={isHomeActive ? 'page' : undefined}
								>
									Overview
								</a>
							</li>
							<li>
								<a
									href={resolve('/start')}
									class={{ active: isStartActive }}
									aria-current={isStartActive ? 'page' : undefined}
								>
									Getting started
								</a>
							</li>
						{/if}
						{#if group.section === 'reference'}
							<li>
								<!-- A link to a part of the same page is no navigation for `afterNavigate`. -->
								<a href={resolve('/#packages-heading')} onclick={closeMenu}>Packages</a>
							</li>
						{/if}
						{#if group.section === 'status'}
							<li>
								<a href={resolve('/#status-heading')} onclick={closeMenu}>Release status (0.x)</a>
							</li>
						{/if}
						{#each group.docs as doc (doc.slug)}
							<li>
								<a
									href={resolve('/docs/[...slug]', { slug: doc.slug })}
									class={{ active: currentSlug === doc.slug }}
									aria-current={currentSlug === doc.slug ? 'page' : undefined}
								>
									{doc.title}
								</a>
							</li>
						{/each}
					</ul>
				</details>
			{/each}
		</nav>
	</aside>
	<main id="main" class="content" tabindex="-1">
		{@render children()}
	</main>
</div>

<style>
	.layout {
		display: grid;
		/* A bare 1fr track has an automatic minimum, the longest code line; minmax(0, 1fr)
		   lets code blocks and tables scroll inside their own box (WCAG 2.2 SC 1.4.10). */
		grid-template-columns: var(--sidebar-width) minmax(0, 1fr);
		min-height: 100vh;
	}

	.skip-link {
		position: absolute;
		left: -999px;
		top: 0;
		background: var(--accent);
		color: var(--accent-fg);
		padding: 0.5rem 1rem;
		z-index: 10;
	}

	.skip-link:focus {
		left: 0;
	}

	.sidebar {
		border-right: 1px solid var(--border);
		background: var(--surface);
		padding: 1.25rem 1rem 1.5rem;
		position: sticky;
		top: 0;
		height: 100vh;
		overflow-y: auto;
	}

	.sidebar-top {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem;
		margin-bottom: 1.25rem;
	}

	.brand {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		font-weight: 700;
		font-size: 1.15rem;
		color: var(--fg);
	}

	.brand:hover {
		color: var(--fg);
		text-decoration: none;
	}

	.brand-mark {
		display: grid;
		place-items: center;
		width: 1.8rem;
		height: 1.8rem;
		border-radius: 7px;
		background: var(--banner-ink);
		color: var(--banner-cyan);
		border: 1px solid var(--hero-line);
		font-weight: 700;
	}

	nav ul {
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.nav-group {
		margin-top: 1.2rem;
	}

	.nav-group:first-child {
		margin-top: 0;
	}

	.nav-label {
		font-size: 0.72rem;
		text-transform: uppercase;
		letter-spacing: 0.06em;
		color: var(--muted);
		margin: 0 0 0.4rem;
		padding: 0.2rem 0;
		font-weight: 700;
		cursor: pointer;
	}

	.nav-label h2 {
		display: inline;
		margin: 0;
		font: inherit;
	}

	.menu-btn {
		display: none;
	}

	nav li a {
		display: block;
		padding: 0.28rem 0.55rem;
		border-radius: 6px;
		color: var(--fg);
		font-size: 0.875rem;
		line-height: 1.4;
	}

	nav li a:hover {
		background: var(--code-bg);
		color: var(--fg);
		text-decoration: none;
	}

	nav li a.active {
		background: var(--accent);
		color: var(--accent-fg);
		font-weight: 600;
	}

	/* The skip link moves focus here; the page itself needs no ring. */
	.content:focus {
		outline: none;
	}

	.content {
		padding: 2.25rem clamp(1.25rem, 4vw, 3.5rem);
		max-width: 66rem;
		margin: 0 auto;
		width: 100%;
	}

	@media (max-width: 48rem) {
		.layout {
			grid-template-columns: minmax(0, 1fr);
		}

		.sidebar {
			position: static;
			height: auto;
			border-right: none;
			border-bottom: 1px solid var(--border);
			padding-block: 0.75rem;
		}

		.sidebar-top {
			margin-bottom: 0.5rem;
		}

		/* Without scripting the button cannot work, so the list stays open. */
		@media (scripting: enabled) {
			.menu-btn {
				display: block;
				width: 100%;
				padding: 0.5rem 0.75rem;
				border: 1px solid var(--border);
				border-radius: 8px;
				background: var(--bg);
				font-weight: 600;
				text-align: left;
			}

			nav {
				margin-top: 1rem;
			}

			nav:not(.open) {
				display: none;
			}
		}
	}
</style>
