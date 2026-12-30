# @sveltesentio/media — AGENTS.md

> Video / audio / image player surface. Headless logic core + `<Player>` on Video.js 10, responsive `<Image>`, preset-aware `<Carousel>`. Phase 10 per `.workingdir/PLAN.md`.

## Status (reconciles README ↔ AGENTS — issue #67)

- **Landed (headless core):** `./player` headless model (`pickRendition`, `buildMediaSessionMetadata`, `playbackReducer` play/pause/quality machine, `createHlsAttachment`) + `./image` `srcset` / `sizes` builders. Pure, framework-agnostic, unit-tested.
- **Landed (UI):** `<Player>` on Video.js 10 web components (`./player/component` + `./player/controls`), responsive blur-up `<Image>` (`./image/component` + `./image/lqip`), preset-aware embla `<Carousel>` (`./carousel/component`), Playwright e2e harness (`e2e/`). Import `@sveltesentio/core/problem` (subpath), never core barrel -> server-only code stays out of `<Player>` client bundle. Runtime deps (`@videojs/html`, `embla-carousel-svelte`) = optional peers -> package stays dependency-light.

## Scope

| Sub-export                                                 | Status     | Contents                                                                                                                             | ADR                                                          |
| ---------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------ |
| `./player`                                                 | **landed** | Headless HLS rendition picking, OS media-session metadata, play/pause/quality state machine, bring-your-own-`hls.js` attachment seam | [ADR-0061](../../docs/adr/0061-videojs-10-media-player.md)   |
| `./image`                                                  | **landed** | Pure `srcset` / `sizes` / responsive-attr builders (template-driven, query-merge fallback)                                           | [ADR-0055](../../docs/adr/0055-media-image-keep-wrapper.md)  |
| `<Player>` UI (`./player/component` + `./player/controls`) | **landed** | Video.js 10 player + Compat skin + captions / autoplay / accessible-name contract                                                    | [ADR-0061](../../docs/adr/0061-videojs-10-media-player.md)   |
| `./carousel` (`./carousel/component`)                      | **landed** | embla `<Carousel>` (`embla-carousel-svelte`) + reduced-motion + target-size overrides                                                | [ADR-0012](../../docs/adr/0012-embla-carousel-via-shadcn.md) |

## `./player` headless design (issues #67 / #68)

Engine logic factored **out** of any UI shell -> downstream already on raw `hls.js` (e.g. revenge) adopts incrementally without swapping player:

- **Separate renditions.** `HlsRendition` models un-muxed audio/video; `pickRendition` honours `maxHeight` + `preferCodec` (HEVC over H.264 fallback) -> quality + audio-track switching stay independent concerns.
- **BYO `hls.js`.** `createHlsAttachment(HlsCtor, { config })` injects constructor — package neither bundles nor imports `hls.js`; no peer. `<Player>` does not use this seam. Constructor config passes straight through.
- **State machine.** `playbackReducer` pure reducer; invalid transitions no-ops (never throws). Quality selection orthogonal to play/pause lifecycle.
- **OS chrome hook.** `buildMediaSessionMetadata` returns plain `MediaMetadataInit`-compatible object; caller owns `navigator.mediaSession` DOM boundary.

**EmulatorJS does NOT live here.** Ships as standalone `@sveltesentio/emulator` package — ~40 MB cores bloat every media consumer (D113 locked).

## `<Player>` on Video.js 10

- **Peer `@videojs/html` `>=10.10.0 <11`**, optional at package level, required by `<Player>`. App with other lib registering `media-*` element names on same page -> collision.
- **Tag choice** = `src/internal/videojs-elements.ts`: `src` / `type` -> preset + skin + media tag. DASH, embeds -> `ProblemError` `media/unsupported-source`.
- **Registration order: player, then skin + media.** `<media-container>` + media element ask for player once, at connect. Skin first -> no hotkey works; media first -> store empty. Tags already defined (app imports `hlsElement` module, audio player shown before video player) -> `reconnect()` moves skin in place. Guards: `test/videojs-register.svelte.test.ts`, e2e cases `hlsjs` + `sequence`.
- **Registration = side effect** -> dynamic imports after mount only. Never import `@videojs/html/<preset>/*` at module top level.
- **HLS engine built in** (`hls-video`, `hls-audio`): fMP4 only; H.264 / HEVC only. MPEG-TS, AES-128 -> app imports `@videojs/html/media/hlsjs-video`, passes `hlsElement="hlsjs-video"`.
- **Skin owns controls, hotkeys, menus, i18n, error dialog.** Never reimplement. New wish -> check skin feature / CSS variable first.

## Invariants

- **Captions required for any consumer-supplied video** — `<Player>` throws without `tracks` prop or explicit `tracks={[]}` opt-out, at mount and on later prop change. WCAG 2.2 AA 1.2.2 enforcement.
- **Autoplay off by default.** Consumers opt in with `autoplay` prop; component sets `muted` automatically (browser autoplay policy).
- **Carousel** — `emblaAction` = optional `embla-carousel-svelte` default export. Mount/update parameter = `{ options, plugins: [] }`. Reduced-motion breakpoint -> duration 0. Buttons -> `emblaInit` API, native `scrollBy` otherwise. No `plugins` prop. Autoplay -> app-owned pause control (WCAG 2.2.2) + action wrapper adding plugin on mount and update.
- **Target size** — carousel nav buttons default to `size="icon"` (28 px) on desktop; auto-upgrade to 44 × 44 CSS px on touch / TV presets. Default `icon-sm` fails WCAG 2.5.8 enhanced; documented in [ADR-0012](../../docs/adr/0012-embla-carousel-via-shadcn.md).

## Rejected alternatives

- **Shaka Player** — larger bundle; DASH-first; this package HLS-first per revenge adoption.
- **Predecessor player (ADR-0042)** — deprecated on npm; successor = Video.js 10 (ADR-0061).
- **Own controls over native element** — no HLS outside browsers with built-in support.

## Test policy

- **Headless core (landed):** pure-logic unit tests in `test/` cover every `./player` and `./image` export. Covers rendition tie-breaks, codec preference + fallback, full state-machine transition table (valid + no-op). Covers injected-`hls.js` attach/destroy order. Covers `srcset` / `sizes` edge cases (query-merge, hash preservation, token templates).
- **UI (landed):** Playwright under `e2e/`, Chromium + Firefox + WebKit: `playback.spec.ts` (files, HLS, hls.js opt-in, captions), `keyboard.spec.ts`, `accessibility.spec.ts` (axe). Component tests for `<Player>`, `<Image>`, `<Carousel>` in `test/`. jsdom plays no media -> playback claims need e2e.

## Common tasks

| Task       | Command                                       |
| ---------- | --------------------------------------------- |
| Typecheck  | `pnpm --filter @sveltesentio/media typecheck` |
| Unit tests | `pnpm --filter @sveltesentio/media test`      |
| e2e tests  | `pnpm --filter @sveltesentio/media test:e2e`  |

## Related ADRs

- [ADR-0061](../../docs/adr/0061-videojs-10-media-player.md) — Video.js 10 player; supersedes ADR-0042.
- [ADR-0012](../../docs/adr/0012-embla-carousel-via-shadcn.md) — Carousel via shadcn + a11y overrides.
- [ADR-0055](../../docs/adr/0055-media-image-keep-wrapper.md) — `./image` kept as preset-aware wrapper (closes D171).
- [docs/compose/media-player.md](../../docs/compose/media-player.md) — consumer guide: sources, theming, preferences, CSP.
