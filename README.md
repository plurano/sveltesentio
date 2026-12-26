<!-- markdownlint-disable MD013 MD033 MD036 MD041 -->
<div align="center">

  <img src="docs/assets/sveltesentio-readme-banner.svg" alt="sveltesentio — composable SvelteKit framework, opt-in modules, Svelte 5 runes" height="120" />

  <!-- README-STANDARD badge block: one group, fixed order (docs/README-STANDARD.md) -->
  <!-- 1 release/version -->
  [![Release](https://img.shields.io/badge/Release-Releases-3b82f6?style=for-the-badge&labelColor=111a35)](https://github.com/plurano/sveltesentio/releases)
  <!-- 4 standards -->
  [![HISS-21](https://img.shields.io/badge/Standards-HISS--21-06b6d4?style=for-the-badge&logo=nasa&labelColor=111a35)](AGENTS.md)
  [![Power of 10](https://img.shields.io/badge/NASA_JPL-Power_of_10-3b82f6?style=for-the-badge&logo=nasa&labelColor=111a35)](docs/principles.md)
  [![Conventional Commits](https://img.shields.io/badge/Commits-Conventional-8b5cf6?style=for-the-badge&logo=conventionalcommits&logoColor=white&labelColor=111a35)](CONTRIBUTING.md)
  <!-- 5 licence -->
  [![License](https://img.shields.io/badge/License-EUPL--1.2-3b82f6?style=for-the-badge&labelColor=111a35)](LICENSE)
  <!-- 6 support -->
  [![GitHub Sponsors](https://img.shields.io/badge/Sponsor-GitHub-8b5cf6?style=for-the-badge&logo=githubsponsors&logoColor=white&labelColor=111a35)](https://github.com/sponsors/lusoris)
  [![Ko-fi](https://img.shields.io/badge/Support-Ko--fi-8b5cf6?style=for-the-badge&logo=kofi&logoColor=white&labelColor=111a35)](https://ko-fi.com/lusoris)
  [![Discord](https://img.shields.io/badge/Discord-join-8b5cf6?style=for-the-badge&labelColor=111a35&logo=discord&logoColor=white)](https://discord.gg/xrNmh56vb7)

  **Opt-in Svelte 5 and SvelteKit packages for UI, forms, auth, data fetching, and realtime**

  _For teams building accessible, security-hardened web apps — the direct frontend counterpart to [golusoris](https://github.com/plurano/golusoris)_

</div>

**sveltesentio** combines Svelte (the framework) with Latin _sentio_, "I perceive, I sense" (pronounced SVELT-SEN-tee-oh). Applications install only the `@sveltesentio/*` packages they need — `oklch` design tokens and components, typed OpenAPI and TanStack Query clients, OIDC and passkey authentication, Superforms validation, localisation, media, or colocated IPC — with WCAG 2.2 AA accessibility and OWASP ASVS L2 security defaults built in.

**[Full documentation](https://plurano.github.io/sveltesentio/)** · [Documentation source](docs/)

## Why sveltesentio

- **Opt-in modules**: install only the `@sveltesentio/*` packages an application needs; upstream libraries that compose cleanly without a wrapper have copy-ready recipes under [`docs/compose/`](docs/compose/README.md).
- **Typed RFC 9457 errors**: Zod v4 schemas validate API boundaries ([`docs/adr/0001-zod-v4-floor.md`](docs/adr/0001-zod-v4-floor.md)), and `@sveltesentio/core` parses `application/problem+json` responses into typed `ProblemError` values ([`docs/adr/0019-openapi-fetch-rfc9457.md`](docs/adr/0019-openapi-fetch-rfc9457.md)).
- **Injected clock**: package source reads time through `@sveltesentio/core` (`useClock`, `getClock`, `withClock`) instead of calling `Date.now()`, `new Date()`, or `performance.now()` directly, keeping tests deterministic via `testClock` ([`docs/adr/0052-clock-injection-hybrid.md`](docs/adr/0052-clock-injection-hybrid.md)).
- **Compliance defaults**: components and server hooks target WCAG 2.2 AA, OWASP ASVS L2, SLSA Build Level 2 (Level 3 is tracked in [#280](https://github.com/plurano/sveltesentio/issues/280)), and EU AI Act Art. 12 logging hooks ([`docs/principles.md`](docs/principles.md), [`docs/compliance/`](docs/compliance/README.md), [`docs/adr/0045-ai-audit-hook-zod-schema.md`](docs/adr/0045-ai-audit-hook-zod-schema.md)).
- **Svelte 5 runes-first**: state and props use `$props()`, `$state()`, `$derived()`, and `$effect()`; `$:` statements, `export let`, and `writable()` stores for server state are disallowed ([`docs/principles.md`](docs/principles.md)).
- **Strict SvelteKit universe**: packages use Svelte 5 runes-native primitives and framework-agnostic TypeScript libraries without React, Vue, or Solid bridges ([`docs/principles.md`](docs/principles.md)).

## Get started

Needs Node 24 or later ([ADR-0021](docs/adr/0021-node-24-floor.md)) and [pnpm](https://pnpm.io/installation). Three steps take an empty folder to a styled, working button.

1. Create a SvelteKit app with Tailwind CSS 4 and add the packages:

   ```bash
   pnpm dlx sv create . --template minimal --types ts --add tailwindcss="plugins:none" --install pnpm
   pnpm add @sveltesentio/core @sveltesentio/ui
   ```

2. Replace `src/routes/layout.css`, so Tailwind sees the component classes and the design tokens:

   ```css
   @import 'tailwindcss';
   @import '@sveltesentio/ui/tailwind.css';

   @theme inline {
     --color-background: var(--color-background);
     --color-foreground: var(--color-foreground);
     --color-card: var(--color-card);
     --color-card-foreground: var(--color-card-foreground);
     --color-popover: var(--color-popover);
     --color-popover-foreground: var(--color-popover-foreground);
     --color-primary: var(--color-primary);
     --color-primary-foreground: var(--color-primary-foreground);
     --color-secondary: var(--color-secondary);
     --color-secondary-foreground: var(--color-secondary-foreground);
     --color-muted: var(--color-muted);
     --color-muted-foreground: var(--color-muted-foreground);
     --color-accent: var(--color-accent);
     --color-accent-foreground: var(--color-accent-foreground);
     --color-destructive: var(--color-destructive);
     --color-destructive-foreground: var(--color-destructive-foreground);
     --color-border: var(--color-border);
     --color-input: var(--color-input);
     --color-ring: var(--color-ring);
   }
   ```

3. Replace `src/routes/+page.svelte`, which writes the theme into the page and shows a button, then start the app:

   ```svelte
   <script lang="ts">
     import Button from '@sveltesentio/ui/button/component';
     import { themeCss } from '@sveltesentio/ui/tokens';

     let clicks = $state(0);
   </script>

   <svelte:head>
     <svelte:element this={'style'}>{themeCss()}</svelte:element>
   </svelte:head>

   <main class="min-h-screen bg-background p-6 text-foreground">
     <Button onclick={() => (clicks += 1)}>
       Clicked {clicks} {clicks === 1 ? 'time' : 'times'}
     </Button>
   </main>
   ```

   ```bash
   pnpm dev
   ```

In an app with more than one page, move the `<svelte:head>` part to `src/routes/+layout.svelte`.

## Packages at a glance

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'fontFamily': 'ui-sans-serif, Segoe UI, Helvetica, Arial, sans-serif', 'fontSize': '15px', 'primaryColor': '#111a35', 'primaryTextColor': '#e2e8f0', 'primaryBorderColor': '#3b82f6', 'lineColor': '#3b82f6', 'edgeLabelBackground': '#111a35', 'tertiaryColor': '#0b1020'}}}%%
flowchart TD
  classDef input fill:#0b1020,stroke:#06b6d4,stroke-width:2px,color:#e2e8f0
  classDef step fill:#111a35,stroke:#3b82f6,stroke-width:2px,color:#e2e8f0
  classDef decide fill:#111a35,stroke:#8b5cf6,stroke-width:2px,color:#e2e8f0
  classDef gpu fill:#06b6d4,stroke:#0b1020,stroke-width:2px,color:#0b1020
  classDef cpu fill:#8b5cf6,stroke:#0b1020,stroke-width:2px,color:#f8fafc

  app["SvelteKit application<br/>opt-in @sveltesentio/*"]:::input
  deps["Direct core dependencies<br/>ai · api · collab · flow<br/>ipc-sockmap · media<br/>query · uploads"]:::step
  peers["Required core peers<br/>auth · forms · testing"]:::decide
  optpeer["Optional core peer<br/>realtime"]:::decide
  standalone["No core dependency<br/>charts · emulator · i18n<br/>mcp · shell · ui"]:::step
  core["@sveltesentio/core<br/>env · RFC 9457 · UUIDv7<br/>clock · CSP · Vite plugin"]:::gpu

  app --> deps
  app --> peers
  app --> optpeer
  app --> standalone
  deps -->|dependencies| core
  peers -->|peerDependencies| core
  optpeer -.->|optional peer| core
```

Each package name links to its npm page, which shows the current published version.

| Package                                                                                | Description                                                                                                                                                                                                                   |
| :------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [`@sveltesentio/core`](https://www.npmjs.com/package/@sveltesentio/core)               | Env schema, RFC 9457 `ProblemError` parser, UUIDv7 `Id`, clock injection, CSP helpers, Vite plugin, ESLint rule, and typed `$sentio` config (`defineSentioConfig` / `sentioConfigSchema` / `./sentio`)                        |
| [`@sveltesentio/ui`](https://www.npmjs.com/package/@sveltesentio/ui)                   | `oklch` tokens (`themeCss`), interface and colour-palette presets, Tailwind 4 `@source` stylesheet (`./tailwind.css`), Button / Input / Dialog / Icon / Markdown / Theme controls, and headless DataTable / command / toast   |
| [`@sveltesentio/query`](https://www.npmjs.com/package/@sveltesentio/query)             | TanStack Query v6 wrappers — `createQueryClient` with RFC 9457 retry classification, SSR hydration, infinite queries, optimistic mutations, and ConnectRPC query helpers                                                      |
| [`@sveltesentio/api`](https://www.npmjs.com/package/@sveltesentio/api)                 | Typed `openapi-fetch` client wired with RFC 9457 `problemMiddleware`, auth middleware, and `openapi-typescript` codegen helpers                                                                                               |
| [`@sveltesentio/forms`](https://www.npmjs.com/package/@sveltesentio/forms)             | Superforms + Zod v4 adapter with RFC 9457 `invalid_params` to field-error mapping                                                                                                                                             |
| [`@sveltesentio/auth`](https://www.npmjs.com/package/@sveltesentio/auth)               | OIDC PKCE orchestration (`oauth4webapi`), `handleCsrf` double-submit hook, passkey helpers, MFA components, session cookie options, and permissions                                                                           |
| [`@sveltesentio/i18n`](https://www.npmjs.com/package/@sveltesentio/i18n)               | Paraglide JS (`paraglideVitePlugin`), `Intl` formatters, RTL text direction, `<LangSync>` / `<LocaleSwitcher>`, and a11y navigation announcer                                                                                 |
| [`@sveltesentio/realtime`](https://www.npmjs.com/package/@sveltesentio/realtime)       | Native SSE client (`useSSE` rune), exponential backoff, buffered emitter, and ConnectRPC streaming (`useConnectStream`)                                                                                                       |
| [`@sveltesentio/collab`](https://www.npmjs.com/package/@sveltesentio/collab)           | Yjs CRDT array / map / text helpers, `y-websocket` provider, Svelte 5 rune stores, and awareness / presence stores                                                                                                            |
| [`@sveltesentio/flow`](https://www.npmjs.com/package/@sveltesentio/flow)               | `@xyflow/svelte` `<FlowCanvas>` and node palette helpers, DAG topological sort and cycle checks, and `elkjs` layout                                                                                                           |
| [`@sveltesentio/charts`](https://www.npmjs.com/package/@sveltesentio/charts)           | Accessible `<ChartFigure>` and LayerChart wrappers, screen-reader data-table model, dashboard preset, and `uPlot` helper                                                                                                      |
| [`@sveltesentio/media`](https://www.npmjs.com/package/@sveltesentio/media)             | Video, audio, and live `<Player>` on Video.js 10 with HLS helpers, responsive LQIP `<Image>`, and preset-aware Embla `<Carousel>`                                                                                             |
| [`@sveltesentio/uploads`](https://www.npmjs.com/package/@sveltesentio/uploads)         | Transport-agnostic magic-byte `validateUpload`, `stripExif`, and `tus-js-client` resumable upload helpers                                                                                                                     |
| [`@sveltesentio/shell`](https://www.npmjs.com/package/@sveltesentio/shell)             | Device-class detection (`classifyDevice`), D-pad and gamepad focus graph, Tailwind 4 safe-area helpers, and optional `@vite-pwa/sveltekit` registration                                                                       |
| [`@sveltesentio/ai`](https://www.npmjs.com/package/@sveltesentio/ai)                   | Server-proxy-only LLM client and `<ChatStream>`, `@huggingface/transformers` on-device edge seam, and EU AI Act Art. 12 audit hook                                                                                            |
| [`@sveltesentio/emulator`](https://www.npmjs.com/package/@sveltesentio/emulator)       | SSR-safe EmulatorJS loader (`<Emulator>`), platform-to-core map, and strict-CSP directives for WASM and worker cores                                                                                                          |
| [`@sveltesentio/mcp`](https://www.npmjs.com/package/@sveltesentio/mcp)                 | Model Context Protocol server exposing the module catalog, ADR index, compose recipes, and compliance checklists                                                                                                              |
| [`@sveltesentio/testing`](https://www.npmjs.com/package/@sveltesentio/testing)         | Deterministic `testClock({ now })`, Playwright and Vitest `axe-core` WCAG 2.2 AA harnesses, locale parity, and RFC 9457 fixtures                                                                                              |
| [`@sveltesentio/ipc-sockmap`](https://www.npmjs.com/package/@sveltesentio/ipc-sockmap) | Colocated Node/Linux IPC client for `golusoris`: `AF_UNIX` (Tier 1), length-prefixed framing, transport-ladder detection, and eBPF `SK_MSG` (`./sockmap`) observe/handoff (`golusoris` owns map writes)                       |

The workspace also holds [`@sveltesentio/versions`](packages/versions/README.md), a private data-only pnpm catalog of shared web toolchain versions ([ADR-0062](docs/adr/0062-shared-web-versions-catalog.md)).

### Design system

- **Colours**: `oklch` only — no hex, `rgb`, or `hsl` ([ADR-0006](docs/adr/0006-oklch-only-color-tokens.md)).
- **Spacing**: 8pt grid (`--space-1` through `--space-24`, [`docs/ux-principles.md`](docs/ux-principles.md)).
- **Interface types**: `desktop`, `10foot`, `handheld`, and `dashboard`, plus WCAG 2.2 AA contrast-checked colour palettes ([ADR-0047](docs/adr/0047-per-interface-presets.md)).
- **Standards**: WCAG 2.2 AA, OWASP ASVS L2, SLSA Build Level 2 (Level 3 open in [#280](https://github.com/plurano/sveltesentio/issues/280)), EU AI Act Art. 12, Svelte 5 runes-first.

## Guides and reference

- [Documentation site](https://plurano.github.io/sveltesentio/) — rendered framework documentation and package index.
- [`docs/principles.md`](docs/principles.md) — coding, security, accessibility, testing, and performance contract (§2).
- [`docs/ux-principles.md`](docs/ux-principles.md) — `oklch` colour system, 8pt spacing grid, and interface-type rules (§3).
- [`docs/compose/`](docs/compose/README.md) — composition patterns for upstream libraries used without wrappers.
- [`docs/adr/`](docs/adr/README.md) — Architecture Decision Records.
- [`docs/architecture/repository-layout.md`](docs/architecture/repository-layout.md) — annotated workspace directory tree.
- [`docs/compliance/`](docs/compliance/README.md) — OWASP ASVS L2, WCAG 2.2 AA, EU CRA, and EU AI Act checklists.
- [`docs/migrations/`](docs/migrations/README.md) — per-version upgrade guides and codemod documentation.
- [`docs/upstream/`](docs/upstream/README.md) — pinned upstream documentation snapshots.
- [`@sveltesentio/mcp`](packages/mcp/README.md) — MCP server exposing compliance and compose documentation.

## Contribute

Workspace development requires Node 24+ ([ADR-0021](docs/adr/0021-node-24-floor.md)) and pnpm 12+.

```bash
make setup       # enable pnpm, install workspace dependencies, install lefthook
make dev         # run all packages in watch mode via Turbo
make ci          # lint, typecheck, unit tests, and build
make verify-all  # full repository gate (CI checks, HISS audit, docs, figures)
```

Pull requests run Conventional Commits (`git commit -s`), ESLint, Prettier, TypeScript, Vitest coverage floors (70% overall, 85% for `auth` and `forms`), Playwright end-to-end suites, Storybook `axe-core` checks, and `pnpm audit --audit-level=high`. Read [`CONTRIBUTING.md`](CONTRIBUTING.md), [`CODE_OF_CONDUCT.md`](CODE_OF_CONDUCT.md), and [`SECURITY.md`](SECURITY.md) before opening a pull request.

## Support

- Community chat: [Discord](https://discord.gg/xrNmh56vb7)
- Questions and discussion: [GitHub Discussions](https://github.com/plurano/sveltesentio/discussions)
- Bug reports and feature requests: [GitHub Issues](https://github.com/plurano/sveltesentio/issues)
- Sponsorship: [GitHub Sponsors](https://github.com/sponsors/lusoris) and [Ko-fi](https://ko-fi.com/lusoris)

## Status

All packages are in `0.x` pre-1.0 development. Public APIs may change in minor releases before `1.0`; breaking changes carry a `!` Conventional Commit subject, a `Migration:` footer, and upgrade notes or codemods under [`docs/migrations/`](docs/migrations/README.md) ([`CONTRIBUTING.md`](CONTRIBUTING.md)).

- **Published on npm**: all 19 code packages listed in [Packages at a glance](#packages-at-a-glance) are published under [`@sveltesentio`](https://www.npmjs.com/org/sveltesentio) with npm provenance and SLSA Build Level 2 attestations ([`SECURITY.md`](SECURITY.md)). Each package link above shows its current version.
- **Not published yet**: [`@sveltesentio/versions`](packages/versions/README.md) (`"private": true` workspace pnpm catalog, [ADR-0062](docs/adr/0062-shared-web-versions-catalog.md)); SLSA Build Level 3, cosign signatures, and SBOMs attached to releases ([#280](https://github.com/plurano/sveltesentio/issues/280)).
- **Tracking**: [Milestones](https://github.com/plurano/sveltesentio/milestones), [Releases](https://github.com/plurano/sveltesentio/releases), and [`CHANGELOG.md`](CHANGELOG.md).

## Upstream and licence

Built on SvelteKit and Svelte 5; upstream library ranges are pinned in each package's `peerDependencies` (`packages/*/package.json`), with shared toolchain versions in [`packages/versions/`](packages/versions/README.md) and curated API snapshots in [`docs/upstream/`](docs/upstream/README.md).

© lusoris.

- Code: [EUPL-1.2](LICENSE).
- Documentation, meaning this README and everything under `docs/`: [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt).
- Third-party files keep the licence of their upstream. [REUSE.toml](REUSE.toml) names each of them with its licence and copyright holder.

The packages were published under MIT up to and including the releases below. Those releases stay MIT. Every later release is EUPL-1.2.

<details>
<summary>Last MIT release per package</summary>

| Package                     | Last MIT release |
| :-------------------------- | :--------------- |
| `@sveltesentio/ai`          | 0.4.0            |
| `@sveltesentio/api`         | 0.3.0            |
| `@sveltesentio/auth`        | 0.6.0            |
| `@sveltesentio/charts`      | 0.5.0            |
| `@sveltesentio/collab`      | 0.4.0            |
| `@sveltesentio/core`        | 0.3.0            |
| `@sveltesentio/emulator`    | 0.1.0            |
| `@sveltesentio/flow`        | 0.4.0            |
| `@sveltesentio/forms`       | 0.3.0            |
| `@sveltesentio/i18n`        | 0.3.0            |
| `@sveltesentio/ipc-sockmap` | 0.2.0            |
| `@sveltesentio/mcp`         | 0.2.0            |
| `@sveltesentio/media`       | 0.4.1            |
| `@sveltesentio/query`       | 0.3.0            |
| `@sveltesentio/realtime`    | 0.4.0            |
| `@sveltesentio/shell`       | 0.2.0            |
| `@sveltesentio/testing`     | 0.1.0            |
| `@sveltesentio/ui`          | 0.5.0            |
| `@sveltesentio/uploads`     | 0.2.0            |

</details>

## Standards & Governance

This repository conforms to High-Integrity Systems Standards (HISS-21)
and modernized NASA JPL Power-of-10 rules.

<!-- praetor:readme-governance:start -->
[![Documentation Governance][praetor-docs-badge]][praetor-docs-runs]

Praetor manages this repository's declared governance policy. This managed
block records adoption state; it is not a verification certificate.

**Verification**: `make verify-all` runs the repository's configured
verification cascade.

**HISS Audit**: `praetorctl audit` enforces policy, generated-surface
integrity, and the debt ratchet.

**Context Sync**: `praetorctl compile-context --verify` verifies every
generated agent context against `AGENTS.md`.

**Documentation**: `make docs-lint` enforces locked Markdown style and the
private scratch-link policy.

**Debt Baseline**: `.standards-baseline.json` anchors the debt ratchet at
2 recorded infractions; audit forbids growth.

[praetor-docs-badge]: https://github.com/plurano/sveltesentio/actions/workflows/praetor-docs.yml/badge.svg
[praetor-docs-runs]: https://github.com/plurano/sveltesentio/actions/workflows/praetor-docs.yml
<!-- praetor:readme-governance:end -->
