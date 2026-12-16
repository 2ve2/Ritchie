# 002 — WhatsApp connection

- **Status:** Approved
- **Owner approval:** 2026-12-16 (PR #32)
- **Depends on:** 001

## Problem

Salons can log in, but Ritchie cannot hear or speak on WhatsApp yet. Before the assistant (003) can reply, each salon needs its number linked, kept connected, and its customers' messages captured, with sending limits that protect the number from being banned.

## Goals

- A salon owner links their WhatsApp number by scanning a QR code from their dashboard.
- The link survives server restarts and reconnects on its own after network drops.
- Incoming private messages from customers are stored, ready for the assistant.
- A sender exists that respects per-salon limits (delay and per-minute cap) set by the platform owner.
- The platform owner sees which salons are connected; a salon owner sees a warning when theirs is not.

## Non-goals

- Replies of any kind (the assistant, 003). The sender is built and tested here but nothing calls it yet.
- Showing conversations or messages in the dashboards; replying from the dashboard.
- Groups, status updates, broadcasts, channels: ignored entirely.
- Downloading media. Images, voice notes, and files are stored as "media of kind X" without content.
- Monthly message and conversation limits from 001: enforced when the assistant replies (003).

## Users and scenarios

- **Salon owner, first link:** opens WhatsApp in the dashboard, sees a QR code, scans it from WhatsApp → Linked devices on their phone. The page shows "connected" and the number.
- **Server restart or network drop:** the number reconnects by itself; nobody rescans.
- **Logged out from the phone, or WhatsApp ends the session:** the salon dashboard shows a warning with a button to link again. The platform owner's salon list shows the salon as disconnected.
- **Unlink:** the salon owner presses "unlink"; the session is ended and deleted.
- **Customer messages the salon:** the message is stored under that customer's conversation.
- **Salon suspended or expired:** its WhatsApp connection is closed and incoming messages are not stored until it is active again.

## Requirements

### Functional

- **FR-1 Link by QR.** A salon owner can start linking; the dashboard shows the current QR code and refreshes it as WhatsApp rotates it, until linked or cancelled.
- **FR-2 One number per salon.** A salon has at most one linked number. Linking again replaces the old session.
- **FR-3 Persistent session.** Session credentials are kept on the server so the link survives restarts.
- **FR-4 Reconnect.** Temporary disconnects reconnect automatically with backoff. A logged-out session is marked disconnected and its credentials deleted.
- **FR-5 Status.** Each salon has a connection status: not linked, linking, connected, disconnected. The salon dashboard shows it (with a warning when disconnected); the platform owner's salon list shows it for every salon.
- **FR-6 Unlink.** The salon owner can unlink; the platform owner can unlink any salon.
- **FR-7 Inbound messages.** Private messages from customers to the salon number are stored: customer number, customer display name when available, time, text, or media kind. Each WhatsApp message is stored once even if delivered twice. Groups, status, broadcasts, and the salon's own messages from other devices are ignored.
- **FR-8 Sending limits.** The platform owner sets per salon: minimum and maximum delay before a reply (seconds) and maximum replies per minute. Defaults: 1–4 seconds, 20 per minute. The sender shows "typing…" during the delay and queues messages beyond the per-minute cap.
- **FR-9 Inactive salons.** A suspended or expired salon's connection is closed and nothing is stored for it. It reconnects when the salon becomes active again and its owner opens the dashboard or the server restarts.

### Non-functional

- **NFR-1 Neon budget (000 NFR-6).** Session keys, counters, and connection state live in a SQLite file on the server, not in Neon. Neon is written only for stored messages and settings changes.
- **NFR-2 No polling.** The QR code and status reach the browser by server push while the page is open, not by repeated requests to the database.
- **NFR-3 Isolation.** One salon's connection failure or crash does not affect others.

## Acceptance criteria

- **AC-1** Scanning the QR from a phone links the number; the dashboard shows connected and the number within a few seconds.
- **AC-2** After restarting the server (or the container), the salon is connected again without rescanning.
- **AC-3** A private text from another phone appears once in the `messages` table under the right salon and customer; a group message does not.
- **AC-4** Logging the device out from the phone shows the salon as disconnected on both dashboards.
- **AC-5** With limits 2–3 seconds and 5 per minute, sending 8 messages through the sender shows typing, waits 2–3 seconds before each, and sends no more than 5 within any minute.
- **AC-6** Suspending a salon closes its connection; reactivating and opening the dashboard reconnects it.

## Open questions

None.

## Decisions

- 2026-12-16 — Link by scanning a QR code from the salon dashboard.
- 2026-12-16 — Session and fast-changing data in Bun's built-in SQLite on the server, not Neon. MiftahDB was considered but is archived (2025).
- 2026-12-16 — The platform owner sets sending limits per salon (defaults 1–4 s delay, 20 per minute).
- 2026-12-16 — Dashboards show connection status only in this phase; no conversation views yet.
- 2026-12-16 — Groups and status updates are ignored.
- 2026-12-16 — Baileys 7.2.3, the latest release, as an exception to the two-week rule: WhatsApp changes its protocol often and old clients get disconnected. Pinned exactly; upgrades go in their own PR.
