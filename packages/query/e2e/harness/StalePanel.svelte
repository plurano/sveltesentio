<script lang="ts">
	import GreetingReader from './GreetingReader.svelte';

	let secondMounted = $state(false);
</script>

<section aria-labelledby="stale-heading" data-testid="stale-panel">
	<h2 id="stale-heading">Cached query</h2>
	<GreetingReader testId="primary-greeting" label="Primary reader" />
	<button type="button" onclick={() => (secondMounted = true)}>Mount second reader</button>
	{#if secondMounted}
		<GreetingReader testId="secondary-greeting" label="Secondary reader" />
	{/if}
</section>
