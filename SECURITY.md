# Security policy

## Reporting a vulnerability

Please **do not** open public GitHub issues for security vulnerabilities.

Prefer a [private GitHub Security Advisory](https://github.com/plurano/sveltesentio/security/advisories/new).
Alternative: email `lusoris@pm.me`.

We aim to acknowledge within 48 hours and provide a remediation plan within 7 days.

## Supported versions

Only the latest minor release is patched. Apps should bump promptly when an
advisory is published. Pre-1.0 releases (`0.x`) follow the same discipline —
patch bumps fix vulnerabilities, minor bumps may include breaking changes
with a `Migration:` footer.

## Supply chain

On 2026-12-28, the npm registry listed provenance for the latest release of
each of the 20 packages. The subject digest in each attestation matched the
SHA-512 integrity value in the registry.

The release workflow runs in CI from `main` with each action pinned to a
commit. It produces two kinds of evidence.

- The publish job creates a GitHub [SLSA](https://slsa.dev/) Build Level 2
  attestation for the package source files under `src/`, or for `config.yaml`
  in the data-only `@sveltesentio/versions` package.
- npm records provenance for the package archive. To locate the record for
  the UI package, run `npm view @sveltesentio/ui dist.attestations`.

For each installed package name and version, npm checks the registry
signature and any available provenance against the integrity value returned
by the registry. This command does not compare that value with the lockfile
or check the files in `node_modules`.

```bash
npm audit signatures --json --include-attestations
```

A successful audit can include signed packages without provenance. In the
`verified` list, find each expected package by its exact name and version.
Check its provenance attestation for the source repository and publishing
workflow. If the entry or its provenance is missing, the audit did not
establish provenance for that version.

Check whether this repository has a GitHub attestation for a source file.
The command checks the file contents and repository. Identical files can
appear in several releases, so it cannot identify a release by itself.

```bash
# From a checkout of the release tag, for example ui-v0.10.1:
gh attestation verify packages/ui/src/index.ts --repo plurano/sveltesentio
```

Not in place yet, tracked in
[#280](https://github.com/plurano/sveltesentio/issues/280):

- **SLSA Build Level 3.** The standards manifest declares it. The attestation
  is signed in the job that builds and publishes, which is Level 2. A dated
  exception (rule `HISS-11` in `.standards.yaml`) records the gap and expires
  on 2027-01-09.
- **cosign signatures.** No release carries a signature or certificate file.
- **SBOM.** The publish job generates a CycloneDX SBOM as a workflow artifact
  that expires with the run. It is not attached to the release.

## Dependencies

[Renovate](renovate.json) opens the update pull requests. GitHub's Dependabot
alerts report known vulnerabilities. CI runs `pnpm audit --audit-level=high`
on every pull request to `main` that changes code and on every push to
`main`; `make verify-all` runs the same check locally.

## Compliance

sveltesentio's framework-level controls map to:

- [docs/compliance/owasp-asvs-l2.md](docs/compliance/owasp-asvs-l2.md) — OWASP ASVS 5.0 Level 2.
- [docs/compliance/wcag-2.2-aa.md](docs/compliance/wcag-2.2-aa.md) — WCAG 2.2 Level AA.
- [docs/compliance/eu-cra.md](docs/compliance/eu-cra.md) — EU Cyber Resilience Act (Reg. (EU) 2024/2847), FOSS-steward role.
- [docs/compliance/eu-ai-act.md](docs/compliance/eu-ai-act.md) — EU AI Act (Reg. (EU) 2024/1689), deployer-side primitives.
