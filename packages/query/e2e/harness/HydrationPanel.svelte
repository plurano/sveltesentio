<script lang="ts">
	import { HydrationBoundary, type DehydratedState } from '../../src/index.js';
	import HydratedArticles from './HydratedArticles.svelte';

	interface Props {
		dehydratedState: DehydratedState;
	}
	const { dehydratedState }: Props = $props();
</script>

<section aria-labelledby="hydration-heading" data-testid="hydration-panel">
	<h2 id="hydration-heading">SSR hydration boundary</h2>
	<HydrationBoundary state={dehydratedState}>
		<HydratedArticles />
	</HydrationBoundary>
</section>
