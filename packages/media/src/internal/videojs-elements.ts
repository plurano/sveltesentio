/**
 * Maps a `<Player>` source to the Video.js 10 custom elements that play it, and
 * registers those elements on demand.
 *
 * Registration is a side effect, so nothing here imports a registering module at
 * the top level: each entry is a dynamic import the component starts after mount.
 * A page therefore downloads only the preset and engine its source needs, and
 * importing the package stays free of side effects on the server.
 *
 * @see ADR-0061 (Video.js 10)
 */
import { ProblemError } from '@sveltesentio/core/problem';
import { resolveAdapterType } from '@videojs/html';

/** Which preset renders the player. */
export type PlayerViewType = 'video' | 'audio';
/** Which control set the preset shows. */
export type PlayerStreamType = 'on-demand' | 'live';

/** The three nested custom elements (or native media tag) that make up a player. */
export interface PlayerElements {
	readonly player: string;
	readonly skin: string;
	readonly media: string;
}

export interface PlayerSource {
	readonly src: string;
	/** MIME type, for URLs whose extension does not name the format. */
	readonly type?: string | undefined;
	readonly viewType: PlayerViewType;
	readonly streamType: PlayerStreamType;
	/** Tag of an HLS media element the app registers itself, e.g. `hlsjs-video`. */
	readonly hlsElement?: string | undefined;
}

const REGISTER: Readonly<Record<string, () => Promise<unknown>>> = {
	'video-player': () => import('@videojs/html/video/player'),
	'video-skin': () => import('@videojs/html/video/skin'),
	'live-video-player': () => import('@videojs/html/live-video/player'),
	'live-video-skin': () => import('@videojs/html/live-video/skin'),
	'audio-player': () => import('@videojs/html/audio/player'),
	'audio-skin': () => import('@videojs/html/audio/skin'),
	'live-audio-player': () => import('@videojs/html/live-audio/player'),
	'live-audio-skin': () => import('@videojs/html/live-audio/skin'),
	'hls-video': () => import('@videojs/html/media/hls-video'),
	'hls-audio': () => import('@videojs/html/media/hls-audio'),
};

/** Whether the URL path names an HLS playlist, for hosts with their own adapter type. */
function isPlaylist(src: string): boolean {
	return /\.m3u8(?:[?#]|$)/i.test(src);
}

function resolveMediaTag({ src, type, viewType, hlsElement }: PlayerSource): string {
	const adapter = resolveAdapterType(src, type);
	if (adapter === 'hls' || isPlaylist(src)) return hlsElement ?? `hls-${viewType}`;
	// `null` is a URL without a known extension: the browser sniffs it, as it
	// always did for a plain media element.
	if (adapter === 'video' || adapter === 'audio' || adapter === null) return viewType;
	throw new ProblemError({
		status: 500,
		title: 'Unsupported media source',
		detail: `<Player> plays files and HLS; this source needs the Video.js "${adapter}" adapter. Compose it from @videojs/html directly.`,
		type: 'https://sveltesentio.dev/problems/media/unsupported-source',
	});
}

/** Pick the elements for a source. Throws a `ProblemError` for DASH and embeds. */
export function resolvePlayerElements(source: PlayerSource): PlayerElements {
	const preset = source.streamType === 'live' ? `live-${source.viewType}` : source.viewType;
	return {
		player: `${preset}-player`,
		skin: `${preset}-skin`,
		media: resolveMediaTag(source),
	};
}

/**
 * Register the elements plus the i18n provider. Safe to call repeatedly: modules
 * load once and Video.js skips tags that are already defined.
 *
 * The player goes first. `<media-container>` in the skin asks its player for a
 * registration once, when it is defined; without a player to answer, the skin
 * renders and its buttons work, but no keyboard shortcut ever does.
 */
export async function registerPlayerElements(elements: PlayerElements): Promise<void> {
	await Promise.all([import('@videojs/html/i18n'), REGISTER[elements.player]?.()]);
	await Promise.all([REGISTER[elements.skin]?.(), REGISTER[elements.media]?.()]);
	if (elements.media.includes('-') && !customElements.get(elements.media)) {
		throw new ProblemError({
			status: 500,
			title: 'Media element not registered',
			detail: `<Player hlsElement="${elements.media}"> needs the app to import the module that defines this element.`,
			type: 'https://sveltesentio.dev/problems/media/element-not-registered',
		});
	}
}
