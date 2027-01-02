<script lang="ts">
	import { createSentioQuery, useOptimistic } from '../../src/index.js';
	import { formatProblem, postJson, requestJson, type ProfilePayload } from './api.js';

	const profile = createSentioQuery<ProfilePayload>({
		queryKey: ['profile'],
		queryFn: () => requestJson<ProfilePayload>('/api/profile'),
	});

	const rename = useOptimistic<ProfilePayload, string, ProfilePayload>({
		queryKey: ['profile'],
		mutationFn: (name) => postJson<ProfilePayload, { name: string }>('/api/profile', { name }),
		optimisticUpdate: (previous, name) => ({
			id: previous?.id ?? 'u-1',
			name,
		}),
		invalidateOnSettled: false,
	});
</script>

<section aria-labelledby="optimistic-heading" data-testid="optimistic-panel">
	<h2 id="optimistic-heading">Optimistic update</h2>
	{#if profile.isPending}
		<p data-testid="profile-name">Loading profile…</p>
	{:else if profile.isError}
		<p role="alert">{formatProblem(profile.error)}</p>
	{:else}
		<p data-testid="profile-name">Display name: {profile.data.name}</p>
	{/if}
	<button type="button" disabled={rename.isPending} onclick={() => rename.mutate('Grace Hopper')}>
		Rename to Grace Hopper
	</button>
	{#if rename.isError}
		<p role="alert" data-testid="optimistic-error">{formatProblem(rename.error)}</p>
	{/if}
</section>
