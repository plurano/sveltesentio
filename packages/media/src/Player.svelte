<!--
@component
Player — an accessible video/audio player on Video.js 10 (`@videojs/html`, an
optional peer that this component requires). It renders the Video.js player,
Compat skin and media elements, picks the HLS engine from `src`, and adds the
framework's invariants on top.

Invariants (ADR-0061 / AGENTS.md):
- Captions required for video — `assertCaptionsContract` throws unless `tracks`
  is supplied (`tracks={[]}` is the explicit opt-out).
- Autoplay off by default; enabling it forces `muted` (browser policy).
- Keyboard shortcuts, gestures, captions and quality menus, the error dialog and
  the status announcements come from the Video.js skin; none are reimplemented.

The server renders native `controls`, so files play before (or without) the
Video.js modules. Labels follow the nearest `lang` attribute. `bind:player` gives
the Video.js element, whose `store` holds state and actions, once it is usable.
-->
<script lang="ts">
	import type { AudioPlayerElement } from '@videojs/html/audio';
	import type { LiveAudioPlayerElement } from '@videojs/html/live-audio';
	import type { LiveVideoPlayerElement } from '@videojs/html/live-video';
	import type { VideoPlayerElement } from '@videojs/html/video';
	import { assertCaptionsContract, type MediaTrack } from './player-controls.js';
	import {
		reconnect,
		registerPlayerElements,
		resolvePlayerElements,
		type PlayerStreamType,
		type PlayerViewType,
	} from './internal/videojs-elements.js';

	type PlayerElement =
		VideoPlayerElement | AudioPlayerElement | LiveVideoPlayerElement | LiveAudioPlayerElement;

	interface Props {
		/** Media source URL (`.m3u8`, `.mp4`, audio, …). */
		src: string;
		/** Accessible name for the player region — required. */
		title: string;
		/** MIME type of `src`, for URLs without a telling file extension. */
		type?: string;
		/** `video` (default) or `audio`. Video without `tracks` throws. */
		viewType?: PlayerViewType;
		/** `live` shows the live controls: a live button, no seeking or speed. */
		streamType?: PlayerStreamType;
		/**
		 * WebVTT tracks. Required for video (`[]` to opt out). Besides captions,
		 * `chapters` segments the time slider and `metadata` labelled `thumbnails`
		 * adds previews; both need `default`.
		 */
		tracks?: readonly MediaTrack[];
		/**
		 * HLS media element to use instead of the built-in engine, which plays only
		 * fMP4/CMAF segments. For MPEG-TS or AES-128 streams the app imports
		 * `@videojs/html/media/hlsjs-video` and passes `hlsjs-video`.
		 */
		hlsElement?: string;
		/** Poster image (video only). */
		poster?: string;
		/** CORS mode; needed for tracks or credentials on another origin. */
		crossorigin?: 'anonymous' | 'use-credentials';
		/** Opt in to autoplay; sets `muted` automatically. */
		autoplay?: boolean;
		/** The Video.js player element; `undefined` until its modules are loaded. */
		player?: PlayerElement | undefined;
	}

	let {
		src,
		title,
		type,
		viewType = 'video',
		streamType = 'on-demand',
		tracks,
		hlsElement,
		poster,
		crossorigin,
		autoplay = false,
		player = $bindable(),
	}: Props = $props();

	// One-shot mount-time invariant (WCAG 1.2.2): refuse to mount a caption-less
	// video. Props are read once by design — the contract is fixed at construction.
	// svelte-ignore state_referenced_locally
	assertCaptionsContract(viewType, tracks);

	const elements = $derived(resolvePlayerElements({ src, type, viewType, streamType, hlsElement }));
	// Tag names, not the object: a new `src` for the same tags must not detach `player`.
	const playerTag = $derived(elements.player);
	const skinTag = $derived(elements.skin);
	const mediaTag = $derived(elements.media);
	const isVideo = $derived(viewType === 'video');

	let host = $state<HTMLElement>();
	let ready = $state(false);

	// Spread, because the type of a dynamic tag knows only the global attributes.
	const playerAttributes = $derived({
		'content-title': title,
		poster: isVideo ? poster : undefined,
	});
	const mediaAttributes = $derived({
		src,
		// Also here, so the poster paints before the Video.js modules arrive.
		poster: isVideo ? poster : undefined,
		crossorigin,
		preload: 'metadata',
		autoplay: autoplay || undefined,
		muted: autoplay || undefined,
		playsinline: isVideo || undefined,
		controls: ready ? undefined : true,
	});

	$effect(() => {
		const element = host;
		let current = true;
		registerPlayerElements({ player: playerTag, skin: skinTag, media: mediaTag }).then(
			(askedTooEarly) => {
				if (!current) return;
				if (askedTooEarly && element) reconnect(element);
				ready = true;
				player = element as PlayerElement | undefined;
			},
			(error: unknown) => {
				// The native controls stay, so a file source still plays.
				console.warn('[media/player] Video.js failed to load, using native controls:', error);
			},
		);
		return () => {
			current = false;
			ready = false;
			player = undefined;
		};
	});
</script>

<!-- Names which player this is; the skin inside is a group labelled "Media player". -->
<div class="ssentio-player" data-view-type={viewType} role="group" aria-label={title}>
	<media-i18n>
		<svelte:element this={playerTag} bind:this={host} {...playerAttributes}>
			<svelte:element this={skinTag} class="ssentio-player__skin">
				<svelte:element this={mediaTag} {...mediaAttributes}>
					{#each tracks ?? [] as track (track.src)}
						<track
							src={track.src}
							kind={track.kind}
							srclang={track.srclang}
							label={track.label}
							default={track.default}
						/>
					{/each}
				</svelte:element>
			</svelte:element>
		</svelte:element>
	</media-i18n>
</div>

<style>
	/* A flex item may shrink below the 300px. */
	.ssentio-player {
		min-width: 0;
	}

	.ssentio-player__skin {
		/* Below 1.2rem the time slider is no longer a 24px target (WCAG 2.5.8). */
		--media-scale-unit: var(--ssentio-player-scale-unit, 1.25rem);

		/* Like a native player: 300px in a shrink-to-fit parent, the full width elsewhere. */
		display: block;
		width: 300px;
		min-width: 100%;
		max-width: 100%;
	}

	/* The height of the audio skin, reserved while its modules load. */
	.ssentio-player[data-view-type='audio'] .ssentio-player__skin {
		min-height: calc(4.5 * var(--media-scale-unit));
	}

	.ssentio-player[data-view-type='video'] .ssentio-player__skin {
		aspect-ratio: var(--ssentio-player-aspect-ratio, 16 / 9);
	}

	/* Until the skin is defined, the native element fills the reserved box. */
	.ssentio-player__skin:not(:defined) > :global(:is(video, audio)) {
		width: 100%;
		height: 100%;
	}
</style>
