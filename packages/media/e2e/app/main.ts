// E2E harness entry: mounts the real `<Player>` against the Svelte 5 client runtime.
import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

// As an app does for `hlsElement`: its own import, only where a stream needs it.
if (new URLSearchParams(location.search).get('case') === 'hlsjs') {
	await import('@videojs/html/media/hlsjs-video');
}

mount(App, { target });
