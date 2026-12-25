/**
 * Maps a `<Player>` source to the Video.js 10 custom elements that play it, and
 * registers those elements on demand.
 *
 * Registration is a side effect, so nothing here imports a registering module at
 * the top level: each entry is a dynamic import the component starts after mount.
 * A page therefore downloads only the preset and engine its source needs. The
 * static import below is for two pure functions, and bundlers drop the rest of that
 * module. Unbundled in development it also defines the i18n elements, which every
 * player registers anyway; on the server it defines nothing.
 *
 * @see ADR-0061 (Video.js 10)
 */
import { ProblemError } from '@sveltesentio/core/problem';
import { resolveAdapterType, resolveMimeType } from '@videojs/html';

type AdapterType = NonNullable<ReturnType<typeof resolveAdapterType>>;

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
	'video-compat-skin': () => import('@videojs/html/video/compat-skin'),
	'live-video-player': () => import('@videojs/html/live-video/player'),
	'live-video-compat-skin': () => import('@videojs/html/live-video/compat-skin'),
	'audio-player': () => import('@videojs/html/audio/player'),
	'audio-compat-skin': () => import('@videojs/html/audio/compat-skin'),
	'live-audio-player': () => import('@videojs/html/live-audio/player'),
	'live-audio-compat-skin': () => import('@videojs/html/live-audio/compat-skin'),
	'hls-video': () => import('@videojs/html/media/hls-video'),
	'hls-audio': () => import('@videojs/html/media/hls-audio'),
};

/**
 * The adapter for a source. Upstream matches the host before the format, so a plain
 * MP4 on a streaming service's domain counts as that service. The format goes first
 * here: `type`, then the file extension, then the host.
 */
function resolveAdapter(src: string, type: string | undefined): AdapterType | null {
	return (
		resolveAdapterType('/', type) ??
		resolveAdapterType('/', resolveMimeType(src) ?? undefined) ??
		resolveAdapterType(src)
	);
}

function resolveMediaTag({ src, type, viewType, hlsElement }: PlayerSource): string {
	const adapter = resolveAdapter(src, type);
	if (adapter === 'hls') return hlsElement || `hls-${viewType}`;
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
		skin: `${preset}-compat-skin`,
		media: resolveMediaTag(source),
	};
}

/** Players whose skin or media element connected before the player was defined. */
const askedTooEarly = new WeakSet<HTMLElement>();

/**
 * Register the elements of the mounted `player` plus the i18n provider. Safe to call repeatedly: modules
 * load once and Video.js skips tags that are already defined.
 *
 * The skin's `<media-container>` and the media element ask for their player once,
 * when they connect. Without an answer the controls render, but keyboard shortcuts
 * or playback state never work. So the player goes first here.
 *
 * Those tags may already be defined and have asked too early: in an app that imports its
 * own media element, or on a page that showed another preset before. Such a player is
 * remembered until {@link reconnectIfNeeded}, because the call that notices it may be
 * superseded by a new source, or fail, before the skin has loaded.
 */
export async function registerPlayerElements(
	elements: PlayerElements,
	player: HTMLElement,
): Promise<void> {
	const playerWasMissing = customElements.get(elements.player) === undefined;
	await Promise.all([import('@videojs/html/i18n'), REGISTER[elements.player]?.()]);
	if (
		playerWasMissing &&
		['media-container', elements.media].some((tag) => customElements.get(tag) !== undefined)
	) {
		askedTooEarly.add(player);
	}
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

/** Reconnect a player that {@link registerPlayerElements} remembered; at most once. */
export function reconnectIfNeeded(player: HTMLElement): void {
	if (askedTooEarly.delete(player)) reconnect(player);
}

/**
 * Connect the skin inside `player` again, so that it and the media element ask for
 * the player a second time. `moveBefore` keeps a running media element playing;
 * where the browser lacks it, playback is resumed.
 */
export function reconnect(player: HTMLElement): void {
	const skin = player.firstElementChild;
	if (skin === null) return;
	const next = skin.nextSibling;
	// The typeof keeps this checkable on TypeScript 5.5, whose DOM types lack moveBefore.
	if ('moveBefore' in player && typeof player.moveBefore === 'function') {
		player.moveBefore(skin, next);
		return;
	}
	const media = skin.querySelector<HTMLMediaElement>('video, audio');
	const wasPlaying = media !== null && !media.paused;
	player.insertBefore(skin, next);
	if (wasPlaying) {
		media.play().catch((error: unknown) => {
			console.warn('[media/player] playback did not resume:', error);
		});
	}
}
