# 003 — Assistant replies: tasks

Each task is one GitHub Issue and one PR, merged before the next starts.

## T1 — Assistant settings and usage

- **Issue:** TBD
- **Covers:** FR-1, FR-2, FR-10, FR-11 (counting), FR-13 (env)

Migration `0002_assistant`, shared schemas, `GET`/`PUT /api/salon/assistant`, monthly usage query, `GEMINI_API_KEY` and `GEMINI_MODEL` in env.

## T2 — Gemini client and prompt

- **Issue:** TBD
- **Covers:** FR-3, FR-4, FR-5, NFR-2, NFR-4

Plain-fetch Interactions client with timeout, prompt builder, tests with a fake fetch, one real call with the owner's key.

## T3 — Responder

- **Issue:** TBD
- **Covers:** FR-3, FR-6, FR-7, FR-8, FR-9, FR-10, FR-11, FR-12 (stop), NFR-1, NFR-3

Manager hooks (`append`, salon phone messages, author), per-conversation quiet timer, checks, limits, pause, wiring in `index.ts`.

## T4 — Dashboards and real check

- **Issue:** TBD
- **Covers:** FR-1, FR-2, FR-12, FR-13 (notice), AC-1 to AC-8

`/salon/assistant` page, usage and warning on the salon home, owner usage column, real-phone run of every acceptance criterion.
