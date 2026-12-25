import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { expect, test, type Page } from '@playwright/test';
import type { AxeResults } from 'axe-core';
import { openPlayer, region } from './player.ts';

// axe over the rendered skin in a real browser: jsdom has no layout, so the unit
// tests cannot check contrast or target size.

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const WCAG_22_AA = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function violations(page: Page): Promise<string[]> {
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

for (const name of ['file', 'hls', 'audio']) {
	test(`the ${name} player has no WCAG 2.2 AA violations`, async ({ page }) => {
		await openPlayer(page, `?case=${name}`);
		expect(await violations(page)).toEqual([]);

		await region(page).press('k');
		await expect(
			region(page).getByRole('button', { name: 'Pause', exact: true }).first(),
		).toBeVisible();
		expect(await violations(page)).toEqual([]);
	});
}

test('names the player and announces state changes', async ({ page }) => {
	await openPlayer(page);
	const player = page.getByRole('group', { name: 'Test pattern' });
	await expect(player.getByRole('group', { name: 'Media player' })).toBeVisible();

	await region(page).press('m');
	await expect(player.getByRole('status')).toHaveText(/mute/i);
});

test('labels follow the page language', async ({ page }) => {
	await openPlayer(page, '?lang=de');
	await expect(
		region(page).getByRole('button', { name: 'Wiedergabe', exact: true }).first(),
	).toBeVisible();
});
