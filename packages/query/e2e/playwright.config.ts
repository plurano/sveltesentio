import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright e2e for @sveltesentio/query against the real `@tanstack/svelte-query`
 * runtime in Chromium, Firefox and WebKit. Served from a fresh Vite production
 * build on a dedicated strict localhost port so no unrelated dev server can answer.
 */
const HOST = 'localhost';
const PORT = 4323;
const BASE_URL = `http://${HOST}:${PORT}`;

export default defineConfig({
	testDir: './tests',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	retries: process.env.CI ? 1 : 0,
	reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
	use: {
		baseURL: BASE_URL,
		trace: 'on-first-retry',
	},
	projects: [
		{
			name: 'chromium',
			use: { ...devices['Desktop Chrome'] },
		},
		{
			name: 'firefox',
			use: { ...devices['Desktop Firefox'] },
		},
		{
			name: 'webkit',
			use: { ...devices['Desktop Safari'] },
		},
	],
	webServer: {
		command: 'vite build --config vite.config.ts && vite preview --config vite.config.ts',
		url: BASE_URL,
		reuseExistingServer: false,
		timeout: 120_000,
	},
});
