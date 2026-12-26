import { defineConfig, devices } from '@playwright/test';
import {
	playwrightBaseConfig,
	playwrightBaseUse,
} from '../../../tools/e2e-config/playwright-base.ts';

// Playwright e2e config for @sveltesentio/ui: the command palette, the virtual
// list, the theme customizer, icons, toasts and markdown in Chromium, Firefox and
// WebKit, against the production build of the page in `e2e/app`. Paths resolve
// relative to `e2e/`.
const PORT = 4321;

export default defineConfig({
	...playwrightBaseConfig,
	use: playwrightBaseUse(PORT),
	projects: [
		{ name: 'chromium', use: { ...devices['Desktop Chrome'] } },
		{ name: 'firefox', use: { ...devices['Desktop Firefox'] } },
		{ name: 'webkit', use: { ...devices['Desktop Safari'] } },
	],
	webServer: {
		command: `pnpm exec vite build --config vite.config.ts && pnpm exec vite preview --config vite.config.ts --port ${PORT}`,
		cwd: import.meta.dirname,
		url: `http://localhost:${PORT}`,
		reuseExistingServer: !process.env.CI,
		timeout: 120_000,
	},
});
