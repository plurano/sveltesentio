import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';

// Build and preview server for the Playwright e2e harness. Roots at `e2e/app`,
// whose page mounts the real `<Player>` from `src/`; `public/media` holds the
// generated clip, the HLS rendition and the WebVTT tracks it plays.
export default defineConfig({
	root: new URL('./app', import.meta.url).pathname,
	plugins: [svelte()],
	server: {
		port: 4318,
		strictPort: true,
	},
	preview: {
		port: 4318,
		strictPort: true,
	},
});
