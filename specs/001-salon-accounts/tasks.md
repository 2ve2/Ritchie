# 001 — Salon accounts and login: tasks

Each task is one GitHub Issue and one PR, in dependency order.

## T1 — Schema and owner bootstrap

- **Issue:** #24
- **Covers:** FR-1, FR-11, NFR-1, AC-1

Tables `salons`, `users`, `sessions` and their first migration. Password hashing helpers. `bun run owner:create`. Date helper for "end of day in Riyadh".

## T2 — Auth API

- **Issue:** #25
- **Covers:** FR-2, FR-3, FR-4, FR-9, FR-10, NFR-2, NFR-3, AC-4, AC-5, AC-6, AC-7

Login, logout, me, change password; session and role middleware; lockout; inactive-salon handling.

## T3 — Owner salons API

- **Issue:** #26
- **Covers:** FR-5, FR-6, FR-7, FR-8, FR-10, AC-3

Salon CRUD, suspend/reactivate, password reset, salon-only `/api/salon`; shared Zod schemas.

## T4 — Login and dashboards UI

- **Issue:** #27
- **Covers:** AC-2, AC-4 (web side)

`/login`, owner salons list/create/edit, salon home and settings, route guards.
