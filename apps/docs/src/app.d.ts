// See https://svelte.dev/docs/kit/types#app.d.ts
declare global {
	namespace App {
		// interface Error {}
		// interface Locals {}
		interface PageData {
			/** Set by a page that stands for no address of its own. */
			hasNoAddress?: boolean;
		}
		// interface PageState {}
		// interface Platform {}
	}
}

declare module '@fontsource-variable/inter';
declare module '@fontsource-variable/jetbrains-mono';

export {};
