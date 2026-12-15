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
| Migrations | `drizzle-kit generate` produces SQL files that are committed and reviewed; `drizzle-kit migrate` applies them | Reviewable, repeatable. `drizzle-kit push` is never used against shared databases. |
| Local PostgreSQL | `compose.yaml` with PostgreSQL 17, an init script creating `ritchie_dev` and `ritchie_test`, and a Neon proxy container in front of it | Matches Neon's major version; tests never touch dev data. |
| Format and lint | Biome, one root `biome.json` | Owner decision. |
| Types | `tsconfig.base.json` with `strict`, `noUncheckedIndexedAccess`, project references; `tsc -b` for type checks | Catches errors across package boundaries. |
| Tests | `bun test`; API tests call `app.request()` directly; database tests use `ritchie_test` | No server or port needed for API tests. |
| Logging | Hono's request logger now; structured logging is decided when we need it (WhatsApp spec) | Avoids picking a logger before there is anything to log. |
| Errors | `app.onError` returns `{ error: { code, message } }`; unexpected errors return `500` without internal details | One shape for the web app to handle. |
| Web styling | Tailwind CSS, shadcn/ui, `<html dir="rtl" lang="ar">`, logical utilities (`ms-*`, `pe-*`) only | RTL is cheap from the start and expensive to retrofit. |
| Dev wiring | API on `:3000`, Vite on `:5173` proxying `/api` to the API; `bun run dev` starts both | Same-origin calls in dev and prod, so no CORS. |
| Production serving | API serves `apps/web/dist` with `serveStatic`; non-`/api` misses fall back to `index.html` | One server, one image (owner decision). |
| Container | Multi-stage Dockerfile on the official `oven/bun` image at the pinned Bun version; non-root; `HEALTHCHECK` hitting `/api/health` | Simple on any VPS. A Nix-built image can replace it later if the server runs NixOS. |
| Git hooks | Lefthook: `pre-commit` runs Biome on staged files; `commit-msg` runs `scripts/check-commit-msg.ts` | The commit check is a small Bun script that CI reuses, so local and CI rules match. |
| CI | GitHub Actions: install Nix, cache the Nix store, run every step inside `nix develop`; PostgreSQL 17 and Neon proxy service containers for tests | Owner decision: CI uses the flake. |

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

- Allow rebase-and-merge only; disable squash and merge commits.
- Delete branches after merge.
- Require CI to pass on `main` with a branch protection rule. GitHub only offers this on private repos with a paid plan; if the account does not have one, we rely on CI status plus review discipline and note it in `CONTRIBUTING.md`.

## Risks

| Risk | Mitigation |
|------|------------|
| Nix in CI is slow on a cold cache | Cache the Nix store; the flake keeps the dev shell small. |
| Bun version drift between flake, `packageManager`, and Docker | A CI step compares the three and fails on mismatch. |
| The local Neon proxy is a community image, not an official Neon product | Pin its image digest. T5 proves the driver works through it (queries and a transaction); if it does not, stop and bring options back to the owner. |
| `drizzle-kit migrate` talks to the database with its own connection, not our runtime driver | T5 checks migrations apply both locally and against a Neon branch. |
| No migrations exist until spec 001, so the migration pipeline is untested | `db:migrate` must succeed against an empty migrations folder; the first real migration in 001 proves the full path. |
| Branch protection unavailable on the current GitHub plan | See repo settings above. |

## Parked for later specs

Ideas raised during this review that belong to later specs. Not decided yet.

- **MiftahDB (SQLite key-value on the server's disk)** for high-churn data that is cheap to lose or rebuild: WhatsApp rate-limit counters, Baileys session keys, processed-message dedup, short-lived caches. Keeps that traffic off Neon (NFR-6). Business data stays in Neon. Needs a Docker volume and works on a single server only. Decide in the WhatsApp spec, after checking the library's maintenance status.
- **Reminders without polling.** The reminders spec must schedule jobs without querying Neon every minute (NFR-6).

## Testing

- `apps/api`: `/api/health` returns 200; `/api/ready` returns 200 with a reachable database and 503 with an unreachable one; env validation rejects a missing `DATABASE_URL`; `onError` hides internals.
- `scripts/check-commit-msg.ts`: accepts and rejects a table of sample messages.
- `apps/web`: build and type check only. UI tests arrive with real screens.
- Container: CI builds the image, runs it against the PostgreSQL service, and polls `/api/health`, `/`, and a deep link.
