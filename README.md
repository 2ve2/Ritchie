# Ritchie

AI-powered WhatsApp auto-reply platform for salons and service centers.

- **Platform owner** gets a full control dashboard over every salon, conversation, and setting.
- **Salon owners** get a dashboard to control their own assistant.

Work is spec-driven: every feature starts as a spec in [`specs/`](specs/) before any code is written. See [CONTRIBUTING.md](CONTRIBUTING.md).

## Quick start

Needs Nix (with flakes) and Docker.

```sh
nix develop                # Bun, Lefthook, psql, nixfmt at pinned versions
cp .env.example .env       # values match compose.yaml
bun install                # also installs git hooks
bun run db:up              # PostgreSQL + local Neon proxy
bun run db:migrate
bun run dev                # API on :3000, web on :5173
```

Open http://localhost:5173. The status page shows the API and the database as up.

## Everyday commands

```sh
bun run check      # format, lint, type check, tests: what CI runs
bun run db:down    # stop the local database (data is kept in a volume)
```

## Production image

```sh
docker build -t ritchie .
docker run --rm -e DATABASE_URL=… ritchie bun packages/db/src/migrate.ts
docker run -d -e DATABASE_URL=… -p 3000:3000 ritchie
```

One container serves the API under `/api` and the dashboards everywhere else.

## Layout

```text
apps/api          Hono API; serves the built web app in production
apps/web          React dashboards (RTL, Arabic first)
packages/db       Drizzle schema, client, migrations
packages/shared   Zod schemas and types used by both apps
specs/            what we build and why, one folder per feature
scripts/          repo tooling (commit and version checks)
```
