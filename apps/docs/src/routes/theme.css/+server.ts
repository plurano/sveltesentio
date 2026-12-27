import { themeCss, tokensToCssVars } from '@sveltesentio/ui/tokens';
import { siteDarkTokens, siteLightTokens } from '#lib/theme.js';

export const prerender = true;

export function GET(): Response {
	const base = themeCss({ light: siteLightTokens, dark: siteDarkTokens });
	const noJsFallback = [
		'@media (prefers-color-scheme: dark) {',
		`\t:root:not([data-theme-mode='light']):not(.dark) {`,
		tokensToCssVars(siteDarkTokens),
		'\t}',
		'}',
	].join('\n');
	return new Response(`${base}\n\n${noJsFallback}\n`, {
		headers: { 'content-type': 'text/css; charset=utf-8' },
	});
}
