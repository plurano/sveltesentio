<script lang="ts">
	import { resolve } from '$app/paths';

	let { heading, message }: { heading: string | number; message: string } = $props();
</script>

<svelte:head>
	<title>{heading} — sveltesentio docs</title>
</svelte:head>

<section class="error" aria-labelledby="error-heading">
	<h1 id="error-heading">{heading}</h1>
	<p>{message}</p>
	<p class="actions">
		<a href={resolve('/')}>Back to overview</a>
		<span aria-hidden="true">·</span>
		<a href={resolve('/start')}>Getting started</a>
	</p>
</section>

<style>
	.error {
		padding: 3rem 0;
	}

	.error h1 {
		font-size: 4rem;
		line-height: 1.1;
		margin: 0 0 0.5rem;
		color: var(--accent);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin-top: 1rem;
	}
</style>
