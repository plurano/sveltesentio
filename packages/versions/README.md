# @sveltesentio/versions

One set of exact versions for the web tools our repositories share: Svelte, SvelteKit, Vite, Vitest, TypeScript, ESLint, Prettier, Playwright, Storybook, commitlint and the packages around them. A repository that uses the set updates one version number instead of one per tool.

> **Not on npm yet.** [package.json](package.json) says `"private": true` until the name exists on the registry.

The package holds data only. [config.yaml](config.yaml) is a [pnpm catalog](https://pnpm.io/catalogs) that pnpm loads as a [config dependency](https://pnpm.io/config-dependencies). It needs pnpm `>=12.26.0` (tested with 12.26.0 and 12.30.1); pnpm 10, npm and Yarn cannot read it.

## Use it

1. Add the package and the catalog to `pnpm-workspace.yaml`:

   ```yaml
   configDependencies:
     '@sveltesentio/versions': <exact version>
   include:
     '@sveltesentio/versions':
       - catalogs.sveltesentio
   ```

2. Name the catalog in `package.json` in place of a version:

   ```json
   {
     "devDependencies": {
       "svelte": "catalog:sveltesentio",
       "vite": "catalog:sveltesentio"
     }
   }
   ```

3. Run `pnpm install`. It writes the versions to `pnpm-lock.yaml`, and it fails when `package.json` names a package the catalog does not hold.

The catalog changes only the packages that name it. Keep your own version for any package by leaving the version in `package.json`.

## Updates through Renovate

Renovate does not read `configDependencies` on its own. Add this to `renovate.json`:

```json
{
  "customManagers": [
    {
      "customType": "regex",
      "datasourceTemplate": "npm",
      "managerFilePatterns": ["/(^|/)pnpm-workspace\\.yaml$/"],
      "matchStrings": [
        "['\"](?<depName>@sveltesentio/versions)['\"]:\\s*['\"]?(?<currentValue>\\d+\\.\\d+\\.\\d+)"
      ]
    }
  ],
  "postUpdateOptions": ["pnpmDedupe"]
}
```

Keep `postUpdateOptions`. Renovate runs no `pnpm install` for an update that a custom manager found, so without it `pnpm-lock.yaml` stays behind and the frozen install in your checks fails.

## How a version gets here

The packages in this repository install from the same catalog, so its own checks test every version first. Renovate updates the catalog in one pull request for all minor and patch versions. Playwright has its own pull request, because its container image must move with it, and major versions keep a pull request per tool family. The catalog stands in two files, the root [pnpm-workspace.yaml](../../pnpm-workspace.yaml) and [config.yaml](config.yaml); `pnpm check:shared-versions` refuses a difference between them. The reasons are in [ADR-0062](../../docs/adr/0062-shared-web-versions-catalog.md).

## License

EUPL-1.2 © lusoris.
