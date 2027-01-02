<script lang="ts">
	import { createSentioQuery } from '../../src/index.js';
	import { formatProblem, requestJson, type ResourcePayload } from './api.js';

	const resource = createSentioQuery<ResourcePayload>({
		queryKey: ['resource'],
		queryFn: () => requestJson<ResourcePayload>('/api/resource'),
	});
</script>

<section aria-labelledby="problem-heading" data-testid="problem-panel">
	<h2 id="problem-heading">RFC 9457 retry policy</h2>
	{#if resource.isPending}
		<p data-testid="problem-state">Loading resource…</p>
	{:else if resource.isError}
		<p role="alert" data-testid="problem-error">{formatProblem(resource.error)}</p>
	{:else}
		<p data-testid="problem-data">{resource.data.name}</p>
	{/if}
</section>
