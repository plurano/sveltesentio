import { defineConfig } from '@playwright/test';

const PORT = 4174;
/** The path GitHub Pages serves the site under; the tests run against that same build. */
const BASE_PATH = '/sveltesentio';
/** Ends in a slash, so a test's `./start` resolves below the base path. */
const BASE_URL = `http://localhost:${PORT}${BASE_PATH}/`;
/** Upper bound for parallel browser workers (HISS-06); unset, Playwright starts one per two host cores. */
const MAX_WORKERS = 4;

export default defineConfig({
	testDir: './e2e',
	fullyParallel: true,
	workers: MAX_WORKERS,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: BASE_URL,
		// Playwright records no trace by default; keep one for the CI retry of a failing test.
		trace: 'on-first-retry',
	},
	projects: [
		{
			name: 'chromium',
			use: {
				browserName: 'chromium',
				viewport: { width: 1280, height: 720 },
			},
		},
	],
	webServer: {
		// This is the only docs build of a browser run; apps/docs/turbo.json leaves
		// the package's own build out.
		command: 'pnpm build && pnpm preview',
		env: { DOCS_BASE_PATH: BASE_PATH },
		url: BASE_URL,
		reuseExistingServer: false,
		timeout: 240_000,
	},
});
