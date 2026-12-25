// Playwright settings shared by the end-to-end suites of media, shell and ui.
import type { PlaywrightTestConfig } from '@playwright/test';

/** Test selection, retries and reporter. `testDir` resolves against the config that uses it. */
export const playwrightBaseConfig = {
	testDir: '.',
	testMatch: '**/*.spec.ts',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? 'github' : 'list',
} satisfies PlaywrightTestConfig;

/** The `use` block for a harness served on a local port. */
export function playwrightBaseUse(port: number) {
	return {
		baseURL: `http://localhost:${port}`,
		trace: 'on-first-retry',
	} satisfies PlaywrightTestConfig['use'];
}
