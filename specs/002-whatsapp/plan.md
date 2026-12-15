# 002 — WhatsApp connection: plan

## Approach

Baileys runs inside the API process (one server; 000 decided a VPS for this). A `WhatsAppManager` owns one Baileys socket per salon, keyed by salon id, and emits status and QR events. Session credentials and keys go to a SQLite file (`bun:sqlite`) on a Docker volume. Inbound messages go to Neon.

```mermaid
flowchart LR
  phone((Customer)) -- WhatsApp --> sock["Baileys socket<br/>(per salon)"]
  sock -- creds/keys --> sqlite[("SQLite<br/>/app/data/whatsapp.db")]
  sock -- messages.upsert --> inbound["inbound handler<br/>filter + dedupe"]
  inbound --> neon[("Neon<br/>conversations, messages")]
  sock -- qr / status --> mgr[WhatsAppManager]
  mgr -- SSE --> web[Salon dashboard]
  sender["Sender<br/>delay + typing + per-minute cap"] --> sock
```

## Library

`baileys` (WhiskeySockets). Pin a release at least two weeks old at implementation time. 7.x is new (7.0.0 on 2026-12-01). If 7.x proves unstable in testing, use the 6.7 legacy line and note it in the PR.

## Data

SQLite (`WHATSAPP_DB_PATH`, default `./data/whatsapp.db`; `/app/data` volume in Docker):

```text
auth_creds   salon_id pk, creds json
auth_keys    salon_id, type, id, value json      pk (salon_id, type, id)
send_log     salon_id, sent_at                   -- per-minute cap; rows older than 1 min pruned on write
```

Neon (migration `0001_whatsapp`):

```text
salons  + wa_min_delay_ms int not null default 1000
        + wa_max_delay_ms int not null default 4000
        + wa_max_per_minute int not null default 20
        check (0 <= min <= max), check (per_minute >= 1)

conversations
  id uuid pk, salon_id fk cascade, customer_jid text, customer_name text null,
  last_message_at timestamptz, created_at
  unique (salon_id, customer_jid)

messages
  id uuid pk, conversation_id fk cascade, salon_id fk cascade,
  wa_message_id text, direction text check in ('in','out'),
  kind text check in ('text','image','audio','video','document','sticker','other'),
  body text null, sent_at timestamptz, created_at
  unique (salon_id, wa_message_id)       -- dedupe
```

## Interfaces

```text
salon
  GET  /api/salon/whatsapp          → { status, phone? }
  GET  /api/salon/whatsapp/events   SSE: { status, phone? } | { qr }   (while the page is open)
  POST /api/salon/whatsapp/link     start linking → 202
  POST /api/salon/whatsapp/unlink   → 204

owner
  GET  /api/owner/salons            + whatsapp: { status }   (from the manager, in memory)
  POST /api/owner/salons/:id/whatsapp/unlink
  PATCH /api/owner/salons/:id       + sendLimits: { minDelaySeconds, maxDelaySeconds, maxPerMinute }
```

Server start: for each salon with saved credentials and an active subscription, connect. Suspending through the owner API closes the socket. Expiry is checked when a message arrives and when the dashboard opens, with no timer (000 NFR-6).

## Web

- `/salon/whatsapp`: status, QR (rendered with a small QR library), link/unlink buttons; banner on every salon page when disconnected.
- Owner salon list: a WhatsApp status column. Salon page: sending-limit fields and an unlink button.

## Risks

| Risk | Mitigation |
|------|------------|
| WhatsApp bans the number (unofficial client) | Owner-set delays, typing indicator, per-minute cap, reply-only (no outbound campaigns). The WhatsApp layer sits behind one module so the official API can replace it later. |
| Baileys API churn | Pin the version; one adapter module (`apps/api/src/whatsapp/`) touches Baileys. |
| Lost volume = every salon must rescan | Document the volume; back it up with the server. |
| Many sockets in one process | Fine for tens of salons; revisit with real load. |

## Testing

- Unit: inbound filter (private vs group/status/broadcast/own), dedupe, message kind mapping, sender timing and cap with a fake clock and fake socket, SQLite auth store round-trip.
- Integration: inbound handler writes to the test DB once per message id.
- Manual with a real phone: AC-1, AC-2, AC-3, AC-4, AC-6 (documented in the PR).
