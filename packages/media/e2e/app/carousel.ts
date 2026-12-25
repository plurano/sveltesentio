// E2E harness entry: mounts the carousel page.
import { mount } from 'svelte';
import CarouselPage from './CarouselPage.svelte';

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

mount(CarouselPage, { target });
