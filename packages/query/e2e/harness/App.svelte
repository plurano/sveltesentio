<script lang="ts">
	import { QueryClientProvider, createQueryClient, type DehydratedState } from '../../src/index.js';
	import HydrationPanel from './HydrationPanel.svelte';
	import InfinitePanel from './InfinitePanel.svelte';
	import MutationPanel from './MutationPanel.svelte';
	import OptimisticPanel from './OptimisticPanel.svelte';
	import ProblemRetryPanel from './ProblemRetryPanel.svelte';
	import ReactiveKeyPanel from './ReactiveKeyPanel.svelte';
	import StalePanel from './StalePanel.svelte';

	interface Props {
		dehydratedState: DehydratedState;
	}
	const { dehydratedState }: Props = $props();

	const activeCase = new URLSearchParams(window.location.search).get('case') ?? 'all';
	const client = createQueryClient();

	function show(name: string): boolean {
		return activeCase === 'all' || activeCase === name;
	}
</script>

<QueryClientProvider {client}>
	<main data-testid="query-harness" data-case={activeCase}>
		<h1>@sveltesentio/query e2e harness</h1>
		{#if show('stale')}
			<StalePanel />
		{/if}
		{#if show('reactive')}
			<ReactiveKeyPanel />
		{/if}
		{#if show('problem')}
			<ProblemRetryPanel />
		{/if}
		{#if show('mutation')}
			<MutationPanel />
		{/if}
		{#if show('optimistic')}
			<OptimisticPanel />
		{/if}
		{#if show('infinite')}
			<InfinitePanel />
		{/if}
		{#if show('hydration')}
			<HydrationPanel {dehydratedState} />
		{/if}
	</main>
</QueryClientProvider>
