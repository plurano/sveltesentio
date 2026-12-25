# @sveltesentio/versions — AGENTS.md

- Data-only pnpm config dependency (`"pnpm": { "config": "./config.yaml" }`); no code, no `exports`.
- `"private": true`, `0.0.0`, not on npm, not in release-please config yet.
- Floor: `pnpm >=12.26.0`; pnpm `10` unsupported.
- No pnpmfile: Renovate runs pnpm with `--ignore-pnpmfile`.
- `config.yaml` = `catalogs.sveltesentio` of root `pnpm-workspace.yaml`; edit both.
- Entry form: `'name': x.y.z` (indent 4 spaces, single quotes, exact); renovate.json regex manager depends on it.
- Workspace devDependencies on catalog packages: `catalog:sveltesentio` only.
- New entry needs workspace manifest using it; unused entry fails.
- Gate: `pnpm check:shared-versions`.
- Decision: [ADR-0062](../../docs/adr/0062-shared-web-versions-catalog.md).
