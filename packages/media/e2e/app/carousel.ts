// E2E harness entry: mounts the carousel page.
import { mount } from 'svelte';
import CarouselPage from './CarouselPage.svelte';

interface EngineApi {
	rootNode(): HTMLElement;
	selectedScrollSnap(): number;
	internalEngine(): { options: { duration: number } };
	on(event: 'select' | 'reInit', listener: () => void): void;
}

function trackSelection(event: Event) {
	const api = (event as CustomEvent<EngineApi>).detail;
	const viewport = api.rootNode();
	function report() {
		viewport.dataset.slide = String(api.selectedScrollSnap() + 1);
		viewport.dataset.duration = String(api.internalEngine().options.duration);
	}
	api.on('select', report);
	api.on('reInit', report);
	report();
}

const target = document.getElementById('app');
if (target === null) throw new Error('e2e harness: #app target missing');

// Embla's init event does not bubble.
target.addEventListener('emblaInit', trackSelection, { capture: true });
mount(CarouselPage, { target });
