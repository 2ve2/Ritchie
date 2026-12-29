# Ritchie

AI-powered WhatsApp auto-reply platform for salons and service centers.

- **Platform owner** gets a full control dashboard over every salon, conversation, and setting.
- **Salon owners** get a dashboard to control their own assistant.

## What it does

- **WhatsApp link.** A salon links its own WhatsApp number by scanning a QR code; no WhatsApp Business API account is needed.
- **Assistant replies.** Gemini answers customers in their language and dialect, using only the salon's services, prices, hours, and instructions.
- **Handoff.** When the assistant can't answer, a customer asks for a person, or the salon writes from its phone, the conversation goes to the salon and the assistant stays silent. The dashboard shows what needs a reply, with browser notifications.
- **Booking.** The assistant books, moves, and cancels appointments against the salon's real free times, capacity, and rules. The salon sees and cancels bookings from the dashboard.
- **Reminders.** One WhatsApp reminder before each booking, at the hours the salon chooses.
- **Platform owner controls.** Salon accounts, subscriptions, per-salon permissions, and monthly message limits.

The dashboards are Arabic and right-to-left, on phone and desktop.

## How it is built

Bun monorepo: a Hono API with Drizzle on PostgreSQL (Neon), a React dashboard with TanStack Router, Tailwind, and shadcn/ui, and WhatsApp through Baileys. The API serves the built dashboard, so production is one container.

Work is spec-driven: every feature starts as a spec in [`specs/`](specs/) before any code is written, and each spec records the decisions made along the way. See [CONTRIBUTING.md](CONTRIBUTING.md) and the domain words in [CONTEXT.md](CONTEXT.md).

## Status

Specs 000 to 006 are done and were checked on a real phone. Not built yet: deployment, knowledge files, online payments, and Google Calendar.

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

Open http://localhost:5173. For the assistant to reply, set `GEMINI_API_KEY` in `.env` (see [`.env.example`](.env.example)).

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
docker/           local database setup
```
