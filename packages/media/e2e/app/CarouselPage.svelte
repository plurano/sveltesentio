<!-- One real `<Carousel>` whose action an app replaces while it is on screen. -->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import Carousel from '../../src/Carousel.svelte';
	import type { EmblaOptionsLike } from '../../src/carousel.js';

	/** Stands in for embla: writes on the viewport which action runs, and with which option. */
	function engine(name: string): Action<HTMLElement, EmblaOptionsLike> {
		return (node, options) => {
			node.dataset.engine = name;
			node.dataset.loop = String(options.loop);
			return {
				update: (next) => {
					node.dataset.loop = String(next.loop);
				},
				destroy: () => {
					delete node.dataset.engine;
				},
			};
		};
	}

	const first = engine('first');
	const second = engine('second');
	let swapped = $state(false);
	let loop = $state(false);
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
</main>
