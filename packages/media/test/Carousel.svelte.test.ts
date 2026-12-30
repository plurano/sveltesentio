import { render } from '@testing-library/svelte';
import embla from 'embla-carousel-svelte';
import type { Action } from 'svelte/action';
import { afterEach, assert, describe, expect, it, vi } from 'vitest';
import { buildCarouselOptions } from '../src/carousel.js';
import type { EmblaOptionsLike, EmblaParameterLike } from '../src/index.js';
import Harness from './CarouselHarness.svelte';
import { expectNoAxeViolations } from './axe-helper.js';

class TestObserver {
	observe() {}
	disconnect() {}
}

class ActionHandle {
	loop = false;
	destroyed = false;

	update({ options }: EmblaParameterLike) {
		this.loop = options.loop;
	}

	destroy() {
		this.destroyed = true;
	}
}

interface EmblaApi {
	internalEngine(): { options: EmblaOptionsLike };
	plugins(): Record<string, unknown>;
}

function stubEmblaBrowser(): void {
	vi.stubGlobal('ResizeObserver', TestObserver);
	vi.stubGlobal('IntersectionObserver', TestObserver);
	vi.stubGlobal('matchMedia', (media: string) =>
		Object.assign(new EventTarget(), { media, matches: false }),
	);
}

function nextEmblaApi(container: HTMLElement): Promise<EmblaApi> {
	return new Promise((resolve) => {
		container.addEventListener(
			'emblaInit',
			(event) => resolve((event as CustomEvent<EmblaApi>).detail),
			{ capture: true, once: true },
		);
	});
}

afterEach(() => {
	vi.unstubAllGlobals();
});

describe('Carousel', () => {
	it('exposes a region with a carousel roledescription and the supplied label', () => {
		const { getByRole } = render(Harness, { label: 'Featured titles' });
		const region = getByRole('region', { name: 'Featured titles' });
		expect(region).toHaveAttribute('aria-roledescription', 'carousel');
	});

	it('renders the slotted slides', () => {
		const { getByTestId } = render(Harness, { label: 'Featured titles' });
		expect(getByTestId('slide-1')).toHaveTextContent('Slide 1');
		expect(getByTestId('slide-3')).toHaveTextContent('Slide 3');
	});

	it('renders accessible prev/next nav buttons', () => {
		const { getByRole } = render(Harness, { label: 'Featured titles' });
		expect(getByRole('button', { name: 'Previous slide' })).toBeInTheDocument();
		expect(getByRole('button', { name: 'Next slide' })).toBeInTheDocument();
	});

	it('sizes nav buttons to the 32px desktop target by default', () => {
		const { getByRole } = render(Harness, { label: 'Featured titles' });
		const next = getByRole('button', { name: 'Next slide' });
		expect(next.style.minWidth).toBe('32px');
		expect(next.style.minHeight).toBe('32px');
	});

	it('upgrades nav buttons to the 44px target on the handheld preset', () => {
		const { getByRole } = render(Harness, { label: 'Featured titles', preset: 'handheld' });
		const next = getByRole('button', { name: 'Next slide' });
		expect(next.style.minWidth).toBe('44px');
		expect(next.style.minHeight).toBe('44px');
	});

	it('degrades to a native scroll-snap viewport when no embla action is provided', () => {
		const { container } = render(Harness, { label: 'Featured titles' });
		expect(container.querySelector('.ssentio-carousel__viewport--native')).toBeInTheDocument();
	});

	it.each([
		{ orientation: 'horizontal', next: { left: 320 }, previous: { left: -320 } },
		{ orientation: 'vertical', next: { top: 120 }, previous: { top: -120 } },
	] as const)(
		'scrolls one $orientation page per native button press',
		({ orientation, next, previous }) => {
			const { container, getByRole } = render(Harness, { label: 'Featured titles', orientation });
			const viewport = container.querySelector<HTMLElement>('.ssentio-carousel__viewport--native');
			assert(viewport, 'Expected the native viewport');
			const scrollBy = vi.fn();
			Object.defineProperties(viewport, {
				clientWidth: { value: 320 },
				clientHeight: { value: 120 },
				scrollBy: { value: scrollBy },
			});

			getByRole('button', { name: 'Next slide' }).click();
			getByRole('button', { name: 'Previous slide' }).click();
			expect(scrollBy.mock.calls).toEqual([
				[{ ...next, behavior: 'smooth' }],
				[{ ...previous, behavior: 'smooth' }],
			]);
		},
	);

	it('scrolls without animation when the user asked for reduced motion', () => {
		vi.stubGlobal('matchMedia', () => ({ matches: true }));
		const { container, getByRole } = render(Harness, { label: 'Featured titles' });
		const viewport = container.querySelector<HTMLElement>('.ssentio-carousel__viewport--native');
		assert(viewport, 'Expected the native viewport');
		const scrollBy = vi.fn();
		viewport.scrollBy = scrollBy;
		getByRole('button', { name: 'Next slide' }).click();
		expect(scrollBy).toHaveBeenCalledExactlyOnceWith({ left: 0, behavior: 'auto' });
	});

	it('runs the embla action on the viewport through mount, option change and unmount', async () => {
		const update = vi.fn();
		const destroy = vi.fn();
		const emblaAction = vi.fn(() => ({ update, destroy }));
		const { container, rerender, unmount } = render(Harness, {
			label: 'Featured titles',
			loop: false,
			emblaAction,
		});
		const viewport = container.querySelector('.ssentio-carousel__viewport');
		expect(viewport).toBeInTheDocument();
		expect(viewport).not.toHaveClass('ssentio-carousel__viewport--native');
		expect(emblaAction).toHaveBeenCalledExactlyOnceWith(viewport, {
			options: buildCarouselOptions({ loop: false }),
			plugins: [],
		});

		await rerender({ loop: true });
		expect(update).toHaveBeenLastCalledWith({
			options: buildCarouselOptions({ loop: true }),
			plugins: [],
		});
		expect(emblaAction).toHaveBeenCalledOnce();
		expect(destroy).not.toHaveBeenCalled();

		unmount();
		expect(destroy).toHaveBeenCalledOnce();
	});

	it('passes loop and reduced motion to Embla and updates the same engine API', async () => {
		stubEmblaBrowser();
		const emblaAction: Action<HTMLElement, EmblaParameterLike> = embla;
		const { container, rerender } = render(Harness, {
			label: 'Featured titles',
			loop: true,
			emblaAction,
		});
		const api = await nextEmblaApi(container);
		expect.soft(api.internalEngine().options).toMatchObject({
			loop: true,
			breakpoints: { '(prefers-reduced-motion: reduce)': { duration: 0 } },
		});
		await rerender({ loop: false });
		expect(api.internalEngine().options.loop).toBe(false);
	});

	it('keeps the plugin of a wrapped action, written as in the README, on an option change', async () => {
		stubEmblaBrowser();
		const probe = { name: 'probe', options: {}, init: vi.fn(), destroy: vi.fn() };
		const emblaWithPlugin: Action<HTMLElement, EmblaParameterLike> = (node, parameter) => {
			const plugins = [probe];
			const handle = embla(node, { ...parameter, plugins });
			return {
				update: (next) => handle?.update?.({ ...next, plugins }),
				destroy: () => handle?.destroy?.(),
			};
		};
		const { container, rerender, unmount } = render(Harness, {
			label: 'Featured titles',
			emblaAction: emblaWithPlugin,
		});
		const api = await nextEmblaApi(container);
		expect(api.plugins()).toHaveProperty('probe');
		await rerender({ duration: 12 });
		expect(api.internalEngine().options.duration).toBe(12);
		expect(api.plugins()).toHaveProperty('probe');
		probe.destroy.mockClear();
		unmount();
		expect(probe.destroy).toHaveBeenCalledOnce();
	});

	it('keeps the action instance as the receiver of update and destroy', async () => {
		const handle = new ActionHandle();
		const { rerender, unmount } = render(Harness, {
			label: 'Featured titles',
			emblaAction: () => handle,
		});
		await rerender({ loop: true });
		expect(handle.loop).toBe(true);
		unmount();
		expect(handle.destroyed).toBe(true);
	});

	it('uses a synchronous emblaInit API only for the lifetime of its action', async () => {
		const api = { scrollPrev: vi.fn(), scrollNext: vi.fn() };
		const scrollBy = vi.fn();
		const init = new CustomEvent('emblaInit', { detail: api });
		const { container, getByRole, rerender } = render(Harness, {
			label: 'Featured titles',
			emblaAction(node: HTMLElement) {
				node.scrollBy = scrollBy;
				node.dispatchEvent(init);
			},
		});
		const next = getByRole('button', { name: 'Next slide' });
		next.click();
		getByRole('button', { name: 'Previous slide' }).click();
		expect(api.scrollNext).toHaveBeenCalledOnce();
		expect(api.scrollPrev).toHaveBeenCalledOnce();
		expect(scrollBy).not.toHaveBeenCalled();

		await rerender({
			emblaAction: (node: HTMLElement) => {
				node.scrollBy = scrollBy;
			},
		});
		next.click();
		expect(scrollBy).toHaveBeenCalledOnce();
		await rerender({ emblaAction: undefined });
		const native = container.querySelector<HTMLElement>('.ssentio-carousel__viewport--native');
		assert(native, 'Expected the native viewport');
		native.scrollBy = scrollBy;
		init.target?.dispatchEvent(init);
		next.click();
		expect(scrollBy).toHaveBeenCalledTimes(2);
		expect(api.scrollNext).toHaveBeenCalledOnce();
	});

	it('keeps native scrolling when emblaInit has an incomplete API', () => {
		const scrollBy = vi.fn();
		const { getByRole } = render(Harness, {
			label: 'Featured titles',
			emblaAction(node: HTMLElement) {
				node.scrollBy = scrollBy;
				node.dispatchEvent(new CustomEvent('emblaInit', { detail: { scrollNext: vi.fn() } }));
			},
		});
		getByRole('button', { name: 'Next slide' }).click();
		expect(scrollBy).toHaveBeenCalledOnce();
	});

	it('is axe-clean (WCAG 2.2 AA)', async () => {
		const { container } = render(Harness, { label: 'Featured titles' });
		await expectNoAxeViolations(container);
	});
});
