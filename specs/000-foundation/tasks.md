# 000 — Foundation: tasks

Each task is one GitHub Issue and one PR. Tasks are listed in dependency order.

## T1 — Workspace scaffold

- **Issue:** #2
- **Branch:** `chore/000-workspace-scaffold`
- **Depends on:** —
- **Covers:** FR-1, NFR-2

Scope:

- Root `package.json` with Bun workspaces (`apps/*`, `packages/*`), `packageManager` pin, and root scripts (`check`, `lint`, `format`, `typecheck`, `test`).
- `tsconfig.base.json` (strict) and project references.
- Empty `@ritchie/api`, `@ritchie/web`, `@ritchie/db`, `@ritchie/shared` packages, each with a `tsconfig.json` and a placeholder export so `tsc -b` has something to check.
- `biome.json`, `.editorconfig`, `.gitignore`, `.env.example` (empty for now).
- `.github/pull_request_template.md` and issue templates (task, bug), so every later PR uses them.

Done when:

- [x] `bun install && bun run check` passes on a clean clone.

## T2 — Nix flake dev shell

- **Issue:** #3
- **Branch:** `chore/000-nix-flake`
- **Depends on:** T1 (#2)
- **Covers:** FR-2, NFR-1, NFR-4

Scope:

- `flake.nix` and `flake.lock` on `nixos-unstable`; `devShells.default` with Bun, Lefthook, the PostgreSQL client, and `nixfmt`; `formatter` output.
- `.envrc` with `use flake` for direnv users (optional to use, committed for convenience).

Done when:

- [x] `nix develop -c bun --version` prints the version pinned in `packageManager`.
- [x] `nix flake check` passes.

## T3 — Commit rules and git hooks

- **Issue:** #4
- **Branch:** `chore/000-commit-rules`
- **Depends on:** T2 (#3)
- **Covers:** FR-11, AC-6

Scope:

- `scripts/check-commit-msg.ts`: validates a Conventional Commit header (types: `feat`, `fix`, `docs`, `style`, `refactor`, `perf`, `test`, `build`, `ci`, `chore`, `revert`; optional scope; header ≤ 72 chars). Accepts a message file path (for the hook) or a commit range (for CI).
- Tests for the script with a table of good and bad messages.
- `lefthook.yml`: `pre-commit` runs Biome on staged files; `commit-msg` runs the script. Hooks install on `bun install` via a `prepare` script.

Done when:

- [x] AC-6 holds.
- [x] Script tests pass.

## T4 — CI baseline

- **Issue:** #5
- **Branch:** `ci/000-baseline`
- **Depends on:** T3 (#4)
- **Covers:** FR-12 (partly), NFR-1, AC-7

Scope:

- `.github/workflows/ci.yml` on `pull_request` and `push` to `main`: install Nix, cache the store, then inside `nix develop`: `bun install --frozen-lockfile`, `biome ci`, `tsc -b`, `bun test`.
- Commit check job: runs `check-commit-msg.ts` over every commit in the PR range.
- Version check: Bun version from the flake equals the `packageManager` pin.

Done when:

- [x] CI is green on this PR.
- [x] A throwaway commit `fixed stuff` on a test branch makes CI fail (AC-7), then is removed.

## T5 — Database package and local PostgreSQL

- **Issue:** #6
- **Branch:** `feat/000-db-package`
- **Depends on:** T4 (#5)
- **Covers:** FR-3, FR-5, NFR-6

Scope:

- `compose.yaml` with PostgreSQL 17 (named volume, health check, init script creating `ritchie_dev` and `ritchie_test`) and a pinned local Neon proxy container in front of it.
- `@ritchie/db`: `createDb({ url, localProxy })` returning a Drizzle client over `@neondatabase/serverless` (`Pool`, WebSocket mode), a `ping(db)` helper, an empty `schema.ts`, `drizzle.config.ts`, and root `db:generate` / `db:migrate` scripts.
- CI: add PostgreSQL 17 and Neon proxy service containers, `TEST_DATABASE_URL`, and `NEON_LOCAL_PROXY`.
- `Pool` closes idle connections after a few seconds and sends no keep-alive pings (NFR-6).
- Tests: `ping` succeeds against `ritchie_test`; a transaction that throws is rolled back; after a query and a short wait, the pool holds no open connections.

Done when:

- [x] `docker compose up -d db && bun run db:migrate` succeeds on a fresh volume.
- [x] DB tests pass locally and in CI.
- [ ] `ping` and `db:migrate` also succeed against a Neon branch (owner provides the connection string; it is never committed). **Deferred to the deployment spec**: needs the owner's Neon connection string.

## T6 — API app

- **Issue:** #7
- **Branch:** `feat/000-api-app`
- **Depends on:** T5 (#6)
- **Covers:** FR-4, FR-6, AC-2 (API side), AC-3

Scope:

- `env.ts`: Zod schema for `DATABASE_URL`, `PORT`, `NODE_ENV`; on failure, print every issue and exit 1.
- `app.ts`: Hono app with request logging, `onError` returning the shared error shape, `notFound` for `/api/*`, routes `/api/health` and `/api/ready`; exports `AppType`.
- `index.ts`: starts `Bun.serve`.
- Error shape schema lives in `@ritchie/shared`.
- `.env.example` lists every variable.
- Tests listed in the plan's Testing section.

Done when:

- [x] AC-3 holds.
- [x] `/api/ready` returns 200 with the database up and 503 with it down.

## T7 — Web app

- **Issue:** #8
- **Branch:** `feat/000-web-app`
- **Depends on:** T6 (#7)
- **Covers:** FR-7, FR-8, AC-1, AC-2 (web side), AC-5

Scope:

- Vite + React + TypeScript; TanStack Router (file-based routes); Tailwind CSS; shadcn/ui initialised with its base components only.
- `<html dir="rtl" lang="ar">`; components use logical utilities (`ms-*`, `pe-*`, `start-*`), never `ml-*`, `pr-*`, `left-*`.
- `lib/api.ts` with `hc<AppType>("/")`; status page showing API and database state, refreshing every few seconds.
- Vite dev proxy `/api` → `:3000`; root `bun run dev` starts API and web together.

Done when:

- [x] AC-1, AC-2, and AC-5 hold.

## T8 — Production serving and Docker image

- **Issue:** #9
- **Branch:** `feat/000-docker-image`
- **Depends on:** T7 (#8)
- **Covers:** FR-9, FR-10, AC-8

Scope:

- API serves `apps/web/dist` when `NODE_ENV=production`, with `index.html` fallback for non-`/api` paths.
- Multi-stage `Dockerfile` on `oven/bun` at the pinned version; `.dockerignore`; non-root user; `HEALTHCHECK`.
- CI job: build the image, run it against the PostgreSQL service, check `/api/health`, `/`, and `/settings`.
- Extend the version check to the Dockerfile's Bun tag.

Done when:

- [x] AC-8 holds locally and in CI.

## T9 — Repo docs and settings

- **Issue:** #10
- **Branch:** `docs/000-repo-docs`
- **Depends on:** T8 (#9)
- **Covers:** FR-13, AC-9, AC-10

Scope:

- `README.md` quick start (the AC-1 commands, nothing more).
- `CONTRIBUTING.md`: spec workflow (links `specs/README.md`), branch names, Conventional Commits, PR rules, rebase-and-merge.
- `AGENTS.md` with repo conventions for coding agents; `CLAUDE.md` pointing to it.
- Repo settings from the plan, applied with `gh` after owner confirmation.
- Break each CI check on purpose once on a throwaway branch to prove AC-9, then delete the branch.

Done when:

- [x] AC-9 and AC-10 hold.
- [x] Spec 000 status set to Done in `specs/README.md`.
