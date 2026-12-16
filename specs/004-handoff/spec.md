# 004 — Handoff and conversations

- **Status:** Approved
- **Owner approval:** 2026-12-16 (PR #52)
- **Depends on:** 003

## Problem

The assistant answers what it knows, but when it does not know, or the customer wants a person, a booking, or is unhappy, it only says "the team will reply". Nobody at the salon is told, so the customer may wait forever. Salon owners also cannot see what the assistant said to their customers, and cannot stop or restart it in one conversation.

## Goals

- The assistant hands a conversation to the salon when it should, and the salon owner sees it right away.
- A conversations page shows every customer thread, what the assistant replied, and which ones need the salon.
- The salon owner can take over a conversation or give it back to the assistant.
- The platform owner sees per-salon counts, never message content.

## Non-goals

- Replying from the dashboard. The salon owner replies from WhatsApp on their phone.
- Notifying the salon by WhatsApp message, SMS, or email. Alerts are in the dashboard only.
- Booking itself and the bookings count for the platform owner (005).
- Search, labels, notes, or assigning conversations to staff.

## Users and scenarios

- **Customer asks something the assistant cannot answer, asks for a person, wants to book, or complains:** the assistant replies that a member of the team will reply soon, and the conversation is handed off. It shows under "Needs reply" in the salon dashboard with the reason, a red count appears on "Conversations", and if the dashboard is open the browser shows a notification.
- **Salon owner replies from their phone:** the conversation leaves "Needs reply". The assistant stays silent there (003, FR-7).
- **Salon owner presses "Give back to assistant":** the assistant answers the next customer message again.
- **Nobody acts:** the assistant returns by itself after the salon's handoff hours (default 24), counted from the handoff or the salon's last message, whichever is later.
- **Salon owner presses "Take over":** the assistant stops answering in that conversation, as if the salon had replied from the phone.
- **Salon owner opens Conversations:** sees all threads, newest first, with the latest message, time, and state (assistant, salon, needs reply). Opening one shows its messages: customer, assistant, and salon. New messages appear without reloading.
- **Platform owner:** the salon list shows, per salon, this month's conversations and handoffs.

## Requirements

### Functional

- **FR-1 Handoff reasons.** The assistant hands off when: the answer is not in the salon's information, the customer asks for a person, the customer wants to book, change, or cancel an appointment, or the customer is unhappy or complaining.
- **FR-2 Handoff reply.** On handoff the assistant sends one reply saying a member of the salon team will reply soon, then stays silent in that conversation.
- **FR-3 Needs reply.** A handed-off conversation needs a reply until the salon writes to that customer from its phone or gives it back to the assistant.
- **FR-4 Return.** The assistant answers again in a conversation when the salon owner gives it back, or automatically once the salon's handoff hours have passed since the later of the handoff and the salon's last message there.
- **FR-5 Take over.** The salon owner can take over a conversation; the assistant stays silent there for the handoff hours, or until given back.
- **FR-6 Conversations list.** The salon owner sees all their conversations, newest activity first, with the customer's name or number, the latest message, its time, and the state: assistant, salon, or needs reply (with the reason). A filter shows only those needing a reply.
- **FR-7 Conversation view.** Opening a conversation shows its messages oldest first, marked customer, assistant, or salon, with times. Voice notes, images, and files show as their kind. The latest 200 messages are shown.
- **FR-8 Live updates.** While the dashboard is open, new messages, handoffs, and state changes appear without reloading.
- **FR-9 Alerts.** The salon dashboard shows how many conversations need a reply next to "Conversations" on every page. When a handoff happens while the dashboard is open, the browser shows a notification if the salon owner allowed it.
- **FR-10 Platform owner counts.** The platform owner's salon list shows this month's conversations and handoffs per salon. The platform owner cannot read conversations.

### Non-functional

- **NFR-1 Neon budget (000 NFR-6).** Live updates are pushed from the server when something happens; the page never polls, and nothing queries the database on a timer.
- **NFR-2 Privacy.** Message content is visible only to the salon it belongs to.
- **NFR-3 Isolation.** A salon receives events for its own conversations only.

## Acceptance criteria

- **AC-1** "عندكم مساج؟" (not in the salon's information) gets the "team will reply" answer, and the conversation appears under "Needs reply" with the reason, without reloading the open dashboard.
- **AC-2** "أبي أكلم موظفة", "أبي أحجز بكرة الساعة ٥", and an angry complaint each hand off with their own reason.
- **AC-3** After a handoff, a further customer message gets no reply.
- **AC-4** Replying from the phone removes the conversation from "Needs reply"; the red count drops.
- **AC-5** "Give back to assistant" makes the next customer message get a reply. "Take over" makes it get none.
- **AC-6** With handoff hours set to 1, a customer message more than an hour after a handoff gets a reply.
- **AC-7** With notifications allowed and the dashboard in another tab, a handoff shows a browser notification.
- **AC-8** The platform owner's list shows each salon's conversations and handoffs this month; no route lets the platform owner read messages.

## Open questions

None.

## Decisions

- 2026-12-16 — Alerts in the dashboard only: a red count next to "Conversations" and a browser notification while the dashboard is open.
- 2026-12-16 — The assistant hands off for unknown answers, requests for a person, booking requests (until booking exists), and complaints.
- 2026-12-16 — The assistant returns when the salon gives the conversation back, or after the handoff hours.
- 2026-12-16 — The salon owner replies from their phone, not the dashboard.
- 2026-12-16 — The conversations page updates live, pushed by the server.
- 2026-12-16 — The platform owner sees counts only, never messages. Bookings per salon will be added with booking (005).
