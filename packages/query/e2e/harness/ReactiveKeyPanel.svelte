<script lang="ts">
	import { createSentioQuery } from '../../src/index.js';
	import { formatProblem, requestJson, type TopicItemsPayload } from './api.js';

	let topic = $state<'alpha' | 'beta'>('alpha');

	const itemsQuery = createSentioQuery<TopicItemsPayload>(() => ({
		queryKey: ['topic-items', topic],
		queryFn: () => requestJson<TopicItemsPayload>(`/api/items?topic=${topic}`),
	}));
</script>

<section aria-labelledby="reactive-heading" data-testid="reactive-panel">
	<h2 id="reactive-heading">Reactive query key</h2>
	<div>
		<button type="button" aria-pressed={topic === 'alpha'} onclick={() => (topic = 'alpha')}>
			Topic alpha
		</button>
		<button type="button" aria-pressed={topic === 'beta'} onclick={() => (topic = 'beta')}>
			Topic beta
		</button>
	</div>
	{#if itemsQuery.isPending}
		<p data-testid="reactive-state">Loading topic {topic}…</p>
	{:else if itemsQuery.isError}
		<p role="alert" data-testid="reactive-state">{formatProblem(itemsQuery.error)}</p>
	{:else}
		<p data-testid="reactive-state">{itemsQuery.data.topic}: {itemsQuery.data.items.join(', ')}</p>
	{/if}
</section>
