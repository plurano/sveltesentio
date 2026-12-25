import { svelte } from '@sveltejs/vite-plugin-svelte';
import { createServer, defineConfig, type Plugin } from 'vite';

const root = new URL('./app', import.meta.url).pathname;
const IMAGE_PAGE_SLOT = '<!--image-page-->';

/** Puts the server-rendered image page into `image.html`, so the browser hydrates it. */
function renderImagePage(): Plugin {
	return {
		name: 'e2e-render-image-page',
		async transformIndexHtml(html) {
			if (!html.includes(IMAGE_PAGE_SLOT)) return html;
			const server = await createServer({
				configFile: false,
				root,
				appType: 'custom',
				logLevel: 'error',
				plugins: [svelte()],
				server: { middlewareMode: true, hmr: false, watch: null },
			});
			try {
				const { render } = await server.ssrLoadModule('svelte/server');
				const { default: imagePage } = await server.ssrLoadModule('/ImagePage.svelte');
				const { head, body } = await render(imagePage);
				return html.replace('</head>', `${head}</head>`).replace(IMAGE_PAGE_SLOT, body);
			} finally {
				await server.close();
			}
		},
	};
}

// Build and preview server for the Playwright e2e harness. Roots at `e2e/app`,
// whose pages mount the real components from `src/`; `public/media` holds the
// generated clip, the HLS rendition and the WebVTT tracks the player plays.
export default defineConfig({
	root,
	plugins: [svelte(), renderImagePage()],
	build: {
		rolldownOptions: {
			input: ['index.html', 'image.html', 'carousel.html'].map((page) => `${root}/${page}`),
		},
	},
	server: {
		port: 4318,
		strictPort: true,
	},
	preview: {
		port: 4318,
		strictPort: true,
	},
});
