import {
	htmlClassFor,
	parseThemeCookie,
	resolveMode,
	serializeThemeCookie,
	type ResolvedMode,
	type ThemeMode,
} from '@sveltesentio/ui/theme-toggle';

const DARK_QUERY = '(prefers-color-scheme: dark)';

/** The same rule as the inline script in `app.html`, so hydration keeps the scheme it chose. */
const THEME_PATTERN = /(?:^|;\s*)theme=(light|dark|system)(?:;|$)/;

/** Read the saved theme from the whole `document.cookie` header; `system` when there is none. */
export function readThemeFromCookieHeader(cookieHeader: string): ThemeMode {
	return parseThemeCookie(THEME_PATTERN.exec(cookieHeader)?.[1]);
}

function writeDomTheme(mode: ThemeMode, resolved: ResolvedMode): void {
	const root = document.documentElement;
	const darkClass = htmlClassFor(resolved);
	root.classList.toggle('dark', darkClass === 'dark');
	root.dataset.themeMode = mode;
	root.style.colorScheme = resolved;
}

class SiteThemeController {
	mode = $state<ThemeMode>('system');
	resolved = $state<ResolvedMode>('light');

	/** Synchronize state from the cookie + OS media query; returns the listener cleanup. */
	connect(): () => void {
		const media = window.matchMedia(DARK_QUERY);
		const stored = readThemeFromCookieHeader(document.cookie);
		this.mode = stored;
		this.resolved = resolveMode(stored, media.matches);
		writeDomTheme(this.mode, this.resolved);

		const onMediaChange = (event: MediaQueryListEvent): void => {
			if (this.mode !== 'system') return;
			this.resolved = resolveMode('system', event.matches);
			writeDomTheme('system', this.resolved);
		};
		media.addEventListener('change', onMediaChange);
		return () => {
			media.removeEventListener('change', onMediaChange);
		};
	}

	/** Persist `next` to the `theme` cookie (ADR-0048) and flip `<html>` immediately. */
	setMode(next: ThemeMode): void {
		this.mode = next;
		if (typeof document === 'undefined' || typeof window === 'undefined') return;
		document.cookie = serializeThemeCookie(next);
		const prefersDark = window.matchMedia(DARK_QUERY).matches;
		this.resolved = resolveMode(next, prefersDark);
		writeDomTheme(next, this.resolved);
	}
}

export const siteTheme = new SiteThemeController();
