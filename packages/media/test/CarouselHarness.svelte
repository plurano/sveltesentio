<!--
Test-only harness: Carousel requires a `children` snippet for its slides, which
cannot be constructed in plain `.ts`. This wrapper forwards every prop through
and supplies three deterministic, focusable slides the tests assert against.
-->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import Carousel from '../src/Carousel.svelte';
	import type { CarouselPreset, EmblaParameterLike } from '../src/carousel.js';

	interface Props {
		label: string;
		preset?: CarouselPreset;
		loop?: boolean;
		emblaAction?: Action<HTMLElement, EmblaParameterLike> | undefined;
	}

	const { label, preset, loop, emblaAction }: Props = $props();
</script>

<Carousel {label} {preset} {loop} {emblaAction}>
	{#each [1, 2, 3] as n (n)}
		<a class="slide" href="#slide-{n}" data-testid="slide-{n}">Slide {n}</a>
	{/each}
</Carousel>
