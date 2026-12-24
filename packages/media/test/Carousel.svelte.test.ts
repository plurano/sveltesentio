import { render } from '@testing-library/svelte';
import { describe, expect, it, vi } from 'vitest';
import Harness from './CarouselHarness.svelte';
import { expectNoAxeViolations } from './axe-helper.js';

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
		expect(emblaAction).toHaveBeenCalledExactlyOnceWith(
			viewport,
			expect.objectContaining({ loop: false }),
		);

		await rerender({ loop: true });
		expect(update).toHaveBeenLastCalledWith(expect.objectContaining({ loop: true }));
		expect(emblaAction).toHaveBeenCalledOnce();
		expect(destroy).not.toHaveBeenCalled();

		unmount();
		expect(destroy).toHaveBeenCalledOnce();
	});

	it('is axe-clean (WCAG 2.2 AA)', async () => {
		const { container } = render(Harness, { label: 'Featured titles' });
		await expectNoAxeViolations(container);
	});
});
