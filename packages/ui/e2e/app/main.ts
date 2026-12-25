// E2E harness entry: mounts the page with the components under test.
import { mount } from 'svelte';
import App from './App.svelte';

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

mount(App, { target });
