# Monorepo releases — release-please per-package, Conventional Commits, SemVer + provenance

sveltesentio publishes its [npm packages](../../README.md#the-packages) from a single pnpm
workspace. Releases are managed by **release-please** (the default per
[principles.md §2.7](../principles.md)) against Conventional-Commit
history. Each package has its own semver track, its own
`CHANGELOG.md`, and its own npm publish pipeline.

This recipe documents the end-to-end flow:

- `release-please-config.json` + `.release-please-manifest.json` shape.
- The **release PR** lifecycle (auto-open → review → merge → publish).
- Conventional Commit scoping rules that drive per-package versioning.
- Why **release-please** over **Changesets** for this monorepo.
- Provenance + SBOM attestation wired into the publish workflow.

## State in this repository

The [release workflow](../../.github/workflows/release-please.yml) and its
isolated builder [`.github/workflows/release-build.yml`](../../.github/workflows/release-build.yml)
in this repository differ from the recipe below.

- `release-please.yml` opens the release pull requests, verifies built release
  files, publishes the verified archive to npm, and attaches assets to the
  GitHub Release. `release-build.yml` (`on: workflow_call` only) builds, packs,
  generates the SBOM, signs with cosign, and attests SLSA Build Level 3
  provenance. No `release-sveltekit.yml` exists here.
- `release-please-config.json` enables `separate-pull-requests`, opening one
  release pull request per package so a package with a breaking change does not
  hold back patches of others. `always-update` rebuilds the open ones after each
  merge, because all of them edit `.release-please-manifest.json`.
- A package that needs proof before its release is set to `draft-pull-request`
  in its config entry. The draft state is set once, when the pull request
  opens: a commit that joins after it was marked ready needs a new proof.
- If a release pull request merges while an earlier `release-please` run is
  still finishing after reading the older tags, that run can reopen the same
  version's pull request with zero changed files. Runs on `main` share one
  concurrency group, so the next run starts after it: the merge's own run, or
  the run of a later push that replaced it. That run ends with
  [`scripts/release-stale-pulls.mjs`](../../scripts/release-stale-pulls.mjs),
  which removes any empty release pull request whose `<component>-v<x.y.z>` tag
  already exists. It deletes the branch only from the commit it checked, so a
  concurrent push keeps the branch and its pull request, and it waits until
  GitHub has closed the pull request. Any failed deletion turns the job red,
  also after such a push: GitHub does not say why it failed. A pull request that
  stays open also turns the job red, and the script never closes it itself.
- Merge `core` first when a package uses something new from it. A published
  package takes `core` as a peer, from the version of its release commit up to
  the next breaking one.
- The release job starts one run per release tag. A read-only `identify` job
  verifies that the tagged commit is on `main`, checks the tag against the
  package name and version at that commit, and outputs both `name` and `path`.
  A mistag cannot displace a pending release, and a later rename on `main`
  cannot redirect a retry. All versions and retries of that package share one
  concurrency group for the entire `publish` job. Other packages can publish in
  parallel.
- The `build` job calls `release-build.yml` on the tagged commit with no cache
  restore, no downloaded artifacts, and no secrets. Before it runs any code of
  that commit, it checks that the caller is this repository, that the tag names
  the package and its version, and that the commit is on `main`. It installs from the frozen
  lockfile, runs `pnpm build`, packs the single `.tgz` tarball into `dist/`,
  generates `dist/sbom.cdx.json`, writes `dist/checksums.txt`, signs
  `dist/checksums.txt` with keyless `cosign sign-blob`
  (`dist/checksums.txt.sigstore.json`), attests SLSA Build Level 3 provenance
  over the archive and `dist/sbom.cdx.json`, and uploads `release-files`.
- The `publish` job checks that the tag names the same package, waits up to ten
  minutes in total for workspace dependencies to appear on npm, downloads
  `release-files`, verifies `sha256sum --check --strict`, `gh attestation verify`
  (bound to `release-build.yml`, the tag ref, the commit and GitHub-hosted
  runners), and `cosign verify-blob` (bound to the exact `release-build.yml` tag
  certificate identity, the calling repository, the tag ref and the commit), rechecks
  the tag on npm, and publishes that verified tarball (`scripts/release-tarball-check.mjs`
  also verifies `dist.integrity` on npm after publish, waiting up to ten
  minutes for npm to list the version). The `attach` job (`contents: write`
  only, running no repository code and no install) then uploads the tarball, `sbom.cdx.json`,
  `checksums.txt`, and `checksums.txt.sigstore.json` to the GitHub Release and
  makes that release public.
- release-please cuts each GitHub Release as a draft (`draft` and
  `force-tag-creation` in `release-please-config.json`): the tag exists at once,
  the release shows only with all its files. A release that stays a draft marks
  a run that did not finish, even when its version is on npm. Retry it on its tag
  as below. `attach` has one group per tag, so another version never cancels it.
- GitHub allows one running publisher and one pending job per package. A new
  arrival can replace the pending job, even for a different version. After
  the package's runs finish, compare cancelled and failed tags with npm, and
  list the releases that are still drafts. Retry both kinds in ascending order, one at a time, on the original
  tag with `gh workflow run release-please.yml --ref ui-v0.10.1`. Tags whose
  workflow still groups by tag must also be retried alone, since they do
  not share the package lock.
- If npm already has a higher version and the missing version never reached
  npm, release a new patch to avoid moving `latest` backwards. A tag that
  predates the publish job also needs a new patch. When a version is already on
  npm and its SHA-512 `dist.integrity` matches the rebuilt tarball, a retry
  skips `pnpm publish` and runs `attach` to finish uploading the GitHub Release
  assets; if npm serves different bytes, `scripts/release-tarball-check.mjs`
  fails by name.
- If a `core` version never reached npm, a package whose peer range starts at
  it installs only once a newer `core` inside that range is on npm. Packages
  released before `core` became a peer pin one exact version: release a new
  patch of those.
- When the release step itself fails partway, a tag can exist without a publish
  run, and a repeated release run does not find it again. Compare the new tags
  with npm and start the workflow on each missing one.
- Releases built after `release-build.yml` lands carry SLSA Build Level 3
  provenance over the packed `.tgz` archive and `sbom.cdx.json`, a keyless
  cosign bundle over `checksums.txt`, and all four assets attached to the
  GitHub Release. Older releases cut before this change stay at SLSA Build
  Level 2 (source-file attestations signed in `release-please.yml`, without
  attached SBOMs or cosign bundles).
- See [Supply chain](../../SECURITY.md#supply-chain) for copy-paste commands
  verifying the GitHub Release assets, SLSA attestations, cosign bundle, and
  npm registry provenance.

## Related

- [ADR-0022](../adr/0022-esm-only.md) — ESM-only package shape.
- [principles.md §2.5](../principles.md) — supply chain invariants
  (SBOM, provenance, `pnpm audit` clean).
- [principles.md §2.7](../principles.md) — Conventional Commits
  - SemVer + release-please.
- [AGENTS.md](../../AGENTS.md) — repo layout referencing the
  release-please workflow.
- [CONTRIBUTING.md](../../CONTRIBUTING.md) — contributor-facing release
  process.

## When to use release-please vs Changesets

Both manage version bumps + changelogs in a monorepo. Decision came out
in favour of release-please on four axes:

```text
Trigger                      release-please         Changesets
---------------------------  ---------------------  ---------------------
Source of truth              Conventional Commits   .changeset/*.md files
Contributor friction         Zero (commit prefix)   Must author .changeset
AI-agent friendliness        High (no extra step)   Medium (extra file)
Monorepo dependency bumps    Auto via plugin        Manual or auto
Provenance attestation       Native npm support     Native npm support
Release cadence              Continuous (per merge) Batch (PR-driven)
Rollback                     Revert commit          Revert + publish
```

release-please wins because sveltesentio's commit flow is AI-agent-heavy
and Conventional Commit prefixes are already enforced by commitlint.
Adding a `.changeset/*.md` file per PR is pure friction that agents
frequently skip. release-please parses what's already there.

The trade-off: Changesets' batch cadence makes coordinated multi-package
releases slightly simpler. By default release-please puts every package
with a pending bump into a single release PR. This repository trades that
for one PR per package and keeps the order by hand; see
[State in this repository](#state-in-this-repository).

## Config shape

```json
// release-please-config.json
{
  "release-type": "node",
  "bump-minor-pre-major": true,
  "bump-patch-for-minor-pre-major": false,
  "include-v-in-tag": true,
  "changelog-path": "CHANGELOG.md",
  "changelog-sections": [
    { "type": "feat", "section": "Features" },
    { "type": "fix", "section": "Bug Fixes" },
    { "type": "perf", "section": "Performance" },
    { "type": "revert", "section": "Reverts" },
    { "type": "refactor", "section": "Code Refactoring" },
    { "type": "deps", "section": "Dependencies" },
    { "type": "docs", "section": "Documentation", "hidden": true },
    { "type": "test", "section": "Tests", "hidden": true },
    { "type": "ci", "section": "CI", "hidden": true },
    { "type": "build", "section": "Build", "hidden": true },
    { "type": "chore", "section": "Chores", "hidden": true }
  ],
  "packages": {
    "packages/core": { "package-name": "@sveltesentio/core" },
    "packages/ui": { "package-name": "@sveltesentio/ui" }
  }
}
```

```json
// .release-please-manifest.json
{
  "packages/core": "0.0.1",
  "packages/ui": "0.0.1"
}
```

Four invariants worth pinning:

1. **`bump-minor-pre-major: true`** — while the workspace is in v0.x,
   a `feat:` commit bumps **minor** (0.1 → 0.2). Breaking changes bump
   minor too. The BREAKING-CHANGE → major rule only applies past v1.0.
2. **`bump-patch-for-minor-pre-major: false`** — a `fix:` commit in v0.x
   bumps **patch** (0.1.0 → 0.1.1), not minor. Keeps patches cheap.
3. **`include-v-in-tag: true`** — tags are `@sveltesentio/core-v0.2.1`,
   matching the GitHub Releases convention.
4. **Hidden sections** (`docs`, `test`, `ci`, `build`, `chore`) — these
   show up in CHANGELOG only if a contributor misclassifies; they're
   hidden to keep user-visible changelogs signal-rich.

## Commit-scope rules — the per-package driver

release-please decides **which** package to bump by looking at the
file paths touched in each commit. A commit touching `packages/ui/src/button/Button.svelte`
bumps `@sveltesentio/ui`. Commits touching multiple packages bump all
of them.

The Conventional Commit **scope** is documentation-only from
release-please's perspective, but we still enforce it:

```text
feat(ui): add Button variant loader
fix(auth): honour refresh-token rotation on 401
perf(core): dedupe zod parse in openapi-fetch wrapper
deps(realtime): bump @connectrpc/connect-web to 2.1.1
```

Scope matches the package subdirectory (`packages/<scope>/`). Breaking
change syntax:

```text
feat(ui)!: rename Button variant prop from `kind` to `variant`

BREAKING CHANGE: `Button.kind` is removed. Migration: rename
`kind="primary"` to `variant="default"` etc.

Migration:
  <Button kind="primary"/>   →  <Button variant="default"/>
  <Button kind="danger"/>    →  <Button variant="destructive"/>
```

The `!` after the type (or `BREAKING CHANGE:` footer) triggers a
**minor** bump in v0.x (via `bump-minor-pre-major`) and a **major**
bump post-v1.0. Always include a `Migration:` footer with before/after
snippets — this is the commit-style rule from [CLAUDE.md](../../CLAUDE.md).

## Release PR lifecycle

```text
Merge to main
   ↓
release-please action runs
   ↓
Opens / updates "chore(main): release" PR
   ↓
PR lists version bumps + CHANGELOG diff per package
   ↓
Human reviews changelog + approves
   ↓
Merge release PR
   ↓
release-please tags + GitHub Release per package
   ↓
release-sveltekit.yml reusable workflow publishes to npm
   ↓
Provenance attestation + SBOM artifact uploaded
```

One release PR is open at a time. Every non-release commit to `main`
updates it. Merging it cuts the release; release-please closes and
re-opens a fresh empty PR for the next cycle. This repository instead
opens one release pull request per package; see
[State in this repository](#state-in-this-repository).

## `.github/workflows/release-please.yml`

```yaml
name: release-please

on:
  push:
    branches: [main]

permissions:
  contents: write
  pull-requests: write
  id-token: write # npm provenance

jobs:
  release-please:
    runs-on: ubuntu-latest
    outputs:
      releases_created: ${{ steps.rp.outputs.releases_created }}
      paths_released: ${{ steps.rp.outputs.paths_released }}
    steps:
      - uses: googleapis/release-please-action@v4
        id: rp
        with:
          config-file: release-please-config.json
          manifest-file: .release-please-manifest.json

  publish:
    needs: release-please
    if: needs.release-please.outputs.releases_created == 'true'
    uses: ./.github/workflows/release-sveltekit.yml
    with:
      paths: ${{ needs.release-please.outputs.paths_released }}
    secrets:
      NPM_TOKEN: ${{ secrets.NPM_TOKEN }}
```

The `id-token: write` permission is **mandatory** for npm provenance
attestation via `npm publish --provenance`. Without it, publish still
succeeds but the package shows "no provenance" on npmjs.com.

## `release-sveltekit.yml` — publish + provenance + SBOM

```yaml
name: release-sveltekit

on:
  workflow_call:
    inputs:
      paths: { required: true, type: string }
    secrets:
      NPM_TOKEN: { required: true }

permissions:
  contents: read
  id-token: write
  attestations: write

jobs:
  publish:
    runs-on: ubuntu-latest
    strategy:
      matrix:
        path: ${{ fromJSON(inputs.paths) }}
      fail-fast: false
    steps:
      - uses: actions/checkout@v4
      - uses: pnpm/action-setup@v4
      - uses: actions/setup-node@v4
        with:
          node-version: '24'
          registry-url: 'https://registry.npmjs.org'
      - run: pnpm install --frozen-lockfile
      - run: pnpm --filter "./${{ matrix.path }}" build
      - name: SBOM
        run: |
          pnpm dlx @cyclonedx/cdxgen -o sbom.cdx.json ${{ matrix.path }}
      - uses: actions/attest-sbom@v2
        with:
          subject-path: ${{ matrix.path }}/package.json
          sbom-path: sbom.cdx.json
      - name: Publish
        run: |
          cd ${{ matrix.path }}
          pnpm publish --provenance --access public --no-git-checks
        env:
          NODE_AUTH_TOKEN: ${{ secrets.NPM_TOKEN }}
      - uses: actions/upload-artifact@v4
        with:
          name: sbom-${{ matrix.path }}
          path: sbom.cdx.json
```

In this example, `actions/attest-sbom` links the SBOM to the package’s
`package.json`. The workflow uploads the SBOM as an artifact. It does not
publish a separate signature for the SBOM or attach it to a release.

In this repository, [`.github/workflows/release-build.yml`](../../.github/workflows/release-build.yml)
packs the release tarball, generates `dist/sbom.cdx.json` with
`anchore/sbom-action`, signs `dist/checksums.txt` over both files with
`cosign sign-blob`, and attests SLSA Build Level 3 provenance over
the same two files with `actions/attest-build-provenance` before
[`.github/workflows/release-please.yml`](../../.github/workflows/release-please.yml)
verifies those proofs, publishes that tarball, and attaches the files to the
GitHub Release (for releases built after this change; older releases remain at
Level 2). See [Supply chain](../../SECURITY.md#supply-chain) for verification
commands.

## Local release dry-run

```bash
pnpm dlx release-please release-pr \
  --token=$GITHUB_TOKEN \
  --repo-url=lusoris/sveltesentio \
  --config-file=release-please-config.json \
  --manifest-file=.release-please-manifest.json \
  --dry-run
```

Shows which packages would bump and the CHANGELOG diff. Useful before
merging a contentious PR to confirm no unintended major bump slips in
from a stray `BREAKING CHANGE:` footer.

## Dependency bumps across packages

When `@sveltesentio/ui` bumps, packages depending on it (nothing yet,
but `@sveltesentio/forms` will) need their `package.json` dep range
updated. release-please's `linked-versions` is too blunt (bumps every
listed package to the same version — not what we want here). Instead:

- Package deps use `"^0.1.0"` ranges (semver-compatible).
- release-please does **not** auto-bump downstream ranges on patch.
- On minor bump of an upstream, open a follow-up PR with the range bump
  - integration test:

```text
deps(forms): bump @sveltesentio/ui to ^0.2.0

Tests the new Button variant surface against Superforms field wrappers.
```

The commit type `deps` renders under the Dependencies section of the
downstream package's CHANGELOG.

## Initial release (`0.0.1` → `0.1.0`)

The manifest lists every package at `0.0.1`. The first time each
package has a `feat:` commit, release-please bumps it to `0.1.0`. To
**force** an initial release (e.g. the `@sveltesentio/core` Phase 1
cut even without feat commits), use a bootstrap commit:

```text
chore(core): bootstrap 0.1.0

Release-As: 0.1.0
```

The `Release-As:` footer is a release-please override. Use sparingly
— only for the first release of a new package.

## Pre-release / release-candidates

For `0.1.0-rc.0` style tags, set `prerelease: true` in the package
config:

```json
{
  "packages": {
    "packages/ui": {
      "package-name": "@sveltesentio/ui",
      "prerelease": true,
      "prerelease-type": "rc"
    }
  }
}
```

Ship an RC with:

```text
feat(ui)!: redesign Button surface (experimental)

Release-As: 0.2.0-rc.0
```

Flip `prerelease: false` when the stable cut lands; release-please
graduates `0.2.0-rc.N` → `0.2.0` automatically.

## Rollback

release-please doesn't support "unpublish". Options:

1. **`npm deprecate`** the bad version with a message pointing to the
   fixed version. Required when the bad version introduces a real bug.
2. **Publish a patch fix** with a `fix(<scope>):` commit — release-please
   opens the next release PR immediately on merge.
3. **`git revert` the bad commit** on `main` — release-please tracks
   the revert and the CHANGELOG reflects it.

Never `npm unpublish` unless the version contains a credential leak
or malware. Unpublishing breaks consumers that already installed.

## Commit-lint integration

```js
// commitlint.config.js
export default {
  extends: ['@commitlint/config-conventional'],
  rules: {
    'type-enum': [
      2,
      'always',
      ['feat', 'fix', 'perf', 'revert', 'refactor', 'deps', 'docs', 'test', 'ci', 'build', 'chore'],
    ],
    'scope-enum': [
      2,
      'always',
      [
        'core',
        'ui',
        'query',
        'forms',
        'i18n',
        'auth',
        'realtime',
        'flow',
        'media',
        'charts',
        'ai',
        'testing',
        'ipc-sockmap',
        'shell',
        'uploads',
        'collab',
        'ci',
        'deps',
        'repo',
      ],
    ],
    'scope-empty': [2, 'never'],
    'subject-case': [2, 'never', ['sentence-case', 'start-case', 'pascal-case', 'upper-case']],
  },
};
```

CI runs `commitlint` on every commit of every PR. An invalid commit
message blocks merge — this is the source of truth release-please
reads, so the rule strictness is non-negotiable.

## Downstream apps

Downstream consumers (arca, lurkarr, revenge, subdo — see the
downstream-apps reference (`.workingdir/STATE.md`)) ship their own
release cycles via `ci-sveltekit.yml` (the reusable app workflow).
Their release story is simpler (app, not library):

- App gets its own `release-please-config.json` with a single entry.
- Publishes a GitHub Release + container image; no npm publish.
- Consumes `@sveltesentio/*` at pinned ranges.

## Testing the release pipeline

Full dry-run locally with `act`:

```bash
act push -W .github/workflows/release-please.yml \
  --secret-file .env.act \
  --container-architecture linux/amd64
```

Requires a `.env.act` with a throwaway `GITHUB_TOKEN`. `act` runs the
release-please action against a shallow local clone — no real PRs get
created.

## Anti-patterns

- **Commits without Conventional-Commit prefix.** release-please
  silently ignores them — zero bump even on a real feature. Commitlint
  catches this; don't `--no-verify` bypass.
- **`BREAKING CHANGE:` without `Migration:` footer.** Violates the
  [CLAUDE.md](../../CLAUDE.md) tone rule and leaves consumers stranded.
- **`scope: all` / missing scope.** release-please will attribute to
  every package the commit touches, which is rarely what you want.
  Always scope to one package per commit.
- **Manual version bumps in `package.json`.** release-please overwrites
  them — commit gets reverted in the next release PR. Use
  `Release-As:` footer instead.
- **Disabling `id-token: write`.** Publishes succeed but without
  provenance. Violates [principles.md §2.5](../principles.md).
- **`npm publish` outside the workflow.** No provenance, no SBOM, no
  attestation. Local publish is only valid for the initial
  bootstrap (and even that should go through the workflow).
- **Mixing `feat:` and `fix:` in the same commit.** Release-please
  picks the higher bump. Split into two commits so the changelog is
  accurate.
- **`chore: release 0.2.0` as a commit message.** release-please does
  this automatically; manual release commits confuse the PR tracker.
- **Raising v0.1.0 → v1.0.0 without an ADR.** v1.0 is a stability
  promise to consumers. Requires an ADR + migration doc +
  `BREAKING CHANGE:` footer auditing the full API surface.
- **Switching to Changesets mid-workspace.** The `.changeset/` /
  `release-please-config.json` histories don't merge cleanly. Decide
  once; stick with release-please unless a year of evidence says
  otherwise.
- **Publishing from a feature branch.** Only the release PR (merged to
  `main` by release-please) triggers publish. Branch publishes pollute
  the npm version namespace.

## References

- [ADR-0022](../adr/0022-esm-only.md) — ESM-only package shape.
- [principles.md §2.5](../principles.md) — supply chain.
- [principles.md §2.7](../principles.md) — Conventional Commits,
  SemVer, release-please.
- [SECURITY.md](../../SECURITY.md) — coordinated disclosure, how to
  verify the provenance attestation, what is not in place yet.
- release-please: <https://github.com/googleapis/release-please>.
- release-please-action: <https://github.com/googleapis/release-please-action>.
- Conventional Commits 1.0: <https://www.conventionalcommits.org/en/v1.0.0/>.
- npm provenance: <https://docs.npmjs.com/generating-provenance-statements>.
- CycloneDX: <https://cyclonedx.org/>.
- SLSA: <https://slsa.dev>.
