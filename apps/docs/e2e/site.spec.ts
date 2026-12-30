import AxeBuilder from '@axe-core/playwright';
import { expect as baseExpect, test, type Page } from '@playwright/test';
import type { AxeViolation } from '@sveltesentio/testing/a11y';
import { axeConfig, filterPlaywrightViolations } from '@sveltesentio/testing/playwright-axe';

/** Explicit deadline per navigation and auto-retrying assertion (HISS-02). */
const NAV_TIMEOUT_MS = 15_000;
const expect = baseExpect.configure({ timeout: NAV_TIMEOUT_MS });

/** Run axe-core over `page` using the repository WCAG 2.2 AA preset (ADR-0031). */
async function sweepAxe(page: Page): Promise<readonly AxeViolation[]> {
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

/** Open the overview and wait until its server-rendered controls react to input. */
async function openOverview(page: Page): Promise<void> {
	await page.goto('./', { timeout: NAV_TIMEOUT_MS });
	await expect(page.locator('html')).toHaveAttribute('data-hydrated', 'true');
}

async function firstGridPackageName(page: Page): Promise<string> {
	const grid = page.getByRole('grid', { name: 'Published packages sample' });
	const firstDataRow = grid.locator('[role="row"][aria-rowindex="2"]');
	const firstCell = firstDataRow.getByRole('gridcell').first();
	return ((await firstCell.textContent({ timeout: NAV_TIMEOUT_MS })) ?? '').trim();
}

test('live Button and labelled Input update state with token styles', async ({ page }) => {
	await openOverview(page);

	const showcase = page.locator('#live-components');
	const runButton = showcase.getByRole('button', { name: 'Run check' });
	await expect(runButton).toBeVisible();

	const bg = await runButton.evaluate((el) => getComputedStyle(el).backgroundColor);
	expect(bg).not.toBe('rgba(0, 0, 0, 0)');
	expect(bg).not.toBe('transparent');
	const outline = showcase.getByRole('button', { name: 'Outline' });
	expect(await outline.evaluate((el) => getComputedStyle(el).backgroundColor)).not.toBe(bg);

	const status = page.getByTestId('live-button-count');
	await expect(status).toContainText('Activated 0 times');
	await runButton.click();
	await expect(status).toHaveText('Activated 1 time');
	await showcase.getByRole('button', { name: 'Secondary' }).click();
	await expect(status).toHaveText('Activated 2 times');
	await showcase.getByRole('button', { name: 'Reset' }).click();
	await expect(status).toContainText('Activated 0 times');

	const input = page.getByLabel('Filter packages');
	await input.fill('@sveltesentio/ui');
	await expect(page.getByTestId('live-input-matches')).toContainText('1 of ');
	await input.fill('invalid space');
	await expect(input).toHaveAttribute('aria-invalid', 'true');
});

test('on a phone the page comes first and the menu opens the page list', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openOverview(page);

	await expect(page.getByRole('heading', { level: 1, name: 'sveltesentio' })).toBeInViewport();
	const startLink = page.locator('#site-nav').getByRole('link', { name: 'Getting started' });
	await expect(startLink).toBeHidden();

	const menu = page.getByRole('button', { name: 'Browse the docs' });
	await expect(menu).toHaveAttribute('aria-expanded', 'false');
	await menu.click();
	await startLink.click();
	await expect(page).toHaveURL(/\/start$/);
	await expect(startLink).toBeHidden();
	expect(
		await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
	).toBeLessThanOrEqual(0);
});

test('a menu link to a part of the open page closes the phone menu', async ({ page }) => {
	await page.setViewportSize({ width: 390, height: 844 });
	await openOverview(page);

	const group = page
		.locator('#site-nav details')
		.filter({ has: page.locator('a[href$="#packages-heading"]') });
	const packagesLink = group.getByRole('link', { name: 'Packages', exact: true });
	await page.getByRole('button', { name: 'Browse the docs' }).click();
	await group.locator('summary').click();
	await packagesLink.click();

	await expect(page).toHaveURL(/#packages-heading$/);
	await expect(packagesLink).toBeHidden();
	await expect(page.locator('#packages-heading')).toBeInViewport();
});

test('sortable DataTable reorders rows on click and keyboard activation', async ({ page }) => {
	await openOverview(page);

	const grid = page.getByRole('grid', { name: 'Published packages sample' });
	await expect(grid).toBeVisible();

	const pkgHeader = grid.getByRole('columnheader', { name: 'Package' });
	const versionHeader = grid.getByRole('columnheader', { name: 'Version' });
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'none');

	await pkgHeader.click();
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'ascending');
	const firstAsc = await firstGridPackageName(page);

	await pkgHeader.click();
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'descending');
	const firstDesc = await firstGridPackageName(page);
	expect(firstDesc).not.toBe(firstAsc);
	expect(firstDesc.localeCompare(firstAsc)).toBeGreaterThan(0);

	await versionHeader.focus();
	await versionHeader.press('Enter');
	await expect(versionHeader).toHaveAttribute('aria-sort', 'ascending');
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'none');

	await pkgHeader.press('Enter');
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'ascending');
	expect(await firstGridPackageName(page)).toBe(firstAsc);
	await pkgHeader.press('Enter');
	await expect(pkgHeader).toHaveAttribute('aria-sort', 'descending');
	expect(await firstGridPackageName(page)).toBe(firstDesc);
});

test('theme toggle switches scheme and persists across reloads', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await openOverview(page);

	const root = page.locator('html');
	await expect(root).not.toHaveClass(/\bdark\b/);

	const toggle = page.locator('#live-components').getByRole('button', { name: /^Theme:/ });
	await expect(toggle).toHaveAttribute('data-mode', 'system');

	// Cycle: system -> light -> dark.
	await toggle.click();
	await expect(toggle).toHaveAttribute('data-mode', 'light');
	await toggle.click();
	await expect(toggle).toHaveAttribute('data-mode', 'dark');
	await expect(root).toHaveClass(/\bdark\b/);
	await expect(root).toHaveAttribute('data-theme-mode', 'dark');

	// Note the class as soon as <body> exists, before the app's own scripts run: no light flash.
	await page.addInitScript(() => {
		const observer = new MutationObserver(() => {
			if (!document.body) return;
			observer.disconnect();
			const { classList, dataset } = document.documentElement;
			dataset.darkAtBody = String(classList.contains('dark'));
		});
		observer.observe(document, { childList: true, subtree: true });
	});
	await page.reload({ timeout: NAV_TIMEOUT_MS });
	await expect(root).toHaveAttribute('data-dark-at-body', 'true');
	await expect(root).toHaveClass(/\bdark\b/);
	await expect(root).toHaveAttribute('data-theme-mode', 'dark');
	await expect(toggle).toHaveAttribute('data-mode', 'dark');
});

test('a saved theme is found behind many other cookies', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		for (let i = 0; i < 70; i += 1) document.cookie = `other${i}=1; path=/`;
		document.cookie = 'theme=dark; path=/';
	});
	await openOverview(page);

	const root = page.locator('html');
	await expect(root).toHaveAttribute('data-theme-mode', 'dark');
	await expect(root).toHaveClass(/\bdark\b/);
});

test('a chosen theme stays when the browser refuses the cookie', async ({ page }) => {
	await page.emulateMedia({ colorScheme: 'light' });
	await page.addInitScript(() => {
		Object.defineProperty(document, 'cookie', { get: () => '', set() {} });
	});
	await openOverview(page);

	const toggle = page.locator('#live-components').getByRole('button', { name: /^Theme:/ });
	await toggle.click();
	await toggle.click();
	await expect(toggle).toHaveAttribute('data-mode', 'dark');
	await expect(page.locator('html')).toHaveClass(/\bdark\b/);
});

test('the install command can be copied, and the button says so for a moment', async ({
	page,
	context,
}) => {
	await context.grantPermissions(['clipboard-read', 'clipboard-write']);
	await page.goto('./');
	const button = page.locator('.copy-btn');
	await expect(button).toHaveText('Copy');
	await expect(async () => {
		await button.click();
		await expect(button).toHaveText('Copied', { timeout: 500 });
	}).toPass({ timeout: NAV_TIMEOUT_MS });
	expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('@sveltesentio/ui');
	await expect(button).toHaveText('Copy', { timeout: 10_000 });
});

test('every request of the site routes stays on the origin and succeeds', async ({
	page,
	baseURL,
}) => {
	const expectedOrigin = new URL(baseURL ?? 'http://localhost:4174').origin;
	const externalRequests: string[] = [];
	const failedRequests: string[] = [];

	page.on('request', (request) => {
		const url = request.url();
		if (!url.startsWith('http://') && !url.startsWith('https://')) return;
		if (new URL(url).origin !== expectedOrigin) {
			externalRequests.push(url);
		}
	});
	page.on('response', (response) => {
		if (response.status() >= 400) failedRequests.push(`${response.status()} ${response.url()}`);
	});
	page.on('requestfailed', (request) => {
		// Leaving a page aborts what it still preloads; that is no fault of the site.
		const reason = request.failure()?.errorText ?? 'unknown';
		if (reason !== 'net::ERR_ABORTED') failedRequests.push(`${reason} ${request.url()}`);
	});

	for (const route of ['./', './start', './docs/principles', './404']) {
		const response = await page.goto(route, { timeout: NAV_TIMEOUT_MS });
		expect(response?.status(), `${route} responds 200`).toBe(200);
		await page.evaluate(() => document.fonts.ready);
	}

	expect(externalRequests).toEqual([]);
	expect(failedRequests).toEqual([]);
});

for (const scheme of ['light', 'dark'] as const) {
	test(`overview, /start and reader pages are axe-clean in ${scheme} mode`, async ({
		page,
		context,
		baseURL,
	}) => {
		const originUrl = new URL(baseURL ?? 'http://localhost:4174');
		await context.addCookies([
			{
				name: 'theme',
				value: scheme,
				domain: originUrl.hostname,
				path: '/',
			},
		]);

		for (const route of ['./', './start', './docs/principles', './404']) {
			await page.goto(route, { timeout: NAV_TIMEOUT_MS });
			if (scheme === 'dark') {
				await expect(page.locator('html')).toHaveClass(/\bdark\b/);
			} else {
				await expect(page.locator('html')).not.toHaveClass(/\bdark\b/);
			}
			const violations = await sweepAxe(page);
			const details = violations
				.map((v) => `[${v.impact ?? 'unknown'}] ${v.id} on ${route}: ${v.description}`)
				.join('\n');
			expect(violations, details).toEqual([]);
		}
	});
}

for (const [route, address] of [
	['./', ''],
	['./start', 'start'],
	['./docs/principles', 'docs/principles'],
] as const) {
	test(`${route} names its published address as canonical`, async ({ page }) => {
		await page.goto(route, { timeout: NAV_TIMEOUT_MS });
		const link = page.locator('head link[rel="canonical"]');
		await expect(link).toHaveCount(1);
		await expect(link).toHaveAttribute('href', `https://plurano.github.io/sveltesentio/${address}`);
	});
}

for (const [route, address] of [
	['./index.html', ''],
	['./start.html', 'start'],
	['./docs/principles.html', 'docs/principles'],
] as const) {
	test(`the file ${route} keeps its published address as canonical`, async ({ page }) => {
		// GitHub Pages serves the built files by name as well.
		await page.goto(route, { timeout: NAV_TIMEOUT_MS });
		await expect(page.locator('html[data-hydrated="true"]')).toHaveCount(1);
		const link = page.locator('head link[rel="canonical"]');
		await expect(link).toHaveAttribute('href', `https://plurano.github.io/sveltesentio/${address}`);
	});
}

test('following a link moves the canonical address', async ({ page }) => {
	await openOverview(page);
	await page
		.locator('.hero-actions')
		.getByRole('link', { name: 'Get started' })
		.click({ timeout: NAV_TIMEOUT_MS });
	const link = page.locator('head link[rel="canonical"]');
	await expect(link).toHaveAttribute('href', 'https://plurano.github.io/sveltesentio/start');
});

for (const route of ['./404', './missing', './docs/missing/page']) {
	test(`404 at ${route} has recovery links and no canonical URL`, async ({ page, request }) => {
		// GitHub Pages answers a missing address with the built error page; the preview server does not.
		const errorPage = await (await request.get('./404', { timeout: NAV_TIMEOUT_MS })).text();
		await page.route(
			(url) => url.pathname.includes('missing'),
			(call) => call.fulfill({ status: 404, contentType: 'text/html', body: errorPage }),
		);
		await page.goto(route, { timeout: NAV_TIMEOUT_MS });
		// Hydration could add a canonical link that the served page omits.
		await expect(page.locator('html[data-hydrated="true"]')).toHaveCount(1);
		await expect(page).toHaveTitle('404 — sveltesentio docs');
		await expect(page.getByRole('heading', { name: '404' })).toBeVisible();
		await expect(page.locator('head link[rel="canonical"]')).toHaveCount(0);

		const main = page.getByRole('main');
		const message = 'That page could not be found in the sveltesentio documentation.';
		await expect(main.getByText(message, { exact: true })).toBeVisible();
		const links = main.getByRole('link');
		await expect(links).toHaveText(['Back to overview', 'Getting started']);
		await expect(links.first()).toHaveAttribute('href', '/sveltesentio/');
		await expect(links.last()).toHaveAttribute('href', '/sveltesentio/start');
	});
}
