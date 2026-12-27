/**
 * The slug a sidebar link names, or `undefined` when the link leaves the reader: another origin, or a
 * path outside the folder of the page it stands on. `pageUrl` is the opened reader page and `pageSlug`
 * its slug, so the folder comes from the site itself, whatever base path it is served under.
 */
export function readerSlug(href: string, pageUrl: string, pageSlug: string): string | undefined {
	const page = new URL(pageUrl);
	if (!page.pathname.endsWith(`/docs/${pageSlug}`)) return undefined;
	const folder = page.pathname.slice(0, -pageSlug.length);
	const target = new URL(href, page);
	if (target.origin !== page.origin || !target.pathname.startsWith(folder)) return undefined;
	const slug = target.pathname.slice(folder.length);
	return slug === '' ? undefined : slug;
}
