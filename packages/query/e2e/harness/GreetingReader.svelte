<script lang="ts">
	import { createSentioQuery } from '../../src/index.js';
	import { formatProblem, requestJson, type GreetingPayload } from './api.js';

	interface Props {
		testId: string;
		label: string;
	}

	let { testId, label }: Props = $props();

	const greeting = createSentioQuery<GreetingPayload>({
		queryKey: ['greeting'],
		queryFn: () => requestJson<GreetingPayload>('/api/greeting'),
	});
</script>

<div data-testid={testId}>
	<h3>{label}</h3>
	{#if greeting.isPending}
		<p data-testid={`${testId}-state`}>Loading greeting…</p>
	{:else if greeting.isError}
		<p role="alert" data-testid={`${testId}-state`}>{formatProblem(greeting.error)}</p>
	{:else}
		<p data-testid={`${testId}-state`}>{greeting.data.message}</p>
	{/if}
</div>
