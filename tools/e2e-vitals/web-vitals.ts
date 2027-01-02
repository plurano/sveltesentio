// Core Web Vitals inside the Playwright end-to-end suites of auth, media,
// query, shell and ui (docs/principles.md §2.9). A spec that checks the budgets
// uses a `test` extended with `webVitalsFixtures` (which installs web-vitals
// before the test and checks `webVitalsOverBudget` after it) and calls
// `settleWebVitals` once the page has loaded and before the first interaction.
//
// web-vitals runs in the page as its UMD build: an init script is a classic
// script, and the UMD build defines the `webVitals` global there. Every metric
// reports all changes, so a value exists without a page hide. INP observes
// interactions from 16 ms on (the browser's minimum) instead of 40 ms, so a
// fast interaction reports a value rather than none.
//
// A metric the engine can measure must report a value: an injection that stops
// working fails the suite instead of passing with nothing measured. Which
// metrics an engine can measure follows from its supported performance entry
// types, read in the page (Chromium all five, Firefox all but CLS, measured
// 2026-10-14). TTFB also needs a navigation entry whose responseStart lies
// between 0 and now, the rule web-vitals applies before it reports TTFB
// (getNavigationEntry); Firefox gave responseStart 0 on 1 of 150 loads of the
// shell harness (2026-10-14).
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';

/**
 * Budgets per metric: LCP, INP and CLS from docs/principles.md §2.9; TTFB and
 * FCP from the "good" thresholds web-vitals ships (TTFBThresholds,
 * FCPThresholds). Milliseconds, except CLS (unitless).
 */
export const WEB_VITALS_BUDGETS = Object.freeze({
	TTFB: 800,
	FCP: 1800,
	LCP: 2500,
	CLS: 0.1,
	INP: 200,
});

export type WebVitalName = keyof typeof WEB_VITALS_BUDGETS;
export type WebVitals = Partial<Record<WebVitalName, number>>;

/** The performance entry type each load metric needs; INP needs an interaction. */
const ENTRY_TYPES: Readonly<Record<Exclude<WebVitalName, 'INP'>, string>> = Object.freeze({
	TTFB: 'navigation',
	FCP: 'paint',
	LCP: 'largest-contentful-paint',
	CLS: 'layout-shift',
});

// Deadline for the load metrics to report after the page's load event.
const SETTLE_TIMEOUT_MS = 10_000;

const umd = readFileSync(createRequire(import.meta.url).resolve('web-vitals'), 'utf8');

const register = `;(() => {
	const values = (globalThis.__sveltesentioWebVitals = {});
	const put = (metric) => { values[metric.name] = metric.value; };
	const all = { reportAllChanges: true };
	webVitals.onTTFB(put, all);
	webVitals.onFCP(put, all);
	webVitals.onLCP(put, all);
	webVitals.onCLS(put, all);
	webVitals.onINP(put, { reportAllChanges: true, durationThreshold: 16 });
})();`;

/** Injects web-vitals into every document the page opens from now on. */
export async function installWebVitals(page: Page): Promise<void> {
	await page.addInitScript(`${umd}\n${register}`);
}

/** The load metrics the page's engine can measure on this load. */
export async function measurableLoadMetrics(page: Page): Promise<WebVitalName[]> {
	const { supported, navigationTimed } = await page.evaluate(() => {
		const nav = performance.getEntriesByType('navigation')[0] as
			PerformanceNavigationTiming | undefined;
		return {
			supported: [...PerformanceObserver.supportedEntryTypes],
			navigationTimed:
				nav !== undefined && nav.responseStart > 0 && nav.responseStart < performance.now(),
		};
	});
	return (Object.keys(ENTRY_TYPES) as Array<keyof typeof ENTRY_TYPES>).filter(
		(name) => supported.includes(ENTRY_TYPES[name]) && (name !== 'TTFB' || navigationTimed),
	);
}

/**
 * Waits until every load metric the engine can measure has reported. web-vitals
 * stops observing LCP at the first key press or click, so a test that
 * interacts before LCP has reported loses LCP; call this before interacting.
 */
export async function settleWebVitals(page: Page): Promise<void> {
	const required = await measurableLoadMetrics(page);
	await page
		.waitForFunction(
			(names) => {
				const values = (globalThis as { __sveltesentioWebVitals?: Record<string, number> })
					.__sveltesentioWebVitals;
				return values !== undefined && names.every((name) => name in values);
			},
			required,
			{ timeout: SETTLE_TIMEOUT_MS },
		)
		.catch(async (cause: unknown) => {
			const reported = await readWebVitals(page);
			const missing = required.filter((name) => reported[name] === undefined);
			throw new Error(
				`web-vitals reported no ${missing.join(', ')} within ${SETTLE_TIMEOUT_MS} ms`,
				{ cause },
			);
		});
}

/** The values web-vitals has reported in the page so far. */
export async function readWebVitals(page: Page): Promise<WebVitals> {
	return page.evaluate(
		() =>
			({
				...(globalThis as { __sveltesentioWebVitals?: Record<string, number> })
					.__sveltesentioWebVitals,
			}) as Record<string, number>,
	);
}

/**
 * One line per finding: a measurable load metric without a value, or a value
 * over its budget. Empty when the page is within budget.
 */
export function budgetFindings(
	vitals: WebVitals,
	required: readonly WebVitalName[],
	budgets: Readonly<Record<WebVitalName, number>> = WEB_VITALS_BUDGETS,
): string[] {
	const findings = required
		.filter((name) => vitals[name] === undefined)
		.map((name) => `${name}: no value reported`);
	for (const name of Object.keys(budgets) as WebVitalName[]) {
		const value = vitals[name];
		if (value !== undefined && value > budgets[name]) {
			findings.push(`${name}: ${value} over the budget of ${budgets[name]}`);
		}
	}
	return findings;
}

/** Reads the page's values and returns its findings against the budgets. */
export async function webVitalsOverBudget(page: Page): Promise<string[]> {
	const required = await measurableLoadMetrics(page);
	return budgetFindings(await readWebVitals(page), required);
}

/** Auto fixture that installs web-vitals before a test and checks budgets after it. */
export const webVitalsFixtures: {
	webVitals: [
		(args: { page: Page }, use: (_: void) => Promise<void>) => Promise<void>,
		{ auto: true },
	];
} = {
	webVitals: [
		async ({ page }, use) => {
			await installWebVitals(page);
			await use();
			const findings = await webVitalsOverBudget(page);
			if (findings.length > 0) {
				throw new Error(`Web Vitals:\n${findings.join('\n')}`);
			}
		},
		{ auto: true },
	],
};
