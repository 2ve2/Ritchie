# 002 — WhatsApp connection: tasks

Each task is one GitHub Issue and one PR, merged before the next starts.

## T1 — Storage and schema

- **Issue:** #33
- **Covers:** FR-3, FR-7 (tables), FR-8 (columns), NFR-1

SQLite auth store for Baileys, `send_log`; Neon migration for send limits, conversations, messages; Docker volume.

## T2 — Connection manager and inbound messages

- **Issue:** #34
- **Covers:** FR-2, FR-3, FR-4, FR-7, FR-9, NFR-3, AC-2, AC-3

`WhatsAppManager`, reconnect with backoff, inbound filter and dedupe, startup reconnect, close on suspend.

## T3 — Sender with limits

- **Issue:** #35
- **Covers:** FR-8, AC-5

Delay, typing indicator, per-minute cap queue; owner API for limits.

## T4 — Linking and status in the dashboards

- **Issue:** #36
- **Covers:** FR-1, FR-5, FR-6, NFR-2, AC-1, AC-4, AC-6

SSE events, link/unlink routes, `/salon/whatsapp` page with QR, disconnected banner, owner list status column and limit fields.
