<script lang="ts">
	import { createSentioQuery } from '../../src/index.js';
	import { formatProblem, requestJson } from './api.js';

	const articles = createSentioQuery<string[]>({
		queryKey: ['hydrated-articles'],
		queryFn: () => requestJson<string[]>('/api/hydrated-articles'),
	});

	const firstRenderData = articles.data ? articles.data.join(', ') : 'pending';
</script>

<div data-testid="hydrated-first-render" data-initial={firstRenderData}>
	{#if articles.isPending}
		<p data-testid="hydrated-state">Loading articles…</p>
	{:else if articles.isError}
		<p role="alert" data-testid="hydrated-state">{formatProblem(articles.error)}</p>
	{:else}
		<ul aria-label="Hydrated articles" data-testid="hydrated-list">
			{#each articles.data as article (article)}
				<li>{article}</li>
			{/each}
		</ul>
	{/if}
</div>
