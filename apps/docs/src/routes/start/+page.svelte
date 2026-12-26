<script lang="ts">
	import Button from '@sveltesentio/ui/button/component';
	import { resolve } from '$app/paths';

	let count = $state(0);

	const installSnippet = `pnpm dlx sv create . --template minimal --types ts --add tailwindcss="plugins:none" --install pnpm
pnpm add @sveltesentio/ui`;

	const cssSnippet = `@import 'tailwindcss';
@import '@sveltesentio/ui/tailwind.css';

@theme inline {
  --color-background: var(--color-background);
  --color-foreground: var(--color-foreground);
  --color-card: var(--color-card);
  --color-card-foreground: var(--color-card-foreground);
  --color-popover: var(--color-popover);
  --color-popover-foreground: var(--color-popover-foreground);
  --color-primary: var(--color-primary);
  --color-primary-foreground: var(--color-primary-foreground);
  --color-secondary: var(--color-secondary);
  --color-secondary-foreground: var(--color-secondary-foreground);
  --color-muted: var(--color-muted);
  --color-muted-foreground: var(--color-muted-foreground);
  --color-accent: var(--color-accent);
  --color-accent-foreground: var(--color-accent-foreground);
  --color-destructive: var(--color-destructive);
  --color-destructive-foreground: var(--color-destructive-foreground);
  --color-border: var(--color-border);
  --color-input: var(--color-input);
  --color-ring: var(--color-ring);
}`;

	const buttonPageSnippet = [
		'<script lang="ts">',
		"\timport Button from '@sveltesentio/ui/button/component';",
		"\timport { themeCss } from '@sveltesentio/ui/tokens';",
		'',
		'\tlet clicks = $state(0);',
		'</' + 'script>',
		'',
		'<svelte:head>',
		"\t<svelte:element this={'style'}>{themeCss()}</svelte:element>",
		'</svelte:head>',
		'',
		'<main class="min-h-screen bg-background p-6 text-foreground">',
		'\t<Button onclick={() => (clicks += 1)}>',
		"\t\tClicked {clicks} {clicks === 1 ? 'time' : 'times'}",
		'\t</Button>',
		'</main>',
	].join('\n');
</script>

<svelte:head>
	<title>Getting started — sveltesentio</title>
</svelte:head>

<article class="prose start-guide">
	<h1>Getting started</h1>
	<p>
		Three steps take an empty folder to a styled, working button. You need Node 24 or later and
		<a href="https://pnpm.io/installation" rel="external noreferrer">pnpm</a>.
	</p>

	<h2 id="install">1. Create the app and add the packages</h2>
	<p>
		The Svelte command line tool sets up SvelteKit with Tailwind CSS 4. Run this in an empty folder:
	</p>
	<pre><code>{installSnippet}</code></pre>

	<h2 id="tailwind-setup">2. Register the components and design tokens</h2>
	<p>
		Replace <code>src/routes/layout.css</code>. The second import lets Tailwind see the classes the
		components use; the <code>@theme</code> block turns the design tokens into utilities such as
		<code>bg-primary</code>:
	</p>
	<pre><code>{cssSnippet}</code></pre>

	<h2 id="first-component">3. Render your first <code>Button</code></h2>
	<p>
		Replace <code>src/routes/+page.svelte</code>. <code>themeCss()</code> writes the default light
		and dark token values into the page. In an app with more than one page, move its import into the
		script of <code>src/routes/+layout.svelte</code>. Then move the
		<code>&lt;svelte:element …&gt;</code> line into the <code>&lt;svelte:head&gt;</code> that this
		file already has, and remove the empty <code>&lt;svelte:head&gt;</code> from the page.
	</p>
	<pre><code>{buttonPageSnippet}</code></pre>
	<p>Start the app with <code>pnpm dev</code>. This is the same button, live:</p>

	<div class="live-preview" role="group" aria-label="First Button live preview">
		<Button onclick={() => (count += 1)}>
			Clicked {count}
			{count === 1 ? 'time' : 'times'}
		</Button>
		<Button variant="outline" onclick={() => (count = 0)}>Reset</Button>
	</div>

	<h2 id="next-steps">Next steps</h2>
	<ul>
		<li>
			<a href={resolve('/docs/[...slug]', { slug: 'principles' })}>Engineering principles</a> — error
			handling, clock injection, security, and accessibility rules.
		</li>
		<li>
			<a href={resolve('/docs/[...slug]', { slug: 'ux-principles' })}>UX principles</a> — desktop, 10-foot,
			handheld, and dashboard interface presets.
		</li>
		<li>
			<a href={resolve('/docs/[...slug]', { slug: 'compose/theming' })}>Theming recipe</a> and
			<a href={resolve('/docs/[...slug]', { slug: 'compose/theming-flash-free' })}>
				Flash-free dark mode
			</a>
			— cookie-backed SSR and three-tier palette overrides; the default <code>.dark</code> class switches
			the scheme.
		</li>
		<li>
			<a href={resolve('/docs/[...slug]', { slug: 'compose/README' })}>Composition guides</a> — full index
			of SvelteKit recipes across auth, data, media, AI, and realtime.
		</li>
	</ul>
</article>

<style>
	.start-guide {
		overflow-wrap: break-word;
	}

	.start-guide h1 {
		font-size: clamp(1.9rem, 4vw, 2.45rem);
		margin-top: 0;
	}

	.start-guide h2 {
		margin-top: 2.25rem;
		padding-bottom: 0.3rem;
		border-bottom: 1px solid var(--border);
	}

	/* Wrapped, not scrolled: a scroll box would need its own tab stop (WCAG 2.1.1). */
	.start-guide pre {
		white-space: pre-wrap;
		overflow-wrap: anywhere;
		tab-size: 2;
	}

	.live-preview {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
		padding: 1rem 1.15rem;
		margin: 1rem 0 1.5rem;
		background: var(--surface);
		border: 1px solid var(--border);
		border-radius: 10px;
	}
</style>
