# Resolves $(PRAETORCTL) to the engine the hook launcher uses.
-include .config/praetor/engine.mk

.PHONY: setup dev build lint typecheck test ci clean

# Bootstrap dev environment (run once after cloning).
# Node.js 25 removes bundled Corepack; use it when on PATH, otherwise require standalone pnpm.
setup:
	@if command -v corepack >/dev/null 2>&1; then \
		corepack enable; \
	elif command -v pnpm >/dev/null 2>&1; then \
		:; \
	else \
		printf '%s\n' "Neither corepack nor pnpm is on PATH (Node.js >=25 no longer bundles Corepack). Install pnpm: https://pnpm.io/installation" >&2; \
		exit 1; \
	fi
	pnpm install
	lefthook install
	@echo "Setup complete. Run 'make dev' to start development."

# Start all packages in dev/watch mode
dev:
	pnpm dev

# Build all packages
build:
	pnpm build

# Lint all packages
lint:
	pnpm lint

# Type-check all packages
typecheck:
	pnpm typecheck

# Run all unit tests
test:
	pnpm test

# Run E2E tests
test-e2e:
	pnpm test:e2e

# Full CI suite (matches GitHub Actions)
# NB: `pnpm run ci`, not `pnpm ci` — the latter is pnpm's clean-install alias.
ci:
	pnpm run ci

# Format all files
fmt:
	pnpm format

# Check formatting without writing
fmt-check:
	pnpm format:check

# Remove all build artifacts
clean:
	find . -name 'dist' -not -path '*/node_modules/*' -exec rm -rf {} + 2>/dev/null || true
	find . -name '.svelte-kit' -not -path '*/node_modules/*' -exec rm -rf {} + 2>/dev/null || true
	find . -name '.turbo' -exec rm -rf {} + 2>/dev/null || true
	find . -name 'coverage' -not -path '*/node_modules/*' -exec rm -rf {} + 2>/dev/null || true

# Add a new @sveltesentio/* package stub
add-package:
	@read -p "Package name (e.g. payments): " name; \
	mkdir -p packages/$$name/src; \
	echo '{"name":"@sveltesentio/'$$name'","version":"0.0.1","type":"module","private":false,"sideEffects":false,"exports":{".":{".":"./src/index.ts"}}}' > packages/$$name/package.json; \
	echo '{"extends":"../../tsconfig.base.json","compilerOptions":{"rootDir":"src","outDir":"dist"}}' > packages/$$name/tsconfig.json; \
	echo "// @sveltesentio/$$name — not yet implemented" > packages/$$name/src/index.ts; \
	echo "# @sveltesentio/$$name" > packages/$$name/README.md; \
	echo "Created packages/$$name"

# cordanaLLM/praetor Governance Targets
.PHONY: verify-all compile-context audit hiss-coverage state-audit

verify-all:
	@pnpm run ci
	@pnpm check:cycles
	@pnpm check:declared-imports
	@pnpm check:shared-versions
	@pnpm check:component-stories
	@pnpm check:export-tests
	@pnpm check:publint
	@pnpm check:svelte
	@pnpm check:job-timeouts
	@pnpm check:platform-legs
	@pnpm check:ruleset
	@pnpm check:playwright-image
	@pnpm check:kit-compat
	@pnpm check:migration-codemods
	@pnpm check:renovate-config
	@pnpm check:workflows
	@pnpm lint:scripts
	@pnpm test:scripts
	@pnpm audit --audit-level=high
	@$(PRAETORCTL) audit
	@$(PRAETORCTL) compile-context --verify
	@$(MAKE) --no-print-directory hiss-coverage
	@$(MAKE) --no-print-directory state-audit

# HISS-17: the ledgers are only worth keeping if something reads them. This
# fails on an unresolved P0 in the bug ledger or a pending question, so a
# blocker recorded mid-session cannot be forgotten by the end of it.
state-audit:
	@$(PRAETORCTL) state audit .

# HISS-20: every enforcement claim in .config/hiss/coverage.yaml is replayed
# against its fixture corpus, so a declared state cannot drift from what the
# tools actually do -- in either direction.
hiss-coverage:
	@$(PRAETORCTL) hiss coverage --verify

compile-context:
	@$(PRAETORCTL) compile-context

audit:
	@$(PRAETORCTL) audit

# BEGIN praetor documentation gate
.PHONY: docs-lint docs-figures
verify-all: docs-lint docs-figures
docs-lint:
	@node tools/markdownlint/verify.mjs
docs-figures:
	@node tools/figures/build.mjs check
	@node tools/figures/build.mjs sources
# END praetor documentation gate
