// E2E harness entry — mounts App against the real Svelte 5 + TanStack Query runtime.
import { mount } from 'svelte';
import { serverPrefetch } from '../../src/index.js';
import App from './App.svelte';

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

// Stands in for a SvelteKit `load`: the page mounts with the state it returned.
const { dehydratedState } = await serverPrefetch({
	queries: [
		{
			queryKey: ['hydrated-articles'],
			queryFn: () => Promise.resolve(['Hydrated article 1', 'Hydrated article 2']),
		},
	],
});

mount(App, { target, props: { dehydratedState } });
