# Changelog

## [0.8.0](https://github.com/plurano/sveltesentio/compare/media-v0.7.1...media-v0.8.0) (2027-01-02)


### ⚠ BREAKING CHANGES

* ai, api, collab, flow, ipc-sockmap, media, query and uploads no longer install @sveltesentio/core themselves. The app has to list it. Migration: run `pnpm add @sveltesentio/core` in the app and remove any override that pins core.
* **media:** a custom emblaAction receives { options, plugins } instead of the options object. Passing embla-carousel-svelte needs no change.

### Bug Fixes

* **media:** pass the carousel options to embla in its own form ([#883](https://github.com/plurano/sveltesentio/issues/883)) ([34bf563](https://github.com/plurano/sveltesentio/commit/34bf5637985cf216ae958aafd922924207ec89e8))
* resolve one @sveltesentio/core copy in an app ([#908](https://github.com/plurano/sveltesentio/issues/908)) ([e930ed7](https://github.com/plurano/sveltesentio/commit/e930ed70416a63b47c122e0c4592eb2fc39ab911))

## [0.7.1](https://github.com/plurano/sveltesentio/compare/media-v0.7.0...media-v0.7.1) (2026-12-29)

### Bug Fixes

- link the documentation from every published npm package ([#835](https://github.com/plurano/sveltesentio/issues/835)) ([c9c38b1](https://github.com/plurano/sveltesentio/commit/c9c38b1fe3db8c46768818de82396aff413f8a72))

## [0.7.0](https://github.com/plurano/sveltesentio/compare/media-v0.6.3...media-v0.7.0) (2026-12-26)

### ⚠ BREAKING CHANGES

- **media:** the Player component needs the peer dependency @videojs/html 10.10 or later instead of vidstack and hls.js. The exports actionForKey, applyTransportAction, clampVolume and the type PlayerAction are gone. HLS streams with MPEG-TS or AES-128 segments need the hlsElement prop. CSS for the old controls no longer matches. The [migration guide](https://github.com/plurano/sveltesentio/blob/main/docs/migrations/vidstack-to-videojs-10.md) lists every step.

### Features

- **media:** replace vidstack with Video.js 10 ([#760](https://github.com/plurano/sveltesentio/issues/760)) ([5a98e0c](https://github.com/plurano/sveltesentio/commit/5a98e0c1256d0518dc4b44c959c72c47b1028931))

### Bug Fixes

- **media,ui:** move off deprecated Svelte directives ([#758](https://github.com/plurano/sveltesentio/issues/758)) ([430a802](https://github.com/plurano/sveltesentio/commit/430a80263e299e6020b3fc538d410c21052cb2a1))
- **media:** show an image that loaded before hydration ([#782](https://github.com/plurano/sveltesentio/issues/782)) ([a97e39a](https://github.com/plurano/sveltesentio/commit/a97e39a5c2a3f2465458dc0a00b3a839973dadf3))

## [0.6.3](https://github.com/plurano/sveltesentio/compare/media-v0.6.2...media-v0.6.3) (2026-11-22)

### Bug Fixes

- **deps:** pin Playwright to the CI image version ([#596](https://github.com/plurano/sveltesentio/issues/596)) ([4f9c97a](https://github.com/plurano/sveltesentio/commit/4f9c97a0767dad1bd179567336b9c6ef70f2c41f))
- **deps:** update dependency jsdom to v31 ([#611](https://github.com/plurano/sveltesentio/issues/611)) ([13dcbcb](https://github.com/plurano/sveltesentio/commit/13dcbcb6f72f51bb25f5d3ca3305282a6829146d))

## [0.6.2](https://github.com/golusoris/sveltesentio/compare/media-v0.6.1...media-v0.6.2) (2026-10-25)

### Bug Fixes

- **lint:** lint the package tests with type information ([#463](https://github.com/golusoris/sveltesentio/issues/463)) ([4e654bb](https://github.com/golusoris/sveltesentio/commit/4e654bbe0a64b7e7127422d3c899d1532ca6a4fa))

## [0.6.1](https://github.com/golusoris/sveltesentio/compare/media-v0.6.0...media-v0.6.1) (2026-10-17)

### Bug Fixes

- **media:** run e2e Web Vitals against the production build ([#373](https://github.com/golusoris/sveltesentio/issues/373)) ([fc4c378](https://github.com/golusoris/sveltesentio/commit/fc4c378c4ac6afa8219ed61ad891e4e047ebc229))

## [0.6.0](https://github.com/golusoris/sveltesentio/compare/media-v0.5.1...media-v0.6.0) (2026-10-14)

### ⚠ BREAKING CHANGES

- every @sveltesentio/\* package that declares a svelte peer requires svelte 5.56.4 or later, and every package that declares a kit peer requires @sveltejs/kit 2.53.0 or later. Package managers that enforce peers refuse or warn on installs below these versions.
- every @sveltesentio/\* package declares the peer dependency typescript ">=5.5 <7". Package managers that enforce peers refuse or warn on installs with TypeScript below 5.5 or at 7 and above.
- every @sveltesentio/\* package declares engines.node >=24. Package managers that enforce engines refuse installs on Node 22.

### Bug Fixes

- declare the measured svelte and SvelteKit peer floors ([#351](https://github.com/golusoris/sveltesentio/issues/351)) ([608a52b](https://github.com/golusoris/sveltesentio/commit/608a52bddd73388eed279f723ddf4bf77b3bb476))
- declare the Node 24 floor in every published package ([#348](https://github.com/golusoris/sveltesentio/issues/348)) ([6b02d54](https://github.com/golusoris/sveltesentio/commit/6b02d54cc07cf8d190084a154f611a9b17ec99d1))
- declare the TypeScript peer range in every published package ([#350](https://github.com/golusoris/sveltesentio/issues/350)) ([a416a1c](https://github.com/golusoris/sveltesentio/commit/a416a1c68671f0304799d7f4c32a014bbfa901e6))

## [0.5.1](https://github.com/golusoris/sveltesentio/compare/media-v0.5.0...media-v0.5.1) (2026-10-13)

### Bug Fixes

- **deps:** update test tooling (major) ([#263](https://github.com/golusoris/sveltesentio/issues/263)) ([9b9faaa](https://github.com/golusoris/sveltesentio/commit/9b9faaae1e94a3fb2e0d1bb4e53a34edea926847))
- type-check every .svelte file under packages/ with svelte-check ([#316](https://github.com/golusoris/sveltesentio/issues/316)) ([0c394b7](https://github.com/golusoris/sveltesentio/commit/0c394b7bddd23bc47bceb0c7438963a48e17fd19))

## [0.5.0](https://github.com/golusoris/sveltesentio/compare/media-v0.4.1...media-v0.5.0) (2026-10-12)

### ⚠ BREAKING CHANGES

- **licence:** licence MIT -> EUPL-1.2. Releases from the next minor of each package on are EUPL-1.2, a copyleft licence; releases already published stay MIT.

### Features

- **governance:** declare HISS-20 enforcement evidence, backed by fixtures ([e803ea4](https://github.com/golusoris/sveltesentio/commit/e803ea401055b15ea7e9df5eeb0a4c37cf714963))

### Bug Fixes

- **deps:** repair regressions introduced by the Praetor dependency pass ([f14552b](https://github.com/golusoris/sveltesentio/commit/f14552be15d1fe0c9e94ce4caecae098a8789106))
- **hiss-04:** enforce the complexity bound and clear the 13 functions over it ([a4f37c0](https://github.com/golusoris/sveltesentio/commit/a4f37c085b657df92bac451ed04a08b84bfe89c3))
- make every story pass axe in a browser and gate stories and end-to-end tests in ci ([#290](https://github.com/golusoris/sveltesentio/issues/290)) ([88c98d3](https://github.com/golusoris/sveltesentio/commit/88c98d394a59b14c4c44ce18ade88a82bfe44c2e))
- **packages:** name the source repository and the licensor in every published package ([#299](https://github.com/golusoris/sveltesentio/issues/299)) ([830318a](https://github.com/golusoris/sveltesentio/commit/830318abf9f7339da63b4c7d357a0565b097b746))
- **types:** put test code under a TypeScript project, and fix the 32 errors ([1138831](https://github.com/golusoris/sveltesentio/commit/11388316e60e6f3fb738255750b2e5606a52d848))

### Chores

- **licence:** relicense the project from mit to eupl-1.2 ([#286](https://github.com/golusoris/sveltesentio/issues/286)) ([c07c2ac](https://github.com/golusoris/sveltesentio/commit/c07c2aca14173e2d5bce783a531f47988dc307b0))

## [0.4.1](https://github.com/golusoris/sveltesentio/compare/media-v0.4.0...media-v0.4.1) (2026-06-20)

### Bug Fixes

- **media:** keep server-only core out of &lt;Player&gt; client bundles ([308d2ec](https://github.com/golusoris/sveltesentio/commit/308d2ec55aedd4e008283d025a36d0b4c1847c19))

## [0.4.0](https://github.com/golusoris/sveltesentio/compare/media-v0.3.0...media-v0.4.0) (2026-06-15)

### Features

- land foundation packages and repair CI gate ([#41](https://github.com/golusoris/sveltesentio/issues/41)) ([7557620](https://github.com/golusoris/sveltesentio/commit/75576200e324cd4c55f48571a6532540c1f6eb16))
- **media:** &lt;Player&gt; + &lt;Carousel&gt; + &lt;Image&gt; UI surfaces ([b4a9fa4](https://github.com/golusoris/sveltesentio/commit/b4a9fa499a9c5f2744a11acfb428c7814e7de98a))
- **media:** headless HLS player model + responsive image srcset helpers ([262b2d0](https://github.com/golusoris/sveltesentio/commit/262b2d0af9ee73222229bbc90975c911a740003b))

## [0.3.0](https://github.com/golusoris/sveltesentio/compare/media-v0.2.0...media-v0.3.0) (2026-06-15)

### Features

- **media:** &lt;Player&gt; + &lt;Carousel&gt; + &lt;Image&gt; UI surfaces ([b4a9fa4](https://github.com/golusoris/sveltesentio/commit/b4a9fa499a9c5f2744a11acfb428c7814e7de98a))

## [0.2.0](https://github.com/golusoris/sveltesentio/compare/media-v0.1.0...media-v0.2.0)

### Features

- **player:** headless HLS source model — `pickRendition` (separate-rendition quality switching with `maxHeight` / `preferCodec`), `buildMediaSessionMetadata`, a pure `playbackReducer` play/pause/quality state machine, and a bring-your-own-`hls.js` `createHlsAttachment` seam ([#67](https://github.com/golusoris/sveltesentio/issues/67), [#68](https://github.com/golusoris/sveltesentio/issues/68))
- **image:** pure responsive-image `buildSrcSet` / `buildSizes` / `buildResponsiveImage` builders with template + query-merge URL strategies ([#67](https://github.com/golusoris/sveltesentio/issues/67))
- sub-exports `./player` and `./image`; `hls.js` declared as an optional peer (no runtime media deps)

### Notes

- The `vidstack@next` `<Player>` UI shell and the `./carousel` re-export remain follow-throughs; README and AGENTS status reconciled per [#67](https://github.com/golusoris/sveltesentio/issues/67).

## [0.1.0](https://github.com/golusoris/sveltesentio/compare/media-v0.0.1...media-v0.1.0) (2026-06-14)

### Features

- land foundation packages and repair CI gate ([#41](https://github.com/golusoris/sveltesentio/issues/41)) ([7557620](https://github.com/golusoris/sveltesentio/commit/75576200e324cd4c55f48571a6532540c1f6eb16))
