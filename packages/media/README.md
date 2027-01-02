# @sveltesentio/media

> Video, audio and live player on Video.js 10, responsive images and a carousel for Svelte 5

Part of the [sveltesentio](https://github.com/plurano/sveltesentio) composable SvelteKit framework.

## Status

Everything listed below ships and is tested. `<Player>` renders the
[Video.js 10](https://videojs.org) web components with captions, autoplay and
naming rules on top. Playwright runs its playback, captions, keyboard and
accessibility tests in Chromium, Firefox and WebKit.

Upgrading from a version with other controls? Follow the
[migration page](../../docs/migrations/vidstack-to-videojs-10.md).

## Install

```bash
pnpm add @sveltesentio/media @sveltesentio/core
# for <Player>:
pnpm add @videojs/html
# for createHlsAttachment with your own hls.js:
pnpm add hls.js
# for <Carousel>:
pnpm add embla-carousel-svelte
```

## Quick start

```svelte
<script lang="ts">
  import Player from '@sveltesentio/media/player/component';
</script>

<Player
  src="/talk.m3u8"
  title="Opening talk"
  tracks={[{ src: '/talk.en.vtt', kind: 'captions', srclang: 'en', label: 'English' }]}
/>
```

Sources, live streams, theming and state are covered in the
[media player guide](../../docs/compose/media-player.md).

## Sub-exports

Each feature splits into a logic entry point and a `/component` entry point, so
the pure functions stay testable in Node and a consumer can take the logic
without pulling a Svelte component.

| Import                                   | What                                                                                                                                                 |
| ---------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@sveltesentio/media`                    | The re-export surface for everything below                                                                                                           |
| `@sveltesentio/media/player`             | `pickRendition`, `buildMediaSessionMetadata` — HLS rendition selection and Media Session metadata                                                    |
| `@sveltesentio/media/player/component`   | `<Player>` for files, HLS and live streams                                                                                                           |
| `@sveltesentio/media/player/controls`    | `assertCaptionsContract`, `formatMediaTime` — the captions contract and time labels                                                                  |
| `@sveltesentio/media/image`              | `buildSrcSet`, `buildSrcSetCandidates`, `buildSizes` — responsive `srcset` / `sizes` construction                                                    |
| `@sveltesentio/media/image/component`    | `<Image>`                                                                                                                                            |
| `@sveltesentio/media/image/lqip`         | `buildPlaceholderStyle`, `resolveAspectRatio`, `imageLoadingAttrs` — low-quality placeholder and loading-priority attributes                         |
| `@sveltesentio/media/carousel`           | `buildCarouselOptions`, `navButtonTargetPx`, `carouselPrefersReducedMotion` — Embla options with the reduced-motion and target-size defaults applied |
| `@sveltesentio/media/carousel/component` | `<Carousel>`                                                                                                                                         |

## `@sveltesentio/media/player`

```ts
import {
  pickRendition,
  buildMediaSessionMetadata,
  playbackReducer,
  initialPlaybackState,
  createHlsAttachment,
} from '@sveltesentio/media/player';

// Separate-rendition (un-muxed) quality switching: prefer HEVC, cap at 1080p.
const best = pickRendition(renditions, { maxHeight: 1080, preferCodec: 'hvc1' });

// OS lock-screen / media-keys metadata (pass to `new MediaMetadata(...)`).
const meta = buildMediaSessionMetadata({ title, artist, artwork });

// Pure play/pause/quality machine — invalid transitions are no-ops.
let state = playbackReducer(initialPlaybackState, { type: 'load' });

// Bring-your-own hls.js — no dynamic import, no bundled engine.
import Hls from 'hls.js';
const handle = createHlsAttachment(Hls).attach(videoEl, manifestUrl);
// handle.destroy();
```

## `@sveltesentio/media/image`

```ts
import { buildResponsiveImage } from '@sveltesentio/media/image';

const attrs = buildResponsiveImage('/images/poster/{path}', [320, 640, 1280], {
  template: '/images/poster/w{w}/abc.avif',
  sizes: [{ condition: '(min-width: 768px)', size: '33vw' }],
});
// → { src, srcset, sizes } — spread onto <img>.
```

## `@sveltesentio/media/carousel/component`

Pass the default export of `embla-carousel-svelte` as `emblaAction` to enable
dragging and looping. Omit it for native scroll snap. The buttons use the API
from `emblaInit` when available and scroll the viewport otherwise.

For `orientation="vertical"`, set `--ssentio-carousel-height: 20rem` on a parent
to bound the viewport. The default is `auto`.

```svelte
<script lang="ts">
  import embla from 'embla-carousel-svelte';
  import Carousel from '@sveltesentio/media/carousel/component';
</script>

<Carousel label="Featured" emblaAction={embla} loop>
  {#each ['One', 'Two', 'Three'] as title (title)}
    <div style:flex="0 0 100%">{title}</div>
  {/each}
</Carousel>
```

Custom actions receive `{ options, plugins: [] }` on mount and update.
`<Carousel>` has no `plugins` prop because autoplay needs a pause control
(WCAG 2.2.2). Supply that control in your app and wrap the action to add a
plugin. Add it on update as well, or the first option change removes it:

```ts
import embla from 'embla-carousel-svelte';
import type { Action } from 'svelte/action';
import type { EmblaParameterLike } from '@sveltesentio/media/carousel';

const emblaWithPlugin: Action<HTMLElement, EmblaParameterLike> = (node, parameter) => {
  const plugins = [myPlugin()];
  const handle = embla(node, { ...parameter, plugins });
  return {
    update: (next) => handle?.update?.({ ...next, plugins }),
    destroy: () => handle?.destroy?.(),
  };
};
```

See the [monorepo README](../../README.md) and [`docs/`](../../docs/) for design
principles.

## License

EUPL-1.2 © lusoris. Releases up to and including 0.4.1 are MIT.
