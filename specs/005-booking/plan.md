# 005 — Booking: plan

## Approach

Booking lives in its own module behind a `BookingProvider` interface (NFR-1). Ritchie's own calendar, `LocalCalendar`, implements it on Postgres. The assistant uses it through Gemini function calling: the model asks for free times, books, moves, or cancels, and our code does the real work and returns the result. The model then writes the reply. Nothing is booked from text the model writes.

```mermaid
flowchart LR
  cust[Customer] --> resp[Responder]
  resp <-- "functionCall / functionResponse" --> gem[Gemini]
  resp -- tools --> prov{{BookingProvider}}
  dash["Salon dashboard<br/>Bookings page"] -- "list · cancel" --> prov
  prov --> local[LocalCalendar] --> db[(bookings)]
  prov -. later .-> ext[Outside system]
  local -- booking event --> bus[SalonEvents] -- SSE --> dash
```

## Gemini tools

Checked against `gemini-3.5-flash-lite` on 2026-12-17: function calling works together with the existing `responseJsonSchema` output. "ابي احجز قص شعر بكرة العصر" → `functionCall find_free_times {service, date}`; after the `functionResponse` the model returned `{reply, handoff}` offering only the afternoon times.

Declared only when booking is available to this salon (FR-8):

```text
find_free_times(service, date)        → { times: ["16:00", …] } | { error }
book(service, date, time)             → { booking } | { error: "taken" | "not_bookable" | "limit" | … }
move(booking, date, time)             → { booking } | { error }
cancel(booking)                       → { ok } | { error }
```

- The customer's upcoming bookings are listed in the system prompt with short refs (`b1`, `b2`); `move` and `cancel` take a ref. The responder maps refs to ids for this customer only (FR-6, NFR-3).
- Up to 4 tool rounds per reply. A 429 or 503 is retried once after 2 s. Past that, or on any other Gemini failure, no reply, unless a tool booked, moved, or cancelled in this reply: then the responder sends a fixed Arabic confirmation built from the tool results (NFR-4).
- `thoughtSignature` parts are sent back unchanged, as Gemini requires.
- Prompt rules: always call `find_free_times` before naming a time; book only after the customer picks; confirm with service, weekday, date, time; hand off "booking" when a tool returns `not_bookable` or `limit`.

## Free times (FR-3)

```text
for each 15-min start s on that Riyadh date:
  e = s + duration
  [s, e) inside the day's hours (close past midnight allowed)
  s >= now + notice,  date <= today + days ahead
  for each confirmed booking overlapping [s, e):
     peak overlap count (sweep over start/end points) < salon capacity
     peak overlap of same service < service limit (if set)
```

One query per call: confirmed bookings of the salon overlapping that day. Pure function `freeTimes(settings, bookings, date, now)`, unit-tested.

## Concurrency (FR-5)

`book` and `move` run in one transaction: `pg_advisory_xact_lock(hashtext(salon_id))`, re-read overlapping bookings, re-check with the same function, insert or update. The Pool's WebSocket mode supports interactive transactions (000).

## Data

Migration `0006_booking`:

```text
assistants + booking_enabled       bool default false
           + booking_capacity      int default 1   check 1..50
           + booking_days_ahead    int default 30  check 1..365
           + booking_notice_hours  int default 2   check 0..72
services (jsonb) + maxAtOnce: int | null   (missing = null)

bookings
  id uuid pk
  salon_id fk cascade
  conversation_id fk set null, null
  customer_jid text, customer_name text null
  service_name text, duration_minutes int, price_sar numeric   snapshot at booking time
  starts_at, ends_at timestamptz   check ends_at > starts_at
  status text   confirmed | cancelled
  cancelled_by text null   customer | salon
  created_at, updated_at
  index (salon_id, starts_at)
  index (salon_id, customer_jid, starts_at)
```

Service names are matched case- and space-insensitively against the salon's current services. A booking keeps its own copy, so editing a service later does not change existing bookings.

## Interface

```ts
interface BookingProvider {
  freeTimes(salonId, serviceName, date): Promise<string[] | BookingError>
  book(salonId, customer, serviceName, date, time): Promise<Booking | BookingError>
  move(salonId, bookingId, date, time, by): Promise<Booking | BookingError>
  cancel(salonId, bookingId, by): Promise<Booking | BookingError>
  upcoming(salonId, customerJid): Promise<Booking[]>
  list(salonId, from, to): Promise<Booking[]>
}
```

Every write publishes `{ type: "booking", bookingId, action: "booked" | "moved" | "cancelled", by }` on `SalonEvents`. A later outside-system adapter can subscribe to the same event.

## API

```text
salon
  GET  /api/salon/bookings?from=YYYY-MM-DD&days=7   → { bookings }
  POST /api/salon/bookings/:id/cancel                → { booking, notified: boolean }
  GET/PUT /api/salon/assistant                       + booking settings, service maxAtOnce
  GET  /api/salon/home                               + bookingsToday
owner
  GET  /api/owner/salons                             + usage.bookings (made this month, confirmed)
```

Booking routes return 404 when the salon lacks the permission or the id belongs to another salon. Salon cancel sends a fixed Arabic WhatsApp message through the 002 sender (service, weekday, date, time); it is stored as an assistant message and counts toward the monthly message limit.

## Web

- Assistant settings: a "الحجز" card (switch, three number fields), and an "at the same time" field per service. Shown only with the permission.
- `/salon/bookings`: day tabs (today and the next 6 days) plus the Arabic date picker; rows with time, service, customer, state; Cancel with a confirm dialog. Nav item "الحجوزات" (sidebar and phone bar).
- Live: on `booking` events the page and home count reload (debounced, as 004); customer-made changes show a browser notification.
- Home: today's bookings card. Owner list: "حجوزات هذا الشهر" column.
- Design pass at 390, 700, and 1280 px, including empty and error states.

## Risks

- **Gemini free-tier quota.** A booking takes 2–3 Gemini calls instead of 1. The monthly message limit counts sent replies only, so cost is per salon still bounded; watch quota in the real check.
- **Model picks a wrong service name.** Names are matched against the salon's services; no match returns `not_bookable` with the list of bookable names, and the model asks the customer.
- **Dates in words** ("بعد بكرة", "الخميس الجاي"). The prompt carries today's Riyadh date and weekday, and the next 14 dates with weekdays.

## Testing

- `freeTimes`: hours past midnight, closed day, notice, days ahead, salon capacity, service limit, 15-min steps, overlap edges.
- `LocalCalendar`: book, move, cancel, per-customer limit, other salon's id rejected, two parallel books for the last place → one.
- Gemini client: function call round trip, thought signature kept, round limit, failure mid-loop.
- Responder: booking on → tools declared; off → handoff "booking".
- Routes: list, cancel + message, 404 without permission and across salons, owner count only.
- Real check: AC-1 to AC-9 with a test number.
