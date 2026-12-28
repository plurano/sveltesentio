import { globSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';

const root = join(import.meta.dirname, '../../..');
const timeout = 15_000;

function manifest(path: string) {
	return JSON.parse(readFileSync(join(root, path), 'utf8')) as {
		name: string;
		homepage?: string;
		repository: { url: string };
		private?: boolean;
		version: string;
	};
}

const packages = globSync('packages/*/package.json', { cwd: root })
	.map(manifest)
	.filter((pkg) => !pkg.private && pkg.version !== '0.0.0');

for (const width of [390, 1280]) {
	test(`npm homepages lead to the package directory and install guide at ${width}px`, async ({
		page,
	}) => {
		const workspace = manifest('package.json');
		const repository = new URL(workspace.repository.url);
		expect(repository.hostname).toBe('github.com');
		const [, owner, project] = repository.pathname.split('/');
		const homepage = `https://${owner}.github.io/${project?.replace(/\.git$/, '')}/`;
		expect(workspace.homepage).toBe(homepage);
		expect(packages.length).toBeGreaterThan(0);
		await page.setViewportSize({ width, height: 844 });
		await page.goto('./', { timeout });
		expect(new URL(page.url()).pathname).toBe(new URL(homepage).pathname);
		const cards = page.locator('.package-grid .package-card');
		await expect(cards).toHaveCount(packages.length);
		for (const pkg of packages) {
			expect(pkg.homepage, pkg.name).toBe(homepage);
			const card = cards.filter({
				has: page.getByRole('heading', { name: pkg.name, exact: true }),
			});
			const link = card.getByRole('link', { name: 'npm', exact: true });
			await expect(link).toBeVisible();
			await expect(link).toHaveAttribute('href', `https://www.npmjs.com/package/${pkg.name}`);
		}
		await page
			.locator('.hero-actions')
			.getByRole('link', { name: 'Get started' })
			.click({ timeout });
		await expect(page.locator('h1')).toHaveText('Getting started');
		await expect(page.locator('pre').first()).toContainText('pnpm add @sveltesentio/ui');
	});
}
