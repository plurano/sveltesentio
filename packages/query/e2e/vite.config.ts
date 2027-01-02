import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

/**
 * Vite config for the @sveltesentio/query Playwright e2e harness. Compiles
 * against the real `@tanstack/svelte-query` and Svelte 5 client runtime with
 * no mocks; any Svelte compiler warning in repository files fails the build.
 */
const here = fileURLToPath(new URL('.', import.meta.url));
const HOST = 'localhost';
const PORT = 4323;

export default defineConfig({
	root: resolve(here, 'harness'),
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
	build: {
		outDir: resolve(here, 'dist'),
		emptyOutDir: true,
	},
	server: { host: HOST, port: PORT, strictPort: true },
	preview: { host: HOST, port: PORT, strictPort: true },
});
