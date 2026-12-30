<!--
Test-only harness: Carousel requires a `children` snippet for its slides, which
cannot be constructed in plain `.ts`. This wrapper forwards every prop through
and supplies three deterministic, focusable slides the tests assert against.
-->
<script lang="ts">
	import type { Action } from 'svelte/action';
	import Carousel from '../src/Carousel.svelte';
	import type {
		CarouselOptionsInput,
		CarouselPreset,
		EmblaParameterLike,
	} from '../src/carousel.js';

	interface Props extends CarouselOptionsInput {
		label: string;
		preset?: CarouselPreset;
		emblaAction?: Action<HTMLElement, EmblaParameterLike> | undefined;
	}

	const props: Props = $props();
</script>

<Carousel {...props}>
	{#each [1, 2, 3] as n (n)}
		<a class="slide" href="#slide-{n}" data-testid="slide-{n}">Slide {n}</a>
	{/each}
</Carousel>
