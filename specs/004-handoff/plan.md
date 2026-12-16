# 004 — Handoff and conversations: plan

## Approach

Gemini answers with JSON, `{ reply, handoff }`, so the responder knows when to hand off without guessing from the text. A conversation's state is derived when it is read, from two timestamps, so nothing has to run on a timer to "expire" a handoff. An in-memory event bus pushes changes to the open dashboard over one SSE stream per tab.

```mermaid
flowchart LR
  resp[Responder] -- "reply + handoff reason" --> conv[(conversations<br/>paused_until, needs_reply_since)]
  resp -- handoff --> log[(handoffs)]
  mgr[WhatsAppManager] -- message stored --> bus[SalonEvents<br/>in memory]
  resp -- "sent / handed off" --> bus
  routes["take over / give back"] --> conv
  routes --> bus
  bus -- "SSE /api/salon/events" --> web["Dashboard<br/>badge · list · thread · notification"]
```

## Gemini

`generateContent` with structured output:

```text
generationConfig.responseMimeType = "application/json"
generationConfig.responseJsonSchema = {
  type: object, required: [reply, handoff],
  reply:   string,
  handoff: "none" | "unknown_answer" | "human_requested" | "booking" | "complaint"
}
```

Checked against `gemini-3.5-flash-lite` on 2026-12-16: "ابي اكلم موظفة" → `{"reply": "…", "handoff": "human_requested"}`. Invalid JSON or an unknown value → no reply, logged (as 003 NFR-2).

Prompt rules change: instead of "say the team will reply", the model sets `handoff` for the four reasons (FR-1) and its `reply` says a team member will reply soon.

## Conversation state

```text
conversations
  paused_until       (003) assistant silent until then
+ needs_reply_since  set on handoff; cleared when the salon writes from its phone,
                     takes over, or gives back
+ handoff_reason     unknown_answer | human_requested | booking | complaint

state(now) =
  paused_until > now and needs_reply_since  → needs_reply
  paused_until > now                         → salon
  otherwise                                  → assistant
```

| Event | paused_until | needs_reply_since |
|---|---|---|
| assistant hands off | greatest(current, now + handoff hours) | now |
| salon writes from phone | greatest(current, sent_at + handoff hours) (003) | null |
| take over | now + handoff hours | null |
| give back | null | null |

Auto-return (FR-4) falls out of `paused_until` passing; a handed-off conversation stops showing "needs reply" at the same moment, with no timer.

## Data

Migration `0005_handoff`:

```text
conversations + needs_reply_since timestamptz null
              + handoff_reason text null  check in (reasons)

handoffs                       one row per handoff, for the monthly count
  id uuid pk, salon_id fk cascade, conversation_id fk cascade,
  reason text check, created_at
  index (salon_id, created_at)
```

## Events

`SalonEvents`: `publish(salonId, event)`, `subscribe(salonId, listener)`, in memory, per salon (NFR-3).

```text
{ type: "conversation", conversationId }               message stored or sent, state changed
{ type: "handoff", conversationId, customer, reason }  for the browser notification
```

Publishers: the manager's `onMessage` (via `index.ts`), the responder after it sends or hands off, and the take-over / give-back routes.

## Interfaces

```text
salon
  GET  /api/salon/events                          SSE (keepalive 20 s, no DB)
  GET  /api/salon/conversations?needsReply=1     → { conversations: [{ id, customer, lastMessage, state, handoffReason }], needsReply }
  GET  /api/salon/conversations/:id              → { conversation, messages }   latest 200, oldest first
  POST /api/salon/conversations/:id/take-over    → 204
  POST /api/salon/conversations/:id/give-back    → 204
owner
  GET  /api/owner/salons                         + usage.handoffs
```

Every conversation route filters by the session's salon (NFR-2); an id from another salon is 404.

## Web

- Salon layout: nav "المحادثات" with a red count of conversations needing a reply; one `EventSource` on `/api/salon/events` for the whole salon area. On `conversation` events the count and any open list or thread reload (debounced 300 ms); on `handoff` a browser `Notification` if permission was granted.
- `/salon/conversations`: tabs "تحتاج رد" and "الكل"; rows with name or number, latest message, relative time, state badge. A button asks for notification permission (browsers require a click).
- `/salon/conversations/$id`: messages as bubbles (customer on one side, assistant and salon on the other, labelled), state badge and reason, buttons "استلم المحادثة" and "رجّع المساعد".
- Owner list: "تحويلات هذا الشهر" column.

## Testing

- Gemini client: JSON parsing, unknown `handoff` value, invalid JSON.
- Responder: each reason hands off once and goes silent; phone reply clears "needs reply"; auto-return after the hours.
- Routes: list, thread, take over, give back, 404 across salons, owner has no access; events reach only the right salon.
- Real check: AC-1 to AC-8 with a test number.
