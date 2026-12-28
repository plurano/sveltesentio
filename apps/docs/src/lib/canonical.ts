import { homepage } from '../../../../package.json';

/**
 * The public address of the page at `pathname`, for its canonical link. `basePath` is the path the
 * site is served under, with a trailing slash. The address follows the `homepage` of the workspace
 * manifest, so a preview or a build under another base path still names the published page.
 */
export function canonicalUrl(pathname: string, basePath: string): string {
	const route = pathname.startsWith(basePath) ? pathname.slice(basePath.length) : '';
	// `./` keeps a route that starts with a slash below the homepage.
	return new URL(`./${route}`, homepage).href;
}
