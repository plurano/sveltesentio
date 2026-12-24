<!-- One real `<Player>` per page load; `?case=` picks the source. -->
<script lang="ts">
	import '@videojs/html/media/hlsjs-video';
	import Player from '../../src/Player.svelte';
	import type { MediaTrack } from '../../src/player-controls.js';

	const tracks: readonly MediaTrack[] = [
		{ src: '/media/captions-en.vtt', kind: 'captions', srclang: 'en', label: 'English' },
		{ src: '/media/captions-de.vtt', kind: 'subtitles', srclang: 'de', label: 'Deutsch' },
		{ src: '/media/chapters.vtt', kind: 'chapters', srclang: 'en', default: true },
	];

	const cases = {
		file: { src: '/media/clip.webm', tracks },
		hls: { src: '/media/hls/index.m3u8', tracks },
		hlsjs: { src: '/media/hls-ts/index.m3u8', tracks, hlsElement: 'hlsjs-video' },
		audio: { src: '/media/clip.webm', viewType: 'audio' },
		autoplay: { src: '/media/clip.webm', tracks, autoplay: true },
		missing: { src: '/media/missing.webm', tracks: [] },
	} as const;

	const query = new URLSearchParams(location.search);
	const name = query.get('case') ?? 'file';
	const props = cases[name as keyof typeof cases];
	document.documentElement.lang = query.get('lang') ?? 'en';

	let player = $state<HTMLElement>();
</script>

<main>
	<h1>Sample player</h1>
	<div class="frame" data-ready={player !== undefined}>
		<Player title="Test pattern" bind:player {...props} />
	</div>
	<button type="button">After the player</button>
</main>

<style>
	.frame {
		max-width: 640px;
	}
</style>
