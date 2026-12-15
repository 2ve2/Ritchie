# 001 — Salon accounts and login: plan

## Approach

Small, self-built session auth: there is no signup, no OAuth, and no email, so a library would add more than it saves. Passwords via `Bun.password` (Argon2id). Sessions are random tokens in an HTTP-only cookie; only their SHA-256 hash is stored.

## Data model

Drizzle, `casing: "snake_case"` (TypeScript camelCase, database snake_case). IDs are `uuid` with `defaultRandom()`.

```text
salons
  id                          uuid pk
  name                        text not null
  suspended                   boolean not null default false
  subscription_ends_at        timestamptz not null
  feature_booking             boolean not null default false
  feature_reminders           boolean not null default false
  feature_knowledge_files     boolean not null default false
  monthly_message_limit       integer null       -- null = unlimited
  monthly_conversation_limit  integer null       -- null = unlimited
  created_at, updated_at      timestamptz not null default now()

users
  id              uuid pk
  username        text not null            -- stored lowercase
  password_hash   text not null
  role            text not null check (role in ('owner','salon'))
  salon_id        uuid null references salons on delete cascade
  created_at      timestamptz not null default now()
  unique (username)
  check ((role = 'owner') = (salon_id is null))
  unique index on (role) where role = 'owner'   -- one platform owner

sessions
  id           uuid pk
  token_hash   text not null unique          -- sha256(token), token never stored
  user_id      uuid not null references users on delete cascade
  expires_at   timestamptz not null
  created_at   timestamptz not null default now()
```

A salon has exactly one salon-owner user, created together in one transaction.

## Interfaces

```text
POST   /api/auth/login              { username, password } → 200 { user } + cookie | 401 | 423 locked | 403 inactive
POST   /api/auth/logout             → 204
GET    /api/auth/me                 → { user: { id, username, role, salon? } } | 401
POST   /api/auth/password           { currentPassword, newPassword } → 204

owner only
GET    /api/owner/salons            → salons with status (active | suspended | expired)
POST   /api/owner/salons            { name, username, password, subscriptionEndsOn, features, limits }
GET    /api/owner/salons/:id
PATCH  /api/owner/salons/:id        { name?, subscriptionEndsOn?, features?, limits?, suspended? }
POST   /api/owner/salons/:id/password  { newPassword }

salon only
GET    /api/salon                   → own salon details
```

`subscriptionEndsOn` is a date (`YYYY-MM-DD`); the API converts it to the end of that day in Asia/Riyadh. Request bodies are validated with Zod schemas from `@ritchie/shared`, so the web app uses the same ones.

Middleware: `session` (reads cookie, loads user + salon in one query, rejects inactive salons with 401 and deletes the session), `requireRole("owner" | "salon")`.

Cookie: `ritchie_session`, `HttpOnly`, `SameSite=Lax`, `Path=/`, `Secure` in production, 30 days.

Login lockout: in memory, keyed by username (a single server; resets on restart, which is acceptable).

CLI: `bun run owner:create` → `apps/api/src/cli/create-owner.ts`, prompts for username and password (hidden input).

## Web

```text
/login                 both roles
/owner                 salons list (status badge, end date)
/owner/salons/new      create form
/owner/salons/:id      edit, suspend/reactivate, reset password
/salon                 salon home: name, end date, features, limits
/salon/settings        change password
```

Route guards redirect to `/login` when `/api/auth/me` is 401, and to the role's home when the role does not match. Forms use the shared Zod schemas. Minimal, functional UI in the current placeholder style; branding comes later.

## Risks

| Risk | Mitigation |
|------|------------|
| Session lookup on every request wakes Neon | Only on real requests, which already need the DB; no timers (NFR-3). |
| In-memory lockout lost on restart | Acceptable for one server; revisit if we scale out. |
| Timezone bugs at day boundaries | One conversion function with tests around midnight Riyadh/UTC. |

## Testing

- API: login success/failure/lockout, role and salon isolation (AC-3), inactive salon (AC-4), password change/reset ends sessions (AC-5), no hash in responses (AC-7). Against `ritchie_test`.
- `subscriptionEndsOn` → instant conversion around midnight.
- CLI: creates once, refuses twice.
- Web: type check and build; one manual pass through AC-2 in a browser.
