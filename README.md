<!-- markdownlint-disable MD013 MD033 MD041 -->
<div align="center">
<picture>
  <source media="(max-width: 600px)" srcset="docs/assets/readme-phone.png">
  <img src="docs/assets/readme.png" width="100%" alt="sveltesentio — web apps from chosen parts. A wooden loom weaves blocks of colour into cloth.">
</picture>
</div>

sveltesentio gives you SvelteKit components and npm packages for forms, sign-in, API calls, charts and translations.

[![Documentation](https://img.shields.io/badge/Documentation-read-3b82f6?style=for-the-badge&labelColor=111a35)](https://plurano.github.io/sveltesentio/)
[![Licence](https://img.shields.io/badge/Licence-EUPL--1.2-06b6d4?style=for-the-badge&labelColor=111a35)](LICENSE)
[![Discord](https://img.shields.io/badge/Discord-join-8b5cf6?style=for-the-badge&labelColor=111a35&logo=discord&logoColor=white)](https://discord.gg/xrNmh56vb7)

Building an app with [SvelteKit](https://svelte.dev/docs/kit)? Start with a button below or [browse the packages](https://plurano.github.io/sveltesentio/#packages-heading) and install just the ones you need. All packages are still below 1.0, so a minor update can change how they work.

## Get started

You need Node 24 or later and [pnpm](https://pnpm.io/installation). Three steps give you a new app with a styled button that counts your clicks.

1. In an empty folder, create a SvelteKit app with Tailwind CSS and add the components:

   ```bash
   pnpm dlx sv create . --template minimal --types ts --add tailwindcss="plugins:none" --install pnpm
   pnpm add @sveltesentio/ui
   ```

2. Replace `src/routes/layout.css`, so that Tailwind knows the components and their colours:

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

3. Replace `src/routes/+page.svelte` with a page that loads the colours and shows the button. Then start the app:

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

Open the address that `pnpm dev` prints. In an app with more than one page, move the `themeCss` import into the script of `src/routes/+layout.svelte`. Then move the `<svelte:element …>` line into the `<svelte:head>` that this file already has, and remove the empty `<svelte:head>` from the page.

## The packages

Many packages build on `@sveltesentio/core`; the others work without it.

```mermaid
%%{init: {'theme': 'base', 'themeVariables': {'fontFamily': 'ui-sans-serif, Segoe UI, Helvetica, Arial, sans-serif', 'fontSize': '15px', 'primaryColor': '#111a35', 'primaryTextColor': '#e2e8f0', 'primaryBorderColor': '#3b82f6', 'lineColor': '#3b82f6', 'edgeLabelBackground': '#111a35', 'tertiaryColor': '#0b1020'}}}%%
flowchart TD
  classDef input fill:#0b1020,stroke:#06b6d4,stroke-width:2px,color:#e2e8f0
  classDef step fill:#111a35,stroke:#3b82f6,stroke-width:2px,color:#e2e8f0
  classDef decide fill:#111a35,stroke:#8b5cf6,stroke-width:2px,color:#e2e8f0
  classDef gpu fill:#06b6d4,stroke:#0b1020,stroke-width:2px,color:#0b1020

  app["Your SvelteKit app"]:::input
  deps["Bring core with them<br/>ai · api · collab · flow<br/>ipc-sockmap · media<br/>query · uploads"]:::step
  peers["Expect core in your app<br/>auth · forms · testing"]:::decide
  optpeer["Can use core if you add it<br/>realtime"]:::decide
  standalone["Work without core<br/>charts · emulator · i18n<br/>mcp · shell · ui · versions"]:::step
  core["@sveltesentio/core<br/>settings · errors · ids · time"]:::gpu

  app --> deps
  app --> peers
  app --> optpeer
  app --> standalone
  deps --> core
  peers --> core
  optpeer -.-> core
```

Each name links to its npm page, which shows the current version.

| Package                                                                                | What it gives you                                                                                                                |
| :------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| [`@sveltesentio/core`](https://www.npmjs.com/package/@sveltesentio/core)               | Checked environment settings, typed API errors, ids, a clock you can control in tests, and helpers for a content security policy |
| [`@sveltesentio/ui`](https://www.npmjs.com/package/@sveltesentio/ui)                   | Buttons, inputs, dialogs, icons, Markdown, light and dark themes, data tables, a command menu and settings for toast messages    |
| [`@sveltesentio/forms`](https://www.npmjs.com/package/@sveltesentio/forms)             | Form checks with Superforms and Zod; errors from your server appear next to the right field                                      |
| [`@sveltesentio/auth`](https://www.npmjs.com/package/@sveltesentio/auth)               | Sign-in with OpenID Connect or passkeys, a second factor, session cookies, permissions and protection against forged requests    |
| [`@sveltesentio/api`](https://www.npmjs.com/package/@sveltesentio/api)                 | A typed client for APIs described with OpenAPI                                                                                   |
| [`@sveltesentio/query`](https://www.npmjs.com/package/@sveltesentio/query)             | Loading and caching server data with TanStack Query, including server-side rendering and paging                                  |
| [`@sveltesentio/i18n`](https://www.npmjs.com/package/@sveltesentio/i18n)               | Translations with Paraglide, date and number formats, right-to-left text and a language switcher                                 |
| [`@sveltesentio/realtime`](https://www.npmjs.com/package/@sveltesentio/realtime)       | Live updates from the server, with automatic reconnect                                                                           |
| [`@sveltesentio/collab`](https://www.npmjs.com/package/@sveltesentio/collab)           | Shared editing with Yjs, including who else is online                                                                            |
| [`@sveltesentio/charts`](https://www.npmjs.com/package/@sveltesentio/charts)           | Charts that also give screen readers a data table                                                                                |
| [`@sveltesentio/flow`](https://www.npmjs.com/package/@sveltesentio/flow)               | Diagrams with nodes and arrows that people can edit, with automatic layout                                                       |
| [`@sveltesentio/media`](https://www.npmjs.com/package/@sveltesentio/media)             | A video, audio and live-stream player, responsive images and a carousel                                                          |
| [`@sveltesentio/uploads`](https://www.npmjs.com/package/@sveltesentio/uploads)         | Uploads that can resume, file type checks and removal of photo metadata                                                          |
| [`@sveltesentio/shell`](https://www.npmjs.com/package/@sveltesentio/shell)             | Layout and focus for phones, desktops and TVs, including remote control and gamepad, and optional app install                    |
| [`@sveltesentio/ai`](https://www.npmjs.com/package/@sveltesentio/ai)                   | Chat with a server-side API key. To log successful calls, pass an audit log and per-call context.                                |
| [`@sveltesentio/emulator`](https://www.npmjs.com/package/@sveltesentio/emulator)       | A component that runs EmulatorJS game emulators in a page                                                                        |
| [`@sveltesentio/mcp`](https://www.npmjs.com/package/@sveltesentio/mcp)                 | The code behind an MCP server for coding assistants; you run the server from a copy of this repository                           |
| [`@sveltesentio/testing`](https://www.npmjs.com/package/@sveltesentio/testing)         | A fixed clock, accessibility checks and sample errors for your own tests                                                         |
| [`@sveltesentio/versions`](https://www.npmjs.com/package/@sveltesentio/versions)       | One tested set of tool versions (Svelte, Vite, TypeScript and more) for projects that use pnpm 12.26 or later                    |
| [`@sveltesentio/ipc-sockmap`](https://www.npmjs.com/package/@sveltesentio/ipc-sockmap) | A fast connection to a Go backend on the same Linux machine, made for [golusoris](https://github.com/plurano/golusoris)          |

## Learn more

- [Documentation site](https://plurano.github.io/sveltesentio/): guides, a list of all packages and components you can try in the browser.
- [Recipes](docs/compose/README.md): guides for common jobs, with these packages or with well-known libraries directly.
- [Migration guides](docs/migrations/README.md): how to move an app from SvelteKit 2 to 3, Zod 3 to 4 and Vidstack to Video.js 10.
- [How we build it](docs/principles.md) and [how it should look and feel](docs/ux-principles.md).
- [Decisions](docs/adr/README.md): why the packages are made the way they are.
- [Security and accessibility checklists](docs/compliance/README.md).

## Status

All 20 packages above are published and still in `0.x`. Until 1.0, a minor release can contain a breaking change. When it does, the changelog of that package lists it under "BREAKING CHANGES".

Every current npm version carries a provenance record, so you can check that it was built from this repository. Some records show its earlier address, `golusoris/sveltesentio`, which leads here. [SECURITY.md](SECURITY.md) shows how, and how to report a security problem. A list of the parts inside each release (SBOM) and a signature are attached to each new release; releases before `release-build.yml` do not have them.

Plans are in the [milestones](https://github.com/plurano/sveltesentio/milestones), and finished work is in the [releases](https://github.com/plurano/sveltesentio/releases).

## Get help or support the project

- Ask a question on [Discord](https://discord.gg/xrNmh56vb7) or in the [discussions](https://github.com/plurano/sveltesentio/discussions).
- Report a bug or suggest a feature in the [issues](https://github.com/plurano/sveltesentio/issues).
- Sponsor the work on [GitHub](https://github.com/sponsors/lusoris) or [Ko-fi](https://ko-fi.com/lusoris).

## Contribute

You need Node 24 or later and pnpm 12 or later. The checks that run when you commit also need [Lefthook](https://lefthook.dev/) and [Go](https://go.dev/doc/install).

```bash
make setup  # install the dependencies and the commit checks
make dev    # start the documentation site while you work
make ci     # lint, type check, unit tests and build
```

Run `make verify-all` for the repository checks, including the build, unit tests and documentation checks. You’ll need Docker or Podman. CI runs story accessibility checks (`pnpm test:stories`) and end-to-end tests (`pnpm test:e2e`) separately.

[CONTRIBUTING.md](CONTRIBUTING.md) explains how to propose a change, and the [code of conduct](CODE_OF_CONDUCT.md) applies everywhere in the project. The [repository layout](docs/architecture/repository-layout.md) shows where things are.

## The name

sveltesentio joins Svelte, the framework, and the Latin word _sentio_, "I perceive, I sense". Say it SVELT-SEN-tee-oh.

## Licence

© lusoris.

- Code: [EUPL-1.2](LICENSE).
- The desktop and mobile illustrations come from [Lineamentum](https://github.com/plurano/lineamentum/blob/bca66120e008c6f4f83f6c74a0fbf8b6a6c73005/tools/look/projects/sveltesentio.py) and are licensed under [EUPL-1.2](LICENSES/EUPL-1.2.txt).
- Documentation text in this README and under `docs/`: [CC BY-SA 4.0](LICENSES/CC-BY-SA-4.0.txt).
- Files from other projects keep their own licence. [REUSE.toml](REUSE.toml) lists each of them.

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

## Governance

<!-- praetor:readme-governance:start -->
<!-- prettier-ignore-start -->
[![HISS Adopted][praetor-hiss-badge]][praetor-hiss-agents]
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

[praetor-hiss-badge]: https://img.shields.io/badge/Standards-HISS%20Adopted%20(2%20baselined)-yellow
[praetor-hiss-agents]: https://github.com/plurano/sveltesentio/blob/HEAD/AGENTS.md
[praetor-docs-badge]: https://github.com/plurano/sveltesentio/actions/workflows/praetor-docs.yml/badge.svg
[praetor-docs-runs]: https://github.com/plurano/sveltesentio/actions/workflows/praetor-docs.yml
<!-- prettier-ignore-end -->
<!-- praetor:readme-governance:end -->
