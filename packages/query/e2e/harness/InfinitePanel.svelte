<script lang="ts">
	import { createInfiniteItems, flattenPages, type PagedResponse } from '../../src/index.js';
	import { formatProblem, requestJson } from './api.js';

	const feed = createInfiniteItems<string>({
		queryKey: ['feed'],
		queryFn: (cursor) =>
			requestJson<PagedResponse<string>>(
				cursor === null ? '/api/feed' : `/api/feed?cursor=${encodeURIComponent(cursor)}`,
			),
	});

	const entries = $derived(flattenPages(feed.data));
</script>

<section aria-labelledby="infinite-heading" data-testid="infinite-panel">
	<h2 id="infinite-heading">Cursor feed</h2>
	{#if feed.isPending}
		<p data-testid="feed-loading">Loading feed…</p>
	{:else if feed.isError}
		<p role="alert">{formatProblem(feed.error)}</p>
	{:else}
		<ul aria-label="Feed entries" data-testid="feed-list">
			{#each entries as entry (entry)}
				<li>{entry}</li>
			{/each}
		</ul>
		<button
			type="button"
			disabled={!feed.hasNextPage || feed.isFetchingNextPage}
			onclick={() => void feed.fetchNextPage()}
		>
			{feed.hasNextPage ? 'Load next page' : 'No more pages'}
		</button>
	{/if}
</section>
