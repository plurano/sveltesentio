# Media player: `<Player>` on Video.js 10

`<Player>` from `@sveltesentio/media/player/component` plays video, audio and live streams. It renders the [Video.js 10](https://videojs.org) web components from `@videojs/html` and adds three rules: video needs captions or an explicit opt-out, autoplay is off unless you ask for it, and every player has an accessible name.

[ADR-0061](../adr/0061-videojs-10-media-player.md) records the choice. Upgrading from an earlier `<Player>`? See the [migration page](../migrations/vidstack-to-videojs-10.md).

## Install

```bash
pnpm add @sveltesentio/media @sveltesentio/core @videojs/html
```

`@videojs/html` is an optional peer dependency because the image, carousel and headless helpers work without it. `<Player>` needs it.

## Minimal usage

```svelte
<script lang="ts">
  import Player from '@sveltesentio/media/player/component';
</script>

<Player
  src="https://cdn.example.com/talk.m3u8"
  title="How sveltesentio handles media"
  poster="https://cdn.example.com/talk.jpg"
  tracks={[
    { src: '/talk.en.vtt', kind: 'captions', srclang: 'en', label: 'English', default: true },
  ]}
/>
```

After mount, the browser loads the Video.js modules this source needs and the Compat skin takes over. Until then, and if they fail to load:

- **Files** play with the native controls that the server rendered.
- **HLS** shows an empty box of the final size, because the engine is one of those modules.

| Prop          | Default     | Meaning                                                           |
| ------------- | ----------- | ----------------------------------------------------------------- |
| `src`         | required    | Media URL                                                         |
| `title`       | required    | Accessible name, and the title in the skin                        |
| `type`        | from `src`  | MIME type, for URLs without a file extension                      |
| `viewType`    | `video`     | `video` or `audio`                                                |
| `streamType`  | `on-demand` | `live` shows the live controls                                    |
| `tracks`      | none        | WebVTT tracks; required for video, `[]` opts out                  |
| `hlsElement`  | built in    | Another HLS element, see [below](#mpeg-ts-and-aes-128-streams)    |
| `poster`      | none        | Poster image, video only                                          |
| `crossorigin` | none        | `anonymous` or `use-credentials`                                  |
| `autoplay`    | `false`     | Starts muted, because browsers block sound without a gesture      |
| `player`      | bindable    | The Video.js element, see [state and actions](#state-and-actions) |

## Sources

| Source                          | Plays in `<Player>`                                             |
| ------------------------------- | --------------------------------------------------------------- |
| MP4, WebM, MP3 and other files  | Yes, when the browser decodes them                              |
| HLS with fMP4 (CMAF) segments   | Yes, with H.264 or HEVC video                                   |
| HLS with MPEG-TS or AES-128     | With `hlsElement="hlsjs-video"`                                 |
| HLS without a `.m3u8` extension | Yes, with `type="application/vnd.apple.mpegurl"`                |
| DASH, YouTube, Vimeo            | No, throws a `ProblemError`; compose the elements from Video.js |

`type` decides first, then the file extension, then the host. A file on the domain of a streaming service therefore plays as a file.

HLS uses the engine built into `@videojs/html`, in every supported browser. It does not need `hls.js`. The built-in engine does not play VP9 or AV1 in HLS, MPEG-TS segments, raw AAC segments or segments encrypted with AES-128, and it skips the partial segments of low-latency HLS.

### MPEG-TS and AES-128 streams

For MPEG-TS, repackaging to fMP4 is the better fix. AES-128 streams stay encrypted after that, so they always need the `hls.js` adapter:

```bash
pnpm add @videojs/hlsjs-video
```

```svelte
<script lang="ts">
  import '@videojs/html/media/hlsjs-video';
  import Player from '@sveltesentio/media/player/component';
</script>

<Player src="/legacy/index.m3u8" title="Archive" tracks={[]} hlsElement="hlsjs-video" />
```

The import registers the element. Without it, `<Player>` logs a warning and the stream does not play.

### Protected content

License servers do not fit in a URL, so `<Player>` does not take them. Compose the elements yourself: [video-streaming.md](video-streaming.md#reference--player-with-hls--drm).

## Accessibility and captions

The skin supplies labelled controls, focus styles, menus, status announcements and an error dialog. Labels follow the nearest `lang` attribute.

| Key                       | Action                                               |
| ------------------------- | ---------------------------------------------------- |
| Space, K                  | Play or pause                                        |
| M                         | Mute                                                 |
| Up, Down                  | Volume                                               |
| Left, Right, J, L         | Seek 10 seconds; not in live skins                   |
| Home, End, 0 to 9         | Jump; not in live skins                              |
| <kbd><</kbd> <kbd>></kbd> | Speed; not in live skins                             |
| F, C, I                   | Fullscreen, captions, picture-in-picture; video only |

Shortcuts work while focus is inside the player.

What stays your job:

- **Captions (WCAG 1.2.2)**: supply a `captions` track for recorded speech. Use `tracks={[]}` only for video without speech.
- **Audio**: audio players do not show captions. Put a transcript next to the player.
- **Audio description (WCAG 1.2.5)**: ship a described version, or a described audio track in the stream.

Captions must be WebVTT. Convert SRT and SSA files first. Tracks on another origin need CORS headers and the `crossorigin` prop.

### Chapters and thumbnails

Both use `tracks`, and both need `default`:

```ts
const tracks = [
  { src: '/talk.en.vtt', kind: 'captions', srclang: 'en', label: 'English' },
  { src: '/chapters.vtt', kind: 'chapters', srclang: 'en', default: true },
  { src: '/thumbnails.vtt', kind: 'metadata', label: 'thumbnails', default: true },
];
```

Chapters divide the time slider. There is no chapters menu yet.

## Theming

Set the variables on any ancestor and use your tokens, not hex colours (see [theming.md](theming.md)):

```css
.lesson {
  --media-accent-color: var(--color-primary);
  --media-accent-text-color: var(--color-primary-foreground);
  --media-border-radius: var(--radius-lg);
  --ssentio-player-aspect-ratio: 4 / 3;
}
```

- `--ssentio-player-aspect-ratio` reserves the video box before the modules load. The default is `16 / 9`.
- `--ssentio-player-scale-unit` sizes the controls. The default is `1.25rem`. Below `1.2rem` the time slider is smaller than the 24 px target WCAG 2.2 asks for.
- `--media-font-family`, `--media-border-color`, `--media-object-fit` and `--media-object-position` come from Video.js.
- Style captions with `::cue`.
- Audio skins follow the CSS `color-scheme`.

## Live streams

```svelte
<Player src="/live/index.m3u8" title="Town hall" streamType="live" {tracks} />
```

The live skin has a live button that jumps to the live edge. It has no time slider and no speed menu.

## State and actions

`bind:player` gives the Video.js element once its modules are loaded. Its `store` holds the state and the actions:

```svelte
<script lang="ts">
  import type { ComponentProps } from 'svelte';
  import Player from '@sveltesentio/media/player/component';

  let player = $state<ComponentProps<typeof Player>['player']>();
  let paused = $state(true);

  $effect(() => {
    const store = player?.store;
    return store?.subscribe(() => {
      paused = store.state.paused;
    });
  });
</script>

<Player src="/clip.mp4" title="Clip" tracks={[]} bind:player />
<p>{paused ? 'Paused' : 'Playing'}</p>
```

Actions such as `store.state.play()` and `store.state.seek(30)` throw until `store.target` is set.

### Remember preferences

Video.js 10 does not save volume, captions or quality. This saves the volume:

```ts
// src/lib/remember-volume.ts
import { selectVolume, type VideoPlayerStore } from '@videojs/html';

const KEY = 'player-volume';

function read(): { volume: number; muted: boolean } | undefined {
  try {
    const value = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Number.isFinite(value?.volume) && typeof value?.muted === 'boolean' ? value : undefined;
  } catch {
    return undefined; // Storage is blocked or holds something else.
  }
}

/** Restore the volume once, then save every change. Returns the cleanup. */
export function rememberVolume(store: VideoPlayerStore): () => void {
  let last = read();
  let restored = false;

  const sync = () => {
    if (!store.target) return; // Actions throw before the media is attached.
    const current = selectVolume(store.state);
    if (!current) return;
    if (!restored) {
      restored = true;
      if (last) {
        current.setVolume(last.volume);
        if (last.muted) current.setMuted(true); // After setVolume, which unmutes.
        return;
      }
    }
    if (current.volume === last?.volume && current.muted === last.muted) return;
    last = { volume: current.volume, muted: current.muted };
    try {
      localStorage.setItem(KEY, JSON.stringify(last));
    } catch {
      // Storage is blocked; playback goes on.
    }
  };

  sync();
  return store.subscribe(sync);
}
```

Call it from an effect: `$effect(() => (player ? rememberVolume(player.store) : undefined))`. Do not combine it with `autoplay`: a restored volume unmutes the player and the browser then blocks playback.

Captions and quality follow the same pattern:

- **Captions**: save the language of the showing track, or `off`. Leave `default` off your tracks. To restore, wait for the tracks, then look up the id: `selectSubtitlesTrack` takes a track id, or `null` for off, and ignores an unknown id.
- **Quality**: save `auto` or the resolution, never the rendition id, which differs per stream. Look up the rendition with that resolution in `videoRenditionList` and pass its id, or `auto`, to `selectVideoRendition`.

```ts
import { selectTextTrack, type VideoPlayerStore } from '@videojs/html';

/** Show the captions in this language. False while no such track has arrived. */
export function showCaptions(store: VideoPlayerStore, language: string): boolean {
  const text = selectTextTrack(store.state);
  const track = text?.textTrackList.find(
    ({ kind, language: tag }) => (kind === 'captions' || kind === 'subtitles') && tag === language,
  );
  if (track) text?.selectSubtitlesTrack(track.id);
  return track !== undefined;
}
```

## Lock screen metadata

```ts
import { buildMediaSessionMetadata } from '@sveltesentio/media/player';

navigator.mediaSession.metadata = new MediaMetadata(
  buildMediaSessionMetadata({ title: 'Episode 4', artist: 'The Show', artwork }),
);
```

## Content Security Policy

| Directive     | Needs                                           |
| ------------- | ----------------------------------------------- |
| `media-src`   | Your media origin, and `blob:` for HLS          |
| `connect-src` | The origin of playlists, segments and captions  |
| `img-src`     | The origin of posters and thumbnails            |
| `style-src`   | `'unsafe-inline'`, for the skin                 |
| `worker-src`  | `blob:`, only with `hlsjs-video`                |
| `script-src`  | `https://www.gstatic.com`, only for Google Cast |

## Loading

Video.js modules load after mount, and only those the source needs. Set `poster` for video: it paints before those modules arrive, and without it the largest paint waits for the first video frame. On pages with many players, mount each `<Player>` when it scrolls into view. Do not cache whole videos in a service worker; cache posters and captions, and leave segments to the CDN.

## Testing

jsdom has no media playback, so test it in a real browser. Wait for the skin, then use its labels:

```ts
import { expect, test } from '@playwright/test';

test('plays from the keyboard', async ({ page }) => {
  await page.goto('/lesson/1');
  await page.getByRole('group', { name: 'Media player' }).focus();
  await page.keyboard.press('k');
  await expect
    .poll(() => page.locator('video').evaluate((v: HTMLVideoElement) => v.paused))
    .toBe(false);
});
```

Use a short local clip, not a public CDN. The suite in `packages/media/e2e/` covers files, HLS, captions, keyboard and axe checks.

## Anti-patterns

- **`tracks={[]}` on video with speech.** It silences the check and fails WCAG 1.2.2.
- **Autoplay with sound.** Browsers block it.
- **Copying the skin to change a colour.** Use the variables.
- **Hiding the captions or quality menu.** Viewers need both.
- **Sending play events without consent.** They are personal data once tied to a user.

## References

- [ADR-0061](../adr/0061-videojs-10-media-player.md): the decision and the known gaps.
- [video-streaming.md](video-streaming.md): signed manifests, DRM and playback telemetry.
- [a11y-audit-runbook.md](a11y-audit-runbook.md): the manual pass for captions and audio description.
- [Video.js 10 documentation](https://videojs.org/docs/framework/html).
- [WCAG 1.2, time-based media](https://www.w3.org/WAI/WCAG22/Understanding/time-based-media).
