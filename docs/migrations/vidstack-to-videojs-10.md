# Migrating from Vidstack to Video.js 10

> For every app that uses `<Player>` from `@sveltesentio/media`, or its keyboard
> helpers. Per [ADR-0061](../adr/0061-videojs-10-media-player.md) the package now
> uses `@videojs/html` 10; the `vidstack` and `hls.js` peer dependencies are gone.
> Apps that use only `./image` or `./carousel` have nothing to do.

## Why

- npm marks `vidstack` as deprecated and names Video.js 10 as its successor. It gets security fixes only, until January 2028.
- HLS now plays in every supported browser. The old `<Player>` left it to the browser, so a browser without built-in HLS showed nothing.
- Both libraries register some of the same element names, so one page cannot load both.

## TL;DR checklist

1. `pnpm remove vidstack` and `pnpm add @videojs/html@^10.10.0`.
2. Remove `hls.js`, unless your own code imports it.
3. Check each HLS stream against [HLS streams](#hls-streams).
4. Replace [removed exports](#removed-exports).
5. Replace CSS that targets the old controls: [styling](#styling).
6. Update your [Content Security Policy](#content-security-policy).
7. Replace your own Vidstack markup, if you have any: [direct use of Vidstack](#direct-use-of-vidstack).
8. Run your end-to-end tests in a real browser.

## `<Player>` props

Existing props keep their names and meaning. These are new, and all optional:

| Prop          | Use                                                    |
| ------------- | ------------------------------------------------------ |
| `type`        | MIME type, for a URL without a file extension          |
| `streamType`  | `live` for live controls                               |
| `hlsElement`  | Another HLS engine                                     |
| `crossorigin` | Captions or credentials on another origin              |
| `player`      | `bind:player` for the Video.js element and its `store` |

`tracks` now also takes chapters and thumbnails. See [media-player.md](../compose/media-player.md).

## Behaviour changes

| Before                                         | Now                                                              |
| ---------------------------------------------- | ---------------------------------------------------------------- |
| Arrow keys seek 5 seconds                      | 10 seconds                                                       |
| `<Player>` renders without any peer dependency | It needs `@videojs/html` to build                                |
| A DASH or embed URL fails silently             | It throws a `ProblemError`, type `…/media/unsupported-source`    |
| Captions are checked at mount                  | Also when props change: pass `tracks` before audio becomes video |
| Labels are English                             | Labels follow the nearest `lang` attribute                       |
| Any browser with native media                  | Chrome and Edge 111, Firefox 121, Safari 16.4 or later           |

## HLS streams

The built-in engine plays fMP4 (CMAF) segments with H.264 or HEVC video.

| Your stream has              | Do this                                                                                |
| ---------------------------- | -------------------------------------------------------------------------------------- |
| fMP4 segments, H.264 or HEVC | Nothing                                                                                |
| MPEG-TS or raw AAC segments  | Repackage to fMP4, or `pnpm add @videojs/hlsjs-video` and set `hlsElement`             |
| AES-128 encryption           | `pnpm add @videojs/hlsjs-video` and set `hlsElement`; repackaging keeps the encryption |
| VP9 or AV1 video             | Use `hlsElement`, or add an H.264 rendition                                            |
| Low-latency partial segments | It plays with normal latency; use `hlsElement` for low latency                         |
| License servers              | [Compose the elements](../compose/video-streaming.md#reference--player-with-hls--drm)  |

```svelte
<script lang="ts">
  import '@videojs/html/media/hlsjs-video';
  import Player from '@sveltesentio/media/player/component';
</script>

<Player src="/legacy/index.m3u8" title="Archive" tracks={[]} hlsElement="hlsjs-video" />
```

`createHlsAttachment` is unchanged for apps that run their own `hls.js` instance on their own element.

## Removed exports

| Removed                                      | Replacement                                                                                      |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `actionForKey`, `PlayerAction`               | The skin handles keys. For your own shortcuts use `createHotkey` from `@videojs/html`            |
| `applyTransportAction` (`./player/controls`) | `player.store.state.play()`, `pause()`, `seek()`, `setVolume()`, `setMuted()`                    |
| `clampVolume`                                | `Math.min(1, Math.max(0, Number.isFinite(volume) ? volume + step : 0))`; `step` was 0 by default |

`assertCaptionsContract`, `formatMediaTime` and everything in `./player` stay.

## Styling

The controls now live in the skin's shadow DOM. Selectors for the old control markup no longer match.

| Goal                 | Use                                                 |
| -------------------- | --------------------------------------------------- |
| Accent colour        | `--media-accent-color`, `--media-accent-text-color` |
| Corners              | `--media-border-radius`                             |
| Aspect ratio         | `--ssentio-player-aspect-ratio`                     |
| Size of the controls | `--ssentio-player-scale-unit`                       |
| Captions             | `::cue`                                             |

## Content Security Policy

Add `style-src 'unsafe-inline'` for the skin and `media-src blob:` for HLS. `hlsjs-video` also needs `worker-src blob:`. The full list is in [media-player.md](../compose/media-player.md#content-security-policy).

## Direct use of Vidstack

If your app imports `vidstack` itself, move that code in the same change, because the element names collide. Follow the official [migration guide from Vidstack](https://videojs.org/docs/framework/html/guides/migrate-from-vidstack).

## What Video.js 10 does not have yet

| Vidstack feature                | What to do                                                        |
| ------------------------------- | ----------------------------------------------------------------- |
| Saved preferences (`storage`)   | Use the [recipe](../compose/media-player.md#remember-preferences) |
| Chapters menu                   | No replacement; chapters still divide the time slider             |
| Caption style settings          | No replacement; style with `::cue`                                |
| Audio gain above 100 %          | No replacement                                                    |
| Clipping (start and end time)   | Cut the file or playlist on the server                            |
| SRT, SSA/ASS and JSON captions  | Convert to WebVTT                                                 |
| Captions on audio players       | Show a transcript                                                 |
| Media Session title and artwork | `buildMediaSessionMetadata`                                       |
| Load on visibility              | Mount `<Player>` when it scrolls into view                        |

[ADR-0061](../adr/0061-videojs-10-media-player.md#known-gaps) lists the upstream issue for each gap.
