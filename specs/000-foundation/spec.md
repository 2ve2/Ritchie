# 000 — Foundation

- **Status:** Done
- **Owner approval:** 2026-12-15 (PR #1)
- **Depends on:** —

## Problem

The repository is empty. Every later feature (salon accounts, WhatsApp, the assistant, booking, dashboards) needs the same base: a monorepo layout, a reproducible dev environment, a database connection, a running API and web app, automated checks, and a way to ship a container. Building that base inside the first feature would mix infrastructure and product changes in one review and make both harder to judge.

## Goals

- A new contributor (human or agent) can clone the repo and have the API and web app running locally with a few commands.
- Every change is checked the same way on a laptop and in CI: format, lint, types, tests, commit messages.
- The API can reach PostgreSQL locally and on Neon with the same code.
- One Docker image runs the whole app in production.
- The repo documents its own conventions, so later specs do not repeat them.

## Non-goals

- Domain tables, accounts, login, or permissions (spec 001).
- WhatsApp, the assistant, booking, reminders, file uploads (later specs).
- Translations and real UI screens. The web app is ready for RTL, but only shows a status page.
- Provisioning Neon, the VPS, domains, or TLS (deployment spec).
- Payments.

## Users and scenarios

- **Developer on NixOS:** clones the repo, runs `nix develop`, `bun install`, starts the local database, runs `bun run dev`, opens the web app, and sees that the API and database are up.
- **Developer making a change:** commits with a Conventional Commit message. A badly formatted message or failing lint is rejected before the commit is created. Opens a PR; CI runs the same checks.
- **Platform owner deploying:** builds one Docker image; the container serves the web app and the API from one address and reports its health.

## Requirements

### Functional

- **FR-1 Monorepo.** Bun workspaces with `apps/api` (Hono), `apps/web` (React + Vite), `packages/db` (Drizzle), and `packages/shared` (shared Zod schemas and types).
- **FR-2 Dev environment.** A Nix flake provides a dev shell with every tool the repo needs, at pinned versions.
- **FR-3 Local database.** A Docker Compose file runs PostgreSQL with a development database and a separate test database, behind a local Neon proxy so the same driver works locally and on Neon.
- **FR-4 Configuration.** Each app validates its environment variables with Zod at startup and exits with a readable error listing every missing or invalid variable. An `.env.example` documents every variable.
- **FR-5 Database access.** `packages/db` exports a Drizzle client factory built on Neon's serverless driver that works with both Neon and the local proxy, supports transactions, and comes with scripts to generate and apply SQL migrations.
- **FR-6 API.** The API serves `GET /api/health` (process is up) and `GET /api/ready` (database is reachable; `503` otherwise). Errors use one JSON shape. Requests are logged.
- **FR-7 Typed client.** The web app calls the API through Hono's typed RPC client, so a change to an API route's types breaks the web build.
- **FR-8 Web app.** A React + Vite app with TanStack Router, Tailwind CSS, and shadcn/ui set up, rendered right-to-left by default, showing a status page with API and database health.
- **FR-9 Production build.** In production, the API also serves the built web app, with unknown non-API paths falling back to the app's `index.html`.
- **FR-10 Container.** A Dockerfile builds one image that runs as a non-root user and has a container health check.
- **FR-11 Commit rules.** Git hooks run formatting and lint on staged files before each commit and reject commit messages that are not Conventional Commits.
- **FR-12 CI.** GitHub Actions runs, through the Nix flake, on every PR and on pushes to `main`: format and lint, type check, tests against PostgreSQL, web build, Docker build, and a Conventional Commit check on every commit in the PR.
- **FR-13 Repo docs.** `README.md` (quick start), `CONTRIBUTING.md` (branches, commits, PRs, spec workflow), `AGENTS.md` (instructions for coding agents), a PR template, and issue templates.

### Non-functional

- **NFR-1 Reproducible.** The same tool versions on every machine and in CI. Bun's version is pinned in one place and the Docker image uses the same version.
- **NFR-2 Strict TypeScript.** `strict` mode in every package; no `any` without a comment saying why.
- **NFR-3 Fast feedback.** The full local check (`bun run check`) finishes in under a minute on a warm cache.
- **NFR-4 No secrets in Git or in the Nix store.** Only `.env.example` is committed.
- **NFR-5 Linear history.** PRs merge with rebase-and-merge, so every commit on `main` must be clean and pass the commit check on its own.
- **NFR-6 Neon compute budget.** The app must let Neon scale to zero when there is no real traffic: idle database connections close within seconds, nothing pings the database, and no code queries it on a timer. This rule applies to every later spec.

## Acceptance criteria

- **AC-1** On a fresh clone, `nix develop`, `bun install`, `docker compose up -d db`, `bun run db:migrate`, and `bun run dev` start the API and web app. Opening the web app shows API and database as healthy.
- **AC-2** With the database stopped, the web status page shows the database as down, and `GET /api/ready` returns `503`.
- **AC-3** Starting the API with `DATABASE_URL` unset exits non-zero and prints which variable is missing.
- **AC-4** `bun run check` runs format, lint, type check, and tests across all workspaces and passes.
- **AC-5** Changing the response type of `/api/health` without updating the web app makes `bun run typecheck` fail.
- **AC-6** `git commit -m "fixed stuff"` is rejected by the hook; `git commit -m "fix(api): handle empty body"` is accepted.
- **AC-7** A PR containing a non-conventional commit fails CI even if hooks were skipped locally.
- **AC-8** `docker build` produces an image. Running it with a valid `DATABASE_URL` serves the web app at `/`, the API at `/api/*`, a deep link like `/settings` returns the app, and `docker inspect` reports the container healthy.
- **AC-9** CI passes on the PRs that implement this spec, and fails when any single check is broken on purpose.
- **AC-10** `README.md`, `CONTRIBUTING.md`, and `AGENTS.md` exist, and following the README quick start alone is enough for AC-1.

## Open questions

None. All questions below were answered by the owner on 2026-12-15.

## Decisions

- 2026-12-15 — Specs, issues, PRs, code, and commits in English.
- 2026-12-15 — Biome for formatting and linting.
- 2026-12-15 — Conventional Commits, enforced by a local hook and in CI.
- 2026-12-15 — Specs are reviewed in their own PR before implementation; each task becomes a GitHub Issue closed by its PR.
- 2026-12-15 — PRs merge with rebase-and-merge.
- 2026-12-15 — Local PostgreSQL (Docker) for development and tests; Neon for staging and production.
- 2026-12-15 — Drizzle uses Neon's own serverless driver (`@neondatabase/serverless`), not a generic Postgres driver. Locally it reaches PostgreSQL through a Neon proxy container.
- 2026-12-15 — WebSocket mode (`Pool`) over HTTP mode, because transactions are needed. The owner is on Neon's Free plan, so NFR-6 keeps compute usage equal to HTTP mode.
- 2026-12-15 — CI runs through the Nix flake.
- 2026-12-15 — One server serves both the API and the built web app. Chosen by the implementer as the simplest option; easy to split later.
- 2026-12-15 — Production runs on a VPS with Docker, because WhatsApp sessions (Baileys) need an always-on process.
- 2026-12-15 — `main` stays unprotected: branch rulesets need GitHub Pro on a private repo, and the owner keeps the repo private. Merge only on green CI.
- 2026-12-16 — Implementation choices made during T1–T8 are recorded in `plan.md` (Key choices) and in each PR.
