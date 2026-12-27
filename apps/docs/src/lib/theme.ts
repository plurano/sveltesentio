import type { SemanticTokens } from '@sveltesentio/ui/tokens';

/**
 * Brand colours from `docs/assets/sveltesentio-readme-banner.svg`, converted to `oklch(L C H)`:
 *  - ink `#0b1020`    -> `oklch(0.177 0.034 269.6)`
 *  - panel `#111a35`  -> `oklch(0.226 0.054 268.0)`
 *  - cyan `#06b6d4`   -> `oklch(0.715 0.126 215.2)`
 *  - blue `#3b82f6`   -> `oklch(0.623 0.188 259.8)`
 *  - violet `#8b5cf6` -> `oklch(0.606 0.219 292.7)`
 */
export const bannerColors = {
	ink: 'oklch(0.177 0.034 269.6)',
	panel: 'oklch(0.226 0.054 268.0)',
	cyan: 'oklch(0.715 0.126 215.2)',
	blue: 'oklch(0.623 0.188 259.8)',
	violet: 'oklch(0.606 0.219 292.7)',
} as const;

/**
 * Light-mode semantic tokens for `@sveltesentio/ui` components on the docs site.
 * Every text pair >= 6.12:1 (WCAG 2.2 AA floor 4.5:1) and control pair >= 4.96:1 (floor 3:1).
 */
export const siteLightTokens: SemanticTokens = {
	background: 'oklch(0.992 0.004 268.0)',
	foreground: bannerColors.ink,
	card: 'oklch(1 0 0)',
	cardForeground: bannerColors.ink,
	popover: 'oklch(1 0 0)',
	popoverForeground: bannerColors.ink,
	primary: 'oklch(0.47 0.188 259.8)',
	primaryForeground: 'oklch(0.985 0.004 260.0)',
	secondary: 'oklch(0.95 0.014 268.0)',
	secondaryForeground: bannerColors.panel,
	muted: 'oklch(0.955 0.01 268.0)',
	mutedForeground: 'oklch(0.45 0.036 268.0)',
	accent: 'oklch(0.935 0.032 292.7)',
	accentForeground: bannerColors.panel,
	destructive: 'oklch(0.51 0.2 25.0)',
	destructiveForeground: 'oklch(0.985 0 0)',
	border: 'oklch(0.865 0.018 268.0)',
	input: 'oklch(0.54 0.036 268.0)',
	ring: 'oklch(0.47 0.188 259.8)',
};

/**
 * Dark-mode semantic tokens built on the README banner's ink and panel surfaces.
 * Every text pair >= 6.90:1 (WCAG 2.2 AA floor 4.5:1) and control pair >= 4.69:1 (floor 3:1).
 */
export const siteDarkTokens: SemanticTokens = {
	background: bannerColors.ink,
	foreground: 'oklch(0.945 0.012 255.5)',
	card: bannerColors.panel,
	cardForeground: 'oklch(0.945 0.012 255.5)',
	popover: bannerColors.panel,
	popoverForeground: 'oklch(0.945 0.012 255.5)',
	primary: 'oklch(0.765 0.126 215.2)',
	primaryForeground: bannerColors.ink,
	secondary: 'oklch(0.275 0.054 268.0)',
	secondaryForeground: 'oklch(0.945 0.012 255.5)',
	muted: 'oklch(0.26 0.048 268.0)',
	mutedForeground: 'oklch(0.76 0.03 256.8)',
	accent: 'oklch(0.295 0.075 292.7)',
	accentForeground: 'oklch(0.955 0.012 255.5)',
	destructive: 'oklch(0.48 0.185 25.0)',
	destructiveForeground: 'oklch(0.985 0 0)',
	border: 'oklch(0.34 0.054 268.0)',
	input: 'oklch(0.62 0.05 268.0)',
	ring: bannerColors.cyan,
};
