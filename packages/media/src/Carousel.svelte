<!--
@component
Carousel — a preset-aware a11y envelope over `embla-carousel-svelte` (ADR-0012).
embla v8 ships no built-in a11y, and shadcn's generated wrapper leaves three
obligations to the caller; this shell bakes them in: the `./carousel`
`buildCarouselOptions` reduced-motion breakpoint, WCAG 2.5.8 nav-button
target-size per interface preset, and the `role="region"` /
`aria-roledescription="carousel"` + keyboard envelope.

Pass the default export of `embla-carousel-svelte` as `emblaAction` for dragging
and snapping. Omit it for native scroll snap. There is no `plugins` prop because
autoplay needs a pause control (WCAG 2.2.2). Apps supply that control and wrap
the action so that it adds the plugin on mount and on update; the package README
shows how.

For `orientation="vertical"`, set `--ssentio-carousel-height` on an ancestor
to bound the viewport (default `auto`).
-->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import type { Action } from 'svelte/action';
	import {
		buildCarouselOptions,
		carouselPrefersReducedMotion,
		navButtonTargetPx,
		type CarouselOptionsInput,
		type CarouselPreset,
		type EmblaParameterLike,
	} from './carousel.js';

	type EmblaAction = Action<HTMLElement, EmblaParameterLike>;

	interface Navigation {
		scrollPrev(): void;
		scrollNext(): void;
	}

	function isNavigation(value: unknown): value is Navigation {
		return (
			typeof value === 'object' &&
			value !== null &&
			'scrollPrev' in value &&
			typeof value.scrollPrev === 'function' &&
			'scrollNext' in value &&
			typeof value.scrollNext === 'function'
		);
	}

	interface Props extends CarouselOptionsInput {
		/** Accessible name for the carousel region — required. */
		label: string;
		/** Slides. Each item should render its own focusable content. */
		children: Snippet;
		/** Interface preset governing nav-button target size. Default `desktop`. */
		preset?: CarouselPreset | undefined;
		/**
		 * The `embla-carousel-svelte` action (its default export). When omitted the
		 * region degrades to native CSS scroll-snap.
		 */
		emblaAction?: EmblaAction | undefined;
	}

	const { label, children, preset = 'desktop', emblaAction, ...optionsInput }: Props = $props();

	const options = $derived(buildCarouselOptions(optionsInput));
	// Two steps on purpose: a new attachment remounts embla and loses the scroll
	// position. The first step only changes when the action itself does.
	const action = $derived(emblaAction);
	const attachEmbla = $derived(action && createAttachment(action));
	const targetPx = $derived(navButtonTargetPx(preset));
	let viewport = $state<HTMLDivElement | null>(null);
	let api: Navigation | undefined;

	function createAttachment(start: EmblaAction) {
		return (node: HTMLElement) => {
			function onInit(event: Event) {
				if (event instanceof CustomEvent && isNavigation(event.detail)) api = event.detail;
			}
			node.addEventListener('emblaInit', onInit);
			let current = untrack(() => options);
			const handle = untrack(() => start(node, { options: current, plugins: [] }));
			// An effect of its own, not `fromAction`: before Svelte 5.61.1 that one updates
			// embla ahead of the new layout, and embla would measure the old one.
			$effect(() => {
				if (options === current) return;
				current = options;
				untrack(() => handle?.update?.({ options: current, plugins: [] }));
			});
			return () => {
				node.removeEventListener('emblaInit', onInit);
				api = undefined;
				handle?.destroy?.();
			};
		};
	}

	function scrollByPage(direction: -1 | 1): void {
		if (api) {
			if (direction === -1) api.scrollPrev();
			else api.scrollNext();
			return;
		}
		const el = viewport;
		if (!el) return;
		const instant = options.duration === 0 || carouselPrefersReducedMotion();
		const behavior = instant ? 'auto' : 'smooth';
		if (options.axis === 'y') el.scrollBy({ top: direction * el.clientHeight, behavior });
		else el.scrollBy({ left: direction * el.clientWidth, behavior });
	}
</script>

<!-- A named <section> is an implicit landmark `region`; aria-roledescription
	relabels it as a carousel per the WAI-ARIA carousel pattern. -->
<section class="ssentio-carousel" aria-roledescription="carousel" aria-label={label}>
	{#if attachEmbla}
		<div
			class="ssentio-carousel__viewport"
			data-axis={options.axis}
			bind:this={viewport}
			{@attach attachEmbla}
		>
			<div
				class={[
					'ssentio-carousel__container',
					{ 'ssentio-carousel__container--loop': options.loop },
				]}
			>
				{@render children()}
			</div>
		</div>
	{:else}
		<div
			class="ssentio-carousel__viewport ssentio-carousel__viewport--native"
			data-axis={options.axis}
			bind:this={viewport}
		>
			<div class="ssentio-carousel__container">{@render children()}</div>
		</div>
	{/if}

	<div class="ssentio-carousel__nav">
		<button
			type="button"
			class="ssentio-carousel__btn"
			style="min-width:{targetPx}px;min-height:{targetPx}px"
			aria-label="Previous slide"
			onclick={() => scrollByPage(-1)}
		>
			‹
		</button>
		<button
			type="button"
			class="ssentio-carousel__btn"
			style="min-width:{targetPx}px;min-height:{targetPx}px"
			aria-label="Next slide"
			onclick={() => scrollByPage(1)}
		>
			›
		</button>
	</div>
</section>

<style>
	.ssentio-carousel {
		--carousel-gap: 0.5rem;
		display: flex;
		flex-direction: column;
		gap: var(--carousel-gap);
	}

	.ssentio-carousel__viewport {
		overflow: hidden;
	}

	.ssentio-carousel__viewport--native {
		overflow-x: auto;
		scroll-snap-type: x mandatory;
	}

	.ssentio-carousel__container {
		display: flex;
		gap: var(--carousel-gap);
	}

	.ssentio-carousel__viewport[data-axis='y'] {
		block-size: var(--ssentio-carousel-height, auto);
	}

	[data-axis='y'] > .ssentio-carousel__container {
		/* Embla measures the container to determine the page size. */
		block-size: 100%;
		flex-direction: column;
	}

	.ssentio-carousel__viewport--native[data-axis='y'] {
		overflow-x: hidden;
		overflow-y: auto;
		scroll-snap-type: y mandatory;
	}

	.ssentio-carousel__viewport--native > .ssentio-carousel__container > :global(*) {
		scroll-snap-align: start;
	}

	/* Embla measures the wrap gap from the last slide's end margin. */
	[data-axis='x'] > .ssentio-carousel__container--loop > :global(:last-child) {
		margin-inline-end: var(--carousel-gap);
	}

	[data-axis='y'] > .ssentio-carousel__container--loop > :global(:last-child) {
		margin-block-end: var(--carousel-gap);
	}

	.ssentio-carousel__nav {
		display: flex;
		gap: var(--carousel-gap);
	}

	.ssentio-carousel__btn {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
	}
</style>
