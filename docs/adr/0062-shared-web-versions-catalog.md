# ADR-0062: Share web tool versions through a pnpm config dependency

- **Status**: Accepted
- **Date**: 2026-12-25
- **Deciders**: @lusoris (user, through the fleet decision ledger entries `sveltesentio-dependency-hub-20261225` and `sveltesentio-hub-version-package`)

## Context

Several repositories use the same web tools and each one updates them on its own. npm does not give a consumer the versions a library was tested with, so every repository repeats the same updates and tests.

## Decision

1. A new package, `@sveltesentio/versions`, publishes one [pnpm catalog](https://pnpm.io/catalogs) with exact versions. Consumers load it as a [config dependency](https://pnpm.io/config-dependencies) and name `catalog:sveltesentio` in `package.json`.
2. The package is declarative: `package.json` points `pnpm.config` at `config.yaml`, and the consumer's `include` setting names the catalog. It ships no code.
3. The packages and apps here use the same catalog for their `devDependencies`. Peer ranges of published packages stay as they are.
4. The catalog stands in `pnpm-workspace.yaml` and in `packages/versions/config.yaml`. Renovate updates both in one pull request. Its commit type is `fix`, or `feat` for a major version. release-please releases the package, so these commits cut a patch or a minor release.

## Alternatives considered

| Alternative                               | Why not                                                                                                                                            |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| Config dependency with a pnpmfile hook    | Renovate runs pnpm with `--ignore-pnpmfile`. The install then fails with `ERR_PNPM_CATALOG_ENTRY_NOT_FOUND_FOR_SPEC`.                              |
| Catalog only in `packages/versions`       | Renovate refreshes `pnpm-lock.yaml` only for the root `pnpm-workspace.yaml`, so an update would leave the lockfile behind.                         |
| One package that depends on all tools     | A package's own dependencies are not the consumer's direct dependencies: pnpm does not link them, and their commands are missing from the project. |
| A shared Renovate preset with group rules | It groups pull requests but shares no version. Each repository still moves at its own time.                                                        |

## Consequences

- A consumer needs pnpm 12.26.0 or newer. Repositories on npm or pnpm 10 must switch first.
- The package ships no code, so it has neither the TypeScript peer of [ADR-0020](0020-typescript-6-floor.md) nor the Node engine of [ADR-0021](0021-node-24-floor.md). It declares a pnpm engine instead.
- Versions are exact, where most `devDependencies` here were ranges. The lockfile resolves to the same versions as before.
- `pnpm check:shared-versions` refuses a difference between the two files, a range, a `devDependency` that bypasses the catalog, the catalog in a field that ships (`dependencies`, `optionalDependencies`, `peerDependencies`), and an entry nothing here uses.
- Renovate needs a custom manager in each consumer, because it does not read `configDependencies`. It also needs `postUpdateOptions: ["pnpmDedupe"]`, or the lockfile stays behind. The [package README](../../packages/versions/README.md) holds both.
- `scripts/check-playwright-image.mjs` reads the exact Playwright version through the catalog.

## Evidence

- pnpm 12.26.0 and 12.30.1, tested 2026-12-25 with a packed package: install, frozen install and an update of the config dependency resolve to the versions of the catalog, also with the flags Renovate passes.
- Renovate 44.227.4, local dry run on 2026-12-25: one proposed update for the config dependency in a consumer.
- Renovate 44.227.4 source and pnpm 12.30.1, 2026-12-25: after a version change, `pnpm dedupe` with the flags Renovate passes updates the lockfile and the frozen install passes. Without it the frozen install fails with `ERR_PNPM_FROZEN_LOCKFILE_WITH_OUTDATED_LOCKFILE`.
