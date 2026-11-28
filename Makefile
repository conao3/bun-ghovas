.PHONY: dev typecheck test fmt fmt-check lint check

dev:
	bun run src/server/index.ts

typecheck:
	bun x tsc --noEmit

test:
	bunx vitest run

fmt:
	nix fmt
	bunx oxfmt src/ tests/ scripts/

fmt-check:
	nix flake check
	bunx oxfmt --check src/ tests/ scripts/

lint:
	bunx oxlint --config .oxlintrc.json src/ tests/ scripts/
	bunx knip

check: fmt-check lint typecheck test
