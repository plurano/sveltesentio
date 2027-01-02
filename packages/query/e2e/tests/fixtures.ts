import { expect as baseExpect, test as base, type Page, type Route } from '@playwright/test';
import { settleWebVitals, webVitalsFixtures } from '../../../../tools/e2e-vitals/web-vitals.ts';

export const STEP_TIMEOUT_MS = 15_000;

export const expect = baseExpect.configure({ timeout: STEP_TIMEOUT_MS });

export interface Barrier {
	wait: () => Promise<void>;
	release: () => void;
}

export function createBarrier(label: string, timeoutMs = STEP_TIMEOUT_MS): Barrier {
	let resolveRaw: (() => void) | undefined;
	const gate = new Promise<void>((resolve) => {
		resolveRaw = resolve;
	});
	return {
		release: () => {
			resolveRaw?.();
		},
		wait: () =>
			new Promise<void>((resolve, reject) => {
				const timer = setTimeout(() => {
					reject(new Error(`Timed out waiting for ${label} after ${timeoutMs} ms`));
				}, timeoutMs);
				gate.then(
					() => {
						clearTimeout(timer);
						resolve();
					},
					(cause: unknown) => {
						clearTimeout(timer);
						reject(cause instanceof Error ? cause : new Error(String(cause)));
					},
				);
			}),
	};
}

export async function fulfillProblem(
	route: Route,
	init: { status: number; type: string; title: string; detail: string },
): Promise<void> {
	await route.fulfill({
		status: init.status,
		contentType: 'application/problem+json',
		json: {
			type: init.type,
			title: init.title,
			status: init.status,
			detail: init.detail,
		},
	});
}

export async function openHarness(page: Page, path = '/'): Promise<void> {
	await page.goto(path, { timeout: STEP_TIMEOUT_MS });
	await settleWebVitals(page);
}

async function guardRoute(
	route: Route,
	expectedOrigin: string,
	externalRequests: string[],
	unhandledApiRequests: string[],
): Promise<void> {
	const rawUrl = route.request().url();
	const parsed = new URL(rawUrl);
	const isHttp = parsed.protocol === 'http:' || parsed.protocol === 'https:';
	if (isHttp && parsed.origin !== expectedOrigin) {
		externalRequests.push(rawUrl);
		await route.abort('blockedbyclient');
		return;
	}
	if (parsed.pathname.startsWith('/api/')) {
		unhandledApiRequests.push(`${route.request().method()} ${parsed.pathname}${parsed.search}`);
		await fulfillProblem(route, {
			status: 500,
			type: 'urn:sveltesentio:query:unhandled-route',
			title: 'Unhandled API route',
			detail: parsed.pathname,
		});
		return;
	}
	await route.continue();
}

export const test = base.extend<{ webVitals: void; networkGuard: void }>({
	...webVitalsFixtures,
	networkGuard: [
		async ({ page, baseURL }, use) => {
			const expectedOrigin = new URL(baseURL ?? 'http://localhost:4323').origin;
			const externalRequests: string[] = [];
			const unhandledApiRequests: string[] = [];
			await page.route('**/*', (route) =>
				guardRoute(route, expectedOrigin, externalRequests, unhandledApiRequests),
			);
			await use();
			expect(externalRequests, 'unexpected external network requests').toEqual([]);
			expect(unhandledApiRequests, 'unhandled /api/ requests').toEqual([]);
		},
		{ auto: true },
	],
});
