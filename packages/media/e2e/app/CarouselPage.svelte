<script lang="ts">
	import embla from 'embla-carousel-svelte';
	import type { Action } from 'svelte/action';
	import Carousel from '../../src/Carousel.svelte';
	import type { EmblaParameterLike } from '../../src/carousel.js';

	/** Stands in for embla: writes on the viewport which action runs, and with which option. */
	function engine(name: string): Action<HTMLElement, EmblaParameterLike> {
		return (node, { options }) => {
			node.dataset.engine = name;
			node.dataset.loop = String(options.loop);
			return {
				update: (next) => {
					node.dataset.loop = String(next.options.loop);
				},
				destroy: () => {
					delete node.dataset.engine;
				},
			};
		};
	}

	const first = engine('first');
	const second = engine('second');
	const verticalCases = [
		{ label: 'Vertical', emblaAction: embla },
		{ label: 'Native', emblaAction: undefined },
	];
	let swapped = $state(false);
	let loop = $state(false);
	let duration = $state(25);
</script>

<main>
	<h1>Sample carousel</h1>
	<Carousel label="Titles" {loop} emblaAction={swapped ? second : first}>
		{#each [1, 2, 3] as n (n)}
			<a href="#slide-{n}">Slide {n}</a>
		{/each}
	</Carousel>
	<button type="button" onclick={() => (loop = true)}>Loop</button>
	<button type="button" onclick={() => (swapped = true)}>Swap</button>

	<Carousel label="Featured" loop {duration} emblaAction={embla}>
		{#each [1, 2, 3] as n (n)}
			<a href="#featured-{n}" style:flex="0 0 75%">Featured {n}</a>
		{/each}
	</Carousel>
	<button type="button" onclick={() => (duration = 12)}>Change duration</button>

	<Carousel label="Late loop" {loop} duration={0} emblaAction={embla}>
		{#each [1, 2, 3] as n (n)}
			<a href="#late-{n}" style:flex="0 0 75%">Late {n}</a>
		{/each}
	</Carousel>

	<Carousel label="Posters">
		{#each [1, 2, 3] as n (n)}
			<a href="#poster-{n}" style:flex="0 0 75%">Poster {n}</a>
		{/each}
	</Carousel>

	<div style="--ssentio-carousel-height: 120px">
		{#each verticalCases as { label, emblaAction } (label)}
			<Carousel {label} {loop} orientation="vertical" {emblaAction} duration={0}>
				{#each [1, 2, 3] as n (n)}
					<a href="#{label}-{n}" style:flex="0 0 100%">{label} {n}</a>
				{/each}
			</Carousel>
		{/each}
	</div>
</main>

<style>
	button {
		min-block-size: 32px;
	}
</style>
