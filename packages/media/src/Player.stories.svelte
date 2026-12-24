<script module lang="ts">
	import { defineMeta } from '@storybook/addon-svelte-csf';
	import Player from './Player.svelte';
	import type { MediaTrack } from './player-controls.js';

	const VIDEO =
		'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
	const POSTER =
		'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/images/BigBuckBunny.jpg';
	const AUDIO = 'https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3';
	// Never loads: this story shows the live controls, not a broadcast.
	const LIVE = '/live/index.m3u8';

	const vtt = (cues: string): string =>
		`data:text/vtt,${encodeURIComponent(`WEBVTT\n\n${cues}\n`)}`;

	const tracks: readonly MediaTrack[] = [
		{
			src: vtt('00:00.000 --> 00:10.000\nA quiet morning in the forest.'),
			kind: 'captions',
			srclang: 'en',
			label: 'English',
		},
		{
			src: vtt('00:00.000 --> 01:00.000\nMorning\n\n01:00.000 --> 09:56.000\nThe chase'),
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
		args: { src: VIDEO, title: 'Big Buck Bunny', tracks, poster: POSTER },
	});
</script>

<!-- Captions in the menu, chapters on the time slider. -->
<Story name="Video" />

<!-- The live skin: a live button, no time slider, no speed menu. -->
<Story name="Live" args={{ src: LIVE, title: 'Town hall', streamType: 'live', tracks: [] }} />

<!-- Audio needs no captions; put a transcript next to it. -->
<Story name="Audio" args={{ src: AUDIO, title: 'Sample audio track', viewType: 'audio' }} />

<!-- A video without speech opts out of captions with `tracks={[]}`. -->
<Story name="No captions (opt-out)" args={{ title: 'Silent clip', tracks: [] }} />
