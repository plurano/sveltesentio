# @sveltesentio/realtime

> SSE + ConnectRPC transport adapters for SvelteKit

Part of the [sveltesentio](https://github.com/plurano/sveltesentio) composable SvelteKit framework.

## Status

`SseClient`, `computeBackoff`, `createBufferedEmitter`, the
`useSSE()` rune, and the ConnectRPC server-streaming half
(`createConnectStream` + `useConnectStream()`) have shipped. Yjs WebSocket
lives in [`@sveltesentio/collab`](../collab).

## Sub-exports

| Import                                      | What                                                                         |
| ------------------------------------------- | ---------------------------------------------------------------------------- |
| `@sveltesentio/realtime/sse`                | `SseClient` — native `EventSource` wrapper + auto-reconnect                  |
| `@sveltesentio/realtime/backoff`            | `computeBackoff` — jittered exponential backoff                              |
| `@sveltesentio/realtime/buffered-emitter`   | `createBufferedEmitter` — throttled batch emitter                            |
| `@sveltesentio/realtime/use-sse`            | `useSSE()` — Svelte 5 runes wrapper over `SseClient`                         |
| `@sveltesentio/realtime/connect-stream`     | `createConnectStream` — transport-agnostic server-streaming state machine    |
| `@sveltesentio/realtime/use-connect-stream` | `useConnectStream()` — Svelte 5 runes wrapper over `createConnectStream`     |
| `@sveltesentio/realtime/rpc`                | `createClient` + `connectErrorToProblem` — curated ConnectRPC client surface |

## Installation

```bash
pnpm add @sveltesentio/realtime
# for @sveltesentio/realtime/rpc:
pnpm add @sveltesentio/core @bufbuild/protobuf @connectrpc/connect @connectrpc/connect-web
```

Plain `pnpm add @sveltesentio/realtime` covers the SSE parts and transport-agnostic stream helpers. `@sveltesentio/realtime/rpc` also needs `@sveltesentio/core` and the optional Connect peers named in [`package.json`](package.json) (`@bufbuild/protobuf`, `@connectrpc/connect`, `@connectrpc/connect-web`).

See the [monorepo README](../../README.md) and [`docs/`](../../docs/) for design principles and usage.

## SSE usage

### Named events

The `events` option registers listeners for named SSE event types in addition to `message`:

```ts
new SseClient({
  url: '/live',
  events: ['search_dispatched'],
  onMessage: (event) => {
    // event.type === 'search_dispatched'
  },
});
```

Unnamed frames keep type `'message'`.

## License

EUPL-1.2 © lusoris. Releases up to and including 0.4.0 are MIT.
