<script lang="ts">
	import ArrowLeft from '@lucide/svelte/icons/arrow-left';
	import { Toaster, toast } from 'svelte-sonner';
	import CommandPalette from '../../src/cmd/CommandPalette.svelte';
	import { CommandRegistry } from '../../src/cmd/registry.js';
	import VirtualList from '../../src/data/VirtualList.svelte';
	import Icon from '../../src/icons/Icon.svelte';
	import { createLucideLoader, setDefaultIconLoader } from '../../src/icons/index.js';
	import Markdown from '../../src/markdown/Markdown.svelte';
	import ThemeCustomizer from '../../src/theme/ThemeCustomizer.svelte';
	import { toastPreset } from '../../src/toast/index.js';

	setDefaultIconLoader(createLucideLoader({ ArrowLeft }));

	const toaster = toastPreset('desktop').toaster;
	const markdown = [
		'## Release notes',
		'',
		'Read the [changelog](https://example.com/changelog).',
		'',
		'<script>window.__xss = true;</' + 'script>',
		'',
		'<img src="data:image/gif;base64,0" alt="" width="8" height="8" onerror="window.__xss = true">',
	].join('\n');

	let paletteOpen = $state(false);
	let lastCommand = $state('none');
	let rows = $state.raw(Array.from({ length: 1000 }, (_, index) => `Row ${index + 1}`));

	const command = (id: string, title: string) => ({
		id,
		title,
		run: () => {
			lastCommand = id;
		},
	});
	const registry = new CommandRegistry().register(
		command('new', 'New document'),
		command('open', 'Open document'),
		command('save', 'Save document'),
	);

	function showToast(): void {
		toast('Changes saved');
	}
</script>

{#snippet row(label: string)}
	<span role="gridcell">{label}</span>
{/snippet}

<main>
	<h1>ui e2e</h1>
	<button type="button" onclick={() => (paletteOpen = true)}>Commands</button>
	<p data-testid="last-command">{lastCommand}</p>
	<CommandPalette {registry} bind:open={paletteOpen} />

	<button type="button" onclick={() => (rows = rows.map((label) => `${label} changed`))}>
		Change rows
	</button>
	<div style:height="320px" style:width="360px">
		<VirtualList items={rows} rowHeight={32} label="Rows" {row} />
	</div>

	<ThemeCustomizer />

	<div style:display="flex" style:gap="8px" style:min-height="24px">
		<Icon name="arrow-left" label="Go back" />
		<div data-testid="decorative-icon">
			<Icon name="arrow-left" />
		</div>
		<div data-testid="unknown-icon">
			<Icon name="no-such-icon" />
		</div>
	</div>

	<button type="button" onclick={showToast}>Show toast</button>

	<section aria-label="Release notes">
		<Markdown source={markdown} />
	</section>

	<Toaster {...toaster} />
</main>
