# 000 — Foundation: plan

## Approach

Build the smallest base that every later spec plugs into, and wire checks in early so each later task extends CI instead of bolting it on at the end. No domain code.

Versions below were current on 2026-12-15 and are pinned in the lockfiles when each task lands, not here.

## Structure

```text
.
├── apps/
│   ├── api/                 # Hono on Bun; serves /api/* and, in production, the built web app
│   │   └── src/
│   │       ├── index.ts     # starts the server
│   │       ├── app.ts       # builds the Hono app; exports AppType for the RPC client
│   │       ├── env.ts       # Zod-validated environment
│   │       └── routes/      # health.ts, …
│   └── web/                 # React + Vite + TanStack Router + Tailwind + shadcn/ui
│       └── src/
│           ├── lib/api.ts   # hc<AppType>() typed client
│           └── routes/      # status page
├── packages/
│   ├── db/                  # Drizzle schema, client factory, migrations, drizzle.config.ts
│   └── shared/              # Zod schemas and types used by both apps
├── specs/
├── .github/                 # workflows, PR template, issue templates
├── compose.yaml             # local PostgreSQL (dev + test) behind a Neon proxy
├── Dockerfile
├── flake.nix / flake.lock
├── lefthook.yml
├── biome.json
├── tsconfig.base.json
└── package.json             # workspaces, root scripts, packageManager pin
```

Package names use the `@ritchie/` scope: `@ritchie/api`, `@ritchie/web`, `@ritchie/db`, `@ritchie/shared`.

## Key choices

| Area | Choice | Why |
|------|--------|-----|
| Runtime and package manager | Bun, pinned via `packageManager` in `package.json` and by the flake | One tool for install, run, test, and bundling. |
| Nix | `flake.nix` on `nixos-unstable`, `devShells.default` with Bun, Lefthook, the PostgreSQL client (`psql`), and `nixfmt` | Same versions on the laptop and in CI. Biome comes from `package.json`, not Nix, so the editor, hooks, and CI share one version. |
| Database driver | Drizzle with `@neondatabase/serverless` in WebSocket mode (`drizzle-orm/neon-serverless`, `Pool`) | Owner decision: Neon's own driver. WebSocket mode, not HTTP mode, because HTTP mode has no interactive transactions, and booking (spec 005) needs them to prevent double bookings. |
| Neon compute budget | The `Pool` closes idle connections after a few seconds (`idleTimeoutMillis`), sets no keep-alive pings, and nothing in the codebase queries the database on a timer | The Free plan bills active compute (100 CU-hours per project per month) and suspends after 5 minutes without activity. Open idle connections, pings, and polling would keep it awake. See NFR-6. |
| Local driver target | `createDb()` reads `NEON_LOCAL_PROXY`; when set, it points the driver's WebSocket and fetch endpoints at a local Neon proxy container (the setup in Drizzle's "Neon local" guide) | One code path for local and Neon; no driver switch by environment. |
| Migrations | `drizzle-kit generate` produces SQL files that are committed and reviewed; `packages/db/src/migrate.ts` applies them with the runtime driver (`drizzle-orm/neon-serverless/migrator`) | Reviewable, repeatable, and the same path locally and on Neon. drizzle-kit picks its own driver and cannot use the local proxy. `drizzle-kit push` is never used against shared databases. |
| Local PostgreSQL | `compose.yaml` with PostgreSQL 17.12, an init script creating `ritchie_dev` and `ritchie_test`, and a Neon proxy container in front of it; both images pinned by digest, ports bound to 127.0.0.1 | Matches Neon's major version; the proxy routes by database name, so tests never touch dev data. |
| Format and lint | Biome, one root `biome.json` | Owner decision. |
| Types | `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, project references; `tsc -b` for type checks | Catches errors across package boundaries. |
| Tests | `bun test`; API tests call `app.request()` directly; database tests use `ritchie_test` | No server or port needed for API tests. |
| API framework | Hono 4.13 | Hono 5.0.0 was a week old at T6. Move to 5 in its own PR once it settles. |
| Logging | Hono's request logger now; structured logging is decided when we need it (WhatsApp spec) | Avoids picking a logger before there is anything to log. |
| Errors | `app.onError` returns `{ error: { code, message } }`; unexpected errors return `500` without internal details | One shape for the web app to handle. |
| Web styling | Tailwind CSS 4, shadcn/ui (`init --rtl`, radix base, nova preset as a placeholder look), Radix direction provider, `<html dir="rtl" lang="ar">`, logical utilities (`ms-*`, `pe-*`) only | RTL is cheap from the start and expensive to retrofit. Brand, fonts, and colors are the owner's call when real screens arrive. |
| Status page refresh | On load, window focus, and a refresh button; no interval | A timer would query the database while a tab is open (NFR-6). |
| Dev wiring | API on `:3000`, Vite on `:5173` proxying `/api` to the API; `bun run dev` starts both with `bun run --parallel` | Same-origin calls in dev and prod, so no CORS. `--filter` would wait for the API's never-ending dev script, since web depends on api. |
| Production serving | `apps/api/src/web.ts` serves `apps/web/dist` when `NODE_ENV=production`: files as-is (`/assets/*` immutable for a year), extension-less misses fall back to `index.html`, missing assets 404, `/api/*` untouched | One server, one image (owner decision). A small middleware gives explicit control over fallback, caching, and traversal. |
| Container | Multi-stage Dockerfile on `oven/bun:<version>-slim` pinned by digest; runtime installs only `@ritchie/api` production dependencies (338MB); runs as `bun`; `HEALTHCHECK` on `/api/health`; migrations are a separate `docker run` of the same image | Simple on any VPS; glibc avoids musl surprises. Migrations at startup could crash-loop the server. A Nix-built image can replace it later if the server runs NixOS. |
| Git hooks | Lefthook: `pre-commit` runs Biome on staged files; `commit-msg` runs `scripts/check-commit-msg.ts`. Installed with `GIT_CONFIG_GLOBAL=/dev/null` so they land in `.git/hooks` even when a global `core.hooksPath` is set. `.gitleaks.toml` opts in to the owner's global gitleaks hook | The commit check is a small Bun script that CI reuses, so local and CI rules match. The owner's global hooks chain to `.git/hooks`. |
| CI | GitHub Actions with actions pinned by SHA. Job *Lint, types, tests*: `nix-quick-install-action` + `cache-nix-action`, `docker compose up -d --wait`, then inside `nix develop`: version check, frozen install, `biome ci`, `tsc -b`, migrations, `bun test`, web build. Job *Conventional Commits*: every commit in the PR. Job *Docker image*: build, migrate, wait for healthy, check `/`, a deep link, and `/api/*` | Owner decision: CI uses the flake. Compose instead of service containers, because service containers start before checkout and cannot mount `init.sql`. |

## Interfaces

```text
GET /api/health  → 200 { status: "ok" }
GET /api/ready   → 200 { status: "ok", db: "up" }
                 → 503 { status: "degraded", db: "down" }
```

Root scripts:

```text
bun run dev           # api + web with reload
bun run build         # build web, type check api
bun run check         # format + lint + typecheck + test
bun run test          # all workspaces
bun run typecheck     # tsc -b
bun run lint          # biome check
bun run format        # biome format --write
bun run db:generate   # drizzle-kit generate
bun run db:migrate    # drizzle-kit migrate
```

Environment variables (API):

| Name | Required | Example |
|------|----------|---------|
| `DATABASE_URL` | yes | `postgres://ritchie:ritchie@localhost:5432/ritchie_dev` |
| `NEON_LOCAL_PROXY` | no; set only for local dev and tests | `localhost:4444` |
| `PORT` | no, default `3000` | `3000` |
| `NODE_ENV` | no, default `development` | `production` |

Tests read `TEST_DATABASE_URL`.

## Repo settings (done with `gh`, after owner confirms)

Status: delete-branch-on-merge enabled 2026-12-15. Rebase-only pending owner confirmation in T9.


- Allow rebase-and-merge only; disable squash and merge commits.
- Delete branches after merge.
- Require CI to pass on `main` with a branch protection rule. GitHub only offers this on private repos with a paid plan; if the account does not have one, we rely on CI status plus review discipline and note it in `CONTRIBUTING.md`.

## Risks

| Risk | Mitigation |
|------|------------|
| Nix in CI is slow on a cold cache | Cache the Nix store; the flake keeps the dev shell small. |
| Bun version drift between flake, `packageManager`, and Docker | A CI step compares the three and fails on mismatch. |
| The local Neon proxy is a community image, not an official Neon product | Pin its image digest. T5 proves the driver works through it (queries and a transaction); if it does not, stop and bring options back to the owner. |
| Migrations against real Neon are not yet proven | Resolved for local and CI by applying migrations with the runtime driver. A run against a Neon branch needs the owner's connection string and is deferred to the deployment spec. |
| No migrations exist until spec 001, so the migration pipeline is untested | `db:migrate` must succeed against an empty migrations folder; the first real migration in 001 proves the full path. |
| Branch protection unavailable on the current GitHub plan (confirmed: rulesets need GitHub Pro on private repos) | Merge only on green CI; see `CONTRIBUTING.md`. |

## Parked for later specs

Ideas raised during this review that belong to later specs. Not decided yet.

- **MiftahDB (SQLite key-value on the server's disk)** for high-churn data that is cheap to lose or rebuild: WhatsApp rate-limit counters, Baileys session keys, processed-message dedup, short-lived caches. Keeps that traffic off Neon (NFR-6). Business data stays in Neon. Needs a Docker volume and works on a single server only. Decide in the WhatsApp spec, after checking the library's maintenance status.
- **Reminders without polling.** The reminders spec must schedule jobs without querying Neon every minute (NFR-6).

## Testing

- `apps/api`: `/api/health` returns 200; `/api/ready` returns 200 with a reachable database and 503 with an unreachable one; env validation rejects a missing `DATABASE_URL`; `onError` hides internals.
- `scripts/check-commit-msg.ts`: accepts and rejects a table of sample messages.
- `apps/web`: build and type check only. UI tests arrive with real screens.
- Container: CI builds the image, applies migrations with it, waits for `healthy`, and checks `/`, `/settings`, `/api/health`, `/api/ready`, and `/api/nope`.
- `apps/api/src/web.ts`: index, deep link, cached asset, missing asset 404, encoded traversal, `/api` untouched.
- `packages/db`: ping, transaction rollback, idle connections close, unreachable database.
