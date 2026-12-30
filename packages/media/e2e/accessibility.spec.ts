import { expect, test } from '@playwright/test';
import { violations } from './axe.ts';
import { openPlayer, region } from './player.ts';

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
