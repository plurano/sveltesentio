import { settleWebVitals } from '../../../../tools/e2e-vitals/web-vitals.ts';
import {
	STEP_TIMEOUT_MS,
	createBarrier,
	expect,
	fulfillProblem,
	openHarness,
	test,
} from './fixtures.ts';

test.describe('@sveltesentio/query browser suite', () => {
	test('query shows loading then data, and second mount inside stale time sends no request', async ({
		page,
	}) => {
		let requests = 0;
		const requestArrived = createBarrier('initial greeting request');
		const releaseAnswer = createBarrier('greeting response release');

		await page.route('**/api/greeting', async (route) => {
			requests += 1;
			requestArrived.release();
			await releaseAnswer.wait();
			await route.fulfill({ json: { message: 'Warm cache greeting' } });
		});

		await page.goto('/?case=stale', { timeout: STEP_TIMEOUT_MS });
		await requestArrived.wait();

		await expect(page.getByTestId('primary-greeting-state')).toHaveText('Loading greeting…');
		expect(requests).toBe(1);

		releaseAnswer.release();
		await settleWebVitals(page);

		await expect(page.getByTestId('primary-greeting-state')).toHaveText('Warm cache greeting');
		expect(requests).toBe(1);

		await page.getByRole('button', { name: 'Mount second reader' }).click({
			timeout: STEP_TIMEOUT_MS,
		});
		await expect(page.getByTestId('secondary-greeting-state')).toHaveText('Warm cache greeting');
		expect(requests).toBe(1);
	});

	test('reactive key through accessor form refetches on key change', async ({ page }) => {
		const requestedTopics: string[] = [];

		await page.route('**/api/items*', async (route) => {
			const topic = new URL(route.request().url()).searchParams.get('topic') ?? 'missing';
			requestedTopics.push(topic);
			await route.fulfill({
				json: { topic, items: [`${topic}-1`, `${topic}-2`] },
			});
		});

		await openHarness(page, '/?case=reactive');
		await expect(page.getByTestId('reactive-state')).toHaveText('alpha: alpha-1, alpha-2');
		expect(requestedTopics).toEqual(['alpha']);

		await page.getByRole('button', { name: 'Topic beta' }).click({ timeout: STEP_TIMEOUT_MS });
		await expect(page.getByTestId('reactive-state')).toHaveText('beta: beta-1, beta-2');
		expect(requestedTopics).toEqual(['alpha', 'beta']);
	});

	test('404 problem sends one request and shows the typed error', async ({ page }) => {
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
		await expect(page.getByTestId('problem-error')).toHaveText(
			'urn:sveltesentio:query:not-found: Record 42 missing',
		);
		expect(requests).toBe(1);
	});

	test('503 problem then 200 retries and shows data', async ({ page }) => {
		let requests = 0;

		await page.route('**/api/resource', async (route) => {
			requests += 1;
			if (requests === 1) {
				await fulfillProblem(route, {
					status: 503,
					type: 'urn:sveltesentio:query:unavailable',
					title: 'Service Unavailable',
					detail: 'Try again shortly',
				});
				return;
			}
			await route.fulfill({ json: { name: 'Recovered resource' } });
		});

		await openHarness(page, '/?case=problem');
		await expect(page.getByTestId('problem-data')).toHaveText('Recovered resource');
		await expect(page.getByTestId('problem-error')).toHaveCount(0);
		expect(requests).toBe(2);
	});

	test('createSentioMutation with invalidates refetches the list', async ({ page }) => {
		const items = ['Initial task'];
		let getRequests = 0;
		let postRequests = 0;

		await page.route('**/api/todos', async (route) => {
			if (route.request().method() === 'POST') {
				postRequests += 1;
				const payload = JSON.parse(route.request().postData() ?? '{}') as { title?: string };
				if (payload.title) items.push(payload.title);
				await route.fulfill({ json: { items } });
				return;
			}
			getRequests += 1;
			await route.fulfill({ json: { items } });
		});

		await openHarness(page, '/?case=mutation');
		const listItems = page.getByTestId('todos-list').getByRole('listitem');
		await expect(listItems).toHaveText(['Initial task']);
		expect(getRequests).toBe(1);
		expect(postRequests).toBe(0);

		await page.getByLabel('New task').fill('Browser verified', { timeout: STEP_TIMEOUT_MS });
		await page.getByRole('button', { name: 'Add task' }).click({ timeout: STEP_TIMEOUT_MS });

		await expect(listItems).toHaveText(['Initial task', 'Browser verified']);
		expect(postRequests).toBe(1);
		expect(getRequests).toBe(2);
	});

	test('useOptimistic shows the value before the answer and rolls back on a 409 problem', async ({
		page,
	}) => {
		let getRequests = 0;
		let postRequests = 0;
		const postArrived = createBarrier('optimistic POST arrival');
		const releaseConflict = createBarrier('optimistic 409 response');

		await page.route('**/api/profile', async (route) => {
			if (route.request().method() === 'POST') {
				postRequests += 1;
				postArrived.release();
				await releaseConflict.wait();
				await fulfillProblem(route, {
					status: 409,
					type: 'urn:sveltesentio:query:conflict',
					title: 'Conflict',
					detail: 'Version mismatch',
				});
				return;
			}
			getRequests += 1;
			await route.fulfill({ json: { id: 'u-1', name: 'Ada Lovelace' } });
		});

		await openHarness(page, '/?case=optimistic');
		const profileName = page.getByTestId('profile-name');
		await expect(profileName).toHaveText('Display name: Ada Lovelace');
		expect(getRequests).toBe(1);

		await page
			.getByRole('button', { name: 'Rename to Grace Hopper' })
			.click({ timeout: STEP_TIMEOUT_MS });
		await postArrived.wait();

		await expect(profileName).toHaveText('Display name: Grace Hopper');
		expect(postRequests).toBe(1);

		releaseConflict.release();

		await expect(profileName).toHaveText('Display name: Ada Lovelace');
		await expect(page.getByTestId('optimistic-error')).toHaveText(
			'urn:sveltesentio:query:conflict: Version mismatch',
		);
		expect(postRequests).toBe(1);
		expect(getRequests).toBe(1);
	});

	test('createInfiniteItems loads the next cursor page and stops at nextCursor null', async ({
		page,
	}) => {
		const cursors: Array<string | null> = [];

		await page.route('**/api/feed*', async (route) => {
			const cursor = new URL(route.request().url()).searchParams.get('cursor');
			cursors.push(cursor);
			if (cursor === null) {
				await route.fulfill({
					json: { items: ['Page 1A', 'Page 1B'], nextCursor: 'cursor-2' },
				});
				return;
			}
			await route.fulfill({
				json: { items: ['Page 2A', 'Page 2B'], nextCursor: null },
			});
		});

		await openHarness(page, '/?case=infinite');
		const entries = page.getByTestId('feed-list').getByRole('listitem');
		await expect(entries).toHaveText(['Page 1A', 'Page 1B']);
		const nextButton = page.getByRole('button', { name: 'Load next page' });
		await expect(nextButton).toBeEnabled();
		expect(cursors).toEqual([null]);

		await nextButton.click({ timeout: STEP_TIMEOUT_MS });

		await expect(entries).toHaveText(['Page 1A', 'Page 1B', 'Page 2A', 'Page 2B']);
		await expect(page.getByRole('button', { name: 'No more pages' })).toBeDisabled();
		expect(cursors).toEqual([null, 'cursor-2']);
	});

	test('dehydrated state in HydrationBoundary renders data on first render with zero requests', async ({
		page,
	}) => {
		let requests = 0;

		await page.addInitScript(() => {
			const observer = new MutationObserver(() => {
				const app = document.getElementById('app');
				if (!app || app.children.length === 0) return;
				observer.disconnect();
				document.documentElement.dataset.firstMountLoading = String(
					app.textContent?.includes('Loading articles…') ?? false,
				);
			});
			observer.observe(document, { childList: true, subtree: true });
		});

		await page.route('**/api/hydrated-articles', async (route) => {
			requests += 1;
			await route.fulfill({ json: ['Network article'] });
		});

		await openHarness(page, '/?case=hydration');

		await expect(page.getByTestId('hydrated-first-render')).toHaveAttribute(
			'data-initial',
			'Hydrated article 1, Hydrated article 2',
		);
		await expect(page.locator('html')).toHaveAttribute('data-first-mount-loading', 'false');
		await expect(page.getByTestId('hydrated-list').getByRole('listitem')).toHaveText([
			'Hydrated article 1',
			'Hydrated article 2',
		]);
		expect(requests).toBe(0);
	});
});
