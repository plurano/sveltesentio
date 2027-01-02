import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { AxeViolation } from '@sveltesentio/testing/a11y';
import { axeConfig, filterPlaywrightViolations } from '@sveltesentio/testing/playwright-axe';
import { expect, fulfillProblem, openHarness, test } from './fixtures.ts';

interface AllEndpointsCounters {
	greeting: number;
	items: number;
	resource: number;
	todos: number;
	profile: number;
	feed: number;
	hydrated: number;
}

async function sweep(page: Page): Promise<readonly AxeViolation[]> {
	const config = axeConfig();
	let builder = new AxeBuilder({ page }).withTags([...config.tags]);
	if (config.disableRules.length > 0) {
		builder = builder.disableRules([...config.disableRules]);
	}
	const results = await builder.analyze();
	return filterPlaywrightViolations(
		results.violations as unknown as readonly AxeViolation[],
		config.impactsFail,
	);
}

async function mountAllRoutes(page: Page): Promise<AllEndpointsCounters> {
	const counts: AllEndpointsCounters = {
		greeting: 0,
		items: 0,
		resource: 0,
		todos: 0,
		profile: 0,
		feed: 0,
		hydrated: 0,
	};
	await page.route('**/api/greeting', (route) => {
		counts.greeting += 1;
		return route.fulfill({ json: { message: 'Hello accessible world' } });
	});
	await page.route('**/api/items*', (route) => {
		counts.items += 1;
		return route.fulfill({ json: { topic: 'alpha', items: ['alpha-1'] } });
	});
	await page.route('**/api/resource', (route) => {
		counts.resource += 1;
		return route.fulfill({ json: { name: 'Accessible resource' } });
	});
	await page.route('**/api/todos', (route) => {
		counts.todos += 1;
		return route.fulfill({ json: { items: ['Audit contrast'] } });
	});
	await page.route('**/api/profile', (route) => {
		counts.profile += 1;
		return route.fulfill({ json: { id: 'u-1', name: 'Ada Lovelace' } });
	});
	await page.route('**/api/feed*', (route) => {
		counts.feed += 1;
		return route.fulfill({ json: { items: ['Entry 1'], nextCursor: 'c2' } });
	});
	await page.route('**/api/hydrated-articles', (route) => {
		counts.hydrated += 1;
		return route.fulfill({ json: ['Unreachable'] });
	});
	return counts;
}

test.describe('@sveltesentio/query accessibility', () => {
	test('harness page with all query surfaces has zero WCAG 2.2 AA violations', async ({ page }) => {
		const counts = await mountAllRoutes(page);
		await openHarness(page, '/');

		await expect(page.getByTestId('primary-greeting-state')).toHaveText('Hello accessible world');
		await expect(page.getByTestId('reactive-state')).toHaveText('alpha: alpha-1');
		await expect(page.getByTestId('problem-data')).toHaveText('Accessible resource');
		await expect(page.getByTestId('todos-list').getByRole('listitem')).toHaveText([
			'Audit contrast',
		]);
		await expect(page.getByTestId('profile-name')).toHaveText('Display name: Ada Lovelace');
		await expect(page.getByTestId('feed-list').getByRole('listitem')).toHaveText(['Entry 1']);
		await expect(page.getByTestId('hydrated-list').getByRole('listitem')).toHaveText([
			'Hydrated article 1',
			'Hydrated article 2',
		]);

		expect(counts).toEqual({
			greeting: 1,
			items: 1,
			resource: 1,
			todos: 1,
			profile: 1,
			feed: 1,
			hydrated: 0,
		});

		const violations = await sweep(page);
		expect(
			violations,
			violations.map((v) => `[${v.impact}] ${v.id} — ${v.description}`).join('\n'),
		).toEqual([]);
	});

	test('RFC 9457 error alert view has zero WCAG 2.2 AA violations', async ({ page }) => {
		let requests = 0;
		await page.route('**/api/resource', async (route) => {
			requests += 1;
			await fulfillProblem(route, {
				status: 404,
				type: 'urn:sveltesentio:query:not-found',
				title: 'Not Found',
				detail: 'Record 42 missing',
			});
		});

		await openHarness(page, '/?case=problem');
		await expect(page.getByRole('alert')).toHaveText(
			'urn:sveltesentio:query:not-found: Record 42 missing',
		);
		expect(requests).toBe(1);

		const violations = await sweep(page);
		expect(
			violations,
			violations.map((v) => `[${v.impact}] ${v.id} — ${v.description}`).join('\n'),
		).toEqual([]);
	});
});
