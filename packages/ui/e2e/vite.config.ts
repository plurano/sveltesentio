import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// Build and preview server for the Playwright e2e page, which mounts the real
// components from `src/`. A Svelte compiler warning in a file of this
// repository fails the build, as it does in an app that treats warnings as
// errors.
export default defineConfig({
	root: new URL('./app', import.meta.url).pathname,
	plugins: [
		svelte({
			onwarn(warning, defaultHandler) {
				if (warning.filename?.includes('node_modules')) {
					defaultHandler?.(warning);
					return;
				}
				throw new Error(
					`${warning.filename ?? 'unknown file'}: ${warning.code}: ${warning.message}`,
				);
			},
		}),
	],
	preview: { strictPort: true },
});
