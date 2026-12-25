<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Player from './Player.svelte';
	import type { MediaTrack } from './player-controls.js';

	// The end-to-end media; `staticDirs` in Storybook's main.ts serves it. A remote
	// file would keep the network busy and make the screenshots depend on its host.
	const CLIP = '/media/clip.webm';
	const POSTER = '/media/poster.jpg';

	const vtt = (cues: string): string =>
		`data:text/vtt,${encodeURIComponent(`WEBVTT\n\n${cues}\n`)}`;

	const tracks: readonly MediaTrack[] = [
		{
			src: vtt('00:00.000 --> 00:10.000\nA test pattern moves.'),
			kind: 'captions',
			srclang: 'en',
			label: 'English',
		},
		{
			src: vtt('00:00.000 --> 00:20.000\nFirst half\n\n00:20.000 --> 00:40.000\nSecond half'),
			kind: 'chapters',
			srclang: 'en',
			default: true,
		},
	];

	const { Story } = defineMeta({
		title: 'media/Player',
		component: Player,
		tags: ['autodocs'],
		argTypes: {
			viewType: { control: 'inline-radio', options: ['video', 'audio'] },
			streamType: { control: 'inline-radio', options: ['on-demand', 'live'] },
			autoplay: { control: 'boolean' },
			src: { control: 'text' },
			title: { control: 'text' },
			poster: { control: 'text' },
		},
		args: { src: CLIP, title: 'Test pattern', tracks, poster: POSTER },
		parameters: { layout: 'padded' },
	});
</script>

<!-- Captions in the menu, chapters on the time slider. -->
<Story name="Video" />

<!-- The live controls over a file: a live button, no time slider, no speed menu. -->
<Story name="Live" args={{ title: 'Town hall', streamType: 'live', tracks: [] }} />

<!-- Audio needs no captions; put a transcript next to it. -->
<Story name="Audio" args={{ title: 'Test tone', viewType: 'audio' }} />

<!-- A video without speech opts out of captions with `tracks={[]}`. -->
<Story name="No captions (opt-out)" args={{ title: 'Silent clip', tracks: [] }} />
