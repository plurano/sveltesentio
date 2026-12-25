// E2E harness entry: hydrates the server-rendered image page.
import { hydrate } from 'svelte';
import ImagePage from './ImagePage.svelte';

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

hydrate(ImagePage, { target });
target.dataset.hydrated = 'true';
