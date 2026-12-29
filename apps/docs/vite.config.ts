import { statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import adapter from '@sveltejs/adapter-static';
import { sveltekit } from '@sveltejs/kit/vite';
import { vitePreprocess } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { mdsvex } from 'mdsvex';
import { defineConfig } from 'vite';
import { escapeSvelte } from './mdsvex/escape-svelte.js';
import { createRewriteLinks, docsBase, githubHeadingSlug } from './mdsvex/rewrite-links.js';

const APP_ROOT = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = resolve(APP_ROOT, '../..');
const BASE_PATH = docsBase(process.env.DOCS_BASE_PATH);

function classifyRepoPath(repoPath: string): 'file' | 'dir' | 'missing' {
	try {
		const stats = statSync(resolve(REPO_ROOT, repoPath));
		if (stats.isDirectory()) return 'dir';
		return stats.isFile() ? 'file' : 'missing';
	} catch {
		return 'missing';
	}
}

const rewriteLinks = createRewriteLinks({
	repoRoot: REPO_ROOT,
	basePath: BASE_PATH,
	classifyPath: classifyRepoPath,
});

export default defineConfig({
	plugins: [
		tailwindcss(),
		// mdsvex 1 is a Vite plugin that compiles each `.md` to a Svelte
		// component ahead of the Svelte plugin; it is no longer a preprocessor.
		mdsvex({
			extensions: ['.md'],
			heading_ids: { slug: githubHeadingSlug },
			parse_plugins: [escapeSvelte],
			rewrite: rewriteLinks,
			smart_punctuation: true,
		}),
		sveltekit({
			extensions: ['.svelte', '.md'],
			preprocess: [vitePreprocess()],

			adapter: adapter({
				pages: 'build',
				assets: 'build',
				// Keep fallback undefined so adapter-static strict mode verifies every route prerenders;
				// src/routes/404/+page.svelte emits build/404.html for GitHub Pages.
				fallback: undefined,
				precompress: false,
				strict: true,
			}),

			// Root-relative URLs under BASE_PATH keep build/404.html styled and navigable when
			// GitHub Pages serves it at a nested missing URL such as /sveltesentio/docs/missing/page.
			paths: {
				base: BASE_PATH,
				relative: false,
			},

			prerender: {
				handleHttpError: ({ status, path, referrer, message }) => {
					throw new Error(`${status} ${message} (${path} from ${referrer})`);
				},
				handleMissingId: 'fail',
			},
		}),
	],
	server: {
		fs: {
			// Markdown sources + package manifests live above the app root.
			allow: ['..', '../..'],
		},
	},
	preview: {
		port: 4174,
		// A taken port must fail: on the next free one the tests would read another run's site.
		strictPort: true,
	},
});
