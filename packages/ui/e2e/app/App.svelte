<script lang="ts">
	import CommandPalette from '../../src/cmd/CommandPalette.svelte';
	import { CommandRegistry } from '../../src/cmd/registry.js';
	import VirtualList from '../../src/data/VirtualList.svelte';
	import ThemeCustomizer from '../../src/theme/ThemeCustomizer.svelte';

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
</main>
