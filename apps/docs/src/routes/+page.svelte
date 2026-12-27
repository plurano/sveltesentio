<script lang="ts">
	import { resolve } from '$app/paths';
	import LiveShowcase from '#lib/components/LiveShowcase.svelte';
	import type { PackageEntry } from '#lib/packages.js';

	interface PageData {
		packages: PackageEntry[];
		publicCount: number;
		composeCount: number;
		minVersion: string;
		maxVersion: string;
	}

	let { data }: { data: PageData } = $props();

	const installCommand =
		'pnpm add @sveltesentio/core @sveltesentio/query @sveltesentio/api @sveltesentio/ui';

	let copyState = $state<'idle' | 'copied' | 'failed'>('idle');

	/** How long the result of a copy stays on the button. */
	const COPY_RESET_MS = 4_000;
	const copyTexts = {
		idle: { button: 'Copy', name: 'Copy install command' },
		copied: { button: 'Copied', name: 'Copied the install command' },
		failed: { button: 'Failed', name: 'Failed to copy the install command' },
	} as const;
	const published = $derived(data.packages.filter((pkg) => !pkg.isPrivate));

	async function copyInstallCommand(): Promise<void> {
		// Back to the start text first, so a second copy is announced again.
		copyState = 'idle';
		try {
			await navigator.clipboard.writeText(installCommand);
			copyState = 'copied';
		} catch {
			copyState = 'failed';
		}
	}

	$effect(() => {
		if (copyState === 'idle') return;
		const timer = setTimeout(() => (copyState = 'idle'), COPY_RESET_MS);
		return () => clearTimeout(timer);
	});
</script>

<svelte:head>
	<title>sveltesentio: ready-made parts for SvelteKit apps</title>
</svelte:head>

<header class="hero">
	<div class="hero-intro">
		<h1>svelte<span class="hero-brand-accent">sentio</span></h1>
		<p class="lede">
			sveltesentio is a set of npm packages that add the common parts of a web app to SvelteKit:
			buttons and dialogs, forms, sign-in, typed API calls, translations, charts and more.
		</p>
		<p class="lede">
			If you build apps with SvelteKit, you probably write these parts again for every project. Here
			each part is its own package, so you add only the ones you need.
		</p>
		<div class="hero-actions">
			<a class="hero-btn hero-btn--primary" href={resolve('/start')}>Get started</a>
			<a class="hero-btn" href="#live-components">Try the components</a>
		</div>
	</div>

	<div class="hero-install" role="group" aria-label="Install command">
		<p class="hero-install-label">Install</p>
		<div class="install-box">
			<pre class="install-pre"><code>{installCommand}</code></pre>
			<button
				type="button"
				class="copy-btn"
				onclick={copyInstallCommand}
				aria-label={copyTexts[copyState].name}
			>
				{copyTexts[copyState].button}
			</button>
		</div>
		<p class="visually-hidden" role="status">
			{copyState === 'idle' ? '' : copyTexts[copyState].name}
		</p>
		<p class="hero-meta">
			Needs Node 24 or later · below version 1.0, so updates can change things
		</p>
	</div>
</header>

<section class="home-section" aria-labelledby="start-here-heading">
	<h2 id="start-here-heading">Start here</h2>
	<ol class="start-steps">
		<li>
			<a class="step-title" href={resolve('/start')}>Getting started</a>
			<p>Three steps from an empty folder to an app with a styled, working button.</p>
		</li>
		<li>
			<a class="step-title" href={resolve('/docs/[...slug]', { slug: 'principles' })}>
				How we build it
			</a>
			<p>The rules for code, security and accessibility that every package follows.</p>
		</li>
		<li>
			<a class="step-title" href={resolve('/docs/[...slug]', { slug: 'compose/README' })}>
				Recipes
			</a>
			<p>
				{data.composeCount} guides for common jobs, with these packages or with well-known libraries directly.
			</p>
		</li>
		<li>
			<a class="step-title" href="#packages-heading">Packages</a>
			<p>
				All {data.publicCount} published packages, with a link to each on npm.
			</p>
		</li>
	</ol>
</section>

<section class="home-section" id="live-components" aria-labelledby="live-components-heading">
	<h2 id="live-components-heading">Live components</h2>
	<p class="section-note">
		These are the real components from <code>@sveltesentio/ui</code>. Click them, or use the
		keyboard.
	</p>
	<LiveShowcase packages={data.packages} />
</section>

<section class="home-section" aria-labelledby="packages-heading">
	<h2 id="packages-heading">Packages ({published.length})</h2>
	<p class="section-note">The version shown is the one this page was built from.</p>
	<ul class="package-grid">
		{#each published as pkg (pkg.name)}
			<li class="package-card">
				<div class="package-head">
					<h3>{pkg.name}</h3>
					<span class="version">v{pkg.version}</span>
				</div>
				{#if pkg.description}
					<p>{pkg.description}</p>
				{/if}
				<a class="npm-link" href={pkg.npmUrl} rel="external noreferrer">npm</a>
			</li>
		{/each}
	</ul>
</section>

<section class="home-section status-panel" aria-labelledby="status-heading">
	<h2 id="status-heading">Status</h2>
	<p>
		All {data.publicCount} published packages are still below version 1.0 (today
		<code>v{data.minVersion}</code>
		to <code>v{data.maxVersion}</code>). Until then a minor release can contain a breaking change.
		The changelog of the package then lists it under "BREAKING CHANGES", and so do its
		<a href="https://github.com/plurano/sveltesentio/releases" rel="external noreferrer">
			release notes
		</a>.
	</p>
	<ul class="status-links">
		<li>
			<a href="https://github.com/plurano/sveltesentio/releases" rel="external noreferrer">
				Releases
			</a>
		</li>
		<li>
			<a href="https://github.com/plurano/sveltesentio/milestones" rel="external noreferrer">
				Milestones
			</a>
		</li>
		<li>
			<a href={resolve('/docs/[...slug]', { slug: 'migrations/README' })}>
				Migration guides (SvelteKit 3, Zod 4, Video.js 10)
			</a>
		</li>
	</ul>
</section>

<section class="home-section" aria-labelledby="name-heading">
	<h2 id="name-heading">The name</h2>
	<p>
		sveltesentio joins Svelte, the framework, and the Latin word <em>sentio</em>, "I perceive, I
		sense". Say it SVELT-SEN-tee-oh.
	</p>
</section>

<style>
	.visually-hidden {
		position: absolute;
		width: 1px;
		height: 1px;
		margin: -1px;
		overflow: hidden;
		clip-path: inset(50%);
		white-space: nowrap;
	}

	.hero {
		background: linear-gradient(
			135deg,
			var(--banner-ink) 0%,
			var(--banner-panel) 60%,
			var(--banner-ink) 100%
		);
		border: 1px solid var(--hero-line);
		border-radius: 14px;
		color: var(--hero-fg);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 1.5rem 2.25rem;
		padding: clamp(1.35rem, 3.5vw, 2.5rem);
		margin-bottom: 2.5rem;
	}

	@media (min-width: 60rem) {
		.hero {
			grid-template-columns: minmax(0, 1.05fr) minmax(0, 0.95fr);
			align-items: center;
		}
	}

	.hero h1 {
		color: var(--hero-fg);
		font-size: clamp(2.1rem, 5vw, 3rem);
		letter-spacing: -0.025em;
		line-height: 1.15;
		margin: 0 0 0.6rem;
	}

	.hero-brand-accent {
		color: var(--banner-cyan);
	}

	.lede {
		font-size: 1.05rem;
		color: var(--hero-muted);
		margin: 0 0 0.85rem;
		max-width: 40rem;
	}

	.hero code {
		background: var(--hero-code-bg);
		color: var(--hero-fg);
		border: 1px solid var(--hero-line);
	}

	.hero-actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.75rem;
		margin-top: 1.35rem;
	}

	.hero-btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		padding: 0.6rem 1.2rem;
		border-radius: 8px;
		border: 1.5px solid var(--banner-cyan);
		color: var(--banner-cyan);
		font-weight: 600;
		font-size: 0.92rem;
	}

	.hero-btn--primary {
		background: var(--banner-cyan);
		color: var(--banner-ink);
	}

	.hero-btn:hover,
	.hero-btn:focus-visible {
		background: var(--hero-fg);
		border-color: var(--hero-fg);
		color: var(--banner-ink);
		text-decoration: none;
	}

	.hero-btn:focus-visible {
		outline-color: var(--hero-fg);
	}

	.hero-install {
		min-width: 0;
	}

	.hero-install-label {
		margin: 0 0 0.45rem;
		font-size: 0.75rem;
		font-weight: 700;
		letter-spacing: 0.06em;
		text-transform: uppercase;
		color: var(--hero-muted);
	}

	.install-box {
		display: flex;
		align-items: stretch;
		gap: 0.5rem;
		background: var(--hero-code-bg);
		border: 1px solid var(--hero-line);
		border-radius: 10px;
		padding: 0.5rem 0.6rem;
		min-width: 0;
	}

	.install-pre {
		flex: 1;
		margin: 0;
		padding: 0.35rem 0.4rem;
		border: 0;
		background: transparent;
		color: var(--hero-fg);
		font-size: 0.85rem;
		min-width: 0;
		white-space: pre-wrap;
	}

	.install-pre code {
		border: 0;
		background: transparent;
	}

	.copy-btn {
		flex-shrink: 0;
		align-self: center;
		padding: 0.4rem 0.75rem;
		border-radius: 6px;
		border: 1px solid var(--hero-line);
		background: var(--banner-panel);
		color: var(--hero-fg);
		font-size: 0.8rem;
		font-weight: 600;
	}

	.copy-btn:hover,
	.copy-btn:focus-visible {
		border-color: var(--banner-cyan);
		color: var(--banner-cyan);
	}

	.hero-meta {
		margin: 0.55rem 0 0;
		font-size: 0.78rem;
		font-family: var(--font-mono);
		color: var(--hero-muted);
	}

	.home-section {
		margin-bottom: 2.75rem;
	}

	.home-section h2 {
		font-size: 1.5rem;
		letter-spacing: -0.015em;
		margin: 0 0 0.4rem;
	}

	.section-note {
		margin: 0;
		color: var(--muted);
	}

	.start-steps {
		counter-reset: start-step;
		list-style: none;
		margin: 1rem 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 11.5rem), 1fr));
		gap: 0.9rem;
	}

	.start-steps li {
		counter-increment: start-step;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.4rem;
	}

	.start-steps li::before {
		content: counter(start-step);
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 1.65rem;
		height: 1.65rem;
		border-radius: 999px;
		background: var(--accent);
		color: var(--accent-fg);
		font-size: 0.8rem;
		font-weight: 700;
		margin-bottom: 0.15rem;
	}

	.step-title {
		font-weight: 650;
		font-size: 0.96rem;
	}

	.start-steps li p {
		margin: 0;
		font-size: 0.86rem;
		color: var(--muted);
	}

	.package-grid {
		list-style: none;
		margin: 1rem 0 0;
		padding: 0;
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
		gap: 1rem;
	}

	.package-card {
		background: var(--surface-card);
		border: 1px solid var(--border);
		border-radius: 10px;
		padding: 1rem;
		display: flex;
		flex-direction: column;
		gap: 0.5rem;
	}

	.package-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		justify-content: space-between;
		gap: 0.1rem 0.5rem;
	}

	.package-head h3 {
		margin: 0;
		font-size: 0.92rem;
		font-family: var(--font-mono);
		overflow-wrap: anywhere;
	}

	.version {
		color: var(--muted);
		font-size: 0.78rem;
		font-family: var(--font-mono);
		white-space: nowrap;
	}

	.package-card p {
		margin: 0;
		font-size: 0.88rem;
		color: var(--muted);
		flex: 1;
	}

	.npm-link {
		font-size: 0.84rem;
		font-weight: 600;
		align-self: flex-start;
	}

	.status-panel {
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 12px;
		padding: 1.25rem 1.4rem;
	}

	.status-panel p {
		margin: 0.5rem 0 1rem;
	}

	.status-links {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-wrap: wrap;
		gap: 0.65rem 1.25rem;
		font-weight: 600;
		font-size: 0.92rem;
	}
</style>
