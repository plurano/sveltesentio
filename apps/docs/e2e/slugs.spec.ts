import { expect, test } from '@playwright/test';

import { readerSlug } from './slugs';

const PAGE = 'https://plurano.github.io/sveltesentio/docs/principles';

test('a sidebar link gives its slug, with and without a base path', () => {
	expect(readerSlug('/sveltesentio/docs/compose/README', PAGE, 'principles')).toBe(
		'compose/README',
	);
	expect(readerSlug('./compose/README#top', PAGE, 'principles')).toBe('compose/README');
	expect(readerSlug('/docs/ux', 'http://localhost:4174/docs/principles', 'principles')).toBe('ux');
});

test('a link that leaves the reader gives no slug (negative)', () => {
	for (const href of [
		'https://example.org/sveltesentio/docs/principles',
		'https://example.org/docs/principles',
		'/wrong/docs/principles',
		'/docs/principles',
		'/sveltesentio/docs/',
		'/sveltesentio/start',
	]) {
		expect.soft(readerSlug(href, PAGE, 'principles'), href).toBeUndefined();
	}
});
