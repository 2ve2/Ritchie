# 005 — Booking

- **Status:** Approved
- **Owner approval:** 2026-12-17 (PR #61)
- **Depends on:** 004

## Problem

Customers ask the assistant for appointments every day, and today it can only hand the conversation to the salon (004, reason "booking"). Someone at the salon then has to check their own book, reply, and agree on a time. The assistant does not know which times are free, so it cannot help, and the salon owner has no single place to see the day's appointments.

## Goals

- The assistant books, moves, and cancels appointments on WhatsApp by itself, offering only times that are really free.
- Each salon sets its own booking rules: how many customers it takes at once, per-service limits, how far ahead, and how much notice.
- The salon owner sees bookings in the dashboard as they happen and can cancel one; the customer is told on WhatsApp.
- Booking is a separate part behind one interface, so an outside booking system can replace Ritchie's own calendar later without changing the assistant.
- The platform owner sees each salon's bookings this month.

## Non-goals

- Reminders before an appointment (later spec; `featureReminders`).
- Google Calendar or any outside booking system. Only the interface that makes it possible.
- Staff, choosing a staff member, or per-staff hours.
- Adding bookings or blocking times from the dashboard. Bookings come from WhatsApp only.
- Salon approval of bookings. Bookings are confirmed at once.
- Deposits or payment.

## Users and scenarios

- **Salon owner, setup:** the platform owner has given the salon the booking permission (001). In Assistant settings the salon owner turns booking on and sets: customers at the same time (default 1), days ahead (default 30), minimum notice in hours (default 2). For a service that needs it, a limit on how many of that service run at once. Services need a duration to be bookable.
- **Customer books:** writes "أبي أحجز قص بكرة العصر". The assistant offers free start times for that service on that day. If none, it offers the nearest free times. The customer picks one; the assistant confirms with the service, day, date, and time. The booking appears on the Bookings page without reloading, and the browser shows a notification.
- **Time is taken meanwhile:** another customer got the last place first. The assistant says so and offers other times.
- **Customer moves or cancels:** "أبي أأجل موعدي لبعد بكرة" or "ألغي موعدي". The assistant moves it to a free time the customer accepts, or cancels it, and confirms.
- **Salon owner cancels:** presses Cancel on a booking and confirms. The booking is cancelled and the customer gets a WhatsApp message saying so.
- **Booking is off, or the service has no duration:** the assistant hands off with reason "booking", as in 004.
- **Platform owner:** the salon list shows each salon's bookings this month.

## Requirements

### Functional

- **FR-1 Booking settings.** When the salon has the booking permission, the salon owner can turn booking on or off (default off) and set: customers at the same time (1–50, default 1), days ahead (1–365, default 30), minimum notice (0–72 hours, default 2). Each service can have an optional "at the same time" limit.
- **FR-2 Bookable services.** A service can be booked only if it has a duration. A booking lasts the service's duration.
- **FR-3 Free times.** A start time is free when the whole booking fits inside that day's working hours, starts at least the minimum notice from now and no more than the days ahead, and at no moment of it would the salon exceed its customers at the same time or the service exceed its own limit. Start times fall on 15-minute steps.
- **FR-4 Assistant books.** When booking is on, the assistant finds free times for the service and day the customer asks for, offers them, and books the one the customer picks. It never states a time is free without checking. It confirms with service, day, date, and time.
- **FR-5 No double booking.** Two customers booking the last place at the same moment: one gets it, the other is told it was taken and offered other times.
- **FR-6 Customer moves and cancels.** The assistant knows the customer's upcoming bookings at this salon. It can move one to a free time the customer accepts, or cancel it. It acts only on that customer's own bookings.
- **FR-7 Booking limit per customer.** A customer can hold at most 3 upcoming bookings at one salon. Beyond that the assistant hands off with reason "booking".
- **FR-8 Handoff stays.** When booking is off, the salon lacks the permission, or the service has no duration, the assistant hands off with reason "booking" (004 FR-1). The other handoff reasons are unchanged.
- **FR-9 Bookings page.** The salon owner sees upcoming bookings by day, today first, with time, service, customer name or number, and a link to the conversation. A date picker jumps to a day. Cancelled bookings show as cancelled, and by whom.
- **FR-10 Salon cancels.** The salon owner can cancel an upcoming booking. The customer gets a WhatsApp message naming the service, date, and time. If WhatsApp is disconnected the booking is still cancelled and the page says the message was not sent. The conversation is then handed to the salon (needs reply, reason "booking") and the assistant stays silent for the handoff hours, so it never books again on its own after the salon cancelled.
- **FR-11 Live and alerts.** New, moved, and cancelled bookings appear without reloading. A booking made, moved, or cancelled by a customer shows a browser notification when the salon owner allowed notifications (004 FR-9).
- **FR-12 Home.** The salon home shows today's booking count with a link to the Bookings page.
- **FR-13 Platform owner count.** The platform owner's salon list shows bookings made this month per salon. The platform owner cannot see booking details.

### Non-functional

- **NFR-1 Replaceable.** The assistant and dashboard reach bookings only through one interface (free times, book, move, cancel, list). Ritchie's own calendar is its first implementation; an outside system can be added later as a second one.
- **NFR-2 Neon budget (000 NFR-6).** Bookings are read and written only when a customer message, a dashboard action, or a page load needs them. Nothing runs on a timer.
- **NFR-3 Isolation.** The assistant's booking actions are scoped to the current salon and customer. A salon sees only its own bookings.
- **NFR-4 Failure mid-booking.** Each booking action is whole or not done at all. A Gemini request refused because Gemini is overloaded is tried once more after about 2 seconds. If Gemini still fails after a booking was made, moved, or cancelled in that reply, the customer gets a fixed Arabic message with the service, weekday, date, and time. Otherwise, no reply (003 NFR-2).

## Acceptance criteria

- **AC-1** With booking on and "قص" (45 min) bookable, "أبي أحجز قص بكرة العصر" gets free afternoon times inside working hours; choosing one gets a confirmation with service, day, date, and time, and the booking appears on the open Bookings page with a browser notification.
- **AC-2** With customers at the same time set to 1 and 16:00 booked from phone A, phone B asking for 16:00 that day is offered other times.
- **AC-3** With the salon at 3 and a service limit of 1, two customers cannot book that service at overlapping times; a different service still can.
- **AC-4** A closed day, a time ending after closing, a time inside the minimum notice, and a day past the days ahead are never offered.
- **AC-5** "ألغي موعدي" cancels the customer's booking; "أبي أغير موعدي لـ…" moves it. The page updates without reloading.
- **AC-6** Cancelling from the dashboard sends the customer a WhatsApp message with the service, date, and time. The conversation shows as needing a reply, and the customer's next message gets no reply from the assistant.
- **AC-7** With booking off, or a service without a duration, a booking request hands off with reason "booking".
- **AC-8** Two booking attempts for the last place at the same instant (test) leave exactly one booking.
- **AC-9** The platform owner's list shows each salon's bookings this month; no route gives the platform owner booking details.

## Open questions

None.

## Decisions

- 2026-12-17 — Smart booking: the assistant checks real free times, offers the nearest if the asked time is taken, and confirms at once. No salon approval step.
- 2026-12-17 — Booking is built as a separate part behind one interface, ready for an outside booking system later. No outside system now.
- 2026-12-17 — How many customers at once follows each salon's rules: a salon-wide number plus an optional limit per service. No staff.
- 2026-12-17 — The assistant cancels and moves bookings itself.
- 2026-12-17 — The salon owner cannot add bookings or block times from the dashboard; bookings come from WhatsApp. The salon owner can cancel.
- 2026-12-17 — Days ahead and minimum notice are salon settings, default 30 days and 2 hours.
- 2026-12-17 — No Google Calendar now; later spec.
- 2026-12-16 — Bookings per salon on the platform owner's list (from 004).
- 2026-12-17 — Gemini was refusing about half its requests as overloaded during the real check. One retry after about 2 seconds on overload, for every reply; and a fixed Arabic confirmation when a booking action succeeded but the reply failed (NFR-4).
- 2026-12-17 — Start times every 15 minutes, at most 3 upcoming bookings per customer, and a fixed Arabic message when the salon cancels (approved in PR #61).
- 2026-12-20 — In the real check, after the salon cancelled, the assistant booked the same time again when the customer only wrote «طيب» (6 of 10 in a live check; 4 of 10 with a prompt rule). A salon cancellation now hands the conversation to the salon and silences the assistant for the handoff hours, with no browser notification since the salon just acted.
