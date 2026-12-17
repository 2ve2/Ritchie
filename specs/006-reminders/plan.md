# 006 — Reminders: plan

## Approach

A `Reminders` scheduler in the API process keeps one in-memory timer per booking that still needs a reminder. It learns about bookings once at startup and then from the calendar's booking events and from saves of the reminder settings. When a timer fires, it claims the reminder in the database and sends it. The server is a single process (000), so in-memory timers are enough.

```mermaid
flowchart LR
  start[Startup] -- one query --> rem[Reminders]
  cal[LocalCalendar] -- booking event --> rem
  set[Settings save] -- salon changed --> rem
  rem -- timer due --> claim["claim in DB<br/>(update … returning)"] --> wa[WhatsApp sender]
```

## Scheduling

```text
due = starts_at − hours_before
schedule(booking) if: confirmed, reminder not sent for this start time,
                      booking made/moved before due (FR-3), starts_at > now
timer delay = due − now, chained in steps ≤ 24 days (setTimeout limit)
due already past: send at the earliest moment if starts_at − then ≥ 1 h (FR-7), else skip
earliest moment at startup = now + 60 s, so WhatsApp can reconnect first
```

- Booking event (booked, moved, cancelled): re-read that booking with its salon's reminder settings and reschedule or drop its timer.
- Settings save: re-read the salon's upcoming confirmed bookings and reschedule them all.
- Timer fires: re-read the booking with its salon's permissions, active state, and reminder settings. No row: nothing to send. Then claim it: `update bookings set reminder = 'sent' | 'failed' where id = … and status = 'confirmed' and starts_at = <scheduled start> and reminder is null`. Only the run that claims it sends (NFR-2). `failed` when WhatsApp is not connected or the monthly message limit is reached (FR-8); a send that throws turns `sent` into `failed`. Failures are logged without customer details.
- `move` clears `reminder` and sets `moved_at`, so the new time gets its own reminder (FR-4). FR-3 compares the due time with `coalesce(moved_at, created_at)`.

## Data

Migration `0008_reminders`:

```text
assistants + reminders_enabled       bool default false
           + reminders_hours_before  int default 24  check 1..72
bookings   + reminder  text null   sent | failed, for the current start time
           + moved_at  timestamptz null
```

Shared: `remindersSettingsSchema {enabled, hoursBefore}` inside `assistantSettingsSchema.reminders`; `BookingDto.reminder: "sent" | "failed" | null`; `/api/auth/me` salon gains `reminders`.

## Message

`reminderMessage(salonName, booking)` in `booking/messages.ts`, reusing `bookingWhen`:

```text
تذكير بموعدك في {salon}: {service}، {weekday day month}، الساعة {time}. للتغيير أو الإلغاء راسلنا هنا.
```

## Web

- Assistant page: a "التذكير" card under the booking card, shown with the reminders permission: switch and "hours before" field. A note when booking is off.
- Bookings page: a small "تم التذكير" mark on reminded rows, and "لم يُرسل التذكير" on failed ones.
- Design pass at 390, 700, and 1280 px.

## Risks

- **Clock jumps or long sleeps.** Timers are chained in steps, and each fire re-checks the database, so a late timer never sends for a cancelled or moved booking.
- **Many bookings in memory.** One timer per upcoming booking; at the expected scale (tens of salons, hundreds of bookings) this is small.

## Testing

- Scheduler with a fake clock and fake timers: due time, late booking skipped, cancel drops, move reschedules and re-reminds, settings change reschedules, startup catch-up with the one-hour rule, claim makes a second fire a no-op, disconnected WhatsApp does not send.
- Settings round trip; permission hides the settings; `reminder` on the bookings list.
- Real check: AC-7 with a test number and hours before set low.
