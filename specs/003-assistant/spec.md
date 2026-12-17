# 003 — Assistant replies

- **Status:** Approved
- **Owner approval:** 2026-12-16 (PR #43)
- **Depends on:** 002

## Problem

Ritchie now hears customers on each salon's WhatsApp number, but nobody answers them. The assistant, the reason salons pay, does not exist yet. Salon owners also have nowhere to tell it about their services, prices, and hours, and the monthly limits the platform owner sets (001) are not enforced.

## Goals

- A salon owner describes the salon (services and prices, working hours, address, free-text instructions) and switches the assistant on.
- The assistant answers customers' text messages on WhatsApp using that information, in the customer's language, through the sender from 002.
- When the salon owner replies to a customer from their own phone, the assistant steps back from that conversation.
- Monthly limits are enforced and visible to both the salon owner and the platform owner.

## Non-goals

- A conversations page, "take over" and "return to assistant" buttons, and the assistant handing off on its own with an alert to the salon (004, handoff).
- Voice notes, images, and files: stored as in 002, never answered.
- Booking, reminders, knowledge files, message templates.
- Choosing the model per salon. One model for the platform, set in the environment.
- A "try the assistant" box in the dashboard.

## Users and scenarios

- **Salon owner, setup:** opens Assistant in the dashboard, adds services (name, price, optional duration and note), working hours per weekday (or closed), address and map link, and free-text instructions. Saves, then switches the assistant on.
- **Customer asks a question:** writes "بكم الصبغة؟". After the salon's usual delay and "typing…", the assistant answers from the salon's information in the same language and dialect.
- **Customer asks something not covered:** the assistant does not invent an answer; it says someone from the salon team will reply.
- **Customer sends several messages quickly:** the assistant waits until they pause and answers them together, once.
- **Salon owner replies from their phone:** the conversation passes to the salon. The assistant stays silent in that conversation until 24 hours (salon setting) after the salon's last message there, then answers new customer messages again.
- **Server was down:** when it comes back, customer messages from the last 24 hours that nobody answered get a reply. Older ones are stored without a reply.
- **Limit reached:** the assistant stops replying for the rest of the month. Messages are still stored. The salon dashboard shows a warning; the platform owner's salon list shows the salon at its limit.
- **Assistant off, salon suspended or expired, or WhatsApp disconnected:** no replies; messages are stored as in 002 (except for inactive salons).

## Requirements

### Functional

- **FR-1 Salon information.** The salon owner can edit: services (name, price in SAR, optional duration in minutes, optional note), working hours for each weekday (open and close time, or closed), address, map link, and free-text instructions. Saved per salon.
- **FR-2 On/off.** The salon owner switches the assistant on or off. New salons start off.
- **FR-3 Replies.** When on, the assistant answers a customer's private text message from the salon's information, the current date and time in Asia/Riyadh, and the recent messages of that conversation. Replies go through the 002 sender (delay, typing, per-minute cap).
- **FR-4 Language.** The assistant replies in the language and dialect the customer writes in.
- **FR-5 No invention.** The assistant states only prices, services, hours, and facts found in the salon's information. For anything else it says a member of the salon team will reply. It does not claim to book appointments.
- **FR-6 Bursts.** Customer messages arriving close together are answered with one reply after the customer pauses.
- **FR-7 Salon replies from the phone.** A message the salon sends from its own phone to a customer is stored and pauses the assistant in that conversation until N hours after the salon's latest message there. N is a salon setting, default 24, range 1–168.
- **FR-8 Missed messages.** Customer messages received while the server or connection was down are stored, and answered if less than 24 hours old and still unanswered.
- **FR-9 Text only.** Voice notes, images, stickers, and files get no reply.
- **FR-10 Monthly message limit.** Each reply the assistant sends counts as one message. Months follow the calendar in Asia/Riyadh.
- **FR-11 Monthly conversation limit.** Each customer the assistant replies to in a month counts as one conversation, however many messages follow.
- **FR-12 At the limit.** When either limit is reached, the assistant sends nothing more that month. The salon home shows this month's usage and a warning at the limit. The platform owner's salon list shows each salon's usage against its limits.
- **FR-13 Model and key.** All salons use one Gemini API key and one model, set by the platform owner in the server environment (`GEMINI_API_KEY`, optional `GEMINI_MODEL`). Without a key, the assistant never replies and the salon dashboard says it is unavailable.

### Non-functional

- **NFR-1 Neon budget (000 NFR-6).** The database is read and written only when messages arrive, replies go out, or someone saves settings or opens a page. Nothing runs on a timer against it.
- **NFR-2 Failure stays quiet.** If Gemini fails or times out, the customer gets no reply and nothing broken; the error is logged without message text or numbers. No retry loop; when Gemini answers that it is overloaded, the request is tried once more after about 2 seconds (decided in 005).
- **NFR-3 Isolation.** One salon's slow or failing replies do not delay other salons.
- **NFR-4 Privacy.** Customer messages are sent to Gemini only to produce that salon's reply, and are not logged.

## Acceptance criteria

- **AC-1** With services and hours filled in and the assistant on, a text "بكم <service>؟" from another phone gets a reply with that service's price, after typing.
- **AC-2** An English question gets an English reply; a Saudi-dialect question gets a Saudi-dialect reply.
- **AC-3** A question about something not in the salon's information gets the "team will reply" answer, with no invented price or time.
- **AC-4** Three messages sent within a few seconds get one reply.
- **AC-5** After the salon owner replies from their phone, a new customer message in that conversation gets no reply; with the pause set to 1 hour, a message after that hour gets a reply.
- **AC-6** With the monthly message limit at 2, the third customer question gets no reply, and both dashboards show the salon at its limit.
- **AC-7** With the assistant off, or no `GEMINI_API_KEY`, nothing is sent.
- **AC-8** A customer message sent while the server is stopped is answered after it starts (under 24 hours); a voice note gets no reply.

## Open questions

None.

## Decisions

- 2026-12-16 — No fine-tuning. The assistant gets rules, the salon's information, and the recent conversation with each reply.
- 2026-12-16 — Salon information is structured fields plus free text.
- 2026-12-16 — One Gemini key for the platform; the platform owner controls cost through monthly limits.
- 2026-12-16 — The model is set in the environment (`GEMINI_MODEL`), optional, with a default.
- 2026-12-16 — At a monthly limit the assistant goes silent and both dashboards warn; no message to the customer.
- 2026-12-16 — Replies follow the customer's language and dialect.
- 2026-12-16 — The message limit counts assistant replies only; the conversation limit counts each customer once per month.
- 2026-12-16 — When the salon replies from its phone, the conversation passes to the salon and the assistant returns after 24 hours (changeable). Buttons and assistant-initiated handoff come in 004.
- 2026-12-16 — Text messages only for now.
- 2026-12-16 — Unknown answers: "a team member will reply".
- 2026-12-16 — After downtime, answer unanswered messages under 24 hours old.
- 2026-12-16 — Conversations page later (004). No "try it" box.
- 2026-12-16 — Call Gemini over plain HTTPS from our own small client, no SDK.
