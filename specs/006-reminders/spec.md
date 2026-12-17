# 006 — Reminders

- **Status:** Approved
- **Owner approval:** 2026-12-17 (PR #70)
- **Depends on:** 005

## Problem

Customers book on WhatsApp days ahead and some forget. A missed appointment is an empty chair for the salon, and today nobody reminds the customer unless someone at the salon remembers to write.

## Goals

- Each customer with a booking gets one WhatsApp reminder before it, at a time the salon chooses.
- A customer who wants to move or cancel after the reminder just replies, and the assistant handles it as in 005.
- The salon owner sees which bookings were reminded.

## Non-goals

- Asking the customer to confirm attendance, or tracking who confirmed.
- More than one reminder per booking.
- Reminder text written by the salon or by Gemini. The text is fixed.
- Reminders for anything other than bookings (follow-ups, offers, broadcasts).
- Quiet hours. The salon picks the hours before; the reminder goes out at that time.

## Users and scenarios

- **Salon owner, setup:** the platform owner has given the salon both the booking and the reminders permissions (001). On the Assistant page the salon owner turns reminders on and sets how many hours before the appointment (default 24).
- **Customer is reminded:** Noura booked a haircut for Thursday 4:00 PM on Monday. On Wednesday at 4:00 PM she gets: «تذكير بموعدك في صالون لمسة: قص، الخميس 17 ديسمبر، الساعة 4:00 م. للتغيير أو الإلغاء راسلنا هنا.»
- **Customer replies to the reminder:** "أبي أأجله لبكرة". The assistant moves it as in 005; the moved booking gets its own reminder.
- **Late booking:** Sara books today at 1:00 PM for 5:00 PM, inside the 24 hours. She just got the confirmation, so no reminder is sent.
- **Salon owner:** the Bookings page marks each booking whose reminder was sent.

## Requirements

### Functional

- **FR-1 Settings.** When the salon has the reminders permission, the salon owner can turn reminders on or off (default off) and set the hours before the appointment (1–72, default 24).
- **FR-2 When.** A confirmed booking is reminded once, at its start time minus the hours before. Reminders need the salon to be active and to hold both permissions, with reminders on, at the time the reminder is due.
- **FR-3 Late bookings.** A booking made or moved after its reminder time gets no reminder.
- **FR-4 Changes.** A cancelled booking is not reminded. A moved booking is reminded for its new time, even if a reminder went out for the old one. A change to the hours before applies to reminders not yet sent.
- **FR-5 Message.** A fixed Arabic text with the salon name, service, weekday, date, and time, and a line saying to write here to change or cancel. It is sent through the 002 sender, stored in the conversation as an assistant message, and counts toward the monthly message limit.
- **FR-6 Replies.** A customer reply to a reminder is answered by the assistant as any other message (003, 005).
- **FR-7 Server restarts.** After a restart, reminders still due are sent. A reminder missed while the server was down is sent late only while the appointment is still at least an hour away.
- **FR-8 WhatsApp disconnected.** A reminder due while the salon's WhatsApp is disconnected is not sent and is not retried.
- **FR-9 Bookings page.** A booking whose reminder was sent shows "تم التذكير".

### Non-functional

- **NFR-1 Neon budget (000 NFR-6).** Reminders are scheduled in memory. The database is read once at startup, when a booking or the reminder settings change, and when a reminder is due. Nothing polls.
- **NFR-2 Once.** A reminder is never sent twice for the same booking time, also when two timers race or the server restarts mid-send.
- **NFR-3 Isolation.** A failed reminder for one salon or booking does not stop the others.

## Acceptance criteria

- **AC-1** With reminders on at 24 hours, a booking for tomorrow 4:00 PM made today at 10:00 AM gets the fixed reminder at today 4:00 PM (test with a fake clock), and the Bookings page shows "تم التذكير".
- **AC-2** A booking made inside the hours before gets no reminder.
- **AC-3** A cancelled booking gets no reminder; a moved one is reminded for its new time only.
- **AC-4** Changing the hours before from 24 to 2 moves pending reminders to 2 hours before.
- **AC-5** Without the reminders permission, or with reminders off, nothing is sent and the settings card is hidden or off.
- **AC-6** After a restart, a due reminder is sent once; one whose appointment is less than an hour away is skipped.
- **AC-7** On a real phone, the reminder arrives, and replying "ألغي موعدي" cancels the booking.

## Open questions

None.

## Decisions

- 2026-12-17 — One reminder per booking; the salon chooses how many hours before, default 24.
- 2026-12-17 — Fixed Arabic text, not written by the salon or Gemini.
- 2026-12-17 — Reminder only; no attendance confirmation. The customer replies normally to move or cancel.
