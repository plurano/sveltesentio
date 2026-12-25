# ADR-0061: Video.js 10 (`@videojs/html`) for the media player

- **Status**: Accepted
- **Date**: 2026-12-24
- **Deciders**: @lusoris (user, through the fleet decision ledger entry `sveltesentio-videojs-10-migration-20261224`)
- **Supersedes**: [ADR-0042](0042-vidstack-next-hls.md)

## Context

[ADR-0042](0042-vidstack-next-hls.md) chose Vidstack and `hls.js` for `@sveltesentio/media`. npm now marks `vidstack` as deprecated and names Video.js 10 as its successor. Vidstack receives security fixes only, until January 2028.

Video.js 10 has no Svelte package. `@videojs/html` ships web components, which Svelte 5 renders directly, so it meets the framework-agnostic rule in [principles.md](../principles.md). It registers some of the same custom element names as Vidstack, such as `media-play-button`, and a name can be registered only once per page. The two cannot run side by side, so the change lands as a whole.

`<Player>` never mounted Vidstack. It drew its own controls over a native `<video>` or `<audio>` element and left Vidstack's interface to the consumer. HLS therefore played only in browsers with built-in support.

## Decision

1. **Peer**: `@videojs/html` `>=10.10.0 <11`, optional, because `./image`, `./carousel` and the `./player` helpers work without it. The `vidstack` and `hls.js` peers go.
2. **`<Player>` renders Video.js**: the player, its [Compat skin](#skin) and the media element. Our keyboard mapping and control markup are deleted; the skin supplies controls, shortcuts, gestures, captions and quality menus, the error dialog and status announcements.
3. **HLS engine**: the one built into `@videojs/html` (`hls-video`, `hls-audio`). It needs no `hls.js`. The `hlsElement` prop names another element, such as `hlsjs-video`, for streams the built-in engine cannot play; the app installs and imports it. `createHlsAttachment` stays for apps that bring their own engine; it takes the constructor as an argument and imports nothing.
4. **Loading**: elements register through dynamic imports after mount, the player before the skin. The skin's container and the media element look for their player once, when they connect; without an answer, keyboard shortcuts or playback state never work. When an app or another preset on the page has defined them earlier, `<Player>` connects them again. The server renders the native element with `controls`, so files play before, or without, the Video.js modules.
5. **What stays ours**: the caption requirement for video, autoplay only when asked for and then muted, and a required accessible name.
6. **DASH, embeds and DRM**: `<Player>` throws a problem error for DASH and embeds. License servers do not fit in its `src` prop, although both HLS engines support them. An app composes these cases from `@videojs/html` directly.

### New features adopted

| Feature                                                    | In `<Player>`                               |
| ---------------------------------------------------------- | ------------------------------------------- |
| HLS in every supported browser                             | from the `src` extension or the `type` prop |
| Live controls with a live button                           | `streamType="live"`                         |
| Quality, speed, audio track and captions menus             | Compat skin                                 |
| Chapter segments and thumbnail previews on the time slider | `chapters` and `metadata` tracks            |
| Translated labels                                          | nearest `lang` attribute                    |
| AirPlay, Google Cast, picture-in-picture                   | Compat skin                                 |
| Player state and actions                                   | `bind:player`, then `player.store`          |

### Skin

Video.js ships four skins with the same shortcuts and gestures. `<Player>` uses Compat, because the player must stay within the interaction budget of 200 ms ([principles.md](../principles.md) §2.9) on slow machines too.

The Default skin blurs what lies behind its controls and animates `filter: blur()`. In WebKit without a GPU, a key press then took up to 608 ms until the next frame, while a native `<video>` stayed at 32 ms. The handlers themselves needed at most 12 ms. The four skins compared in WebKit, two rounds on one CPU:

| Skin     | Median key press | Slowest        | Notes                                           |
| -------- | ---------------- | -------------- | ----------------------------------------------- |
| Default  | 44 ms, 24 ms     | 128 ms, 80 ms  | Blurred surfaces                                |
| Neutral  | 72 ms, 40 ms     | 592 ms, 144 ms | Blurred surfaces                                |
| Compat   | 16 ms, 16 ms     | 128 ms, 48 ms  | No blur, and it looks the same in every browser |
| Scaffold | 16 ms, 16 ms     | 24 ms, 72 ms   | A base for an own design, without transitions   |

At its default size the time slider of Compat is 20 px high and its thumb is too close to the buttons for WCAG 2.2, criterion 2.5.8 (24 px targets). `<Player>` therefore sets `--media-scale-unit` to `1.25rem`, which makes the slider 25 px and the buttons 45 px high. The axe checks in `packages/media/e2e/accessibility.spec.ts` fail at `1rem`.

An app that wants another skin composes the elements from `@videojs/html` directly.

### Known gaps

Video.js 10.10 does not yet cover everything Vidstack did. None of these was used in this package.

| Vidstack feature                | Upstream issue         | What to do here                                                                |
| ------------------------------- | ---------------------- | ------------------------------------------------------------------------------ |
| Saved preferences               | videojs/v10 944        | Store them yourself: [recipe](../compose/media-player.md#remember-preferences) |
| Chapters menu                   | videojs/v10 1873       | Loss. Chapters still segment the time slider                                   |
| Caption style settings          | videojs/v10 1437, 3038 | Loss. Style with `::cue`; viewers set preferences in their system or browser   |
| Audio gain above 100 %          | videojs/v10 1135       | Loss                                                                           |
| Clipping (start and end time)   | videojs/v10 3040       | Cut the file or playlist on the server                                         |
| SRT, SSA/ASS and JSON captions  | videojs/v10 3037       | Convert to WebVTT                                                              |
| Captions on audio players       | videojs/v10 3039       | Show a transcript                                                              |
| Automatic engine choice         | videojs/v10 2160       | `<Player>` chooses with `resolveAdapterType`                                   |
| Media Session title and artwork | videojs/v10 3042       | `buildMediaSessionMetadata` from `./player`                                    |
| Load on visibility              | videojs/v10 3043       | Mount `<Player>` when it scrolls into view                                     |

### Limits of the built-in HLS engine

For video in HLS, version 10.10 recognises H.264 (`avc1`) and HEVC (`hvc1`, `hev1`). VP9 and AV1 HLS streams do not play. When a stream offers H.264 and HEVC, the engine stays in the H.264 renditions. It reads only fMP4 (CMAF) segments: MPEG-TS, raw AAC and segments encrypted with AES-128 do not play, and the partial segments of low-latency HLS are skipped. Streams beyond these limits need `hlsElement` with the optional `@videojs/hlsjs-video` adapter. WebM and MP4 files are not affected: the browser decodes them.

## Alternatives considered

- **Stay on Vidstack until January 2028**: rejected. It is deprecated, and new players would be built on it only to be replaced.
- **Keep our own controls over a native element**: rejected. It leaves HLS missing outside browsers with built-in support, and we would maintain menus, gestures, translations and shortcuts that Video.js maintains.
- **`@videojs/hlsjs-video` as the default engine**: rejected. It brings back a second engine package that fMP4 streams do not need. Apps can still choose it.
- **Shaka Player**: strong for DASH and DRM, but a second player interface to maintain. Video.js offers it as an adapter.

## Consequences

**Positive**:

- One maintained player for files, HLS, live and audio.
- One peer instead of two, and no custom control code.

**Negative / trade-offs**:

- Breaking for consumers: see the [migration page](../migrations/vidstack-to-videojs-10.md).
- `<Player>` requires `@videojs/html` to build.
- Arrow keys seek 10 seconds instead of 5.
- The minimum browsers rise to Chrome and Edge 111, Firefox 121 and Safari 16.4.
- The skin needs `style-src 'unsafe-inline'` and HLS needs `media-src blob:` in a Content Security Policy.

**Revisit trigger**: a Svelte package from Video.js, a new major version, or a stream we must play that the built-in engine cannot.

## Evidence

- npm registry, `vidstack`: deprecation notice naming Video.js 10.
- `@videojs/html` 10.10.0, packaged `docs/guides/migrate-from-vidstack.md` (section "Known gaps"), `media-sources.md`, `browser-support.md`, `content-security-policy.md` and `user-preferences.md`; `migrate-from-plyr.md` for the segment limits.
- `@videojs/spf` 10.10.0, `parseCodecs`: the recognised codec prefixes.
- `packages/media/e2e/`: playback, captions, keyboard and accessibility tests on the new player.
- Tracking issue [#755](https://github.com/plurano/sveltesentio/issues/755).
- Fleet decision ledger, `sveltesentio-videojs-10-migration-20261224`, 2026-12-24: replace the deprecated player with its named successor in one change, record each gap with a replacement or a documented loss, and adopt fitting new features (paraphrased).

## Credits

Video.js 10 is built at Mux by the teams behind Video.js, Plyr, Vidstack and Media Chrome, with outside contributors, and is published under the Apache License 2.0. Vidstack is published under the MIT License.
