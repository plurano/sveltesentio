import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import type { Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';

// axe over rendered components in a real browser: jsdom has no layout, so the unit
// tests cannot check contrast or target size.

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

export async function violations(page: Page): Promise<string[]> {
	await page.evaluate(AXE);
	const results = await page.evaluate(
		(values) =>
			(window as unknown as { axe: { run: (options: unknown) => Promise<AxeResults> } }).axe.run({
				runOnly: { type: 'tag', values },
			}),
		WCAG_22_AA,
	);
	return results.violations.flatMap((violation) =>
		violation.nodes.map((node) => `${violation.id}: ${node.html.slice(0, 160)}`),
	);
}
