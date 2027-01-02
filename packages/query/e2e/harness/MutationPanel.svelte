<script lang="ts">
	import { createSentioMutation, createSentioQuery } from '../../src/index.js';
	import { formatProblem, postJson, requestJson, type TodoListPayload } from './api.js';

	let draft = $state('Ship query suite');

	const todos = createSentioQuery<TodoListPayload>({
		queryKey: ['todos'],
		queryFn: () => requestJson<TodoListPayload>('/api/todos'),
	});

	const addTodo = createSentioMutation<TodoListPayload, string>({
		mutationFn: (title) => postJson<TodoListPayload, { title: string }>('/api/todos', { title }),
		invalidates: [['todos']],
	});
</script>

<section aria-labelledby="mutation-heading" data-testid="mutation-panel">
	<h2 id="mutation-heading">Mutation invalidation</h2>
	<div>
		<label for="todo-input">New task</label>
		<input id="todo-input" type="text" bind:value={draft} />
		<button type="button" disabled={addTodo.isPending} onclick={() => addTodo.mutate(draft)}>
			Add task
		</button>
	</div>
	{#if todos.isPending}
		<p data-testid="todos-loading">Loading tasks…</p>
	{:else if todos.isError}
		<p role="alert">{formatProblem(todos.error)}</p>
	{:else}
		<ul aria-label="Tasks" data-testid="todos-list">
			{#each todos.data.items as item (item)}
				<li>{item}</li>
			{/each}
		</ul>
	{/if}
	{#if addTodo.isError}
		<p role="alert" data-testid="mutation-error">{formatProblem(addTodo.error)}</p>
	{/if}
</section>
