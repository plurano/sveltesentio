# Migrations

Migration guides for adopting or upgrading `@sveltesentio/*` releases.

## How this directory is organised

- **`downstream-antipatterns-v<MAJOR.MINOR>.md`** — issued _once per release_ before the version ships. Lists the patterns existing apps must remediate before pulling that release. Authoritative checklist for downstream maintainers.
- **`v<MAJOR.MINOR>.md`** — issued _with each release_ (target version in the filename). Covers the framework-level breaking changes between the previous release and this one, plus the codemods that automate the rewrite where automation is possible.

Both files use the same severity legend: `security` · `correctness` · `maintenance` · `dead`.

## Index

| File                                                               | Purpose                                                                                                                | Status                                                |
| ------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------- |
| [downstream-antipatterns-v0.1.md](downstream-antipatterns-v0.1.md) | Pre-v0.1 remediation checklist for downstream apps (`plurano/app-{arca,revenge,subdo,lurkarr}`)                        | Active — covers v0.1 adoption                         |
| [v0.2.md](v0.2.md)                                                 | Template: framework-level breaking changes + codemods between v0.1.x and v0.2.0                                        | Template — populate at v0.2.0 release time            |
| [kit-2-to-3.md](kit-2-to-3.md)                                     | SvelteKit 2 → 3 upgrade path (peerDependency floor `^3.0.0`, [ADR-0058](../adr/0058-sveltekit-3-peer-range.md))        | Active — required for kit 3 peer range                |
| [zod-v3-to-v4.md](zod-v3-to-v4.md)                                 | Mechanical Zod v3 → v4 path (hard prerequisite for adopting `core` + `forms`, [ADR-0001](../adr/0001-zod-v4-floor.md)) | Active — required for v0.1 adoption                   |
| [vidstack-to-videojs-10.md](vidstack-to-videojs-10.md)             | Vidstack → Video.js 10 for `<Player>` in `media` ([ADR-0061](../adr/0061-videojs-10-media-player.md))                  | Active — required for the Video.js release of `media` |

## Conventions

- **Frontmatter** on every per-version file: `from-version`, `to-version`, `release-date`, `breaking-changes` (count), `codemods` (count of checked codemods under `tools/migrations/v<MAJOR.MINOR>/`). Machine-readable so `release-please` and downstream upgrade tooling can index it.
- **Each breaking-change row** cites the dispositive ADR and the migration shape (one-line `pnpm` / grep / codemod instruction; longer recipes live in the ADR).
- **Codemod recipes** ship as either: (a) shell one-liners (grep + sed / `pnpm`), (b) AST transforms via `jscodeshift` or `ast-grep` rules, or (c) inline before/after Svelte snippets. Pick the lightest tool that does the job; AST transforms only when grep-based rewrites would be unsafe.

## Authoring checklist for a new `v<MAJOR.MINOR>.md`

When opening a release-prep PR for `v0.x`:

1. Copy [v0.2.md](v0.2.md) → `vN.md`. Update the frontmatter (`from-version`, `to-version`, `release-date`).
2. For each merged PR with a `Migration:` commit footer between the previous release tag and `HEAD`, add a row.
3. Provide the codemod under `tools/migrations/v<N>/<name>/` when the rewrite is mechanical, following the [codemod contract](../../tools/migrations/README.md): a `transform.mjs` plus input/output fixtures. Set the `codemods` frontmatter count to match; `pnpm check:migration-codemods` fails on a mismatch, a missing fixture, or a codemod whose output differs. Reference the codemod from this doc.
4. Cross-link the ADR(s) that justify each breaking change.
5. Update the [Index](#index) above.
6. Land the migration doc together with the release-please PR — never lag behind the release.
