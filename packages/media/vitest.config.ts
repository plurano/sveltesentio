import { svelte } from '@sveltejs/vite-plugin-svelte';
import { svelteTesting } from '@testing-library/svelte/vite';
import { svelteVitestConfig } from '../../vitest.shared.ts';

export default svelteVitestConfig({
	svelte,
	svelteTesting,
	component: {
		name: 'component',
		autoCleanup: false,
		// Whichever test mounts a player first transforms all of Video.js: over 7 s on a
		// busy CI runner, and axe ran past the 5 s default there. The Node suites keep it.
		testTimeout: 30_000,
	},
	coverage: {
		exclude: ['src/**/*.svelte'],
		thresholds: { statements: 85, branches: 85, functions: 80, lines: 85 },
	},
});
