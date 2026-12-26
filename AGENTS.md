# AGENTS.md

## Commands

- Install dependencies: `nix develop --command bun install`.
- Check everything: `nix develop --command make check` (nixfmt and oxfmt checks, oxlint and knip, tsc, Vitest).
- Format: `nix develop --command make fmt`.
- Test: `nix develop --command make test`. Tests run under Vitest.
- Run the server: `nix develop --command make dev` (defaults to `127.0.0.1:3000`). Set `PORT` to change the port or `HOST=0.0.0.0` to listen on all IPv4 interfaces.
- PTY smoke test against a running server: `nix develop --command bun scripts/pty-smoke.ts`.

## Layout

- `src/server/`: `Bun.serve` entry, PTY manager, and workspace store (`data/workspaces/<name>.json`).
- `src/web/`: React app. React Aria Components are wrapped in `src/web/components/`.
- `src/web/lib/shortcuts.ts`: keyboard shortcuts. Update the README table when `SHORTCUTS` changes.
- `src/shared/types.ts`: types shared by the server and the web app.
- `src/native/`: Electrobun entry (macOS).
- `tests/`: Vitest suites for `src/server/` and `src/web/lib/`.

## Conventions

- Write commit messages, docs, and test names in English.
- Dependencies are locked in `bun.lock`; Dependabot updates them with the `bun` ecosystem.
